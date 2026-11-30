// Deep Delve — written fresh in the recorded recovery session of 2026-11-30.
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
  stepUp: 1.02,
};

/** Life is counted in hearts, not hit points. */
export const HEARTS = 3;
/** Torches the delver carries down. Placed torches can be cut free again. */
export const TORCHES = 30;
/** Seconds of invulnerability after a hit, so lava cannot drain all three at once. */
export const HURT_COOLDOWN = 1.1;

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
  GOLD: 24,
};

/**
 * Surface styles the mesher hands to the fragment shader, so every block face
 * gets its own procedural grain (no image files anywhere).
 */
export const TEX = {
  ROCK: 0,
  GRASS: 1,
  DIRT: 2,
  WOOD: 3,
  PLANK: 4,
  SOFT: 5,
  GLASS: 6,
  FABRIC: 7,
  METAL: 8,
  GRAVEL: 9,
  GLOW: 10,
  BEDROCK: 11,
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
  tex: opts.tex ?? TEX.ROCK,
  // Ore is carved as a vein through its host rock: the mesh takes the host's
  // grain and colour, and the shader blends this block's hue back in.
  host: opts.host ?? 0,
  // Crystal ore also grows little glowing clusters out of its faces.
  crystal: opts.crystal ?? false,
});

export const BLOCKS = [
  def(B.AIR, 'Air', 0x000000, { solid: false, opaque: false }),
  def(B.GRASS, 'Grass', 0x567442, { tex: TEX.GRASS }),
  def(B.DIRT, 'Dirt', 0x7c5333, { tex: TEX.DIRT }),
  def(B.WOOD, 'Timber', 0x6a4525, { tex: TEX.WOOD }),
  def(B.PLANK, 'Plank', 0xb08148, { tex: TEX.PLANK }),
  def(B.STONE, 'Stone', 0x6d7280, { tex: TEX.ROCK }),
  def(B.CLAY, 'Sunstone Clay', 0xb1714e, { tex: TEX.SOFT }),
  def(B.SANDSTONE, 'Sandstone', 0xd8b274, { tex: TEX.SOFT }),
  def(B.AMBER, 'Amber Ore', 0xe3a63b, { emit: 4, gem: 'amber', host: B.CLAY }),
  def(B.DARKSTONE, 'Dark Stone', 0x2b2f3c, { tex: TEX.ROCK }),
  def(B.SAPPHIRE, 'Sapphire Ore', 0x3f72e6, {
    emit: 5,
    gem: 'sapphire',
    host: B.DARKSTONE,
    crystal: true,
  }),
  def(B.EMERALD, 'Emerald Ore', 0x36e7a0, {
    emit: 6,
    gem: 'emerald',
    host: B.STONE,
    crystal: true,
  }),
  def(B.OPAL, 'Void Opal', 0xb78cff, { emit: 7, gem: 'opal', host: B.STONE, crystal: true }),
  def(B.OBSIDIAN, 'Obsidian', 0x1c182a, { tex: TEX.GLASS }),
  def(B.LAVA, 'Lava', 0xff7a24, {
    solid: false,
    opaque: false,
    emit: 13,
    glow: 1,
    shape: 'liquid',
    tex: TEX.GLOW,
  }),
  def(B.TORCH, 'Torch', 0xffc766, {
    solid: false,
    opaque: false,
    emit: 14,
    glow: 1,
    shape: 'slim',
    tex: TEX.GLOW,
  }),
  def(B.GRAVEL, 'Gravel', 0x6f6759, { loose: true, tex: TEX.GRAVEL }),
  def(B.CRAG, 'Crag Stone', 0x3d4150, { loose: true, tex: TEX.GRAVEL }),
  def(B.CRATE, 'Crate', 0x8d5c2c, { tex: TEX.PLANK }),
  def(B.TENT, 'Tent Canvas', 0xd9cdaa, { tex: TEX.FABRIC }),
  def(B.LANTERN, 'Lantern', 0xffdb8f, { emit: 15, glow: 1, tex: TEX.METAL }),
  def(B.BEDROCK, 'Bedrock', 0x101118, { tex: TEX.BEDROCK }),
  def(B.HEART, 'Heart of the Mountain', 0xff4fb2, { emit: 15, glow: 1, tex: TEX.GLOW }),
  def(B.ASH, 'Ash', 0x4a4048, { solid: false, opaque: false, shape: 'slim', tex: TEX.GRAVEL }),
  def(B.GOLD, 'Gold Trim', 0xe8b64c, { emit: 2, glow: 0.25, tex: TEX.METAL }),
];

/**
 * The four gems, deepest worth most. Every ore block yields one of its kind.
 */
export const GEMS = [
  { key: 'amber', label: 'Amber', value: 25, block: B.AMBER },
  { key: 'sapphire', label: 'Sapphire', value: 60, block: B.SAPPHIRE },
  { key: 'emerald', label: 'Emerald', value: 120, block: B.EMERALD },
  { key: 'opal', label: 'Void opal', value: 260, block: B.OPAL },
];

/** Points for each part of a run, and the grade cut-offs. */
export const SCORE = {
  depth: 30,
  timeCap: 1200,
  timeRate: 5,
  torch: 40,
  gemTarget: 3000,
  grades: [
    { letter: 'S', at: 88, note: 'MASTER DELVER' },
    { letter: 'A', at: 72, note: 'SEASONED HAND' },
    { letter: 'B', at: 56, note: 'STEADY DIGGER' },
    { letter: 'C', at: 40, note: 'GREENHORN' },
    { letter: 'D', at: 0, note: 'LUCKY TO BE ALIVE' },
  ],
};

/** How the mountain behaves below the tremor line. */
export const HAZARD = {
  tremorDepth: 60,
  warn: 2,
  calmMin: 9,
  calmMax: 15,
  tremorMin: 2.4,
  tremorMax: 4,
  rocksMin: 4,
  rocksMax: 8,
  lavaEvery: 34,
  lavaWarn: 4,
  lavaFor: 8,
  lavaRise: 1,
};

/** The six blocks the number keys select, in hotbar order. */
export const HOTBAR = [B.TORCH, B.PLANK, B.STONE, B.CLAY, B.SANDSTONE, B.DIRT];

/** The five bands of the descent, by depth in metres from the camp floor. */
export const STRATA = [
  { name: 'Topsoil Meadows', from: 0, to: 40, tint: 0x8fc46a, stability: 94 },
  { name: 'Sunstone Clay', from: 40, to: 100, tint: 0xd39a67, stability: 82 },
  { name: 'The Darkdeep', from: 100, to: 180, tint: 0x59648c, stability: 66 },
  { name: 'Crystal Hollows', from: 180, to: 250, tint: 0x63e0c6, stability: 52 },
  { name: 'The Magma Heart', from: 250, to: 300, tint: 0xff9247, stability: 38 },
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
