// Deep Delve's tuning table in one place: the column's size, the five strata,
// every block kind with its colour, light and material behaviour, and the
// player's body. Lengths are in blocks (a block is one metre), time in seconds.

/** Simulation step. */
export const STEP = 1 / 60;
/** Chunk edge for meshing. */
export const CHUNK = 16;
export const SIZE_X = 40;
export const SIZE_Z = 40;
export const SIZE_Y = 320;
/** Highest natural ground block of the meadow. */
export const SURFACE_Y = 307;
/** Feet height when standing on the meadow: depth 0 m. */
export const STAND_Y = 308;
export const MAX_LIGHT = 15;
/** How far a hand reaches, in blocks. */
export const REACH = 5.5;
export const SENSITIVITY = 0.0022;

export const PLAYER = {
  half: 0.3,
  height: 1.78,
  eye: 1.62,
  walk: 4.6,
  sprint: 7.1,
  jump: 8.7,
  gravity: 26,
  maxHealth: 100,
  stepUp: 1.02,
};

/** Block ids. */
export const B = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  WOOD: 3,
  PLANK: 4,
  STONE: 5,
  CLAY: 6,
  SANDSTONE: 7,
  AMBER: 8,
  DARKSTONE: 9,
  SAPPHIRE: 10,
  EMERALD: 11,
  OPAL: 12,
  OBSIDIAN: 13,
  LAVA: 14,
  TORCH: 15,
  GRAVEL: 16,
  CRAG: 17,
  CRATE: 18,
  TENT: 19,
  LANTERN: 20,
  BEDROCK: 21,
  HEART: 22,
  ASH: 23,
};

// name, colour, solid (collides), opaque (blocks light), emit (light level),
// glow (self-lit surface), loose (falls when unsupported), gem (what it yields),
// shape (how the mesher draws it).
const def = (id, name, color, opts = {}) => ({
  id,
  name,
  color,
  solid: opts.solid ?? true,
  opaque: opts.opaque ?? true,
  emit: opts.emit ?? 0,
  glow: opts.glow ?? 0,
  loose: opts.loose ?? false,
  gem: opts.gem ?? null,
  shape: opts.shape ?? 'cube',
});

export const BLOCKS = [
  def(B.AIR, 'Air', 0x000000, { solid: false, opaque: false }),
  def(B.GRASS, 'Grass', 0x64a83e),
  def(B.DIRT, 'Dirt', 0x7c5333),
  def(B.WOOD, 'Timber', 0x6a4525),
  def(B.PLANK, 'Plank', 0xb08148),
  def(B.STONE, 'Stone', 0x6d7280),
  def(B.CLAY, 'Sunstone Clay', 0xb1714e),
  def(B.SANDSTONE, 'Sandstone', 0xd8b274),
  def(B.AMBER, 'Amber Ore', 0xe3a63b, { emit: 6, glow: 0.85, gem: 'amber' }),
  def(B.DARKSTONE, 'Dark Stone', 0x2b2f3c),
  def(B.SAPPHIRE, 'Sapphire Ore', 0x3f72e6, { emit: 8, glow: 0.9, gem: 'sapphire' }),
  def(B.EMERALD, 'Emerald Ore', 0x36e7a0, { emit: 9, glow: 0.9, gem: 'emerald' }),
  def(B.OPAL, 'Void Opal', 0xb78cff, { emit: 11, glow: 0.95, gem: 'opal' }),
  def(B.OBSIDIAN, 'Obsidian', 0x1c182a),
  def(B.LAVA, 'Lava', 0xff7a24, { solid: false, opaque: false, emit: 13, glow: 1, shape: 'liquid' }),
  def(B.TORCH, 'Torch', 0xffc766, { solid: false, opaque: false, emit: 14, glow: 1, shape: 'slim' }),
  def(B.GRAVEL, 'Gravel', 0x6f6759, { loose: true }),
  def(B.CRAG, 'Crag Stone', 0x3d4150, { loose: true }),
  def(B.CRATE, 'Crate', 0x8d5c2c),
  def(B.TENT, 'Tent Canvas', 0xd9cdaa),
  def(B.LANTERN, 'Lantern', 0xffdb8f, { emit: 15, glow: 1 }),
  def(B.BEDROCK, 'Bedrock', 0x101118),
  def(B.HEART, 'Heart of the Mountain', 0xff4fb2, { emit: 15, glow: 1 }),
  def(B.ASH, 'Ash', 0x4a4048, { solid: false, opaque: false, shape: 'slim' }),
];

/** The six blocks the number keys select, in hotbar order. */
export const HOTBAR = [B.TORCH, B.PLANK, B.STONE, B.CLAY, B.SANDSTONE, B.DIRT];

/** The five bands of the descent, by depth in metres from the camp floor. */
export const STRATA = [
  { name: 'Topsoil Meadows', from: 0, to: 40, tint: 0x8fc46a },
  { name: 'Sunstone Clay', from: 40, to: 100, tint: 0xd39a67 },
  { name: 'The Darkdeep', from: 100, to: 180, tint: 0x59648c },
  { name: 'Crystal Hollows', from: 180, to: 250, tint: 0x63e0c6 },
  { name: 'The Magma Heart', from: 250, to: 300, tint: 0xff9247 },
];

/** Depth in metres of the top of block layer y. */
export function depthAt(y) {
  return SURFACE_Y - y;
}

/** The stratum a depth falls in, clamped at both ends. */
export function stratumAt(depth) {
  for (const band of STRATA) {
    if (depth < band.to) return band;
  }
  return STRATA[STRATA.length - 1];
}

/** A block's fill colour as 0..1 components, for the mesher. */
export function colorOf(id) {
  const c = BLOCKS[id].color;
  return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
}
