// Deep Delve — written fresh in the recorded recovery session of 2026-11-30.
// Chunk meshes: one mesh per 16-cube section, built a few per frame so the
// descent loads without freezing, and rebuilt wherever a block edit changed
// the light.

import { CHUNK, SIZE_X, SIZE_Y, SIZE_Z } from './config.js';
import { buildChunkGeometry } from './mesher.js';

export function createChunks(world, material, THREE) {
  const group = new THREE.Group();
  const meshes = new Map();
  const queue = [];
  const queued = new Set();
  const counts = {
    x: Math.ceil(SIZE_X / CHUNK),
    y: Math.ceil(SIZE_Y / CHUNK),
    z: Math.ceil(SIZE_Z / CHUNK),
  };
  let built = 0;
  const total = counts.x * counts.y * counts.z;

  const keyOf = (cx, cy, cz) => `${cx},${cy},${cz}`;

  function build(cx, cy, cz) {
    const key = keyOf(cx, cy, cz);
    const geo = buildChunkGeometry(world, cx, cy, cz);
    let entry = meshes.get(key);
    if (!geo) {
      if (entry) {
        group.remove(entry.mesh);
        entry.mesh.geometry.dispose();
        meshes.delete(key);
      }
      return;
    }
    if (!entry) {
      const geometry = new THREE.BufferGeometry();
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(cx * CHUNK, cy * CHUNK, cz * CHUNK);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      group.add(mesh);
      entry = { mesh };
      meshes.set(key, entry);
    }
    const geometry = entry.mesh.geometry;
    geometry.setAttribute('position', new THREE.BufferAttribute(geo.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(geo.normals, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(geo.colors, 3));
    geometry.setAttribute('aLight', new THREE.BufferAttribute(geo.lights, 1));
    geometry.setAttribute('aGlow', new THREE.BufferAttribute(geo.glows, 1));
    geometry.setAttribute('aTex', new THREE.BufferAttribute(geo.texs, 1));
    geometry.setAttribute('aOre', new THREE.BufferAttribute(geo.ore, 1));
    geometry.setAttribute('aOreColor', new THREE.BufferAttribute(geo.oreColors, 3));
    geometry.setIndex(new THREE.BufferAttribute(geo.indices, 1));
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
  }

  function enqueue(cx, cy, cz) {
    if (cx < 0 || cy < 0 || cz < 0 || cx >= counts.x || cy >= counts.y || cz >= counts.z) return;
    const key = keyOf(cx, cy, cz);
    if (queued.has(key)) return;
    queued.add(key);
    queue.push(key);
  }

  /** Queue the whole column, nearest the viewer first. */
  function queueAll(focus) {
    const fx = Math.floor(focus.x / CHUNK);
    const fy = Math.floor(focus.y / CHUNK);
    const fz = Math.floor(focus.z / CHUNK);
    const all = [];
    for (let cy = 0; cy < counts.y; cy += 1) {
      for (let cz = 0; cz < counts.z; cz += 1) {
        for (let cx = 0; cx < counts.x; cx += 1) {
          const d = Math.abs(cx - fx) + Math.abs(cy - fy) * 2 + Math.abs(cz - fz);
          all.push({ cx, cy, cz, d });
        }
      }
    }
    all.sort((a, b) => a.d - b.d);
    for (const c of all) enqueue(c.cx, c.cy, c.cz);
  }

  /** Rebuild the chunks holding these changed cells, now. */
  function markCells(cells) {
    const touched = new Set();
    for (const i of cells) {
      const x = i % SIZE_X;
      const y = Math.floor(i / (SIZE_X * SIZE_Z));
      const z = Math.floor(i / SIZE_X) % SIZE_Z;
      const key = keyOf(Math.floor(x / CHUNK), Math.floor(y / CHUNK), Math.floor(z / CHUNK));
      if (!touched.has(key)) touched.add(key);
    }
    for (const key of touched) {
      const [cx, cy, cz] = key.split(',').map(Number);
      build(cx, cy, cz);
    }
  }

  /** Build queued chunks until the time budget is spent. */
  function update(budgetMs = 8) {
    const until = performance.now() + budgetMs;
    while (queue.length && performance.now() < until) {
      const key = queue.shift();
      queued.delete(key);
      const [cx, cy, cz] = key.split(',').map(Number);
      build(cx, cy, cz);
      built += 1;
    }
  }

  return {
    group,
    meshes,
    queueAll,
    markCells,
    update,
    get total() {
      return total;
    },
    get progress() {
      return total === 0 ? 1 : built / total;
    },
    get pending() {
      return queue.length;
    },
  };
}
