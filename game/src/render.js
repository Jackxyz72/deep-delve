// Deep Delve — written fresh in the recorded recovery session of 2026-11-30.
// The renderer: one shader for every block face (baked light from the world,
// the player's own lantern, and a procedural grain per material), a dusk sky
// dome, a depth-driven fog, the warm column of light breathing out of the shaft,
// a tree line on the horizon, and the Heart's gem.

import { HEART_GEM, SHAFT } from './worldgen.js';

/** Deterministic 0..1 stream, so the horizon looks the same on every load. */
function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Push one open cone (a conifer silhouette) into flat position/colour arrays. */
function pushCone(pos, col, cx, cz, baseY, radius, height, rgb) {
  const segments = 6;
  for (let i = 0; i < segments; i += 1) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const x0 = cx + Math.cos(a0) * radius;
    const z0 = cz + Math.sin(a0) * radius;
    const x1 = cx + Math.cos(a1) * radius;
    const z1 = cz + Math.sin(a1) * radius;
    pos.push(x0, baseY, z0, x1, baseY, z1, cx, baseY + height, cz);
    const dark = 0.82;
    col.push(rgb[0] * dark, rgb[1] * dark, rgb[2] * dark);
    col.push(rgb[0] * dark, rgb[1] * dark, rgb[2] * dark);
    col.push(rgb[0], rgb[1], rgb[2]);
  }
}

export function createRenderer(canvas, THREE) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 700);

  const uniforms = {
    uPlayerPos: { value: new THREE.Vector3() },
    uPlayerRange: { value: 14 },
    uPlayerStrength: { value: 1.05 },
    uFogColor: { value: new THREE.Color(0x0b0f18) },
    uFogNear: { value: 46 },
    uFogFar: { value: 170 },
    uCam: { value: new THREE.Vector3() },
    // How much daylight reaches this depth: sunlight is dusky-warm up top and
    // gone once the shaft closes over your head.
    uWarm: { value: 1 },
    uSunTint: { value: new THREE.Color(0xffeee2) },
    uTime: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aLight;
      attribute float aGlow;
      attribute float aTex;
      attribute float aOre;
      attribute vec3 aOreColor;
      varying vec3 vColor;
      varying float vLight;
      varying float vGlow;
      varying float vTex;
      varying float vOre;
      varying vec3 vOreColor;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      void main() {
        vColor = aColor;
        vLight = aLight;
        vGlow = aGlow;
        vTex = aTex;
        vOre = aOre;
        vOreColor = aOreColor;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uPlayerPos;
      uniform float uPlayerRange;
      uniform float uPlayerStrength;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      uniform vec3 uCam;
      uniform float uWarm;
      uniform vec3 uSunTint;
      uniform float uTime;
      varying vec3 vColor;
      varying float vLight;
      varying float vGlow;
      varying float vTex;
      varying float vOre;
      varying vec3 vOreColor;
      varying vec3 vWorld;
      varying vec3 vNormalW;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec3 n = normalize(vNormalW);
        // Face-local coordinates in blocks, so the grain is continuous across
        // a wall instead of restarting at every cube.
        vec2 uv;
        if (abs(n.y) > 0.5) uv = vWorld.xz;
        else if (abs(n.x) > 0.5) uv = vWorld.zy;
        else uv = vWorld.xy;
        vec2 cell = fract(uv);

        float grain = vnoise(uv * 6.0);
        float fine = vnoise(uv * 19.0);
        float fleck = hash21(floor(uv * 24.0));
        float detail = 0.88 + 0.2 * grain + 0.1 * (fine - 0.5);
        detail += smoothstep(0.95, 1.0, fleck) * 0.09;
        detail -= smoothstep(0.05, 0.0, fleck) * 0.1;

        int tex = int(vTex + 0.5);

        if (tex == 1) { // grass: blades on the crown, a green lip over dirt on the sides
          if (n.y > 0.5) {
            detail = 0.72 + 0.34 * vnoise(uv * 5.0) + 0.12 * vnoise(uv * 23.0);
            detail += smoothstep(0.9, 1.0, hash21(floor(uv * 15.0))) * 0.14;
          } else {
            float lip = smoothstep(0.8, 0.98, cell.y);
            float dirt = 0.78 + 0.26 * vnoise(uv * 8.0) + 0.1 * (fine - 0.5);
            detail = mix(dirt, 0.92 + 0.28 * vnoise(uv * 15.0), lip);
          }
        } else if (tex == 2) { // dirt: loose crumbs
          detail = 0.8 + 0.34 * vnoise(uv * 7.0) + 0.14 * (fine - 0.5);
          detail -= smoothstep(0.2, 0.0, vnoise(uv * 12.0)) * 0.16;
        } else if (tex == 3) { // timber: long vertical grain and knots
          detail = 0.8 + 0.26 * vnoise(vec2(uv.x * 3.0, uv.y * 0.55));
          detail += 0.12 * (vnoise(vec2(uv.x * 17.0, uv.y * 1.3)) - 0.5);
          detail -= smoothstep(0.78, 1.0, vnoise(vec2(uv.x * 4.0, uv.y * 0.7) + 4.0)) * 0.22;
        } else if (tex == 4) { // planks: board seams and sawn grain
          float board = abs(fract(uv.y * 3.0 + 0.5) - 0.5) * 2.0;
          float seam = smoothstep(0.84, 1.0, board);
          detail = (0.9 + 0.18 * vnoise(vec2(uv.x * 2.4, uv.y * 8.0))) * (1.0 - 0.34 * seam);
          detail += smoothstep(0.97, 1.0, hash21(floor(uv * 21.0))) * 0.08;
        } else if (tex == 5) { // clay and sandstone: soft horizontal beds
          detail = 0.88 + 0.14 * vnoise(vec2(uv.x * 3.0, uv.y * 12.0));
          detail += 0.09 * sin(uv.y * 19.0 + vnoise(uv * 3.0) * 5.0);
          detail += 0.06 * (fine - 0.5);
        } else if (tex == 6) { // obsidian: dark glass with long streaks
          detail = 0.82 + 0.26 * vnoise(uv * 2.2) + 0.1 * (fine - 0.5);
          detail += 0.16 * smoothstep(0.72, 1.0, vnoise(vec2(uv.x * 1.4 + uv.y * 0.5, uv.y * 2.6)));
        } else if (tex == 7) { // tent canvas: woven cloth
          detail = 0.92 + 0.08 * sin(uv.x * 42.0) * sin(uv.y * 42.0);
          detail += 0.08 * (vnoise(uv * 6.0) - 0.5);
        } else if (tex == 8) { // metal trim: hammered, with a hot sparkle
          detail = 0.86 + 0.2 * vnoise(uv * 4.5);
          detail += smoothstep(0.93, 1.0, hash21(floor(uv * 31.0))) * 0.24;
        } else if (tex == 9) { // gravel and crag: big broken chunks
          float chunk = vnoise(uv * 3.1);
          detail = 0.6 + 0.72 * chunk + 0.14 * vnoise(uv * 9.0);
        } else if (tex == 10) { // lava, torch flame, the Heart itself
          // Two advecting flow fields over a slow swell, so a lava field reads
          // as one moving sheet of liquid rather than a grid of tinted tiles.
          float flow = vnoise(uv * 2.7 + vec2(uTime * 0.33, uTime * 0.21));
          float cross = vnoise(uv * 4.3 - vec2(uTime * 0.17, uTime * 0.29) + 13.0);
          float swell = vnoise(uv * 0.42 + vec2(uTime * 0.05, -uTime * 0.04));
          float crust = smoothstep(0.46, 0.78, vnoise(uv * 1.15 + vec2(11.0, 3.0) - vec2(uTime * 0.03)));
          detail = (0.62 + 0.5 * flow + 0.2 * cross) * (0.78 + 0.46 * swell);
          detail *= 1.0 - 0.42 * crust;
        } else if (tex == 11) { // bedrock: dead stone
          detail = 0.72 + 0.3 * vnoise(uv * 5.0) + 0.12 * (fine - 0.5);
        }

        // Edge shading: each face darkens a touch where it meets its neighbours,
        // which makes the block grid legible without a single texture file.
        // Glowing surfaces (lava, flame) keep their edges, so liquid has no grid.
        float edge = min(min(cell.x, 1.0 - cell.x), min(cell.y, 1.0 - cell.y));
        float edgeShade = 0.87 + 0.13 * smoothstep(0.0, 0.07, edge);
        detail *= mix(edgeShade, 1.0, clamp(vGlow, 0.0, 1.0) * 0.85);

        float d = distance(vWorld, uPlayerPos);
        float att = clamp(1.0 - d / uPlayerRange, 0.0, 1.0);
        float lantern = att * att * uPlayerStrength;
        float bright = max(vLight, lantern);
        bright = max(bright, vGlow * 0.92);

        vec3 col = vColor * detail * (0.035 + 0.965 * bright);
        // Sunlight up top is low and orange; torchlight deep down stays warm.
        col *= mix(vec3(1.0), uSunTint, clamp(vLight, 0.0, 1.0) * uWarm);

        // A hot seam riding the flow, so the brightest lava is never twice in the
        // same place and the field keeps moving between frames.
        if (tex == 10 && vGlow > 0.5) {
          float seam = smoothstep(0.55, 0.95, vnoise(uv * 1.9 + vec2(uTime * 0.25, -uTime * 0.18) + 21.0));
          col = mix(col, col * vec3(1.22, 1.02, 0.68), seam);
        }

        vec3 glowAdd = vec3(0.0);

        // Ore is a seam through the host rock, not paint on it: a thin, wandering
        // contour line of a warped noise field, forking now and then into
        // splinters, with the rest of the face left as the host's own stone.
        if (vOre > 0.5) {
          float warp = vnoise(uv * 1.6 + 5.0) - 0.5;
          vec2 p = uv + vec2(warp, -warp) * 0.8;
          float field = vnoise(p * 2.4) * 0.7 + vnoise(p * 5.3 + 9.0) * 0.3;
          float seam = 1.0 - smoothstep(0.006, 0.045, abs(field - 0.5));
          float splice = 1.0 - smoothstep(0.004, 0.03, abs(vnoise(p * 4.7 + 17.0) - 0.5));
          splice *= smoothstep(0.5, 0.78, vnoise(p * 1.2 + 2.0));
          float mask = clamp(seam + splice * 0.65, 0.0, 1.0);
          // A faint inner core, so the seam has depth rather than a flat stroke.
          float core = 1.0 - smoothstep(0.0, 0.014, abs(field - 0.5));
          vec3 ore = mix(vOreColor * 0.62, vOreColor, vnoise(uv * 12.0));
          col = mix(col, ore * (0.25 + 0.75 * bright), mask);
          glowAdd += vOreColor * (mask * 0.26 + core * 0.18);
        }

        col += glowAdd;

        float fog = smoothstep(uFogNear, uFogFar, distance(vWorld, uCam));
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  // Sky dome: dusk, deep blue overhead falling to a hot orange line at the
  // horizon, with the sun low in the north-west.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(520, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x141c42) },
        uMid: { value: new THREE.Color(0x4a3f6b) },
        uLow: { value: new THREE.Color(0xff9a52) },
        uSun: { value: new THREE.Color(0xffb066) },
        uSunDir: { value: new THREE.Vector3(-0.35, 0.1, -0.93).normalize() },
        uDim: { value: 1 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vDir = normalize(world.xyz - cameraPosition);
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uLow;
        uniform vec3 uSun;
        uniform vec3 uSunDir;
        uniform float uDim;
        varying vec3 vDir;
        void main() {
          float h = vDir.y;
          vec3 col = mix(uLow, uMid, smoothstep(0.0, 0.17, h));
          col = mix(col, uTop, smoothstep(0.17, 0.66, h));
          col = mix(col, uLow * 0.5, smoothstep(0.0, -0.22, h));
          col += uSun * exp(-abs(h) * 8.0) * 0.3;
          col += uSun * pow(max(dot(vDir, uSunDir), 0.0), 110.0) * 0.7;
          gl_FragColor = vec4(col * uDim, 1.0);
        }
      `,
    }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  // Far meadow: a wide, fog-bound plane just under the block tops, mottled by
  // procedural noise, so the 40 x 40 column reads as a meadow running to the
  // horizon rather than a table with a void around it.
  const farGround = new THREE.Mesh(
    new THREE.RingGeometry(19.5, 460, 72, 6),
    new THREE.ShaderMaterial({
      uniforms: {
        uFogColor: uniforms.uFogColor,
        uFogNear: uniforms.uFogNear,
        uFogFar: uniforms.uFogFar,
        uCam: uniforms.uCam,
        uColor: { value: new THREE.Color(0x44613a) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;
        uniform vec3 uCam;
        uniform vec3 uColor;
        varying vec3 vWorld;
        float hash21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
                     mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          float mottle = 0.82 + 0.34 * vnoise(vWorld.xz * 0.12) + 0.12 * vnoise(vWorld.xz * 0.6);
          vec3 col = uColor * mottle;
          float fog = smoothstep(uFogNear, uFogFar, distance(vWorld, uCam));
          gl_FragColor = vec4(mix(col, uFogColor, fog), 1.0);
        }
      `,
    }),
  );
  farGround.rotation.x = -Math.PI / 2;
  farGround.position.set(20, 307.9, 20);
  farGround.renderOrder = -5;
  scene.add(farGround);

  // The tree line and the hills behind it: dark silhouettes that break the flat
  // edge of the world and fade into the dusk haze.
  const treePos = [];
  const treeCol = [];
  const treeRnd = makeRandom(0x5eed);
  for (let i = 0; i < 170; i += 1) {
    const angle = treeRnd() * Math.PI * 2;
    const radius = 44 + treeRnd() * 116;
    const x = 20 + Math.cos(angle) * radius;
    const z = 20 + Math.sin(angle) * radius;
    const height = 6 + treeRnd() * 11;
    const width = 1.2 + treeRnd() * 1.9;
    const tint = 0.75 + treeRnd() * 0.4;
    const rgb = [0.09 * tint, 0.16 * tint, 0.12 * tint];
    for (let tier = 0; tier < 3; tier += 1) {
      const t = tier / 3;
      pushCone(
        treePos, treeCol,
        x, z,
        307.9 + height * t * 0.62,
        width * (1 - t * 0.55),
        height * 0.55,
        rgb,
      );
    }
  }
  // A low, hazy ridge far behind the trees, so the horizon is a soft dark band
  // instead of the hard edge of the meadow plane.
  for (let i = 0; i < 22; i += 1) {
    const angle = (i / 22) * Math.PI * 2 + treeRnd() * 0.25;
    const radius = 250 + treeRnd() * 130;
    pushCone(
      treePos, treeCol,
      20 + Math.cos(angle) * radius,
      20 + Math.sin(angle) * radius,
      306.5,
      55 + treeRnd() * 55,
      7 + treeRnd() * 13,
      [0.1, 0.13, 0.17],
    );
  }
  const treeGeo = new THREE.BufferGeometry();
  treeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(treePos), 3));
  treeGeo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(treeCol), 3));
  const treeLine = new THREE.Mesh(
    treeGeo,
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uFogColor: uniforms.uFogColor,
        uFogNear: uniforms.uFogNear,
        uFogFar: uniforms.uFogFar,
        uCam: uniforms.uCam,
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        varying vec3 vColor;
        varying vec3 vWorld;
        void main() {
          vColor = aColor;
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;
        uniform vec3 uCam;
        varying vec3 vColor;
        varying vec3 vWorld;
        void main() {
          float fog = smoothstep(uFogNear, uFogFar, distance(vWorld, uCam));
          gl_FragColor = vec4(mix(vColor, uFogColor, fog), 1.0);
        }
      `,
    }),
  );
  treeLine.frustumCulled = false;
  treeLine.renderOrder = -4;
  scene.add(treeLine);

  // The Heart: a cut gem — a tall, eight-faceted octahedron with a bright core,
  // hovering clear of its plinth — turning slowly.
  const heartGroup = new THREE.Group();
  heartGroup.position.set(HEART_GEM.x, HEART_GEM.y, HEART_GEM.z);

  // An octahedron with a shallow crown and a deep pavilion: eight kite facets,
  // a table-sized top and a pointed base, the profile of a cut stone.
  const gemGeo = new THREE.OctahedronGeometry(1, 0);
  {
    const pos = gemGeo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i);
      pos.setX(i, pos.getX(i) * 1.04);
      pos.setZ(i, pos.getZ(i) * 1.04);
      pos.setY(i, y >= 0 ? y * 0.86 : y * 1.9);
    }
    pos.needsUpdate = true;
  }
  const gemPos = gemGeo.attributes.position;
  const gemCol = new Float32Array(gemPos.count * 3);
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const keyLight = new THREE.Vector3(-0.4, 0.75, 0.5).normalize();
  for (let i = 0; i < gemPos.count; i += 3) {
    va.fromBufferAttribute(gemPos, i);
    vb.fromBufferAttribute(gemPos, i + 1);
    vc.fromBufferAttribute(gemPos, i + 2);
    e1.subVectors(vb, va);
    e2.subVectors(vc, va);
    nrm.crossVectors(e1, e2).normalize();
    // Steep facet contrast, plus a small fixed per-face wobble, so the stone
    // reads as cut glass instead of one flat silhouette.
    const facet = Math.abs(nrm.dot(keyLight));
    const shade = 0.12 + 0.88 * Math.pow(facet, 0.7);
    const wobble = 0.92 + 0.16 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1);
    const warm = (0.85 + 0.3 * Math.abs(nrm.y)) * wobble;
    for (let k = 0; k < 3; k += 1) {
      gemCol[(i + k) * 3] = Math.min(1, (1.05 * shade + 0.1) * warm);
      gemCol[(i + k) * 3 + 1] = Math.min(1, (0.42 * shade + 0.03) * warm);
      gemCol[(i + k) * 3 + 2] = Math.min(1, (0.8 * shade + 0.08) * warm);
    }
  }
  gemGeo.setAttribute('color', new THREE.BufferAttribute(gemCol, 3));
  const gem = new THREE.Mesh(
    gemGeo,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.96 }),
  );
  const coreGeo = new THREE.OctahedronGeometry(0.52, 0);
  coreGeo.scale(1.15, 1.5, 1.15);
  const core = new THREE.Mesh(
    coreGeo,
    new THREE.MeshBasicMaterial({ color: 0xffe4f6, transparent: true, opacity: 0.75 }),
  );
  heartGroup.add(gem, core);
  scene.add(heartGroup);

  // A soft halo, drawn from a generated canvas so no file is needed.
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 128;
  haloCanvas.height = 128;
  const ctx = haloCanvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,150,220,0.9)');
  grad.addColorStop(0.35, 'rgba(255,90,190,0.35)');
  grad.addColorStop(1, 'rgba(255,60,170,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(haloCanvas),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  halo.scale.set(11, 11, 1);
  halo.position.copy(heartGroup.position);
  scene.add(halo);

  // The column of warm light breathing out of the shaft: a bright throat down
  // the shaft, a cone spilling above the mouth, and a haze sprite on the collar.
  const columnUniforms = {
    uTime: uniforms.uTime,
    uColor: { value: new THREE.Color(0xffb066) },
    uBase: { value: 0 },
    uTop: { value: 1 },
    uIntensity: { value: 1 },
  };
  const columnMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: columnUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uBase;
      uniform float uTop;
      uniform float uIntensity;
      varying vec3 vWorld;
      void main() {
        float h = clamp((vWorld.y - uBase) / (uTop - uBase), 0.0, 1.0);
        float fade = pow(1.0 - h, 1.5) * uIntensity;
        float flicker = 0.85 + 0.15 * sin(uTime * 2.3 + vWorld.y * 0.8 + vWorld.x);
        float alpha = fade * flicker;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
  });

  const shaftX = (SHAFT.x0 + SHAFT.x1) / 2 + 0.5;
  const shaftZ = (SHAFT.z0 + SHAFT.z1) / 2 + 0.5;

  const spill = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 1.5, 20, 24, 1, true), columnMaterial);
  spill.position.set(shaftX, 322, shaftZ);
  spill.renderOrder = 6;
  scene.add(spill);

  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 30, 18, 1, true), columnMaterial);
  beam.position.set(shaftX, 318, shaftZ);
  beam.renderOrder = 7;
  scene.add(beam);

  const throat = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 0.85, 26, 18, 1, true), columnMaterial);
  throat.position.set(shaftX, 294, shaftZ);
  throat.renderOrder = 6;
  scene.add(throat);

  const collarCanvas = document.createElement('canvas');
  collarCanvas.width = 128;
  collarCanvas.height = 128;
  const collarCtx = collarCanvas.getContext('2d');
  const collarGrad = collarCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
  collarGrad.addColorStop(0, 'rgba(255,226,175,0.95)');
  collarGrad.addColorStop(0.35, 'rgba(255,170,90,0.45)');
  collarGrad.addColorStop(1, 'rgba(255,120,40,0)');
  collarCtx.fillStyle = collarGrad;
  collarCtx.fillRect(0, 0, 128, 128);
  const shaftGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(collarCanvas),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
    }),
  );
  shaftGlow.scale.set(13, 9, 1);
  shaftGlow.position.set(shaftX, 309.5, shaftZ);
  shaftGlow.renderOrder = 7;
  scene.add(shaftGlow);

  // Outline of the aimed block.
  const outline = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.005, 1.005, 1.005)),
    new THREE.LineBasicMaterial({ color: 0xfff2c4, transparent: true, opacity: 0.65 }),
  );
  outline.visible = false;
  scene.add(outline);

  const effects = new THREE.Group();
  scene.add(effects);

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  function setView(position, yaw, pitch) {
    camera.position.set(position.x, position.y, position.z);
    euler.set(pitch, yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(euler);
    camera.updateMatrixWorld();
    sky.position.copy(camera.position);
    uniforms.uCam.value.copy(camera.position);
    uniforms.uPlayerPos.value.copy(camera.position);
  }

  function setTarget(voxel) {
    if (!voxel) {
      outline.visible = false;
      return;
    }
    outline.position.set(voxel.x + 0.5, voxel.y + 0.5, voxel.z + 0.5);
    outline.visible = true;
  }

  const hazeColor = new THREE.Color(0xb98a63);
  const deepColor = new THREE.Color(0x05070b);

  function setDepth(depth, torchScale = 1) {
    // 0 at the meadow, 1 once the sky is a memory.
    const t = Math.min(1, Math.max(0, depth / 40));
    uniforms.uFogColor.value.copy(hazeColor).lerp(deepColor, t);
    uniforms.uFogNear.value = 46 - 40 * t;
    uniforms.uFogFar.value = 170 - 122 * t;
    uniforms.uPlayerStrength.value = 1.05 * torchScale;
    uniforms.uWarm.value = 1 - t;
    sky.material.uniforms.uDim.value = 1 - 0.97 * t;
    heartGroup.visible = true;
    halo.material.opacity = 0.55 + 0.15 * Math.sin(performance.now() * 0.002);
  }

  function updateHeart(dt) {
    heartGroup.rotation.y += dt * 0.35;
    heartGroup.position.y = HEART_GEM.y + Math.sin(performance.now() * 0.0012) * 0.16;
    halo.position.copy(heartGroup.position);
  }

  function draw() {
    uniforms.uTime.value = performance.now() * 0.001;
    renderer.render(scene, camera);
  }

  return {
    renderer,
    scene,
    camera,
    material,
    uniforms,
    effects,
    heart: heartGroup,
    resize,
    setView,
    setTarget,
    setDepth,
    updateHeart,
    draw,
  };
}
