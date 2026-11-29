// Light: two fields of levels 0..15, one for daylight falling from the sky and
// one for torches, lanterns, ore veins and lava. Daylight floods down a column
// at full strength, then spreads sideways one level per block; block light
// spreads the same way from every source. Edits unlight and relight locally, so
// breaking a block into a dark tunnel lights the tunnel and walling it off
// takes the light away again.

import { BLOCKS, MAX_LIGHT, SIZE_X, SIZE_Y, SIZE_Z } from './config.js';

const STRIDE_X = 1;
const STRIDE_Z = SIZE_X;
const STRIDE_Y = SIZE_X * SIZE_Z;

const OFFSETS = [STRIDE_X, -STRIDE_X, STRIDE_Z, -STRIDE_Z, STRIDE_Y, -STRIDE_Y];

function coordsOf(world, i) {
  const x = i % SIZE_X;
  const y = Math.floor(i / STRIDE_Y);
  const z = Math.floor(i / STRIDE_Z) % SIZE_Z;
  return { x, y, z };
}

/** Spread held light through every transparent neighbour, weakening by one. */
export function flush(world, field, queue, changed) {
  for (let head = 0; head < queue.length; head += 1) {
    const i = queue[head];
    const level = field[i];
    if (level <= 1) continue;
    const { x, y, z } = coordsOf(world, i);
    for (let k = 0; k < OFFSETS.length; k += 1) {
      const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0);
      const ny = y + (k === 4 ? 1 : k === 5 ? -1 : 0);
      const nz = z + (k === 2 ? 1 : k === 3 ? -1 : 0);
      if (nx < 0 || nx >= SIZE_X || nz < 0 || nz >= SIZE_Z || ny < 0 || ny >= SIZE_Y) continue;
      if (world.opaque(nx, ny, nz)) continue;
      const ni = world.index(nx, ny, nz);
      if (field[ni] < level - 1) {
        field[ni] = level - 1;
        queue.push(ni);
        if (changed) changed.push(ni);
      }
    }
  }
  queue.length = 0;
}

/** Take this cell's light away, and with it everything that only it lit. */
export function unlight(world, field, start, readd, changed) {
  const level = field[start];
  if (level === 0) return;
  field[start] = 0;
  if (changed) changed.push(start);
  const cells = [start];
  const levels = [level];
  for (let head = 0; head < cells.length; head += 1) {
    const i = cells[head];
    const own = levels[head];
    const { x, y, z } = coordsOf(world, i);
    for (let k = 0; k < OFFSETS.length; k += 1) {
      const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0);
      const ny = y + (k === 4 ? 1 : k === 5 ? -1 : 0);
      const nz = z + (k === 2 ? 1 : k === 3 ? -1 : 0);
      if (nx < 0 || nx >= SIZE_X || nz < 0 || nz >= SIZE_Z || ny < 0 || ny >= SIZE_Y) continue;
      const ni = world.index(nx, ny, nz);
      const nl = field[ni];
      if (nl === 0) continue;
      if (nl < own) {
        field[ni] = 0;
        if (changed) changed.push(ni);
        cells.push(ni);
        levels.push(nl);
      } else {
        readd.push(ni);
      }
    }
  }
}

/** Daylight: straight down where nothing blocks it, then sideways. */
export function seedSky(world) {
  const queue = [];
  for (let z = 0; z < SIZE_Z; z += 1) {
    for (let x = 0; x < SIZE_X; x += 1) {
      for (let y = SIZE_Y - 1; y >= 0; y -= 1) {
        const i = world.index(x, y, z);
        if (world.opaque(x, y, z)) break;
        world.sky[i] = MAX_LIGHT;
        queue.push(i);
      }
    }
  }
  flush(world, world.sky, queue);
}

/** Every emitting block starts its own pool of light. */
export function seedEmitters(world) {
  const queue = [];
  for (let i = 0; i < world.blocks.length; i += 1) {
    const emit = BLOCKS[world.blocks[i]].emit;
    if (emit > 0) {
      world.light[i] = emit;
      queue.push(i);
    }
  }
  flush(world, world.light, queue);
}

export function buildLight(world) {
  seedSky(world);
  seedEmitters(world);
}

/** Recompute which cells of this column see the sky, and relight around them. */
function refreshSkyColumn(world, x, z, changed) {
  let top = SIZE_Y - 1;
  while (top >= 0 && !world.opaque(x, top, z)) top -= 1;

  const readd = [];
  for (let y = top + 1; y < SIZE_Y; y += 1) {
    const i = world.index(x, y, z);
    if (world.sky[i] !== MAX_LIGHT) {
      world.sky[i] = MAX_LIGHT;
      readd.push(i);
      if (changed) changed.push(i);
    }
  }
  // Whatever the new ceiling hides loses its direct sun; light from the sides
  // floods back in once the neighbours are queued again.
  for (let y = 0; y <= top; y += 1) {
    const i = world.index(x, y, z);
    if (world.sky[i] === MAX_LIGHT) {
      world.sky[i] = 0;
      if (changed) changed.push(i);
      const { x: cx, y: cy, z: cz } = coordsOf(world, i);
      for (let k = 0; k < OFFSETS.length; k += 1) {
        const nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0);
        const ny = cy + (k === 4 ? 1 : k === 5 ? -1 : 0);
        const nz = cz + (k === 2 ? 1 : k === 3 ? -1 : 0);
        if (nx < 0 || nx >= SIZE_X || nz < 0 || nz >= SIZE_Z || ny < 0 || ny >= SIZE_Y) continue;
        const ni = world.index(nx, ny, nz);
        if (world.sky[ni] > 1) readd.push(ni);
      }
    }
  }
  flush(world, world.sky, readd, changed);
}

/**
 * Put a block in the world and bring both light fields up to date.
 * Returns the light cells that changed, so the chunks holding them can be
 * meshed again.
 */
export function applyEdit(world, x, y, z, id) {
  const before = world.get(x, y, z);
  if (before === id) return [];
  const i = world.index(x, y, z);
  const wasOpaque = BLOCKS[before].opaque;
  const willOpaque = BLOCKS[id].opaque;
  const readd = [];
  const changed = [i];

  if (BLOCKS[before].emit > 0 || (willOpaque && world.light[i] > 0)) {
    unlight(world, world.light, i, readd, changed);
  }

  world.set(x, y, z, id);

  if (BLOCKS[id].emit > 0) {
    world.light[i] = BLOCKS[id].emit;
    readd.push(i);
  }
  if (wasOpaque && !willOpaque) {
    for (let k = 0; k < OFFSETS.length; k += 1) {
      const { x: cx, y: cy, z: cz } = coordsOf(world, i);
      const nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0);
      const ny = cy + (k === 4 ? 1 : k === 5 ? -1 : 0);
      const nz = cz + (k === 2 ? 1 : k === 3 ? -1 : 0);
      if (nx < 0 || nx >= SIZE_X || nz < 0 || nz >= SIZE_Z || ny < 0 || ny >= SIZE_Y) continue;
      const ni = world.index(nx, ny, nz);
      if (world.light[ni] > 1) readd.push(ni);
    }
  }
  flush(world, world.light, readd, changed);
  refreshSkyColumn(world, x, z, changed);
  return changed;
}
