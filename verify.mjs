// Scripted verification of a full descent, run in a real headless browser.
//
//   npm i --no-save playwright-core && node verify.mjs
//
// It serves game/, loads it with ?test=1 (the deterministic harness in main.js),
// digs at 0 m, banks a gem, walks the depth track through all five strata to the
// Heart's hall, proves cave-in and lava damage, mines the Heart for the win
// screen, then loses a second run at 0 hearts for the lose screen. Exits
// non-zero and prints every failed check if anything is wrong.

import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { homedir } from 'node:os';
import { join } from 'node:path';

const PORT = 8137;
const URL = `http://127.0.0.1:${PORT}/?test=1&seed=7`;

const server = spawn(process.execPath, ['serve.ts', '--port', String(PORT)], {
  stdio: ['ignore', 'pipe', 'inherit'],
});

const ready = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('serve.ts did not start')), 8000);
  server.stdout.on('data', (chunk) => {
    if (chunk.toString().includes('http://localhost')) {
      clearTimeout(timer);
      resolve();
    }
  });
  server.on('exit', (code) => reject(new Error(`serve.ts exited (${code})`)));
});

void ready;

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
  ],
});

const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(String(error)));
page.on('console', (message) => {
  if (message.type() === 'error') pageErrors.push(`console: ${message.text()}`);
});

const report = { checks: [], notes: [] };

try {
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__testReady === true, null, { timeout: 30000 });

  const result = await page.evaluate(async () => {
    const t = window.__test;
    const game = t.game;
    const world = game.world;
    const B = t.B;
    const $ = (id) => document.getElementById(id);
    const out = { checks: [] };
    const check = (name, pass, detail = '') =>
      out.checks.push({ name, pass: !!pass, detail: String(detail) });

    const bands = new Set();
    const comms = new Set();
    const sample = () => {
      bands.add($('band-name').textContent.trim());
      const line = $('comms-text').textContent.trim();
      if (line) comms.add(line);
    };
    const pumpToPlay = () => {
      let guard = 0;
      while (game.mode !== 'play' && guard++ < 5000) t.step(1 / 60);
      return guard;
    };
    const descendTo = (depth) => {
      // Follow the open shaft down: the scripted descent visits every stratum
      // instead of skipping the depth track.
      const p = game.player;
      for (let d = 0; d <= depth; d += 5) {
        p.x = 20.5;
        p.z = 20.5;
        p.y = 308 - d;
        p.vy = 0;
        t.step(1 / 60);
        sample();
        if (game.mode !== 'play') break;
      }
    };
    const findLavaStand = () => {
      const room = t.HEART_ROOM;
      for (let z = room.z0; z <= room.z1; z += 1) {
        for (let x = room.x0; x <= room.x1; x += 1) {
          if (world.get(x, room.y0, z) === B.LAVA && world.solid(x, room.y0 - 1, z)) {
            return { x, z };
          }
        }
      }
      return null;
    };
    const findGem = () => {
      for (let y = 200; y < 268; y += 1) {
        for (let z = 0; z < 40; z += 1) {
          for (let x = 0; x < 40; x += 1) {
            if (world.get(x, y, z) !== B.AMBER) continue;
            const sides = [
              [x + 1, y, z], [x - 1, y, z], [x, y, z + 1], [x, y, z - 1],
            ];
            for (const [ax, ay, az] of sides) {
              if (ax < 1 || ax > 38 || az < 1 || az > 38) continue;
              if (world.get(ax, ay, az) === B.AIR) return { x, y, z, ax, ay, az };
            }
          }
        }
      }
      return null;
    };

    // --- boot -------------------------------------------------------------
    check('boots to the title screen', game.mode === 'title', game.mode);
    check('HUD hidden behind the title', !$('hud').classList.contains('on'));
    game.start();
    pumpToPlay();
    sample();
    check('start reaches PLAY', game.mode === 'play', game.mode);
    check('descent starts at 0 m', Math.round(game.player.depth) === 0, game.player.depth);
    check('hazard panel begins STABLE', $('haz-title').textContent === 'STABLE', $('haz-title').textContent);
    check('three hearts at the top', $('hearts').querySelectorAll('.heart:not(.gone)').length === 3);
    check('full HUD is on', $('hud').classList.contains('on'));
    check('Mira opens the radio', $('comms-text').textContent.trim().length > 20, $('comms-text').textContent);

    // --- dig at 0 m -------------------------------------------------------
    const p = game.player;
    t.input.state.yaw = 0;
    t.input.state.pitch = -1.55;
    t.step(1 / 60);
    const firstHit = game.aim();
    check('aims at the ground under the camp', firstHit && firstHit.id === B.GRASS, firstHit && firstHit.id);
    game.dig();
    for (let i = 0; i < 60; i += 1) t.step(1 / 60);
    check('digging 0 m yields depth', p.depth > 0.5, p.depth.toFixed(2));

    // --- gem banking ------------------------------------------------------
    const gem = findGem();
    check('found an amber seam to cut', !!gem);
    if (gem) {
      const before = game.player.gems.amber;
      const px = gem.ax + 0.5;
      const py = gem.ay - 1;
      const pz = gem.az + 0.5;
      const dx = gem.x + 0.5 - px;
      const dy = gem.y + 0.5 - (py + 1.62);
      const dz = gem.z + 0.5 - pz;
      p.x = px; p.y = py; p.z = pz; p.vy = 0; p.bob = 0;
      p.yaw = Math.atan2(-dx, -dz);
      p.pitch = Math.atan2(dy, Math.hypot(dx, dz));
      t.input.state.yaw = p.yaw;
      t.input.state.pitch = p.pitch;
      const aimed = game.aim();
      check('aims at the amber ore', aimed && aimed.id === B.AMBER, aimed && aimed.id);
      game.dig();
      check('gem banks on mining', game.player.gems.amber === before + 1, game.player.gems.amber);
      const listed = [...document.querySelectorAll('#gems .gem .n')].map((n) => Number(n.textContent));
      const total = Object.values(game.player.gems).reduce((a, b) => a + b, 0);
      check('gem counter updates live', listed.reduce((a, b) => a + b, 0) === total, listed.join('/'));
    }

    // --- scripted full descent -------------------------------------------
    descendTo(300);
    check('reaches the Heart hall at 300 m', game.player.depth >= 299, game.player.depth.toFixed(1));
    check('tracks best depth to the bottom', game.maxDepth >= 299, game.maxDepth.toFixed(1));
    check('depth track reads 300 M', $('depth-readout').textContent === '300 M', $('depth-readout').textContent);
    for (const name of ['Topsoil Meadows', 'Sunstone Clay', 'The Darkdeep', 'Crystal Hollows', 'The Magma Heart']) {
      check(`visits ${name}`, bands.has(name));
    }
    check('Mira keeps talking down the shaft', comms.size >= 3, `${comms.size} lines`);

    // --- lava damage (win run keeps 2 hearts) -----------------------------
    const lava = findLavaStand();
    check('found a lava pool in the hall', !!lava);
    const beforeLava = game.player.hearts;
    if (lava) {
      p.x = lava.x + 0.5; p.z = lava.z + 0.5; p.y = 8; p.vy = 0;
      for (let i = 0; i < 20 && game.player.hearts === beforeLava; i += 1) t.step(1 / 60);
      check('lava costs a heart', game.player.hearts === beforeLava - 1, game.player.hearts);
    }
    p.x = 20.5; p.z = 20.5; p.y = 8; p.vy = 0;
    for (let i = 0; i < 80; i += 1) t.step(1 / 60);

    // --- mine the Heart: win screen --------------------------------------
    p.x = 20.5; p.y = 11; p.z = 34.5; p.vy = 0;
    const hdx = 20.5 - p.x;
    const hdy = 11.5 - (p.y + 1.62);
    const hdz = 30.5 - p.z;
    p.yaw = Math.atan2(-hdx, -hdz);
    p.pitch = Math.atan2(hdy, Math.hypot(hdx, hdz));
    t.input.state.yaw = p.yaw;
    t.input.state.pitch = p.pitch;
    const heartAim = game.aim();
    check('aims at the Heart', heartAim && heartAim.id === B.HEART, heartAim && heartAim.id);
    game.dig();
    check('mining the Heart wins', game.mode === 'won', game.mode);
    check('win sheet is shown', $('end').classList.contains('on'));
    check('win sheet is not the lost variant', !$('end').classList.contains('lost'));
    check('win title reads THE HEART IS YOURS', $('end-title').textContent === 'THE HEART IS YOURS', $('end-title').textContent);
    check('win grade is a letter', /^[SABCD]$/.test($('grade').textContent.trim()), $('grade').textContent);
    check('win tally is itemised', document.querySelectorAll('#tally .trow').length >= 7, document.querySelectorAll('#tally .trow').length);
    check('win total is positive', Number($('tally').querySelector('.total span:last-child').textContent.replace(/,/g, '')) > 0, $('tally').querySelector('.total span:last-child').textContent);
    check('all strata marked on the win sheet', document.querySelectorAll('#strata-markers .s.hit').length === 5, document.querySelectorAll('#strata-markers .s.hit').length);
    check('win sheet shows hearts left', /2\/3 hearts left/.test($('end-sub').textContent), $('end-sub').textContent);

    // --- second run: cave-ins, lava, loss ---------------------------------
    game.reset();
    pumpToPlay();
    check('delve again returns to 0 m', game.mode === 'play' && Math.round(game.player.depth) === 0, game.player.depth);
    descendTo(300);

    // Tremor building.
    game.hazard.windUp();
    t.step(1 / 60);
    check('hazard panel shows TREMOR BUILDING', $('haz-title').textContent === 'TREMOR BUILDING', $('haz-title').textContent);

    // Cave-in incoming.
    let guard = 0;
    while (game.hazard.phase !== 'incoming' && guard++ < 500) t.step(1 / 60);
    check('hazard panel shows CAVE-IN INCOMING', $('haz-title').textContent === 'CAVE-IN INCOMING', $('haz-title').textContent);

    // Let the strike happen, then keep the rock falling on the delver.
    const heartsBeforeCave = game.player.hearts;
    let caveTries = 0;
    while (game.player.hearts === heartsBeforeCave && caveTries++ < 20 && game.mode === 'play') {
      game.hazard.force();
      for (let i = 0; i < 220; i += 1) t.step(1 / 60);
    }
    check('a cave-in costs a heart', game.player.hearts < heartsBeforeCave, `${heartsBeforeCave}→${game.player.hearts}`);
    check('cave-ins are counted', game.caveIns > 0, game.caveIns);

    // Lava rising: wind the hazard clock forward to the surge.
    game.hazard.update(35, game.player.depth);
    t.step(1 / 60);
    check('hazard panel shows LAVA RISING', $('haz-title').textContent === 'LAVA RISING', $('haz-title').textContent);

    // Stand in the magma until the last heart is gone.
    const lava2 = findLavaStand();
    let lavaGuard = 0;
    while (game.mode === 'play' && lavaGuard++ < 900) {
      p.x = lava2.x + 0.5;
      p.z = lava2.z + 0.5;
      p.y = 8;
      p.vy = 0;
      t.step(1 / 60);
    }
    check('0 hearts ends the run', game.mode === 'lost', game.mode);
    check('lose sheet is shown', $('end').classList.contains('on'));
    check('lose sheet uses the lost style', $('end').classList.contains('lost'));
    check('lose title reads THE MOUNTAIN KEEPS ITS OWN', $('end-title').textContent === 'THE MOUNTAIN KEEPS ITS OWN', $('end-title').textContent);
    check('lose grade is a letter', /^[SABCD]$/.test($('grade').textContent.trim()), $('grade').textContent);
    check('lose tally is itemised', document.querySelectorAll('#tally .trow').length >= 7, document.querySelectorAll('#tally .trow').length);
    check('lose sheet says out of hearts', /Out of hearts/.test($('end-sub').textContent), $('end-sub').textContent);
    check('hearts display is empty', document.querySelectorAll('#hearts .heart:not(.gone)').length === 0);

    return out;
  });

  report.checks.push(...result.checks);
} catch (error) {
  report.notes.push(`harness error: ${error.message}`);
} finally {
  await browser.close();
  server.kill();
}

const failed = report.checks.filter((check) => !check.pass);
for (const check of report.checks) {
  console.log(`${check.pass ? 'PASS' : 'FAIL'}  ${check.name}${check.detail ? `  [${check.detail}]` : ''}`);
}
for (const note of report.notes) console.log(`NOTE  ${note}`);
for (const error of pageErrors) console.log(`PAGE  ${error}`);
console.log(`\n${report.checks.length - failed.length}/${report.checks.length} checks passed`);

if (failed.length || report.notes.length || pageErrors.length) {
  process.exitCode = 1;
}
