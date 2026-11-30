// Deep Delve — written fresh in the recorded recovery session of 2026-11-30.
// The mountain's mood: below the tremor line it cycles from steady rock to a
// building tremor to a cave-in warning, and in the Magma Heart the floor lava
// sometimes rises. The hazard panel is drawn straight from this state.

import { B, HAZARD, stratumAt } from './config.js';
import { HEART_ROOM } from './worldgen.js';

export const PHASE = { SAFE: 'safe', STABLE: 'stable', TREMOR: 'tremor', INCOMING: 'incoming', LAVA: 'lava' };

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function createHazard({ world, applyEdit, markCells, random = Math.random }) {
  let phase = PHASE.SAFE;
  let timer = 0;
  let total = 0;
  let stability = 100;
  let lastDepth = 0;
  let lavaClock = HAZARD.lavaEvery;
  let surgeLeft = 0;
  let surgeWarnLeft = 0;
  let raised = null;
  let shake = 0;
  let label = '';

  const hallLava = [];
  for (let z = HEART_ROOM.z0; z <= HEART_ROOM.z1; z += 1) {
    for (let x = HEART_ROOM.x0; x <= HEART_ROOM.x1; x += 1) {
      if (world.get(x, HEART_ROOM.y0, z) === B.LAVA) hallLava.push([x, z]);
    }
  }

  function beginCalm() {
    phase = PHASE.STABLE;
    timer = (HAZARD.calmMin + random() * (HAZARD.calmMax - HAZARD.calmMin)) * (stability / 70);
    total = timer;
  }

  function raiseLava() {
    raised = [];
    const y = HEART_ROOM.y0 + HAZARD.lavaRise;
    for (const [x, z] of hallLava) {
      if (world.get(x, y, z) !== B.AIR) continue;
      applyEdit(world, x, y, z, B.LAVA);
      raised.push([x, y, z]);
    }
    if (raised.length) markCells(raised.map(([x, y, z]) => world.index(x, y, z)));
  }

  function drainLava() {
    if (!raised) return;
    const cells = [];
    for (const [x, y, z] of raised) {
      if (world.get(x, y, z) !== B.LAVA) continue;
      applyEdit(world, x, y, z, B.AIR);
      cells.push(world.index(x, y, z));
    }
    raised = null;
    if (cells.length) markCells(cells);
  }

  /**
   * Advance the threat clock. Returns the beats that happened this step so the
   * game can rumble, shake, send a callout or drop rocks.
   */
  function update(dt, depth) {
    lastDepth = depth;
    const out = { warn: false, rumble: false, strike: false, lavaWarn: false, lavaRose: false };

    if (depth < HAZARD.tremorDepth) {
      if (phase !== PHASE.SAFE) {
        drainLava();
        phase = PHASE.SAFE;
        timer = 0;
        total = 1;
      }
      lavaClock = HAZARD.lavaEvery;
      surgeLeft = 0;
      surgeWarnLeft = 0;
      shake = 0;
      return out;
    }

    stability = stratumAt(depth).stability;

    // The Magma Heart floor rises while the tremor clock waits.
    if (depth >= 250) {
      if (surgeLeft > 0) {
        surgeLeft -= dt;
        if (surgeWarnLeft > 0) {
          surgeWarnLeft -= dt;
          if (surgeWarnLeft <= 0) {
            raiseLava();
            out.rumble = true;
            out.lavaRose = true;
          }
        }
        if (surgeLeft <= 0) {
          drainLava();
          surgeLeft = 0;
          lavaClock = HAZARD.lavaEvery;
        }
      } else {
        lavaClock -= dt;
        if (lavaClock <= 0) {
          surgeWarnLeft = HAZARD.lavaWarn;
          surgeLeft = HAZARD.lavaWarn + HAZARD.lavaFor;
          out.lavaWarn = true;
        }
      }
    } else if (surgeLeft > 0) {
      drainLava();
      surgeLeft = 0;
      surgeWarnLeft = 0;
      lavaClock = HAZARD.lavaEvery;
    }

    const surging = surgeLeft > 0;

    if (phase === PHASE.INCOMING) {
      timer -= dt;
      if (timer <= 0) {
        out.strike = true;
        beginCalm();
      }
    } else if (phase === PHASE.TREMOR) {
      timer -= dt;
      if (timer <= 0) {
        phase = PHASE.INCOMING;
        timer = HAZARD.warn;
        total = HAZARD.warn;
        out.warn = true;
      }
    } else if (!surging) {
      if (phase !== PHASE.STABLE) beginCalm();
      timer -= dt;
      if (timer <= 0) {
        phase = PHASE.TREMOR;
        timer = HAZARD.tremorMin + random() * (HAZARD.tremorMax - HAZARD.tremorMin);
        total = timer;
        out.rumble = true;
      }
    }

    shake =
      phase === PHASE.INCOMING ? 1 : phase === PHASE.TREMOR ? 0.25 : surging ? 0.35 : 0;

    return out;
  }

  /** What the panel should show, in one flat record. */
  function state() {
    if (surgeLeft > 0) {
      const rising = surgeWarnLeft <= 0;
      return {
        phase: PHASE.LAVA,
        tone: 'danger',
        label: 'LAVA RISING',
        detail: rising ? 'Magma on the floor · get high' : 'Magma surge · clear the floor',
        timer: Math.max(0, surgeLeft),
        bar: clamp01(1 - surgeLeft / (HAZARD.lavaWarn + HAZARD.lavaFor)),
        display: `${Math.ceil(surgeLeft)}s`,
        stability,
        shake: 0.35,
      };
    }
    if (phase === PHASE.INCOMING) {
      return {
        phase,
        tone: 'danger',
        label: 'CAVE-IN INCOMING',
        detail: 'MOVE — clear the fall zone',
        timer: Math.max(0, timer),
        bar: clamp01(timer / (total || HAZARD.warn)),
        display: `${Math.max(0, timer).toFixed(1)}s`,
        stability,
        shake: 1,
      };
    }
    if (phase === PHASE.TREMOR) {
      return {
        phase,
        tone: 'warn',
        label: 'TREMOR BUILDING',
        detail: `Stability ${stability}% · rock is shifting`,
        timer: Math.max(0, timer),
        bar: clamp01(timer / (total || 1)),
        display: `${Math.ceil(timer)}s`,
        stability,
        shake: 0.25,
      };
    }
    if (phase === PHASE.SAFE) {
      return {
        phase,
        tone: 'ok',
        label: 'STABLE',
        detail: `No tremors above ${HAZARD.tremorDepth} m · keep descending`,
        timer: 0,
        bar: 0,
        display: 'SAFE',
        stability: 100,
        shake: 0,
      };
    }
    return {
      phase: PHASE.STABLE,
      tone: 'ok',
      label: 'STABLE',
      detail: `Rock steady · stability ${stability}%`,
      timer: Math.max(0, timer),
      bar: clamp01(1 - timer / (total || 1)),
      display: `${Math.ceil(Math.max(0, timer))}s`,
      stability,
      shake: 0,
    };
  }

  /** Back to untouched rock, for a fresh run. The world is restored first. */
  function reset() {
    raised = null;
    phase = PHASE.SAFE;
    timer = 0;
    total = 1;
    stability = 100;
    lastDepth = 0;
    lavaClock = HAZARD.lavaEvery;
    surgeLeft = 0;
    surgeWarnLeft = 0;
    shake = 0;
    label = '';
  }

  /** Jump straight to a cave-in warning (used by the scripted test). */
  function force() {
    phase = PHASE.INCOMING;
    timer = HAZARD.warn;
    total = HAZARD.warn;
    shake = 1;
    label = 'forced';
    return state();
  }

  /**
   * Hold the panel in the state that belongs to a depth, for a staged still:
   * a tremor building in the Hollows, a surge on the Heart's floor. Returns the
   * state so the HUD can draw it directly.
   */
  function stage(depth, kind = PHASE.TREMOR) {
    stability = stratumAt(depth).stability;
    lastDepth = depth;
    if (kind === PHASE.LAVA) {
      phase = PHASE.STABLE;
      timer = 0;
      total = 1;
      surgeWarnLeft = 0;
      surgeLeft = Math.round((HAZARD.lavaWarn + HAZARD.lavaFor) * 0.65);
    } else if (kind === PHASE.STABLE) {
      // Between tremors, under the tremor line: still rock, but the panel
      // knows the clock is running.
      surgeLeft = 0;
      surgeWarnLeft = 0;
      phase = PHASE.STABLE;
      timer = 6.4;
      total = 11;
    } else {
      surgeLeft = 0;
      surgeWarnLeft = 0;
      phase = PHASE.TREMOR;
      timer = 2.6;
      total = 3.2;
    }
    return state();
  }

  /** Wind the clock in so the next step opens a tremor. */
  function windUp() {
    phase = PHASE.STABLE;
    timer = 0.01;
    total = 1;
  }

  return {
    update,
    state,
    stage,
    reset,
    force,
    windUp,
    get phase() {
      return phase;
    },
    get shake() {
      return shake;
    },
    get stability() {
      return stability;
    },
    get depth() {
      return lastDepth;
    },
    get surging() {
      return surgeLeft > 0;
    },
    get forcedLabel() {
      return label;
    },
    hallLava,
  };
}
