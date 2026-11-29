// The game itself: modes, the simulation step, digging and building, the
// falling blocks that make a cave-in, the danger at the bottom, and the claim.

import { B, BLOCKS, HOTBAR, PLAYER, REACH, STAND_Y, stratumAt } from './config.js';
import { CAMP_X, CAMP_Z, HEART, SPAWN, generateWorld } from './worldgen.js';
import { createPlayer, eyeHeight, respawnPlayer, stepPlayer } from './player.js';
import { applyEdit } from './light.js';
import { lookVector, placeCell, raycast, unbreakable } from './editing.js';
import { createChunks } from './chunks.js';

export const MODE = { TITLE: 'title', PLAY: 'play', PAUSED: 'paused', STILL: 'still', WON: 'won', LOST: 'lost' };

const GRAVITY = 24;

export function createGame({ seed = 7, THREE, renderer, hud, audio }) {
  const world = generateWorld(seed);
  const chunks = createChunks(world, renderer.material, THREE);
  renderer.scene.add(chunks.group);
  chunks.queueAll({ x: SPAWN.x, y: SPAWN.y, z: SPAWN.z });

  const player = createPlayer(SPAWN.x, SPAWN.y, SPAWN.z, 0);
  const falling = [];
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  const boxMaterials = new Map();
  const events = {};

  let mode = MODE.TITLE;
  let elapsed = 0;
  let lastBand = stratumAt(0).name;
  let heartDistance = Infinity;

  function materialFor(id) {
    if (!boxMaterials.has(id)) {
      boxMaterials.set(id, new THREE.MeshBasicMaterial({ color: BLOCKS[id].color }));
    }
    return boxMaterials.get(id);
  }

  function reset() {
    for (const fall of falling) renderer.effects.remove(fall.mesh);
    falling.length = 0;
    Object.assign(player, createPlayer(SPAWN.x, SPAWN.y, SPAWN.z, 0));
    player.depth = 0;
    elapsed = 0;
    lastBand = stratumAt(0).name;
    mode = MODE.PLAY;
    hud.setGems(player.gems);
    hud.setHealth(player.health);
    hud.setSlot(0);
    hud.setDepth(0);
    hud.showHud(true);
    hud.showTitle(false);
    hud.hideEnd();
    hud.message('The shaft breathes warm air. Down you go.', 3200);
  }

  // --- falling blocks -------------------------------------------------------

  function dropBlock(x, y, z) {
    const id = world.get(x, y, z);
    if (!BLOCKS[id].loose || y <= 3) return;
    applyEdit(world, x, y, z, B.AIR);
    chunks.markCells([world.index(x, y, z)]);
    const mesh = new THREE.Mesh(boxGeometry, materialFor(id));
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    renderer.effects.add(mesh);
    falling.push({ x, z, y, id, vy: 0, mesh });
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

  function updateFalling(dt) {
    for (let i = falling.length - 1; i >= 0; i -= 1) {
      const fall = falling[i];
      fall.vy -= GRAVITY * dt;
      if (fall.vy < -30) fall.vy = -30;
      let remaining = -fall.vy * dt;
      let landed = false;
      while (remaining > 0 && !landed) {
        const step = Math.min(0.4, remaining);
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

      // A block landing on the player hurts.
      const half = PLAYER.half;
      const dx = Math.abs(fall.x + 0.5 - player.x) < half + 0.5;
      const dz = Math.abs(fall.z + 0.5 - player.z) < half + 0.5;
      const dy = fall.y < player.y + PLAYER.height && fall.y + 1 > player.y;

      if (landed) {
        const cell = Math.floor(fall.y);
        const target = world.get(fall.x, cell, fall.z);
        if (target === B.AIR || target === B.LAVA || target === B.TORCH) {
          applyEdit(world, fall.x, cell, fall.z, fall.id);
          chunks.markCells([world.index(fall.x, cell, fall.z)]);
        }
        renderer.effects.remove(fall.mesh);
        falling.splice(i, 1);
        if (dx && dz && dy) {
          player.health -= 22;
          player.damageFlash = 1;
          audio.hurt();
          hud.message('Crushed by falling rock', 1500);
        }
      } else if (dx && dz && dy) {
        player.health -= 14 * dt;
        player.damageFlash = 0.6;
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
    if (unbreakable(hit.id)) {
      if (hit.id === B.HEART) hud.message('It answers your hand, but it will not break. Claim it with E.', 2600);
      else hud.message('Bedrock. The floor of the world.', 1600);
      return;
    }
    const gem = BLOCKS[hit.id].gem;
    applyEdit(world, hit.x, hit.y, hit.z, B.AIR);
    chunks.markCells([world.index(hit.x, hit.y, hit.z)]);
    audio.dig(hit.id === B.DIRT || hit.id === B.CLAY);
    if (gem) {
      player.gems[gem] += 1;
      hud.setGems(player.gems);
      audio.gem(gem);
      hud.message(`${BLOCKS[hit.id].name} cut free`, 1600);
    }
    wakeLoose(hit.x, hit.y, hit.z, hit.id === B.CRAG ? 1 : 0);
    if (Math.random() < 0.06) wakeLoose(hit.x, hit.y, hit.z, 1);
  }

  function build() {
    const hit = aim();
    if (!hit) return;
    const id = HOTBAR[inputSlot];
    const cell = placeCell(world, player, hit, id);
    if (!cell) return;
    applyEdit(world, cell.x, cell.y, cell.z, id);
    chunks.markCells([world.index(cell.x, cell.y, cell.z)]);
    audio.place();
    if (id === B.TORCH) hud.message('Torch set', 1200);
  }

  // --- frame ----------------------------------------------------------------

  let inputSlot = 0;

  function titleCamera(time) {
    const angle = Math.PI * 0.5 + Math.sin(time * 0.09) * 0.42;
    const radius = 20;
    return {
      x: CAMP_X + 0.5 + Math.cos(angle) * radius,
      y: STAND_Y + 13 + Math.sin(time * 0.13) * 0.6,
      z: CAMP_Z + 0.5 + Math.sin(angle) * radius,
    };
  }

  function update(dt, input) {
    elapsed += dt;
    if (mode === MODE.TITLE) {
      const eye = titleCamera(elapsed);
      // aim at the camp, a little below the horizon so the shaft mouth shows
      const dx = CAMP_X + 0.5 - eye.x;
      const dz = CAMP_Z + 0.5 - eye.z;
      const dist = Math.hypot(dx, dz);
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(STAND_Y - 1 - eye.y, dist);
      renderer.setView(eye, yaw, pitch);
      renderer.setDepth(0);
      renderer.setTarget(null);
      renderer.updateHeart(dt);
      return;
    }

    if (mode === MODE.PAUSED || mode === MODE.STILL) {
      renderer.setView({ x: player.x, y: player.y + eyeHeight(player), z: player.z }, player.yaw, player.pitch);
      renderer.setDepth(player.depth, 1 + Math.sin(elapsed * 9) * 0.04);
      renderer.updateHeart(dt);
      return;
    }

    if (mode !== MODE.PLAY) {
      renderer.setView({ x: player.x, y: player.y + eyeHeight(player), z: player.z }, player.yaw, player.pitch);
      renderer.setDepth(player.depth);
      renderer.updateHeart(dt);
      return;
    }

    inputSlot = input.state.slot;
    player.yaw = input.state.yaw;
    player.pitch = input.state.pitch;

    events.hurt = 0;
    events.died = false;
    events.landed = 0;
    stepPlayer(player, world, input.move(), dt, events);
    if (events.landed > 6) {
      audio.fall();
      if (events.hurt) hud.message(`You hit the rock hard (−${Math.round(events.hurt)})`, 1800);
    }
    if (events.died) {
      mode = MODE.LOST;
      audio.lose();
      hud.showEnd(false, [
        `You stopped at ${Math.round(player.depth)} m.`,
        `Gems cut: ${Object.values(player.gems).reduce((a, b) => a + b, 0)}`,
        'The mountain keeps what it holds.',
      ]);
      return;
    }

    updateFalling(dt);

    const clicks = input.takeClicks();
    if (clicks.dig) dig();
    if (clicks.place) build();

    const hit = aim();
    renderer.setTarget(hit);

    const eye = { x: player.x, y: player.y + eyeHeight(player), z: player.z };
    renderer.setView(eye, player.yaw, player.pitch);
    renderer.setDepth(player.depth, 1 + Math.sin(elapsed * 9) * 0.04);
    renderer.updateHeart(dt);

    hud.setDepth(player.depth);
    hud.setHealth(player.health);
    hud.setSlot(inputSlot);

    const band = stratumAt(player.depth).name;
    if (band !== lastBand) {
      lastBand = band;
      hud.message(band, 2600);
    }

    const heartCenter = { x: HEART.x + 0.5, y: HEART.y + 0.4, z: HEART.z + 0.5 };
    heartDistance = Math.hypot(eye.x - heartCenter.x, eye.y - heartCenter.y, eye.z - heartCenter.z);
    if (heartDistance < 4.2) {
      if (input.takeClaim()) claim();
      else if (Math.random() < 0.01) hud.message('Press E to claim the Heart', 1500);
    }

    hud.setTint(player.damageFlash + (player.inLava ? 0.35 : 0));
  }

  function claim() {
    if (mode !== MODE.PLAY) return;
    mode = MODE.WON;
    player.claimed = true;
    hud.showEnd(true, [
      `Depth reached: ${Math.round(player.depth)} m.`,
      `Gems cut: ${Object.values(player.gems).reduce((a, b) => a + b, 0)}`,
      'The Heart of the Mountain is yours.',
    ]);
    audio.claim();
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
    if (mode === MODE.TITLE) reset();
    else if (mode === MODE.WON || mode === MODE.LOST) reset();
    else if (mode === MODE.PAUSED) {
      mode = MODE.PLAY;
      hud.showPause(false);
    }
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
    get mode() {
      return mode;
    },
    get elapsed() {
      return elapsed;
    },
    get heartDistance() {
      return heartDistance;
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
  };
}
