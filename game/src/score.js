// Deep Delve — written fresh in the recorded recovery session of 2026-11-30.
// The end-of-run tally: what each gem was worth, the bonuses for depth, time
// and unused torches, the letter grade, and which strata the delver reached.

import { GEMS, HEARTS, SCORE, STRATA, STAND_Y } from './config.js';

const MAX_DEPTH = 300;

export function tallyRun({ gems, depth, elapsed, torches, hearts }) {
  const rows = GEMS.map((gem) => {
    const count = gems[gem.key] ?? 0;
    return {
      key: gem.key,
      label: gem.label,
      count,
      value: gem.value,
      points: count * gem.value,
      detail: `${count} × ${gem.value}`,
    };
  });

  const gemPoints = rows.reduce((sum, row) => sum + row.points, 0);
  const depthPoints = Math.round(Math.min(MAX_DEPTH, Math.max(0, depth)) * SCORE.depth);
  const timeBonus = Math.max(0, Math.round(SCORE.timeCap - elapsed)) * SCORE.timeRate;
  const torchBonus = Math.max(0, torches) * SCORE.torch;
  const total = gemPoints + depthPoints + timeBonus + torchBonus;

  const rating =
    (Math.min(MAX_DEPTH, Math.max(0, depth)) / MAX_DEPTH) * 55 +
    Math.min(1, gemPoints / SCORE.gemTarget) * 20 +
    (Math.max(0, Math.min(HEARTS, hearts)) / HEARTS) * 25;
  const grade = SCORE.grades.find((band) => rating >= band.at) ?? SCORE.grades[SCORE.grades.length - 1];

  const strata = STRATA.map((band) => ({
    name: band.name,
    band: `${band.from}–${band.to} m`,
    reached: depth >= band.from,
    deepest: depth >= band.to - 1,
  }));

  return {
    rows,
    gemPoints,
    depthPoints,
    timeBonus,
    torchBonus,
    total,
    rating,
    grade,
    strata,
    depth: Math.min(MAX_DEPTH, Math.max(0, depth)),
    elapsed,
    hearts,
    torches: Math.max(0, torches),
  };
}

/** Depth in metres a body at this height has reached. */
export function depthOf(y) {
  return Math.max(0, STAND_Y - y);
}
