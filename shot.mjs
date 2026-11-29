// Restage the four screenshots from shots.json in a real headless browser.
//
//   npm i --no-save playwright-core && node shot.mjs
//
// Serves game/, loads each staged scene, waits for window.__shotReady and saves
// a 1280x720 JPEG. Quality steps down until the file is under make.fun's
// 256 KiB screenshot cap. Prints the page errors and the final byte sizes.

import { spawn } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const PORT = 8141;
const BASE = `http://127.0.0.1:${PORT}/`;
const shots = JSON.parse(readFileSync('shots.json', 'utf8'));
const CAP = 262144;

const server = spawn(process.execPath, ['serve.ts', '--port', String(PORT)], {
  stdio: ['ignore', 'pipe', 'inherit'],
});

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('serve.ts did not start')), 8000);
  server.stdout.on('data', (chunk) => {
    if (chunk.toString().includes('http://localhost')) {
      clearTimeout(timer);
      resolve();
    }
  });
  server.on('exit', (code) => reject(new Error(`serve.ts exited (${code})`)));
});

const executablePath = join(homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
  ],
});

const page = await browser.newPage({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 1,
});
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});

let failed = false;
const only = process.argv[2];
for (const shot of shots.filter((s) => !only || s.name.includes(only))) {
  errors.length = 0;
  await page.goto(BASE + shot.query, { waitUntil: 'load' });
  try {
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 90000 });
  } catch (error) {
    console.log(`BAD  ${shot.name}: ${error.message}`);
    for (const line of errors) console.log(`     ${line}`);
    failed = true;
    break;
  }
  let buffer = null;
  for (const quality of [82, 74, 66, 55]) {
    buffer = await page.screenshot({ type: 'jpeg', quality, animations: 'disabled' });
    if (buffer.length <= CAP) break;
  }
  const path = join('screenshots', shot.name);
  const { writeFileSync } = await import('node:fs');
  writeFileSync(path, buffer);
  const size = statSync(path).size;
  const ok = size <= CAP && errors.length === 0;
  if (!ok) failed = true;
  console.log(
    `${ok ? 'OK  ' : 'BAD '} ${shot.name}  ${size} bytes  ${shot.query}${errors.length ? `  errors: ${errors.join(' | ')}` : ''}`,
  );
}

await browser.close();
server.kill();
if (failed) process.exitCode = 1;
