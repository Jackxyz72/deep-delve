// Deep Delve — written fresh in the recorded recovery session of 2026-11-30.
// Input: held keys, pointer-lock mouse look, clicks for digging and building,
// number keys for the hotbar, and a couple of one-shot actions.

import { SENSITIVITY } from './config.js';
import { createTouchUI, isTouchDevice } from './touch.js';

export function createInput(canvas, { onPauseRequest } = {}) {
  const keys = new Set();
  const touchMode = isTouchDevice();
  const state = {
    yaw: 0,
    pitch: -0.05,
    // Touch never takes pointer lock; it is always "in" the game.
    locked: touchMode,
    dig: false,
    place: false,
    claim: false,
    digHeld: false,
    jumpHeld: false,
    joyX: 0,
    joyY: 0,
    slot: 0,
    wheel: 0,
    usingPointer: false,
  };
  const touch = touchMode ? createTouchUI(state) : null;

  const wants = (code) => keys.has(code);
  let pauseHandler = onPauseRequest;

  window.addEventListener('keydown', (event) => {
    if (event.code === 'Tab' || event.code === 'Space' || event.code.startsWith('Digit')) event.preventDefault();
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'KeyE') state.claim = true;
    if (event.code.startsWith('Digit')) {
      const n = Number.parseInt(event.code.slice(5), 10);
      if (n >= 1 && n <= 6) state.slot = n - 1;
    }
    if (event.code === 'Escape' && !state.locked && pauseHandler) pauseHandler();
  });

  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
  });

  window.addEventListener('blur', () => {
    keys.clear();
  });

  document.addEventListener('pointerlockchange', () => {
    state.locked = touchMode || document.pointerLockElement === canvas;
    if (!state.locked) keys.clear();
  });

  document.addEventListener('mousemove', (event) => {
    if (!state.locked) return;
    state.yaw -= event.movementX * SENSITIVITY;
    state.pitch -= event.movementY * SENSITIVITY;
    const limit = Math.PI / 2 - 0.02;
    state.pitch = Math.max(-limit, Math.min(limit, state.pitch));
  });

  canvas.addEventListener('mousedown', (event) => {
    if (!state.locked) return;
    if (event.button === 0) state.dig = true;
    if (event.button === 2) state.place = true;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  canvas.addEventListener(
    'wheel',
    (event) => {
      if (!state.locked) return;
      event.preventDefault();
      state.slot = (state.slot + (event.deltaY > 0 ? 1 : 5)) % 6;
    },
    { passive: false },
  );

  function move() {
    // The stick feeds the same axes as WASD: push up to walk where you look.
    let forward = (wants('KeyW') ? 1 : 0) - (wants('KeyS') ? 1 : 0) - state.joyY;
    let strafe = (wants('KeyD') ? 1 : 0) - (wants('KeyA') ? 1 : 0) + state.joyX;
    const joyLen = Math.hypot(state.joyX, state.joyY);
    const len = Math.hypot(forward, strafe);
    if (len > 1) {
      forward /= len;
      strafe /= len;
    }
    return {
      forward,
      strafe,
      jump: wants('Space') || state.jumpHeld,
      // A fully pushed stick is a run; the keyboard keeps its Shift key.
      sprint: wants('ShiftLeft') || wants('ShiftRight') || joyLen > 0.97,
    };
  }

  let touchDigAt = 0;

  function takeClicks() {
    const clicks = { dig: state.dig, place: state.place };
    state.dig = false;
    state.place = false;
    // DIG is a held button: repeat at a readable pace, like leaning on a
    // desktop button would if a block took more than one swing.
    if (state.digHeld) {
      const now = performance.now();
      if (now - touchDigAt >= 160) {
        clicks.dig = true;
        touchDigAt = now;
      }
    }
    return clicks;
  }

  function takeClaim() {
    const claimed = state.claim;
    state.claim = false;
    return claimed;
  }

  function requestLock() {
    if (touchMode) return;
    state.usingPointer = true;
    if (canvas.requestPointerLock) canvas.requestPointerLock();
  }

  function releaseLock() {
    if (document.exitPointerLock) document.exitPointerLock();
  }

  return {
    state,
    move,
    takeClicks,
    takeClaim,
    requestLock,
    releaseLock,
    isLocked: () => state.locked,
    isTouch: touchMode,
    setTouchVisible: (on) => touch?.show(on),
    setPauseHandler: (fn) => {
      pauseHandler = fn;
    },
  };
}
