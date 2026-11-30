// Deep Delve — written fresh in the recorded recovery session of 2026-11-30.
// Mira, the delve foreman, talking the player down over the radio. Lines are
// grouped by stratum and rotated; danger lines interrupt the rotation.

import { stratumAt } from './config.js';

const AMBIENT = {
  'Topsoil Meadows': [
    "Camp's above you now. The stair is old timber — test every step.",
    'Keep the shaft on your left and you will find the spiral. It goes all the way down.',
    'Lantern posts are spaced along the stair. Count them if you lose your way.',
    'Nothing down here wants to kill you yet. Enjoy the first forty metres.',
  ],
  'Sunstone Clay': [
    'Sunstone Clay. Soft, warm, and it slumps when it is wet — keep moving.',
    'Amber in the clay seams. Hold your torch close and you will see it wink.',
    'Rock is starting to talk. That rumble is the mountain settling, not you.',
    'Cave-ins start below sixty metres. When I say move, you move.',
  ],
  'The Darkdeep': [
    'Darkdeep starts at one hundred — torches out, delver.',
    'No daylight past this point. Your belt lamp is all you get.',
    'Sapphire in the dark stone. Blue flecks, right where the rock folds.',
    'The ceiling is loose here. Do not stand under a crack you did not make.',
  ],
  'Crystal Hollows': [
    'Crystal Hollows. Every wall down here is worth money, and half of them are hollow.',
    'Emerald and void opal in the same seam. The opal pays better, and it glows.',
    'Two hundred and twenty metres. The mountain is mostly holes at this depth.',
    'You are deeper than anyone from the last expedition. Do not get proud.',
  ],
  'The Magma Heart': [
    'Magma Heart. If the floor starts glowing, get off it.',
    'The Heart sits on the black plinth in the middle of the hall. Cut it free.',
    'Lava rises and falls on its own clock down here. Watch the panel, not your feet.',
    'Two hundred and eighty metres. Whatever that thing is, it has been burning a long time.',
  ],
};

const EVENT = {
  caveIn: 'Tremor on your line! Clear the fall zone — now!',
  lava: "Heat spike on your belt — the floor is coming up. Get high!",
  low: 'You are down to one heart, delver. I am not digging you out.',
  gem: 'Clean cut. Bank it and keep your head down.',
  heart: 'That is the Heart. Cut it free and come home.',
  intro: 'Radio check, delver. The shaft is open — I will walk you down.',
  last: 'Last stretch. The hall opens up ahead of you.',
};

let cursors = new Map();

/** The next ambient line for the stratum the player is standing in. */
export function miraAmbient(depth) {
  const band = stratumAt(depth);
  const lines = AMBIENT[band.name] ?? AMBIENT['Topsoil Meadows'];
  const next = ((cursors.get(band.name) ?? -1) + 1) % lines.length;
  cursors.set(band.name, next);
  return lines[next];
}

export function miraEvent(kind) {
  return EVENT[kind] ?? '';
}

export const MIRA_INTRO = EVENT.intro;

/** Forget which lines have been read (a new run starts at the top). */
export function resetComms() {
  cursors = new Map();
}
