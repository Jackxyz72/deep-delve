// The player: a small box that walks on blocks, climbs a single step without
// jumping, falls, burns in lava and hits the floor hard. Everything here works
// on the block grid, so it needs nothing from the renderer.

import { B, PLAYER, STAND_Y } from './config.js';

export function createPlayer(x = 20.5, y = STAND_Y, z = 30.6, yaw = 0) {
  return {
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    pitch: -0.06,
    onGround: false,
    health: PLAYER.maxHealth,
    gems: { amber: 0, sapphire: 0, emerald: 0, opal: 0 },
    depth: 0,
    inLava: false,
    fallFrom: y,
    bob: 0,
    hurt: 0,
    damageFlash: 0,
    checkpoint: { x, y, z, yaw },
    claimed: false,
  };
}

const EPS = 1e-4;

function blocked(world, x, y, z) {
  const half = PLAYER.half;
  const x0 = Math.floor(x - half);
  const x1 = Math.floor(x + half - EPS);
  const y0 = Math.floor(y);
  const y1 = Math.floor(y + PLAYER.height - EPS);
  const z0 = Math.floor(z - half);
  const z1 = Math.floor(z + half - EPS);
  for (let by = y0; by <= y1; by += 1) {
    for (let bz = z0; bz <= z1; bz += 1) {
      for (let bx = x0; bx <= x1; bx += 1) {
        if (world.solid(bx, by, bz)) return true;
      }
    }
  }
  return false;
}

function moveAxis(player, world, axis, amount) {
  if (amount === 0) return false;
  const steps = Math.ceil(Math.abs(amount) / 0.2);
  const step = amount / steps;
  for (let i = 0; i < steps; i += 1) {
    const nx = player.x + (axis === 'x' ? step : 0);
    const ny = player.y + (axis === 'y' ? step : 0);
    const nz = player.z + (axis === 'z' ? step : 0);
    if (!blocked(world, nx, ny, nz)) {
      player.x = nx;
      player.y = ny;
      player.z = nz;
      continue;
    }
    if (axis !== 'y' && player.onGround) {
      // a single step up, so stairs and rubble are walkable
      const up = PLAYER.stepUp;
      if (!blocked(world, nx, ny + up, nz) && !blocked(world, player.x, player.y + up, player.z)) {
        player.y += up;
        player.x = nx;
        player.z = nz;
        continue;
      }
    }
    return true;
  }
  return false;
}

/** What the body is standing in, for lava and gem contact. */
function blockAt(world, x, y, z) {
  return world.get(Math.floor(x), Math.floor(y), Math.floor(z));
}

/**
 * Advance the body one step. `move` is { forward, strafe, jump, sprint } and
 * `events` collects what happened (hurt, landed, died, lava) for the game.
 */
export function stepPlayer(player, world, move, dt, events) {
  const head = player.y + PLAYER.eye;
  const feetBlock = blockAt(world, player.x, player.y + 0.1, player.z);
  const bodyBlock = blockAt(world, player.x, player.y + 1.0, player.z);
  const headBlock = blockAt(world, player.x, head, player.z);
  const lava = feetBlock === B.LAVA || bodyBlock === B.LAVA || headBlock === B.LAVA;
  player.inLava = lava;

  const speed = move.sprint ? PLAYER.sprint : PLAYER.walk;
  const sin = Math.sin(player.yaw);
  const cos = Math.cos(player.yaw);
  // forward is -z when the yaw is 0
  let wishX = -sin * move.forward + cos * move.strafe;
  let wishZ = -cos * move.forward - sin * move.strafe;
  const len = Math.hypot(wishX, wishZ);
  if (len > 1) {
    wishX /= len;
    wishZ /= len;
  }
  const targetX = wishX * speed;
  const targetZ = wishZ * speed;
  const accel = player.onGround ? 16 : 5;
  player.vx += (targetX - player.vx) * Math.min(1, accel * dt);
  player.vz += (targetZ - player.vz) * Math.min(1, accel * dt);

  if (move.jump && player.onGround && !lava) {
    player.vy = PLAYER.jump;
    player.onGround = false;
    events.jumped = true;
  }

  player.vy -= PLAYER.gravity * dt * (lava ? 0.25 : 1);
  if (player.vy < -46) player.vy = -46;

  const wasAir = !player.onGround;
  if (wasAir) player.fallFrom = Math.max(player.fallFrom, player.y);

  if (moveAxis(player, world, 'x', player.vx * dt)) player.vx = 0;
  if (moveAxis(player, world, 'z', player.vz * dt)) player.vz = 0;
  const hitY = moveAxis(player, world, 'y', player.vy * dt);

  if (hitY) {
    if (player.vy < 0) {
      if (wasAir) {
        const drop = player.fallFrom - player.y;
        if (drop > 4.5) {
          const damage = Math.round((drop - 4.5) * 9);
          player.health -= damage;
          player.damageFlash = 1;
          events.hurt = Math.max(events.hurt || 0, damage);
          events.landed = drop;
        }
      }
      player.onGround = true;
    }
    player.vy = 0;
  } else {
    player.onGround = false;
  }
  if (player.onGround) player.fallFrom = player.y;

  if (lava) {
    player.health -= 26 * dt;
    player.damageFlash = 1;
    events.burning = true;
  }

  if (player.health <= 0) {
    player.health = 0;
    events.died = true;
  }

  player.damageFlash = Math.max(0, player.damageFlash - dt * 1.8);
  player.depth = Math.max(0, STAND_Y - player.y);
  if (player.onGround && !lava && player.health > 30) {
    player.checkpoint = { x: player.x, y: player.y, z: player.z, yaw: player.yaw };
  }

  const speedNow = Math.hypot(player.vx, player.vz);
  if (player.onGround && speedNow > 0.4) player.bob += dt * speedNow * 2.1;
}

/** Put the body back at its last safe footing, hurt but alive. */
export function respawnPlayer(player) {
  const point = player.checkpoint;
  player.x = point.x;
  player.y = point.y + 0.05;
  player.z = point.z;
  player.yaw = point.yaw;
  player.vx = 0;
  player.vy = 0;
  player.vz = 0;
  player.health = Math.max(35, player.health);
  player.fallFrom = player.y;
  player.inLava = false;
}

/** Eye height above the feet, with a little walk bob. */
export function eyeHeight(player) {
  return PLAYER.eye + Math.sin(player.bob) * 0.035;
}
