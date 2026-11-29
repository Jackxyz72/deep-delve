// Digging and building: a voxel ray from the eye, and the rules for what a
// swing may break and where a placed block may go.

import { B, BLOCKS, PLAYER, REACH, SIZE_X, SIZE_Y, SIZE_Z } from './config.js';

/** Direction the camera looks, from yaw and pitch. */
export function lookVector(yaw, pitch) {
  const cp = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cp,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cp,
  };
}

/**
 * Amanatides-Woo walk through the grid. Returns the first solid block within
 * reach and the face it was entered through, or null.
 */
export function raycast(world, origin, dir, maxDist = REACH) {
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
  const stepY = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
  const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;

  const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / dir.x);
  const tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / dir.y);
  const tDeltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dir.z);

  let tMaxX = stepX === 0 ? Infinity : ((stepX > 0 ? x + 1 : x) - origin.x) / dir.x;
  let tMaxY = stepY === 0 ? Infinity : ((stepY > 0 ? y + 1 : y) - origin.y) / dir.y;
  let tMaxZ = stepZ === 0 ? Infinity : ((stepZ > 0 ? z + 1 : z) - origin.z) / dir.z;

  let normal = { x: 0, y: 0, z: 0 };
  let distance = 0;
  let guard = 0;
  while (distance <= maxDist && guard < 128) {
    guard += 1;
    const id = world.get(x, y, z);
    if (id !== B.AIR && BLOCKS[id].solid) {
      return { x, y, z, id, nx: normal.x, ny: normal.y, nz: normal.z, distance };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX;
      distance = tMaxX;
      tMaxX += tDeltaX;
      normal = { x: -stepX, y: 0, z: 0 };
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      distance = tMaxY;
      tMaxY += tDeltaY;
      normal = { x: 0, y: -stepY, z: 0 };
    } else {
      z += stepZ;
      distance = tMaxZ;
      tMaxZ += tDeltaZ;
      normal = { x: 0, y: 0, z: -stepZ };
    }
    if (y < 0 || y >= SIZE_Y) return null;
  }
  return null;
}

/** Blocks that never come out of the wall. */
export function unbreakable(id) {
  return id === B.BEDROCK || id === B.HEART;
}

/** Where a placed block would land, and whether that is allowed. */
export function placeCell(world, player, hit, id) {
  if (!hit) return null;
  const x = hit.x + hit.nx;
  const y = hit.y + hit.ny;
  const z = hit.z + hit.nz;
  if (x < 0 || x >= SIZE_X || y < 0 || y >= SIZE_Y || z < 0 || z >= SIZE_Z) return null;
  const current = world.get(x, y, z);
  if (current !== B.AIR && current !== B.LAVA && current !== B.ASH) return null;

  // never inside the player's own body
  const half = PLAYER.half;
  const overlapX = x + 1 > player.x - half && x < player.x + half;
  const overlapZ = z + 1 > player.z - half && z < player.z + half;
  const overlapY = y + 1 > player.y && y < player.y + PLAYER.height;
  if (overlapX && overlapY && overlapZ) return null;

  // torches want something to sit on or against
  if (id === B.TORCH) {
    const below = world.get(x, y - 1, z);
    const side =
      world.get(x + 1, y, z) !== B.AIR ||
      world.get(x - 1, y, z) !== B.AIR ||
      world.get(x, y, z + 1) !== B.AIR ||
      world.get(x, y, z - 1) !== B.AIR;
    if (!BLOCKS[below].solid && !side) return null;
  }
  return { x, y, z };
}

/** Whether a falling block may land in this cell. */
export function canFallInto(world, x, y, z) {
  const id = world.get(x, y, z);
  return id === B.AIR || id === B.LAVA || id === B.ASH || id === B.TORCH;
}
