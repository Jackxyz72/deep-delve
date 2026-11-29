// Scripted touch play-through: a phone-sized, touch-enabled headless browser
// taps the title to descend, walks with the thumbstick, drags to look and holds
// DIG to break a block. Also loads the desktop harness page to prove the touch
// UI is never built there.
//
//   npm i --no-save playwright-core && node touch-test.mjs

import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { homedir } from 'node:os';
import { join } from 'node:path';

const PORT = 8139;
const BASE = `http://127.0.0.1:${PORT}/`;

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

const executablePath = join(
  homedir(),
  '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
);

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

const checks = [];
const check = (name, pass, detail = '') => {
  checks.push({ name, pass: !!pass, detail: String(detail) });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`);
};

const pageErrors = [];
let context;
let plain;

try {
  context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(`console: ${message.text()}`);
  });

  const cdp = await context.newCDPSession(page);
  const touch = async (type, points) => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  };
  const point = (x, y) => ({ x, y, radiusX: 2, radiusY: 2, force: 1, id: 1 });
  const center = async (selector) => {
    const box = await page.locator(selector).boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  // Software rendering is slow, so wait on simulated game time, not wall time.
  const advance = async (seconds) => {
    const from = await page.evaluate(() => window.__game.elapsed);
    await page.waitForFunction((target) => window.__game.elapsed > target, from + seconds, {
      timeout: 90000,
    });
  };

  await page.goto(`${BASE}?seed=7`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game !== undefined, null, { timeout: 30000 });
  await page.waitForFunction(
    () => getComputedStyle(document.getElementById('loading')).display === 'none',
    null,
    { timeout: 60000 },
  );

  // --- touch device detection and the title ---------------------------------
  const detected = await page.evaluate(() => ({
    touchMode: document.body.classList.contains('touch-mode'),
    ui: !!document.getElementById('touch'),
    shown: document.getElementById('touch')?.classList.contains('on'),
    go: document.getElementById('start').textContent.trim(),
    keys: document.querySelector('#title .keys').textContent,
  }));
  check('touch device shows the touch UI', detected.touchMode && detected.ui);
  check('touch UI stays hidden behind the title', detected.shown === false, String(detected.shown));
  check('title offers a tap to start', /tap to descend/i.test(detected.go), detected.go);
  check('title lists touch controls', /Left stick/.test(detected.keys), detected.keys.slice(0, 40));

  const start = await center('#start');
  await page.touchscreen.tap(start.x, start.y);
  await page.waitForFunction(() => window.__game.mode === 'play', null, { timeout: 90000 });
  await page.waitForFunction(() => document.getElementById('touch').classList.contains('on'), null, {
    timeout: 30000,
  });

  const afterStart = await page.evaluate(() => {
    const ui = document.getElementById('touch');
    return {
      mode: window.__game.mode,
      hud: document.getElementById('hud').classList.contains('on'),
      uiShown: ui.classList.contains('on'),
      uiDisplay: getComputedStyle(ui).display,
      locked: document.pointerLockElement !== null,
      touchFlag: window.__input.isTouch,
    };
  });
  check('tapping the title starts the dive', afterStart.mode === 'play' && afterStart.hud, afterStart.mode);
  check('touch UI appears once diving', afterStart.uiShown && afterStart.uiDisplay === 'block', afterStart.uiDisplay);
  check('no pointer lock is requested on touch', afterStart.locked === false, String(afterStart.locked));
  check('input layer knows it is touch', afterStart.touchFlag === true, String(afterStart.touchFlag));

  const sizes = await page.evaluate(() => {
    const box = (el) => el.getBoundingClientRect();
    return [...document.querySelectorAll('#buttons button')].map((b) => ({
      label: b.textContent,
      w: Math.round(box(b).width),
      h: Math.round(box(b).height),
    }));
  });
  check(
    'every action target is thumb-sized (>=56px)',
    sizes.length === 5 && sizes.every((s) => s.w >= 56 && s.h >= 56),
    sizes.map((s) => `${s.label} ${s.w}x${s.h}`).join(', '),
  );

  // --- thumbstick walks -----------------------------------------------------
  const stick = await center('#stick');
  const beforeMove = await page.evaluate(() => ({
    x: window.__game.player.x,
    z: window.__game.player.z,
  }));
  await touch('touchStart', [point(stick.x, stick.y)]);
  await touch('touchMove', [point(stick.x, stick.y - 44)]);
  await advance(0.8);
  const joy = await page.evaluate(() => ({
    x: window.__input.state.joyX,
    y: window.__input.state.joyY,
  }));
  await touch('touchEnd', []);
  await advance(0.1);
  const afterMove = await page.evaluate(() => ({
    x: window.__game.player.x,
    z: window.__game.player.z,
  }));
  const walked = Math.hypot(afterMove.x - beforeMove.x, afterMove.z - beforeMove.z);
  check('thumbstick pushes the move axes', joy.y < -0.5, `joyY ${joy.y.toFixed(2)}`);
  check('thumbstick walks the player', walked > 0.4, `${walked.toFixed(2)} m`);

  // --- drag on the right half looks around ----------------------------------
  const beforeLook = await page.evaluate(() => ({
    yaw: window.__game.player.yaw,
    pitch: window.__game.player.pitch,
  }));
  await touch('touchStart', [point(320, 300)]);
  for (let dx = 20; dx <= 120; dx += 20) {
    await touch('touchMove', [point(320 - dx, 300 - dx / 4)]);
    await page.waitForTimeout(16);
  }
  await touch('touchEnd', []);
  await advance(0.1);
  const afterLook = await page.evaluate(() => ({
    yaw: window.__game.player.yaw,
    pitch: window.__game.player.pitch,
  }));
  check('drag turns the view', Math.abs(afterLook.yaw - beforeLook.yaw) > 0.4,
    `yaw ${beforeLook.yaw.toFixed(2)}→${afterLook.yaw.toFixed(2)}`);
  check('drag tilts the view', afterLook.pitch > beforeLook.pitch + 0.05,
    `pitch ${beforeLook.pitch.toFixed(2)}→${afterLook.pitch.toFixed(2)}`);

  // --- DIG, held, breaks the block underfoot --------------------------------
  await page.evaluate(() => {
    // Back on the camp footing, so the check is about DIG and nothing else.
    const p = window.__game.player;
    p.x = 20.5;
    p.y = 308;
    p.z = 30.6;
    p.vy = 0;
    window.__input.state.yaw = 0;
    window.__input.state.pitch = -1.5;
  });
  await advance(0.3);
  const aimed = await page.evaluate(() => {
    const hit = window.__game.aim();
    return { id: hit && hit.id, depth: window.__game.player.depth };
  });
  check('crosshair finds the ground', aimed.id !== null, `block ${aimed.id}`);

  const dig = await center('#buttons button[data-act="dig"]');
  await touch('touchStart', [point(dig.x, dig.y)]);
  await advance(0.4);
  await touch('touchEnd', []);
  await advance(0.4);
  const dug = await page.evaluate(() => ({
    depth: window.__game.player.depth,
    held: window.__input.state.digHeld,
    down: document.querySelector('#buttons button[data-act="dig"]').classList.contains('down'),
  }));
  check('holding DIG breaks into the ground', dug.depth > aimed.depth + 0.4,
    `${aimed.depth.toFixed(2)}→${dug.depth.toFixed(2)} m`);
  check('DIG releases cleanly', dug.held === false && dug.down === false);

  // --- hotbar selects blocks ------------------------------------------------
  const slot = await page.locator('#hotbar .slot').nth(3).boundingBox();
  await page.touchscreen.tap(slot.x + slot.width / 2, slot.y + slot.height / 2);
  await advance(0.1);
  const picked = await page.evaluate(() => ({
    slot: window.__input.state.slot,
    on: [...document.querySelectorAll('#hotbar .slot')].findIndex((s) => s.classList.contains('on')),
  }));
  check('tapping the hotbar picks a block', picked.slot === 3 && picked.on === 3, `${picked.slot}/${picked.on}`);

  // --- TORCH selects and readies a place -----------------------------------
  const torch = await center('#buttons button[data-act="torch"]');
  await page.touchscreen.tap(torch.x, torch.y);
  await advance(0.1);
  const torchPick = await page.evaluate(() => window.__input.state.slot);
  check('TORCH arms the torch slot', torchPick === 0, String(torchPick));

  // --- desktop play is untouched -------------------------------------------
  // Drop the phone page first: its software-rendered frames would otherwise
  // starve the desktop page while it boots.
  await context.close();
  context = null;
  plain = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const desktop = await plain.newPage();
  desktop.on('pageerror', (error) => pageErrors.push(`desktop: ${String(error)}`));
  await desktop.goto(`${BASE}?test=1&seed=7`, { waitUntil: 'load', timeout: 60000 });
  await desktop.waitForFunction(() => window.__testReady === true, null, { timeout: 30000 });
  const noTouch = await desktop.evaluate(() => ({
    ui: !!document.getElementById('touch'),
    mode: document.body.classList.contains('touch-mode'),
    locked: window.__test.input.isLocked(),
  }));
  check('desktop gets no touch UI', noTouch.ui === false && noTouch.mode === false);
  check('desktop harness stays pointer-locked', noTouch.locked === true, String(noTouch.locked));
} catch (error) {
  check('touch play-through completed', false, error.message);
} finally {
  await context?.close();
  await plain?.close();
  await browser.close();
  server.kill();
}

for (const error of pageErrors) console.log(`PAGE  ${error}`);
const failed = checks.filter((c) => !c.pass);
console.log(`\n${checks.length - failed.length}/${checks.length} touch checks passed`);
if (failed.length || pageErrors.length) process.exitCode = 1;
