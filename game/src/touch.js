// Deep Delve — written fresh in the recorded recovery session of 2026-11-30.
// Touch controls: a left thumbstick for walking, a look pad over the right half
// of the screen, and thumb buttons for the actions. Everything here writes the
// same input state the keyboard and mouse use, so the simulation, digging,
// hazards and endings do not need to know the difference.

import { B, HOTBAR } from './config.js';

const LOOK = 0.007; // radians per pixel dragged
const DIG_REPEAT = 160; // ms between breaks while DIG is held
const TORCH_SLOT = HOTBAR.indexOf(B.TORCH);

export const isTouchDevice = () =>
  'ontouchstart' in window || navigator.maxTouchPoints > 0;

export function createTouchUI(state) {
  document.body.classList.add('touch-mode');

  const root = document.createElement('div');
  root.id = 'touch';
  root.innerHTML = `
    <div id="look"></div>
    <div id="stick"><i></i></div>
    <div id="buttons">
      <button type="button" data-act="jump">JUMP</button>
      <button type="button" data-act="dig">DIG</button>
      <button type="button" data-act="place">PLACE</button>
      <button type="button" data-act="torch">TORCH</button>
      <button type="button" data-act="claim" class="wide">CLAIM</button>
    </div>`;
  document.body.append(root);

  // --- thumbstick: walk relative to where the camera is looking -----------
  const stick = root.querySelector('#stick');
  const knob = stick.firstElementChild;
  let stickId = null;

  function steer(event) {
    const box = stick.getBoundingClientRect();
    const radius = box.width * 0.28;
    let dx = event.clientX - (box.left + box.width / 2);
    let dy = event.clientY - (box.top + box.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > radius) {
      dx = (dx / len) * radius;
      dy = (dy / len) * radius;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    state.joyX = dx / radius;
    state.joyY = dy / radius;
  }

  function releaseStick() {
    stickId = null;
    state.joyX = 0;
    state.joyY = 0;
    knob.style.transform = 'translate(0, 0)';
  }

  stick.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    stickId = event.pointerId;
    stick.setPointerCapture(event.pointerId);
    steer(event);
  });
  stick.addEventListener('pointermove', (event) => {
    if (event.pointerId === stickId) steer(event);
  });
  const stickUp = (event) => {
    if (event.pointerId === stickId) releaseStick();
  };
  stick.addEventListener('pointerup', stickUp);
  stick.addEventListener('pointercancel', stickUp);

  // --- look pad: drag anywhere on the right half to turn ------------------
  const look = root.querySelector('#look');
  let lookId = null;
  let lastX = 0;
  let lastY = 0;
  const limit = Math.PI / 2 - 0.02;

  look.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    lookId = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    look.setPointerCapture(event.pointerId);
  });
  look.addEventListener('pointermove', (event) => {
    if (event.pointerId !== lookId) return;
    state.yaw -= (event.clientX - lastX) * LOOK;
    state.pitch = Math.max(-limit, Math.min(limit, state.pitch - (event.clientY - lastY) * LOOK));
    lastX = event.clientX;
    lastY = event.clientY;
  });
  const lookUp = (event) => {
    if (event.pointerId === lookId) lookId = null;
  };
  look.addEventListener('pointerup', lookUp);
  look.addEventListener('pointercancel', lookUp);

  // --- action buttons ------------------------------------------------------
  for (const button of root.querySelectorAll('#buttons button')) {
    const action = button.dataset.act;
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      button.setPointerCapture(event.pointerId);
      button.classList.add('down');
      if (action === 'dig') state.digHeld = true;
      else if (action === 'jump') state.jumpHeld = true;
      else if (action === 'place') state.place = true;
      else if (action === 'torch') {
        state.slot = TORCH_SLOT;
        state.place = true;
      } else if (action === 'claim') state.claim = true;
    });
    const up = (event) => {
      event.preventDefault();
      button.classList.remove('down');
      if (action === 'dig') state.digHeld = false;
      if (action === 'jump') state.jumpHeld = false;
    };
    button.addEventListener('pointerup', up);
    button.addEventListener('pointercancel', up);
  }

  // --- the existing hotbar is the block picker ----------------------------
  document.querySelectorAll('#hotbar .slot').forEach((slot, index) => {
    slot.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      state.slot = index;
    });
  });

  // The title and pause copy describe the controls actually in hand.
  const keys = document.querySelector('#title .keys');
  if (keys) {
    keys.innerHTML =
      '<b>Left stick</b> walk &nbsp;·&nbsp; <b>Drag right</b> look<br>' +
      '<b>DIG</b> hold to break &nbsp;·&nbsp; <b>PLACE</b> build &nbsp;·&nbsp; <b>JUMP</b><br>' +
      '<b>TORCH</b> light the dark &nbsp;·&nbsp; <b>CLAIM</b> at the bottom';
  }
  const go = document.querySelector('#title .go');
  if (go) go.textContent = 'Tap to descend';
  const pause = document.querySelector('#pause p');
  if (pause) pause.textContent = 'Tap to go back down';

  return {
    root,
    show(on) {
      root.classList.toggle('on', on);
    },
  };
}
