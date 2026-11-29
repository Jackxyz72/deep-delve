// Seeded value noise: a small integer hash, smooth interpolation, and the
// fractal helpers worldgen uses to lay ore veins and carve caves.

/** A seeded 32-bit generator, so a seed always builds the same column. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Three channels of randomness from one lattice point.
function mix(h) {
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

export function createNoise(seed) {
  const salt = seed >>> 0;

  function hash2(x, y) {
    return mix(Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ salt) / 4294967296;
  }

  function hash3(x, y, z) {
    return mix(
      Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x9e3779b1) ^ Math.imul(z | 0, 0x85ebca6b) ^ salt,
    ) / 4294967296;
  }

  const smooth = (t) => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;

  function noise2(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const tx = smooth(x - xi);
    const ty = smooth(y - yi);
    const a = hash2(xi, yi);
    const b = hash2(xi + 1, yi);
    const c = hash2(xi, yi + 1);
    const d = hash2(xi + 1, yi + 1);
    return lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
  }

  function noise3(x, y, z) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const tx = smooth(x - xi);
    const ty = smooth(y - yi);
    const tz = smooth(z - zi);
    const x1 = lerp(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), tx);
    const x2 = lerp(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), tx);
    const x3 = lerp(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), tx);
    const x4 = lerp(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), tx);
    return lerp(lerp(x1, x2, ty), lerp(x3, x4, ty), tz);
  }

  /** A few octaves of 2D noise, returned in roughly 0..1. */
  function fbm2(x, y, octaves = 3) {
    let value = 0;
    let amplitude = 0.5;
    let total = 0;
    for (let i = 0; i < octaves; i += 1) {
      value += noise2(x, y) * amplitude;
      total += amplitude;
      x *= 2.03;
      y *= 2.03;
      amplitude *= 0.5;
    }
    return value / total;
  }

  /** A few octaves of 3D noise, returned in roughly 0..1. */
  function fbm3(x, y, z, octaves = 2) {
    let value = 0;
    let amplitude = 0.5;
    let total = 0;
    for (let i = 0; i < octaves; i += 1) {
      value += noise3(x, y, z) * amplitude;
      total += amplitude;
      x *= 2.07;
      y *= 2.07;
      z *= 2.07;
      amplitude *= 0.5;
    }
    return value / total;
  }

  return { hash2, hash3, noise2, noise3, fbm2, fbm3 };
}
