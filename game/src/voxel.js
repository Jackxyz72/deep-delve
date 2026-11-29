// The block grid: one flat byte per cell, plus the two light fields (sky and
// block light). Everything that reads or writes blocks goes through here, so
// bounds checks live in one place.

import { BLOCKS, SIZE_X, SIZE_Y, SIZE_Z } from './config.js';

export const CELLS = SIZE_X * SIZE_Y * SIZE_Z;

export function createWorld() {
  const blocks = new Uint8Array(CELLS);
  const sky = new Uint8Array(CELLS);
  const light = new Uint8Array(CELLS);

  const index = (x, y, z) => x + SIZE_X * (z + SIZE_Z * y);

  const inside = (x, y, z) => x >= 0 && x < SIZE_X && y >= 0 && y < SIZE_Y && z >= 0 && z < SIZE_Z;

  function get(x, y, z) {
    if (!inside(x, y, z)) return 0;
    return blocks[index(x, y, z)];
  }

  function set(x, y, z, id) {
    if (!inside(x, y, z)) return;
    blocks[index(x, y, z)] = id;
  }

  function solid(x, y, z) {
    if (y < 0 || y >= SIZE_Y) return false;
    if (x < 0 || x >= SIZE_X || z < 0 || z >= SIZE_Z) return true; // world walls
    return BLOCKS[blocks[index(x, y, z)]].solid;
  }

  function opaque(x, y, z) {
    if (y >= SIZE_Y) return false; // open sky above the column
    if (y < 0) return true;
    if (x < 0 || x >= SIZE_X || z < 0 || z >= SIZE_Z) return true;
    return BLOCKS[blocks[index(x, y, z)]].opaque;
  }

  return {
    blocks,
    sky,
    light,
    index,
    inside,
    get,
    set,
    solid,
    opaque,
    name: (id) => BLOCKS[id].name,
  };
}
