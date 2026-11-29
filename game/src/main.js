// Boot: build the world, mesh it while the loading bar fills, then either play
// or stage a screenshot scene.

import { createRenderer } from './render.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { MODE, createGame } from './game.js';
import { stageShot } from './shots.js';

const THREE = window.THREE;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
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
  let painted = 0;
  function paint() {
    game.update(0, input);
    renderer.draw();
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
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

  function begin() {
    audio.unlock();
    if (game.mode === MODE.PAUSED) game.resume();
    else game.start();
    input.requestLock();
  }

  document.getElementById('title').addEventListener('click', begin);
  canvas.addEventListener('click', () => {
    if (game.mode === MODE.PAUSED) begin();
  });
  hud.again.addEventListener('click', (event) => {
    event.stopPropagation();
    audio.unlock();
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
    game.update(dt, input);
    renderer.draw();
  }
  requestAnimationFrame(frame);
}

function load() {
  const done = game.loadStep(12);
  const progress = game.chunks.total === 0 ? 1 : 1 - game.chunks.pending / game.chunks.total;
  hud.setLoading(Math.max(0.04, Math.min(1, progress)));
  if (!done) {
    requestAnimationFrame(load);
  } else {
    hud.setLoading(1);
    hud.hideLoading();
    if (shot) runShot(shot);
    else runGame();
  }
}

window.__game = game;
window.__renderer = renderer;
requestAnimationFrame(load);
