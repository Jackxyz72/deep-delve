// Deep Delve — written fresh in the recorded recovery session of 2026-11-30.
// The game itself: modes, the simulation step, digging and building, the gems
// banked, the hearts spent, the tremor clock and the cave-ins it drops, and the
// two ways a run can end.

import {
  B,
  BLOCKS,
  GEMS,
  HAZARD,
  HEARTS,
  HOTBAR,
  HURT_COOLDOWN,
  PLAYER,
  REACH,
  STAND_Y,
  TORCHES,
  stratumAt,
} from './config.js';
import { CAMP_X, CAMP_Z, HEART_GEM, SPAWN, generateWorld } from './worldgen.js';
import { createPlayer, eyeHeight, stepPlayer } from './player.js';
import { applyEdit, buildLight } from './light.js';
import { lookVector, placeCell, raycast, unbreakable } from './editing.js';
import { createChunks } from './chunks.js';
import { createHazard } from './hazard.js';
import { MIRA_INTRO, miraAmbient, miraEvent, resetComms } from './comms.js';
import { tallyRun } from './score.js';

export const MODE = {
  TITLE: 'title',
  LOADING: 'loading',
  PLAY: 'play',
  PAUSED: 'paused',
  STILL: 'still',
  WON: 'won',
  LOST: 'lost',
};

const GRAVITY = 24;
const BEST_KEY = 'deepdelve.best';

function readBest() {
  try {
    const value = Number(window.localStorage.getItem(BEST_KEY));
    return Number.isFinite(value) && value > 0 ? Math.min(300, value) : 0;
  } catch {
    return 0;
  }
}

export function createGame({ seed = 7, THREE, renderer, hud, audio }) {
  const world = generateWorld(seed);
  // A pristine copy, so "delve again" restores the whole mountain.
  const baseline = world.blocks.slice();
  const chunks = createChunks(world, renderer.material, THREE);
  renderer.scene.add(chunks.group);
  chunks.queueAll({ x: SPAWN.x, y: SPAWN.y, z: SPAWN.z });

  const player = createPlayer(SPAWN.x, SPAWN.y, SPAWN.z, 0);
  const falling = [];
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  const boxMaterials = new Map();
  const events = {};

  const hazard = createHazard({
    world,
    applyEdit,
    markCells: (cells) => chunks.markCells(cells),
  });

  let mode = MODE.TITLE;
  let elapsed = 0;
  let maxDepth = 0;
  let bestDepth = readBest();
  let lastBand = stratumAt(0).name;
  let heartDistance = Infinity;
  let hurtTimer = 0;
  let hitShake = 0;
  let commsClock = 0;
  let inputSlot = 0;
  let lastResult = null;
  let caveIns = 0;

  hud.setBest(bestDepth);
  hud.setDepth(0);
  hud.setHearts(player.hearts);
  hud.setGems(player.gems);
  hud.setTorches(player.torches);
  hud.setSlot(0);
  hud.setHazard(hazard.state());
  hud.setComms(MIRA_INTRO);

  function materialFor(id) {
    if (!boxMaterials.has(id)) {
      boxMaterials.set(id, new THREE.MeshBasicMaterial({ color: BLOCKS[id].color }));
    }
    return boxMaterials.get(id);
  }

  function saveBest() {
    try {
      window.localStorage.setItem(BEST_KEY, String(Math.round(bestDepth)));
    } catch {
      /* private mode: the best depth just will not survive the tab */
    }
  }

  function reset() {
    for (const fall of falling) renderer.effects.remove(fall.mesh);
    falling.length = 0;

    world.blocks.set(baseline);
    world.sky.fill(0);
    world.light.fill(0);
    buildLight(world);

    Object.assign(player, createPlayer(SPAWN.x, SPAWN.y, SPAWN.z, 0));
    hazard.reset();
    chunks.queueAll({ x: SPAWN.x, y: SPAWN.y, z: SPAWN.z });

    elapsed = 0;
    maxDepth = 0;
    lastBand = stratumAt(0).name;
    hurtTimer = 0;
    hitShake = 0;
    commsClock = 0;
    caveIns = 0;
    inputSlot = 0;
    lastResult = null;
    resetComms();

    mode = MODE.LOADING;
    renderer.setTarget(null);
    hud.showTitle(false);
    hud.showHud(false);
    hud.showPause(false);
    hud.hideEnd();
    hud.showLoading();
    hud.setLoading(0.02);
    hud.setDepth(0);
    hud.setHearts(player.hearts);
    hud.setGems(player.gems);
    hud.setTorches(player.torches);
    hud.setSlot(0);
    hud.setHazard(hazard.state());
    hud.setComms(MIRA_INTRO);
    hud.setTint(0);
  }

  // --- damage and the end of a run -----------------------------------------

  function endRun(won) {
    if (mode !== MODE.PLAY) return;
    // The Heart is the 300 m mark, even though its cell sits a few metres high.
    maxDepth = won ? 300 : Math.min(300, Math.round(maxDepth));
    bestDepth = Math.max(bestDepth, maxDepth);
    saveBest();
    hud.setBest(bestDepth);
    hud.setDepth(maxDepth);

    lastResult = tallyRun({
      gems: player.gems,
      depth: maxDepth,
      elapsed,
      torches: player.torches,
      hearts: player.hearts,
    });

    mode = won ? MODE.WON : MODE.LOST;
    hud.showEnd(won, lastResult);
    if (won) {
      audio.win();
      hud.callout('THE HEART IS YOURS', 'gold', 3200);
    } else {
      audio.lose();
      hud.callout('OUT OF HEARTS', 'danger', 3200);
    }
  }

  function hurt(reason) {
    if (mode !== MODE.PLAY || hurtTimer > 0) return false;
    hurtTimer = HURT_COOLDOWN;
    player.hearts = Math.max(0, player.hearts - 1);
    player.damageFlash = 1;
    hitShake = 0.9;
    audio.hurt();
    hud.setHearts(player.hearts);
    hud.callout(reason, 'danger', 1600);
    hud.setTint(1);
    if (player.hearts <= 0) {
      endRun(false);
      return true;
    }
    if (player.hearts === 1) hud.setComms(miraEvent('low'));
    return true;
  }

  // --- falling blocks -------------------------------------------------------

  function addFalling(x, y, z, id) {
    const mesh = new THREE.Mesh(boxGeometry, materialFor(id));
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    renderer.effects.add(mesh);
    const fall = { x, z, y, id, vy: 0, mesh };
    falling.push(fall);
    return fall;
  }

  function dropBlock(x, y, z) {
    const id = world.get(x, y, z);
    if (!BLOCKS[id].loose || y <= 3) return;
    applyEdit(world, x, y, z, B.AIR);
    chunks.markCells([world.index(x, y, z)]);
    addFalling(x, y, z, id);
  }

  function wakeLoose(x, y, z, radius = 1) {
    let woke = 0;
    for (let dy = 1; dy <= 4; dy += 1) {
      for (let dz = -radius; dz <= radius; dz += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          if (BLOCKS[world.get(x + dx, y + dy, z + dz)].loose) {
            dropBlock(x + dx, y + dy, z + dz);
            woke += 1;
          }
        }
      }
      if (woke > 0) break;
    }
    if (woke > 0) {
      audio.collapse();
      hud.message('The ceiling lets go!', 1600);
    }
  }

  /** Rain loose rock over the fall zone around the player. Returns how many. */
  function spawnCaveIn() {
    const count = HAZARD.rocksMin + Math.floor(Math.random() * (HAZARD.rocksMax - HAZARD.rocksMin + 1));
    const id = player.depth >= 180 ? B.CRAG : B.GRAVEL;
    const feet = Math.floor(player.y);
    let spawned = 0;

    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      // The first rocks drop on the delver's own cell, so standing still under a
      // warning is punished; the rest scatter over the fall zone.
      const radius = i < 2 ? Math.random() * 0.4 : 0.8 + Math.random() * 2.9;
      const x = Math.floor(player.x + Math.cos(angle) * radius);
      const z = Math.floor(player.z + Math.sin(angle) * radius);
      let y = -1;
      for (let yy = feet + 7; yy >= feet + 2; yy -= 1) {
        if (world.get(x, yy, z) === B.AIR) {
          y = yy;
          break;
        }
      }
      if (y < 0) continue;
      addFalling(x, y, z, id).vy = -2;
      spawned += 1;
    }

    if (spawned > 0) {
      caveIns += 1;
      audio.collapse();
      hitShake = Math.max(hitShake, 0.75);
    }
    return spawned;
  }

  function updateFalling(dt) {
    const half = PLAYER.half;
    for (let i = falling.length - 1; i >= 0; i -= 1) {
      const fall = falling[i];
      fall.vy -= GRAVITY * dt;
      if (fall.vy < -30) fall.vy = -30;
      let remaining = -fall.vy * dt;
      let landed = false;
      while (remaining > 0 && !landed) {
        const step = Math.min(0.35, remaining);
        remaining -= step;
        fall.y -= step;
        const cell = Math.floor(fall.y);
        if (world.solid(fall.x, cell, fall.z)) {
          fall.y = cell + 1;
          landed = true;
        }
        if (fall.y < 3) {
          landed = true;
          fall.y = 3;
        }
      }
      fall.mesh.position.set(fall.x + 0.5, fall.y + 0.5, fall.z + 0.5);

      const overlap =
        fall.x + 1 > player.x - half &&
        fall.x < player.x + half &&
        fall.z + 1 > player.z - half &&
        fall.z < player.z + half &&
        fall.y < player.y + PLAYER.height &&
        fall.y + 1 > player.y;

      if (overlap && hurt('HIT BY FALLING ROCK')) {
        // the rock shatters on the delver instead of burying them
      }

      if (landed) {
        if (Math.random() < 0.6) audio.impact();
        const cell = Math.floor(fall.y);
        if (!overlap) {
          const target = world.get(fall.x, cell, fall.z);
          if (target === B.AIR || target === B.LAVA || target === B.TORCH) {
            applyEdit(world, fall.x, cell, fall.z, fall.id);
            chunks.markCells([world.index(fall.x, cell, fall.z)]);
          }
        }
        renderer.effects.remove(fall.mesh);
        falling.splice(i, 1);
      }
    }
  }

  // --- digging and building -------------------------------------------------

  function aim() {
    const eye = { x: player.x, y: player.y + eyeHeight(player), z: player.z };
    const dir = lookVector(player.yaw, player.pitch);
    return raycast(world, eye, dir, REACH);
  }

  function dig() {
    const hit = aim();
    if (!hit) return;
    if (hit.id === B.HEART) {
      claim();
      return;
    }
    if (unbreakable(hit.id)) {
      hud.message('Bedrock. The floor of the world.', 1600);
      return;
    }
    const gem = BLOCKS[hit.id].gem;
    applyEdit(world, hit.x, hit.y, hit.z, B.AIR);
    chunks.markCells([world.index(hit.x, hit.y, hit.z)]);
    audio.dig(hit.id === B.DIRT || hit.id === B.CLAY);
    if (hit.id === B.TORCH) {
      player.torches = Math.min(TORCHES, player.torches + 1);
      hud.setTorches(player.torches);
    }
    if (gem) {
      player.gems[gem] += 1;
      hud.setGems(player.gems);
      audio.gem(gem);
      const label = GEMS.find((entry) => entry.key === gem)?.label ?? gem;
      hud.callout(`+1 ${label.toUpperCase()}`, 'gold', 1700);
      if (Math.random() < 0.22) hud.setComms(miraEvent('gem'));
    }
    wakeLoose(hit.x, hit.y, hit.z, hit.id === B.CRAG ? 1 : 0);
    if (Math.random() < 0.06) wakeLoose(hit.x, hit.y, hit.z, 1);
  }

  function build() {
    const hit = aim();
    if (!hit) return;
    const id = HOTBAR[inputSlot];
    if (id === B.TORCH && player.torches <= 0) {
      hud.callout('NO TORCHES LEFT', 'danger', 1500);
      return;
    }
    const cell = placeCell(world, player, hit, id);
    if (!cell) return;
    applyEdit(world, cell.x, cell.y, cell.z, id);
    chunks.markCells([world.index(cell.x, cell.y, cell.z)]);
    if (id === B.TORCH) audio.torch();
    else audio.place();
    if (id === B.TORCH) {
      player.torches -= 1;
      hud.setTorches(player.torches);
      hud.message('Torch set', 1200);
    }
  }

  // --- frame ----------------------------------------------------------------

  function titleCamera(time) {
    // Low over the south meadow, looking into the dusk with the camp and the
    // glowing shaft in the middle of the frame.
    const angle = Math.PI * 0.5 + Math.sin(time * 0.09) * 0.28;
    const radius = 16.5;
    return {
      x: CAMP_X + 0.5 + Math.cos(angle) * radius,
      y: STAND_Y + 8.2 + Math.sin(time * 0.13) * 0.5,
      z: CAMP_Z + 0.5 + Math.sin(angle) * radius,
    };
  }

  function eyePosition(shake) {
    const amount = shake * 0.085;
    return {
      x: player.x + Math.sin(elapsed * 47.3) * amount,
      y: player.y + eyeHeight(player) + Math.sin(elapsed * 63.1) * amount * 0.8,
      z: player.z + Math.cos(elapsed * 41.7) * amount,
    };
  }

  function update(dt, input) {
    elapsed += dt;

    if (mode === MODE.TITLE) {
      const eye = titleCamera(elapsed);
      const dx = CAMP_X + 0.5 - eye.x;
      const dz = CAMP_Z + 0.5 - eye.z;
      const dist = Math.hypot(dx, dz);
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(STAND_Y + 1 - eye.y, dist);
      renderer.setView(eye, yaw, pitch);
      renderer.setDepth(0);
      renderer.setTarget(null);
      renderer.updateHeart(dt);
      return;
    }

    if (mode === MODE.LOADING) {
      chunks.update(11);
      const progress = chunks.total === 0 ? 1 : 1 - chunks.pending / chunks.total;
      hud.setLoading(Math.max(0.02, Math.min(1, progress)));
      renderer.setView({ x: SPAWN.x, y: STAND_Y + 5, z: SPAWN.z + 3 }, 0, -0.08);
      renderer.setDepth(0);
      renderer.setTarget(null);
      renderer.updateHeart(dt);
      if (chunks.pending === 0) {
        hud.setLoading(1);
        hud.hideLoading();
        hud.showHud(true);
        mode = MODE.PLAY;
        hud.message('The shaft breathes warm air. Down you go.', 3200);
        hud.setComms(miraAmbient(0));
      }
      return;
    }

    if (mode === MODE.PAUSED || mode === MODE.STILL) {
      renderer.setView(eyePosition(0), player.yaw, player.pitch);
      renderer.setDepth(player.depth, 1 + Math.sin(elapsed * 9) * 0.04);
      renderer.updateHeart(dt);
      return;
    }

    if (mode !== MODE.PLAY) {
      renderer.setView(eyePosition(0), player.yaw, player.pitch);
      renderer.setDepth(player.depth);
      renderer.updateHeart(dt);
      return;
    }

    inputSlot = input.state.slot;
    player.yaw = input.state.yaw;
    player.pitch = input.state.pitch;
    hurtTimer = Math.max(0, hurtTimer - dt);
    hitShake = Math.max(0, hitShake - dt * 1.7);

    events.landed = 0;
    events.lava = false;
    stepPlayer(player, world, input.move(), dt, events);
    if (events.lava) hurt('LAVA!');
    if (events.landed > 6) audio.fall();
    if (mode !== MODE.PLAY) return;

    updateFalling(dt);
    if (mode !== MODE.PLAY) return;

    const clicks = input.takeClicks();
    if (clicks.dig) dig();
    if (clicks.place) build();

    const beat = hazard.update(dt, player.depth);
    if (beat.rumble) audio.rumble();
    if (beat.warn) {
      hud.callout('CAVE-IN INCOMING!', 'danger', 2600);
      hud.setComms(miraEvent('caveIn'));
      audio.warn();
    }
    if (beat.lavaWarn) {
      hud.callout('LAVA RISING', 'danger', 2600);
      hud.setComms(miraEvent('lava'));
      audio.lavaWarn();
    }
    if (beat.lavaRose) audio.rumble();
    if (beat.strike) spawnCaveIn();

    const hit = aim();
    renderer.setTarget(hit);

    const shake = Math.max(hitShake, hazard.shake);
    renderer.setView(eyePosition(shake), player.yaw, player.pitch);
    renderer.setDepth(player.depth, 1 + Math.sin(elapsed * 9) * 0.04);
    renderer.updateHeart(dt);

    maxDepth = Math.max(maxDepth, player.depth);
    if (maxDepth > bestDepth) {
      bestDepth = maxDepth;
      hud.setBest(bestDepth);
    }
    hud.setDepth(player.depth);
    hud.setHearts(player.hearts);
    hud.setTorches(player.torches);
    hud.setSlot(inputSlot);
    hud.setHazard(hazard.state());

    const band = stratumAt(player.depth);
    if (band.name !== lastBand) {
      lastBand = band.name;
      audio.setAmbient(player.depth);
      audio.setMusicDepth(player.depth);
      hud.callout(`NEW STRATUM — ${band.name.toUpperCase()}`, 'mint', 2800);
      hud.setComms(miraAmbient(player.depth));
      commsClock = 0;
    }

    commsClock += dt;
    if (commsClock > 13) {
      commsClock = 0;
      if (player.depth > 240) hud.setComms(miraEvent('last'));
      else hud.setComms(miraAmbient(player.depth));
    }

    const heartCenter = HEART_GEM;
    const eye = eyePosition(0);
    heartDistance = Math.hypot(eye.x - heartCenter.x, eye.y - heartCenter.y, eye.z - heartCenter.z);
    if (heartDistance < 4.2 && input.takeClaim()) claim();
    else if (heartDistance < 4.2 && Math.random() < 0.01) {
      hud.message('Press E to claim the Heart', 1500);
    }

    hud.setTint(player.damageFlash + (player.inLava ? 0.35 : 0));
  }

  function claim() {
    if (mode !== MODE.PLAY) return;
    player.claimed = true;
    hud.setComms(miraEvent('heart'));
    endRun(true);
  }

  /** Back to the title view (used by the staged start screenshot). */
  function startTitle() {
    mode = MODE.TITLE;
  }

  /** Hold the camera on the player's view without simulating anything. */
  function stageStill() {
    mode = MODE.STILL;
  }

  function start() {
    if (mode === MODE.PLAY) return;
    reset();
  }

  function pause() {
    if (mode === MODE.PLAY) {
      mode = MODE.PAUSED;
      hud.showPause(true);
    }
  }

  function resume() {
    if (mode === MODE.PAUSED) {
      mode = MODE.PLAY;
      hud.showPause(false);
    }
  }

  function loadStep(budget = 10) {
    chunks.update(budget);
    return chunks.pending === 0;
  }

  return {
    world,
    player,
    renderer,
    hud,
    chunks,
    hazard,
    get mode() {
      return mode;
    },
    get elapsed() {
      return elapsed;
    },
    get heartDistance() {
      return heartDistance;
    },
    get bestDepth() {
      return bestDepth;
    },
    get maxDepth() {
      return maxDepth;
    },
    get caveIns() {
      return caveIns;
    },
    get result() {
      return lastResult;
    },
    loadStep,
    update,
    start,
    startTitle,
    stageStill,
    pause,
    resume,
    reset,
    aim,
    claim,
    dig,
    build,
    hurt,
    spawnCaveIn,
  };
}
