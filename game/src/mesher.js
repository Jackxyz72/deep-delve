// Deep Delve — written fresh in the recorded recovery session of 2026-11-30.
// The mesher turns one chunk of blocks into triangles: only faces that touch
// something transparent are emitted, each vertex carries the light of the air
// around it, and each face is shaded by its direction so the world reads
// without textures.

import {
  BLOCKS,
  CHUNK,
  MAX_LIGHT,
  SIZE_X,
  SIZE_Y,
  SIZE_Z,
  colorOf,
  depthAt,
} from './config.js';

// normal, brightness, and the four corners with their tangent offsets.
const FACES = [
  {
    dir: [0, 1, 0],
    shade: 1,
    normal: [0, 1, 0],
    u: [1, 0, 0],
    v: [0, 0, 1],
    corners: [
      [0, 1, 0, 0, 0],
      [1, 1, 0, 1, 0],
      [1, 1, 1, 1, 1],
      [0, 1, 1, 0, 1],
    ],
  },
  {
    dir: [0, -1, 0],
    shade: 0.5,
    normal: [0, -1, 0],
    u: [1, 0, 0],
    v: [0, 0, 1],
    corners: [
      [0, 0, 0, 0, 0],
      [0, 0, 1, 0, 1],
      [1, 0, 1, 1, 1],
      [1, 0, 0, 1, 0],
    ],
  },
  {
    dir: [1, 0, 0],
    shade: 0.82,
    normal: [1, 0, 0],
    u: [0, 0, 1],
    v: [0, 1, 0],
    corners: [
      [1, 0, 0, 0, 0],
      [1, 0, 1, 0, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 0, 1, 0],
    ],
  },
  {
    dir: [-1, 0, 0],
    shade: 0.82,
    normal: [-1, 0, 0],
    u: [0, 1, 0],
    v: [0, 0, 1],
    corners: [
      [0, 0, 0, 0, 0],
      [0, 1, 0, 1, 0],
      [0, 1, 1, 1, 1],
      [0, 0, 1, 0, 1],
    ],
  },
  {
    dir: [0, 0, 1],
    shade: 0.7,
    normal: [0, 0, 1],
    u: [1, 0, 0],
    v: [0, 1, 0],
    corners: [
      [0, 0, 1, 0, 0],
      [0, 1, 1, 0, 1],
      [1, 1, 1, 1, 1],
      [1, 0, 1, 1, 0],
    ],
  },
  {
    dir: [0, 0, -1],
    shade: 0.7,
    normal: [0, 0, -1],
    u: [1, 0, 0],
    v: [0, 1, 0],
    corners: [
      [0, 0, 0, 0, 0],
      [1, 0, 0, 1, 0],
      [1, 1, 0, 1, 1],
      [0, 1, 0, 0, 1],
    ],
  },
];

// Work out which faces need their triangle order flipped so that every face
// points out of its block (front faces are culled from behind).
for (const face of FACES) {
  const [p0, p1, p2] = face.corners;
  const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
  const cross = [
    e1[1] * e2[2] - e1[2] * e2[1],
    e1[2] * e2[0] - e1[0] * e2[2],
    e1[0] * e2[1] - e1[1] * e2[0],
  ];
  face.flip =
    cross[0] * face.normal[0] + cross[1] * face.normal[1] + cross[2] * face.normal[2] < 0;
}

function pushQuadIndices(indices, start, flip) {
  if (flip) indices.push(start, start + 2, start + 1, start, start + 3, start + 2);
  else indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
}

/** Light at a vertex: the average of the up to four air cells around it. */
function vertexLight(world, x, y, z, face, au, av) {
  const n = face.normal;
  const nx = x + n[0];
  const ny = y + n[1];
  const nz = z + n[2];
  let sum = 0;
  let count = 0;
  for (let a = 0; a < 2; a += 1) {
    const oa = au ? a : a - 1;
    for (let b = 0; b < 2; b += 1) {
      const ob = av ? b : b - 1;
      const sx = nx + face.u[0] * oa + face.v[0] * ob;
      const sy = ny + face.u[1] * oa + face.v[1] * ob;
      const sz = nz + face.u[2] * oa + face.v[2] * ob;
      if (world.opaque(sx, sy, sz)) continue;
      const i = world.index(sx, sy, sz);
      sum += Math.max(world.light[i], world.sky[i]);
      count += 1;
    }
  }
  if (count === 0) {
    const i = world.index(x, y, z);
    return Math.max(world.light[i], world.sky[i]);
  }
  return sum / count;
}

/** A small glowing box for torches, ash and other slim blocks. */
function pushBox(pos, col, normals, light, glow, texs, indices, ox, oy, oz, size, height, color, tex) {
  const half = size / 2;
  const min = [ox + 0.5 - half, oy, oz + 0.5 - half];
  const max = [ox + 0.5 + half, oy + height, oz + 0.5 + half];
  for (const face of FACES) {
    const start = pos.length / 3;
    for (let k = 0; k < 4; k += 1) {
      const c = face.corners[k];
      pos.push(c[0] ? max[0] : min[0], c[1] ? max[1] : min[1], c[2] ? max[2] : min[2]);
      col.push(color[0] * face.shade, color[1] * face.shade, color[2] * face.shade);
      normals.push(face.normal[0], face.normal[1], face.normal[2]);
      light.push(1);
      glow.push(1);
      texs.push(tex);
    }
    pushQuadIndices(indices, start, face.flip);
  }
}

/** A cheap deterministic 0..1 value from a cell and a face. */
function roll(x, y, z, face) {
  const h = Math.imul(x + 71, 0x27d4eb2d) ^ Math.imul(y + 131, 0x165667b1) ^ Math.imul(z + 197, 0x9e3779b1) ^ Math.imul(face + 17, 0x85ebca6b);
  return (((h ^ (h >>> 15)) >>> 0) % 10000) / 10000;
}

/**
 * A little crystal cluster growing out of one face: a four-sided spike, its base
 * on the block face and its tip leaning out into the air. Emissive, so a seam
 * in the Crystal Hollows catches the eye without any light source.
 */
function pushCrystal(pos, col, normals, light, glow, texs, indices, face, ox, oy, oz, color, r1, r2) {
  const n = face.normal;
  const u = face.u;
  const v = face.v;
  const size = 0.09 + r1 * 0.07;
  const length = 0.34 + r2 * 0.5;
  const du = (r1 - 0.5) * 0.42;
  const dv = (r2 - 0.5) * 0.42;
  const base = [
    ox + 0.5 + n[0] * 0.5 + u[0] * du + v[0] * dv,
    oy + 0.5 + n[1] * 0.5 + u[1] * du + v[1] * dv,
    oz + 0.5 + n[2] * 0.5 + u[2] * du + v[2] * dv,
  ];
  const corners = [
    [u[0] * size + v[0] * size, u[1] * size + v[1] * size, u[2] * size + v[2] * size],
    [-u[0] * size + v[0] * size, -u[1] * size + v[1] * size, -u[2] * size + v[2] * size],
    [-u[0] * size - v[0] * size, -u[1] * size - v[1] * size, -u[2] * size - v[2] * size],
    [u[0] * size - v[0] * size, u[1] * size - v[1] * size, u[2] * size - v[2] * size],
  ];
  const tip = [
    base[0] + n[0] * length + u[0] * (r1 - 0.5) * 0.24,
    base[1] + n[1] * length + v[1] * (r2 - 0.5) * 0.24,
    base[2] + n[2] * length + v[2] * (r2 - 0.5) * 0.24,
  ];
  for (let k = 0; k < 4; k += 1) {
    const a = corners[k];
    const b = corners[(k + 1) % 4];
    let tri = [
      [base[0] + a[0], base[1] + a[1], base[2] + a[2]],
      [base[0] + b[0], base[1] + b[1], base[2] + b[2]],
      tip,
    ];
    // Keep the winding outward so the face is visible from the air side.
    const e1 = [tri[1][0] - tri[0][0], tri[1][1] - tri[0][1], tri[1][2] - tri[0][2]];
    const e2 = [tri[2][0] - tri[0][0], tri[2][1] - tri[0][1], tri[2][2] - tri[0][2]];
    const cx = e1[1] * e2[2] - e1[2] * e2[1];
    const cy = e1[2] * e2[0] - e1[0] * e2[2];
    const cz = e1[0] * e2[1] - e1[1] * e2[0];
    if (cx * n[0] + cy * n[1] + cz * n[2] < 0) tri = [tri[1], tri[0], tri[2]];
    const len = Math.hypot(cx, cy, cz) || 1;
    const tn = [cx / len, cy / len, cz / len];
    // Opposing facets of the splinter catch the light differently, so it reads
    // as a cut crystal instead of a flat blue flag.
    const facet = 0.58 + 0.46 * Math.abs(tn[0] * -0.35 + tn[1] * 0.72 + tn[2] * 0.6);
    const start = pos.length / 3;
    for (let t = 0; t < 3; t += 1) {
      pos.push(tri[t][0], tri[t][1], tri[t][2]);
      normals.push(tn[0], tn[1], tn[2]);
      const mul = (t === 2 ? 1.18 : 0.62) * facet;
      col.push(color[0] * mul, color[1] * mul, color[2] * mul);
      light.push(t === 2 ? 1 : 0.62);
      glow.push(t === 2 ? 1 : 0.35);
      texs.push(10);
    }
    indices.push(start, start + 1, start + 2);
  }
}

/**
 * Build the geometry of one chunk, in chunk-local coordinates.
 * Returns null when the chunk is empty.
 */
export function buildChunkGeometry(world, cx, cy, cz) {
  const positions = [];
  const colors = [];
  const normals = [];
  const lights = [];
  const glows = [];
  const texs = [];
  const ore = [];
  const oreColors = [];
  const indices = [];

  const x0 = cx * CHUNK;
  const y0 = cy * CHUNK;
  const z0 = cz * CHUNK;
  const x1 = Math.min(x0 + CHUNK, SIZE_X);
  const y1 = Math.min(y0 + CHUNK, SIZE_Y);
  const z1 = Math.min(z0 + CHUNK, SIZE_Z);

  for (let y = y0; y < y1; y += 1) {
    for (let z = z0; z < z1; z += 1) {
      for (let x = x0; x < x1; x += 1) {
        const id = world.get(x, y, z);
        if (id === 0 || id === 22) continue; // air, and the Heart (its own mesh)
        const block = BLOCKS[id];
        // Ore is a vein through rock: draw the host's grain, and let the shader
        // blend this block's colour back in.
        const isOre = block.gem !== null;
        const hostId = isOre && block.host ? block.host : id;
        const host = BLOCKS[hostId];
        const base = colorOf(hostId);
        // a little per-block variation, so large walls are not one flat colour
        const noise =
          (Math.imul(x + 31, 374761393) ^ Math.imul(y + 17, 668265263) ^ Math.imul(z + 7, 2147483647)) >>> 0;
        const jitter = 0.93 + 0.14 * ((noise % 1000) / 1000);
        const color = [base[0] * jitter, base[1] * jitter, base[2] * jitter];
        const veinColor = isOre ? colorOf(id) : color;
        const tex = host.tex;
        const lx = x - x0;
        const ly = y - y0;
        const lz = z - z0;
        const deepCrystal = block.crystal && depthAt(y) >= 96;

        if (block.shape === 'slim') {
          pushBox(positions, colors, normals, lights, glows, texs, indices, lx, ly, lz, 0.24, 0.68, color, tex);
          continue;
        }

        for (let f = 0; f < FACES.length; f += 1) {
          const face = FACES[f];
          const nx = x + face.dir[0];
          const ny = y + face.dir[1];
          const nz = z + face.dir[2];
          if (world.opaque(nx, ny, nz)) continue;
          const start = positions.length / 3;
          for (let k = 0; k < 4; k += 1) {
            const c = face.corners[k];
            const light = block.glow > 0 ? 1 : vertexLight(world, x, y, z, face, c[3], c[4]);
            positions.push(lx + c[0], ly + c[1], lz + c[2]);
            colors.push(color[0] * face.shade, color[1] * face.shade, color[2] * face.shade);
            normals.push(face.normal[0], face.normal[1], face.normal[2]);
            lights.push(Math.min(1, light / MAX_LIGHT + block.glow * 0.55));
            glows.push(block.glow);
            texs.push(tex);
            ore.push(isOre ? 1 : 0);
            oreColors.push(veinColor[0], veinColor[1], veinColor[2]);
          }
          pushQuadIndices(indices, start, face.flip);

          if (deepCrystal && world.get(nx, ny, nz) === 0) {
            const chance = roll(x, y, z, f);
            if (chance < 0.5) {
              pushCrystal(
                positions, colors, normals, lights, glows, texs, indices, face,
                lx, ly, lz, veinColor,
                roll(x + 3, y, z, f + 6),
                roll(x, y + 3, z, f + 11),
              );
            }
          }
        }
      }
    }
  }

  if (!positions.length) return null;
  return {
    positions: new Float32Array(positions),
    colors: new Float32Array(colors),
    normals: new Float32Array(normals),
    lights: new Float32Array(lights),
    glows: new Float32Array(glows),
    texs: new Float32Array(texs),
    ore: new Float32Array(ore),
    oreColors: new Float32Array(oreColors),
    indices: new Uint32Array(indices),
  };
}
