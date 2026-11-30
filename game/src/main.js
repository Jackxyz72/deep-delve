// Boot: build the world, mesh it while the loading bar fills, then either play
// or stage a screenshot scene.

import { createRenderer } from './render.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { MODE, createGame } from './game.js';
import { stageShot } from './shots.js';
import { B } from './config.js';
import { HEART_ROOM } from './worldgen.js';

const THREE = window.THREE;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const testMode = params.get('test') === '1';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 7;

const canvas = document.getElementById('game');
const hud = createHud();
const audio = createAudio();
const renderer = createRenderer(canvas, THREE);
const game = createGame({ seed, THREE, renderer, hud, audio });

function runShot(name) {
  stageShot(name, game);
  const input = createInput(canvas);
  // Paint in place rather than across animation frames, so a screenshot never
  // races a throttled requestAnimationFrame.
  for (let i = 0; i < 2; i += 1) {
    game.update(0, input);
    renderer.draw();
  }
  window.__shotReady = true;
}

function runGame() {
  const input = createInput(canvas, {
    onPauseRequest: () => {
      if (game.mode === MODE.PLAY) {
        game.pause();
        input.releaseLock();
      }
    },
  });
  hud.showTitle(true);
  hud.showHud(false);
  window.__input = input;

  // Sound only starts once the player has touched the page: open the context,
  // bring up the ambience and the backsong at the current depth, then click.
  function wakeSound(depth) {
    audio.unlock(depth);
    audio.startMusic(depth);
    audio.ui();
  }

  function begin() {
    wakeSound(game.player.depth);
    if (game.mode === MODE.PAUSED) game.resume();
    else game.start();
    input.requestLock();
  }

  document.getElementById('title').addEventListener('click', begin);
  canvas.addEventListener('click', () => {
    if (game.mode === MODE.PAUSED) begin();
  });
  const endSheet = document.getElementById('end');
  endSheet.addEventListener('click', () => {
    wakeSound(0);
    game.reset();
    input.requestLock();
  });
  hud.again.addEventListener('click', (event) => {
    // the sheet itself already restarts; keep the click from firing twice
    event.stopPropagation();
    wakeSound(0);
    game.reset();
    input.requestLock();
  });
  document.addEventListener('pointerlockchange', () => {
    if (!input.isLocked() && game.mode === MODE.PLAY) {
      game.pause();
      hud.showPause(true);
    }
  });
  document.getElementById('pause').addEventListener('click', () => {
    audio.ui();
    if (game.mode === MODE.PAUSED) begin();
  });

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (game.mode === MODE.PLAY && !input.isLocked()) {
      // the pointer escaped: hold still until the player clicks back in
      game.pause();
      hud.showPause(true);
    }
    // Touch controls only exist while diving: never over the title or a tally.
    input.setTouchVisible(game.mode === MODE.PLAY);
    game.update(dt, input);
    renderer.draw();
  }
  requestAnimationFrame(frame);
}

// A deterministic harness for the scripted verification: no animation frame
// loop and no pointer lock, so the test drives every step itself.
function runTest() {
  const input = {
    state: { slot: 0, yaw: 0, pitch: 0 },
    move: () => ({ forward: 0, strafe: 0, jump: false, sprint: false }),
    takeClicks: () => ({}),
    takeClaim: () => false,
    isLocked: () => true,
  };
  window.__test = {
    game,
    hud,
    renderer,
    input,
    B,
    HEART_ROOM,
    advance(seconds, dt = 1 / 60) {
      const steps = Math.max(1, Math.round(seconds / dt));
      for (let i = 0; i < steps; i += 1) game.update(dt, input);
      return steps;
    },
    step(dt = 1 / 60) {
      game.update(dt, input);
    },
    draw() {
      renderer.draw();
    },
  };
  window.__testReady = true;
}

function finishLoad() {
  hud.setLoading(1);
  hud.hideLoading();
  if (shot) runShot(shot);
  else if (testMode) runTest();
  else runGame();
}

function load() {
  const done = game.loadStep(12);
  const progress = game.chunks.total === 0 ? 1 : 1 - game.chunks.pending / game.chunks.total;
  hud.setLoading(Math.max(0.04, Math.min(1, progress)));
  if (!done) requestAnimationFrame(load);
  else finishLoad();
}

window.__game = game;
window.__renderer = renderer;

// Staged screenshots and the test harness must not depend on animation frames
// (a headless tab may pause them): drive the load on a timer instead, in small
// slices so no single task holds the whole column.
function pump() {
  const done = game.loadStep(24);
  const progress = game.chunks.total === 0 ? 1 : 1 - game.chunks.pending / game.chunks.total;
  hud.setLoading(Math.max(0.04, Math.min(1, progress)));
  if (!done) setTimeout(pump, 0);
  else finishLoad();
}

if (shot || testMode) setTimeout(pump, 0);
else requestAnimationFrame(load);
