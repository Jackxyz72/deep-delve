// Deep Delve — written fresh in the recorded recovery session of 2026-11-30.
// World generation: the meadow and its camp, the five strata, the open shaft,
// the spiral stair that winds around it, natural caves and chambers, the lava
// lakes, and the Heart's chamber at the bottom. The column is built from the
// seed alone, so every seed is a whole new descent.

import {
  B,
  SIZE_X,
  SIZE_Y,
  SIZE_Z,
  STAND_Y,
  SURFACE_Y,
  depthAt,
} from './config.js';
import { createNoise, mulberry32 } from './noise.js';
import { createWorld } from './voxel.js';
import { buildLight } from './light.js';

/** Middle of the column, where the camp and the shaft sit. */
export const CAMP_X = 20;
export const CAMP_Z = 20;
/** Feet start here, just south of the headframe, looking north at it. */
export const SPAWN = { x: 20.5, y: STAND_Y, z: 30.6 };
/** The open shaft through the middle of the camp, 3 x 3. */
export const SHAFT = { x0: 19, x1: 21, z0: 19, z1: 21 };
/** Where the Heart waits: the block cell, and the hall around it. */
export const HEART = { x: 20, y: 11, z: 30 };
export const HEART_ROOM = { x0: 6, x1: 33, y0: 8, y1: 24, z0: 6, z1: 35 };
/** The Heart's gem floats clear above its plinth here, drawn bigger than its block. */
export const HEART_GEM = { x: HEART.x + 0.5, y: HEART.y + 2.7, z: HEART.z + 0.5 };

const BAND = {
  topsoil: [268, 307],
  sunstone: [208, 267],
  darkdeep: [128, 207],
  crystal: [58, 127],
  magma: [0, 57],
};

function makeSetter(world) {
  const place = (x, y, z, id) => {
    if (x < 0 || x >= SIZE_X || z < 0 || z >= SIZE_Z || y < 0 || y >= SIZE_Y) return;
    world.set(x, y, z, id);
  };
  return place;
}

/** Blow an ellipsoid of air out of the rock and return the cells it cleared. */
function carveEllipsoid(place, world, cx, cy, cz, rx, ry, rz) {
  const cleared = [];
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
    for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z += 1) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
        if (x < 0 || x >= SIZE_X || z < 0 || z >= SIZE_Z || y < 3 || y >= SIZE_Y) continue;
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        const dz = (z - cz) / rz;
        if (dx * dx + dy * dy + dz * dz > 1) continue;
        place(x, y, z, B.AIR);
        cleared.push(world.index(x, y, z));
      }
    }
  }
  return cleared;
}

/** Stud a carved room's walls with the gems of its depth. */
function studWalls(world, place, cells, rnd, depth, chance) {
  for (const i of cells) {
    if (rnd() > chance) continue;
    const x = i % SIZE_X;
    const y = Math.floor(i / (SIZE_X * SIZE_Z));
    const z = Math.floor(i / SIZE_X) % SIZE_Z;
    if (world.get(x, y, z) !== B.AIR) continue;
    const sides = [
      [x + 1, y, z],
      [x - 1, y, z],
      [x, y + 1, z],
      [x, y - 1, z],
      [x, y, z + 1],
      [x, y, z - 1],
    ];
    const [nx, ny, nz] = sides[Math.floor(rnd() * sides.length)];
    const wall = world.get(nx, ny, nz);
    if (wall === B.AIR || wall === B.BEDROCK || wall === B.LAVA) continue;
    let ore = B.AIR;
    if (depth >= 250) ore = rnd() < 0.5 ? B.OBSIDIAN : B.AMBER;
    else if (depth >= 180) ore = rnd() < 0.6 ? B.EMERALD : B.OPAL;
    else if (depth >= 100) ore = B.SAPPHIRE;
    else if (depth >= 40) ore = B.AMBER;
    if (ore !== B.AIR) place(nx, ny, nz, ore);
  }
}

/** Stud the floor of a Crystal Hollows chamber with crystal-bearing rock. */
function studFloor(world, place, cells, rnd, chance) {
  for (const i of cells) {
    if (rnd() > chance) continue;
    const x = i % SIZE_X;
    const y = Math.floor(i / (SIZE_X * SIZE_Z));
    const z = Math.floor(i / SIZE_X) % SIZE_Z;
    if (world.get(x, y, z) !== B.AIR) continue;
    if (!world.opaque(x, y - 1, z) || world.get(x, y - 1, z) === B.BEDROCK) continue;
    place(x, y - 1, z, rnd() < 0.55 ? B.EMERALD : B.OPAL);
  }
}

export function generateWorld(seed = 7) {
  const world = createWorld();
  const noise = createNoise(seed);
  const rnd = mulberry32(seed ^ 0x9e3779b9);
  const place = makeSetter(world);

  // 1. The rock column, band by band.
  for (let z = 0; z < SIZE_Z; z += 1) {
    for (let x = 0; x < SIZE_X; x += 1) {
      const camp = Math.hypot(x + 0.5 - CAMP_X - 0.5, z + 0.5 - CAMP_Z - 0.5) < 14.5;
      const hill = camp ? 0 : Math.floor(noise.fbm2(x * 0.11, z * 0.11) * 3);
      const top = SURFACE_Y - hill;
      for (let y = 0; y <= top; y += 1) {
        const depth = depthAt(y);
        let id;
        if (y <= 2) {
          id = B.BEDROCK;
        } else if (y > top - 4) {
          id = y === top ? B.GRASS : B.DIRT;
        } else if (depth < 40) {
          id = noise.fbm3(x * 0.13, y * 0.13, z * 0.13) > 0.74 ? B.WOOD : B.DIRT;
        } else if (depth < 100) {
          const band = noise.fbm2(x * 0.09 + 40, z * 0.09);
          id = band > 0.52 ? B.SANDSTONE : B.CLAY;
          if (noise.fbm3(x * 0.17, y * 0.2, z * 0.17) > 0.71) id = B.AMBER;
        } else if (depth < 180) {
          id = B.DARKSTONE;
          const ore = noise.fbm3(x * 0.17 + 7, y * 0.18, z * 0.17);
          if (ore > 0.735) id = B.SAPPHIRE;
          else if (ore < 0.285) id = B.GRAVEL;
        } else if (depth < 250) {
          id = B.STONE;
          const ore = noise.fbm3(x * 0.16, y * 0.17 + 31, z * 0.16);
          if (ore > 0.74) id = B.EMERALD;
          else if (ore < 0.255) id = B.OPAL;
          else if (noise.noise3(x * 0.2, y * 0.2, z * 0.2) > 0.86) id = B.CRAG;
        } else {
          id = noise.fbm3(x * 0.2, y * 0.2, z * 0.2) > 0.55 ? B.STONE : B.OBSIDIAN;
        }
        place(x, y, z, id);
      }
      // air above the terrain
      for (let y = top + 1; y < SURFACE_Y + 8; y += 1) place(x, y, z, B.AIR);
    }
  }

  // 2. Natural caves: winding 3D tunnels, mostly in the crystal and dark bands.
  for (let y = 6; y < 300; y += 1) {
    const depth = depthAt(y);
    if (depth < 70) continue;
    const width = depth >= 180 ? 0.045 : 0.028;
    for (let z = 0; z < SIZE_Z; z += 1) {
      for (let x = 0; x < SIZE_X; x += 1) {
        if (world.get(x, y, z) === B.AIR) continue;
        const n = noise.noise3(x * 0.095, y * 0.15, z * 0.095);
        const n2 = noise.noise3(x * 0.05 + 9, y * 0.07, z * 0.05 + 9);
        if (Math.abs(n - 0.5) < width && Math.abs(n2 - 0.5) < 0.16) place(x, y, z, B.AIR);
      }
    }
  }

  // 3. Rooms along the way down, and the Heart's chamber at the bottom.
  const amberRoom = carveEllipsoid(place, world, 13, 250, 25, 5, 4, 5);
  buildVault(place);
  const crystalRoom = carveEllipsoid(place, world, 20, 108, 20, 11, 6, 11);
  const heartRoom = carveHall(place, world);

  studWalls(world, place, amberRoom, rnd, 57, 0.16);
  studWalls(world, place, crystalRoom, rnd, 200, 0.09);
  studWalls(world, place, heartRoom, rnd, 290, 0.05);
  studFloor(world, place, crystalRoom, rnd, 0.05);

  // 4. The open shaft, straight down from the camp into the Heart's hall.
  for (let y = HEART_ROOM.y1 + 1; y <= STAND_Y; y += 1) {
    for (let z = SHAFT.z0; z <= SHAFT.z1; z += 1) {
      for (let x = SHAFT.x0; x <= SHAFT.x1; x += 1) place(x, y, z, B.AIR);
    }
  }

  // 5. The spiral stair around the shaft: one step down per step along, so the
  //    whole 300 m can be walked without a rope.
  const turns = 68;
  const radius = 11.4;
  for (let t = 0; t <= 300; t += 1) {
    const angle = Math.PI / 2 + (t / turns) * Math.PI * 2;
    const y = SURFACE_Y - t;
    if (y <= HEART_ROOM.y0) break;
    const cx = CAMP_X + Math.cos(angle) * radius;
    const cz = CAMP_Z + Math.sin(angle) * radius;
    const px = Math.floor(cx);
    const pz = Math.floor(cz);
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let h = 0; h < 4; h += 1) place(px + dx, y + h, pz + dz, B.AIR);
      }
    }
    // torch every so often, tucked against the outer wall
    if (t % 15 === 0) {
      const tx = Math.floor(CAMP_X + Math.cos(angle) * (radius + 0.8));
      const tz = Math.floor(CAMP_Z + Math.sin(angle) * (radius + 0.8));
      if (world.get(tx, y + 1, tz) === B.AIR) place(tx, y + 1, tz, B.TORCH);
    }
  }

  // 6. Lava: pools on the walk down through the Magma Heart, and a lake in the
  //    north half of the Heart's chamber.
  for (let y = 4; y < 56; y += 1) {
    for (let z = 0; z < SIZE_Z; z += 1) {
      for (let x = 0; x < SIZE_X; x += 1) {
        if (world.get(x, y, z) !== B.AIR) continue;
        if (world.get(x, y - 1, z) === B.AIR || world.get(x, y - 1, z) === B.LAVA) continue;
        if (noise.fbm2(x * 0.14 + 12, z * 0.14) > 0.56) place(x, y, z, B.LAVA);
      }
    }
  }
  //    Lava pools across the hall floor, in a moat round the Heart's plinth,
  //    but a dry corridor links the shaft's landing to the plinth.
  for (let z = HEART_ROOM.z0; z <= HEART_ROOM.z1; z += 1) {
    for (let x = HEART_ROOM.x0; x <= HEART_ROOM.x1; x += 1) {
      if (world.get(x, HEART_ROOM.y0, z) !== B.AIR) continue;
      if (world.get(x, HEART_ROOM.y0 - 1, z) === B.AIR) continue;
      const dry = Math.abs(x - CAMP_X) <= 1 && z >= CAMP_Z - 2 && z <= HEART.z - 1;
      if (dry) continue;
      const fromHeart = Math.hypot(x - HEART.x, z - HEART.z);
      const moat = fromHeart > 3.2 && fromHeart < 7.5;
      const pool = noise.fbm2(x * 0.16 + 30, z * 0.16) > 0.58;
      if (moat || pool) place(x, HEART_ROOM.y0, z, B.LAVA);
    }
  }

  // 7. The Heart itself, on a stepped obsidian plinth dressed with gold trim.
  for (let dz = -2; dz <= 2; dz += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const ring = Math.max(Math.abs(dx), Math.abs(dz));
      const x = HEART.x + dx;
      const z = HEART.z + dz;
      place(x, HEART_ROOM.y0, z, ring === 2 ? B.GOLD : B.OBSIDIAN);
      if (ring <= 1) {
        // Dark stone steps, with gold kept to the corner posts of each tier so
        // the plinth reads as a stepped base and not one gold slab.
        const corner = Math.abs(dx) === 1 && Math.abs(dz) === 1;
        place(x, HEART_ROOM.y0 + 1, z, corner ? B.GOLD : B.OBSIDIAN);
        place(x, HEART_ROOM.y0 + 2, z, corner ? B.GOLD : B.OBSIDIAN);
      }
    }
  }
  place(HEART.x, HEART.y, HEART.z, B.HEART);

  // Lava channels run out from the plinth in four arms, banked in obsidian, with
  // a dry walk south to the shaft's landing.
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    for (let r = 3; r <= 10; r += 1) {
      const x = HEART.x + dx * r;
      const z = HEART.z + dz * r;
      if (x < HEART_ROOM.x0 || x > HEART_ROOM.x1 || z < HEART_ROOM.z0 || z > HEART_ROOM.z1) break;
      if (world.get(x, HEART_ROOM.y0 - 1, z) === B.AIR) break;
      const dry = Math.abs(x - CAMP_X) <= 1 && z >= CAMP_Z - 2 && z <= HEART.z - 1;
      if (dry) continue;
      place(x, HEART_ROOM.y0, z, B.LAVA);
      place(x, HEART_ROOM.y0 - 1, z, B.OBSIDIAN);
    }
  }

  // Obsidian pillars and sconces around the hall, gold-banded under the lamps.
  for (const [px, pz] of [
    [HEART_ROOM.x0 + 2, HEART_ROOM.z0 + 2],
    [HEART_ROOM.x1 - 2, HEART_ROOM.z0 + 2],
    [HEART_ROOM.x0 + 2, HEART_ROOM.z1 - 2],
    [HEART_ROOM.x1 - 2, HEART_ROOM.z1 - 2],
  ]) {
    for (let y = HEART_ROOM.y0; y < HEART_ROOM.y1 - 1; y += 1) place(px, y, pz, B.OBSIDIAN);
    place(px, HEART_ROOM.y1 - 3, pz, B.GOLD);
    place(px, HEART_ROOM.y1 - 2, pz, B.GOLD);
    place(px, HEART_ROOM.y1 - 1, pz, B.LANTERN);
  }

  // Four braziers flanking the plinth, close enough to light the gem.
  for (const [bx, bz] of [
    [HEART.x - 6, HEART.z - 6],
    [HEART.x + 6, HEART.z - 6],
    [HEART.x - 6, HEART.z + 6],
    [HEART.x + 6, HEART.z + 6],
  ]) {
    for (let h = 0; h < 3; h += 1) place(bx, HEART_ROOM.y0 + h, bz, h === 1 ? B.GOLD : B.OBSIDIAN);
    place(bx, HEART_ROOM.y0 + 3, bz, B.LANTERN);
  }
  for (let x = HEART_ROOM.x0 + 2; x < HEART_ROOM.x1 - 1; x += 5) {
    place(x, HEART_ROOM.y0 + 4, HEART_ROOM.z0, B.TORCH);
    place(x, HEART_ROOM.y0 + 4, HEART_ROOM.z1, B.TORCH);
  }
  for (let z = HEART_ROOM.z0 + 2; z < HEART_ROOM.z1 - 1; z += 5) {
    place(HEART_ROOM.x0, HEART_ROOM.y0 + 4, z, B.TORCH);
    place(HEART_ROOM.x1, HEART_ROOM.y0 + 4, z, B.TORCH);
  }

  // 8. The camp: a wooden headframe over the shaft, lantern posts, crates, a tent.
  buildCamp(place, world);

  // 9. Torches down the shaft, so the drop glows from below at the title screen.
  for (let y = 296; y > HEART_ROOM.y1 + 6; y -= 11) {
    const side = (y / 11) % 2 < 1 ? SHAFT.x0 : SHAFT.x1;
    const other = side === SHAFT.x0 ? SHAFT.x1 : SHAFT.x0;
    place(side, y, CAMP_Z, B.TORCH);
    if (y % 22 === 0) place(other, y + 3, CAMP_Z, B.TORCH);
  }

  buildLight(world);
  return world;
}

/**
 * The worked sapphire vault in the Darkdeep: a squared chamber with two steps
 * down off the landing, a central pier, ledges cut along both walls and torch
 * sconces, so the room reads at the edge of the torchlight. A forked sapphire
 * seam breaks out of the pier's face and its whole south wall is untouched
 * dark stone past the light.
 */
const VAULT = {
  x0: 24,
  x1: 35,
  z0: 4,
  z1: 24,
  base: 164, // block layer under the sunken floor: its top is y = 165
  roof: 178, // first solid block of the roof
};

function buildVault(place) {
  const { x0, x1, z0, z1, base, roof } = VAULT;

  // A solid block of dark stone first, so the chamber is sealed against whatever
  // cave the noise cut through here; then the room itself is taken out of it.
  for (let y = base - 2; y <= roof + 1; y += 1) {
    for (let z = z0 - 1; z <= z1 + 1; z += 1) {
      for (let x = x0 - 1; x <= x1 + 1; x += 1) {
        place(x, y, z, B.DARKSTONE);
      }
    }
  }
  for (let y = base + 1; y < roof; y += 1) {
    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) {
        place(x, y, z, B.AIR);
      }
    }
  }

  // Two stone steps down off the landing, so the floor falls away from the eye.
  for (let z = 20; z <= z1; z += 1) {
    for (let x = x0; x <= x1; x += 1) {
      place(x, base + 2, z, B.DARKSTONE);
    }
  }
  for (let z = 18; z <= 19; z += 1) {
    for (let x = x0; x <= x1; x += 1) {
      place(x, base + 1, z, B.DARKSTONE);
    }
  }

  // The central pier: five blocks wide, carrying the roof, with the vein on it.
  for (let y = base + 1; y < roof; y += 1) {
    for (let z = 14; z <= 15; z += 1) {
      for (let x = 28; x <= 32; x += 1) {
        place(x, y, z, B.DARKSTONE);
      }
    }
  }

  // Ledges worked along both side walls, at shoulder height off the sunken floor.
  for (const wallX of [x0, x1]) {
    for (let z = 6; z <= 13; z += 1) {
      place(wallX, base + 4, z, B.DARKSTONE);
    }
  }

  // Torch sconces on the pier's face, either side of the seam: their light pools
  // on the seam and the step, and dies in the aisles before the back wall.
  place(28, base + 8, 16, B.TORCH);
  place(32, base + 8, 16, B.TORCH);
  // Wall torches by the landing, so the entry walls and the step read too.
  place(x0, base + 7, 20, B.TORCH);
  place(x1, base + 7, 20, B.TORCH);

  // The hero seam: a forked vein through the pier's south face.
  const seam = [
    [30, 8], [30, 7], [31, 7], [31, 6], [30, 6], [30, 5], [29, 5], [29, 4],
    [28, 4], [30, 4], [31, 4], [32, 5], [32, 6], [28, 6], [28, 2], [30, 2],
  ];
  for (const [x, h] of seam) place(x, base + h, 15, B.SAPPHIRE);
}

function carveHall(place, world) {
  const cleared = [];
  const { x0, x1, y0, y1, z0, z1 } = HEART_ROOM;
  for (let y = y0; y <= y1; y += 1) {
    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const corner =
          Math.min(x - x0, x1 - x) < 2 && Math.min(z - z0, z1 - z) < 2;
        if (corner && (y === y0 || y === y1)) continue;
        place(x, y, z, B.AIR);
        cleared.push(world.index(x, y, z));
      }
    }
  }
  return cleared;
}

function buildCamp(place, world) {
  // A flat, grassy meadow already exists; clear the sky above it.
  for (let z = 4; z < 36; z += 1) {
    for (let x = 4; x < 36; x += 1) {
      for (let y = STAND_Y; y < SURFACE_Y + 12; y += 1) place(x, y, z, B.AIR);
      place(x, SURFACE_Y, z, B.GRASS);
    }
  }

  // The wooden collar around the open shaft.
  for (let z = SHAFT.z0 - 1; z <= SHAFT.z1 + 1; z += 1) {
    for (let x = SHAFT.x0 - 1; x <= SHAFT.x1 + 1; x += 1) {
      const inShaft = x >= SHAFT.x0 && x <= SHAFT.x1 && z >= SHAFT.z0 && z <= SHAFT.z1;
      if (!inShaft) place(x, STAND_Y, z, B.PLANK);
    }
  }

  // Headframe: four timber legs, a beam crown, and a lantern hanging over the shaft.
  const legs = [
    [SHAFT.x0 - 1, SHAFT.z0 - 1],
    [SHAFT.x1 + 1, SHAFT.z0 - 1],
    [SHAFT.x0 - 1, SHAFT.z1 + 1],
    [SHAFT.x1 + 1, SHAFT.z1 + 1],
  ];
  for (const [x, z] of legs) {
    for (let y = STAND_Y + 1; y <= STAND_Y + 6; y += 1) place(x, y, z, B.WOOD);
  }
  for (let x = SHAFT.x0 - 1; x <= SHAFT.x1 + 1; x += 1) {
    place(x, STAND_Y + 7, SHAFT.z0 - 1, B.PLANK);
    place(x, STAND_Y + 7, SHAFT.z1 + 1, B.PLANK);
  }
  for (let z = SHAFT.z0 - 1; z <= SHAFT.z1 + 1; z += 1) {
    place(CAMP_X, STAND_Y + 7, z, B.PLANK);
  }
  place(CAMP_X, STAND_Y + 6, CAMP_Z, B.LANTERN);
  place(CAMP_X, STAND_Y + 7, CAMP_Z, B.PLANK);

  // A winch drum slung under the crown, with its rope running down the shaft.
  for (let x = SHAFT.x0 - 1; x <= SHAFT.x1 + 1; x += 1) place(x, STAND_Y + 5, CAMP_Z, B.PLANK);
  for (let y = STAND_Y + 2; y <= STAND_Y + 4; y += 1) place(SHAFT.x0 - 1, y, CAMP_Z, B.PLANK);
  for (let y = STAND_Y + 2; y <= STAND_Y + 4; y += 1) place(SHAFT.x1 + 1, y, CAMP_Z, B.PLANK);
  place(CAMP_X, STAND_Y + 4, CAMP_Z, B.WOOD);

  // Lantern posts marking the four corners of the camp.
  const posts = [
    [12, 12],
    [28, 12],
    [12, 28],
    [28, 28],
  ];
  for (const [x, z] of posts) {
    for (let y = STAND_Y; y <= STAND_Y + 2; y += 1) place(x, y, z, B.WOOD);
    place(x, STAND_Y + 3, z, B.LANTERN);
  }

  // Crates by the shaft.
  for (let dz = 0; dz < 2; dz += 1) {
    for (let dx = 0; dx < 3; dx += 1) {
      place(13 + dx, STAND_Y, 22 + dz, B.CRATE);
    }
  }
  place(13, STAND_Y + 1, 22, B.CRATE);

  // A ridge tent to the east.
  for (let dx = -3; dx <= 3; dx += 1) {
    for (let dz = -2; dz <= 2; dz += 1) {
      const height = 3 - Math.abs(dz);
      for (let h = 0; h < height; h += 1) place(26 + dx, STAND_Y + h, 14 + dz, B.TENT);
    }
  }

  // A few timber props left on the grass.
  place(24, STAND_Y, 27, B.WOOD);
  place(25, STAND_Y, 27, B.WOOD);
  place(24, STAND_Y + 1, 27, B.WOOD);

  // A worn dirt path from the south meadow up to the shaft collar.
  for (let z = 22; z <= 33; z += 1) {
    const x = 23 + (z % 3 === 0 ? 1 : 0);
    place(x, SURFACE_Y, z, B.DIRT);
    if (z % 2 === 0) place(x - 1, SURFACE_Y, z, B.DIRT);
  }
  for (let x = 22; x <= 24; x += 1) {
    place(x, SURFACE_Y, 21, B.DIRT);
    place(x, SURFACE_Y, 22, B.DIRT);
  }

  // A fence line around the south edge of the camp, with a gate for the path.
  for (let x = 8; x <= 32; x += 1) {
    if (x >= 21 && x <= 25) continue;
    if (x % 2 === 0) {
      place(x, STAND_Y, 34, B.WOOD);
      place(x, STAND_Y + 1, 34, B.WOOD);
    } else {
      place(x, STAND_Y + 1, 34, B.PLANK);
    }
  }
  for (let z = 26; z <= 34; z += 1) {
    if (z % 2 === 0) {
      place(8, STAND_Y, z, B.WOOD);
      place(8, STAND_Y + 1, z, B.WOOD);
    } else {
      place(8, STAND_Y + 1, z, B.PLANK);
    }
  }

  // A barrel by the crates, and a stack of cut planks by the path.
  place(15, STAND_Y, 25, B.CRATE);
  place(16, STAND_Y, 25, B.CRATE);
  place(15, STAND_Y + 1, 25, B.WOOD);
  place(16, STAND_Y + 1, 25, B.WOOD);
  for (let dx = 0; dx < 3; dx += 1) place(24 + dx, STAND_Y, 26, B.PLANK);
  place(24, STAND_Y + 1, 26, B.PLANK);
  place(25, STAND_Y + 1, 26, B.PLANK);

  // Lanterns slung from the headframe's crown beams over the shaft.
  place(SHAFT.x0, STAND_Y + 6, SHAFT.z0 - 1, B.LANTERN);
  place(SHAFT.x1, STAND_Y + 6, SHAFT.z0 - 1, B.LANTERN);
  place(SHAFT.x0, STAND_Y + 6, SHAFT.z1 + 1, B.LANTERN);
  place(SHAFT.x1, STAND_Y + 6, SHAFT.z1 + 1, B.LANTERN);
}
