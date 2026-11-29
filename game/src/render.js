// The renderer: one shader for every block face (baked light from the world,
// plus the player's own lantern), a sky dome, a depth-driven fog, the Heart's
// gem, and the outline around whatever block is being aimed at.

import { HEART, SHAFT } from './worldgen.js';

export function createRenderer(canvas, THREE) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 600);

  const uniforms = {
    uPlayerPos: { value: new THREE.Vector3() },
    uPlayerRange: { value: 14 },
    uPlayerStrength: { value: 1.05 },
    uFogColor: { value: new THREE.Color(0x0b0f18) },
    uFogNear: { value: 34 },
    uFogFar: { value: 110 },
    uCam: { value: new THREE.Vector3() },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aLight;
      attribute float aGlow;
      varying vec3 vColor;
      varying float vLight;
      varying float vGlow;
      varying vec3 vWorld;
      void main() {
        vColor = aColor;
        vLight = aLight;
        vGlow = aGlow;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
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
      varying vec3 vColor;
      varying float vLight;
      varying float vGlow;
      varying vec3 vWorld;
      void main() {
        float d = distance(vWorld, uPlayerPos);
        float att = clamp(1.0 - d / uPlayerRange, 0.0, 1.0);
        float lantern = att * att * uPlayerStrength;
        float bright = max(vLight, lantern);
        bright = max(bright, vGlow * 0.92);
        vec3 col = vColor * (0.035 + 0.965 * bright);
        float fog = smoothstep(uFogNear, uFogFar, distance(vWorld, uCam));
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  // Sky dome.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(420, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x2f6fae) },
        uMid: { value: new THREE.Color(0x9dc4e4) },
        uLow: { value: new THREE.Color(0xbcd3e2) },
        uDim: { value: 1 },
      },
      vertexShader: /* glsl */ `
        varying float vH;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vH = normalize(world.xyz - cameraPosition).y;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uLow;
        uniform float uDim;
        varying float vH;
        void main() {
          vec3 col = mix(uLow, uMid, smoothstep(-0.05, 0.25, vH));
          col = mix(col, uTop, smoothstep(0.25, 0.85, vH));
          gl_FragColor = vec4(col * uDim, 1.0);
        }
      `,
    }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  // Far meadow: a wide, fog-bound plane just under the block tops, so the
  // 40 x 40 column reads as a meadow running to the horizon rather than a table
  // with a void around it.
  const farGround = new THREE.Mesh(
    new THREE.RingGeometry(19.5, 380, 64),
    new THREE.ShaderMaterial({
      uniforms: {
        uFogColor: uniforms.uFogColor,
        uFogNear: uniforms.uFogNear,
        uFogFar: uniforms.uFogFar,
        uCam: uniforms.uCam,
        uColor: { value: new THREE.Color(0x5b9742) },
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
        void main() {
          float fog = smoothstep(uFogNear, uFogFar, distance(vWorld, uCam));
          gl_FragColor = vec4(mix(uColor, uFogColor, fog), 1.0);
        }
      `,
    }),
  );
  farGround.rotation.x = -Math.PI / 2;
  farGround.position.set(20, 307.9, 20);
  farGround.renderOrder = -5;
  scene.add(farGround);

  // The Heart: a big gem on its plinth, turning slowly.
  const heartGroup = new THREE.Group();
  heartGroup.position.set(HEART.x + 0.5, HEART.y + 0.35, HEART.z + 0.5);
  const gem = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.15, 0),
    new THREE.MeshBasicMaterial({ color: 0xff5fbe }),
  );
  const shell = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.42, 0),
    new THREE.MeshBasicMaterial({ color: 0xffc2e6, wireframe: true, transparent: true, opacity: 0.45 }),
  );
  heartGroup.add(gem, shell);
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
  halo.scale.set(9, 9, 1);
  halo.position.copy(heartGroup.position);
  scene.add(halo);

  // A warm haze over the shaft mouth, so the drop reads as lit from below.
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 64;
  glowCanvas.height = 64;
  const glowCtx = glowCanvas.getContext('2d');
  const glowGrad = glowCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glowGrad.addColorStop(0, 'rgba(255,205,130,0.85)');
  glowGrad.addColorStop(0.5, 'rgba(255,150,70,0.3)');
  glowGrad.addColorStop(1, 'rgba(255,120,40,0)');
  glowCtx.fillStyle = glowGrad;
  glowCtx.fillRect(0, 0, 64, 64);
  const shaftGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(glowCanvas),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0.7,
    }),
  );
  shaftGlow.scale.set(10, 10, 1);
  shaftGlow.position.set(
    (SHAFT.x0 + SHAFT.x1) / 2 + 0.5,
    303.5,
    (SHAFT.z0 + SHAFT.z1) / 2 + 0.5,
  );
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

  const hazeColor = new THREE.Color(0xa9c4d8);
  const deepColor = new THREE.Color(0x05070b);

  function setDepth(depth, torchScale = 1) {
    // 0 at the meadow, 1 once the sky is a memory.
    const t = Math.min(1, Math.max(0, depth / 40));
    uniforms.uFogColor.value.copy(hazeColor).lerp(deepColor, t);
    uniforms.uFogNear.value = 22 - 16 * t;
    uniforms.uFogFar.value = 110 - 62 * t;
    uniforms.uPlayerStrength.value = 1.05 * torchScale;
    sky.material.uniforms.uDim.value = 1 - 0.97 * t;
    heartGroup.visible = true;
    halo.material.opacity = 0.55 + 0.15 * Math.sin(performance.now() * 0.002);
  }

  function updateHeart(dt) {
    heartGroup.rotation.y += dt * 0.35;
    heartGroup.position.y = HEART.y + 0.35 + Math.sin(performance.now() * 0.0012) * 0.12;
    halo.position.copy(heartGroup.position);
  }

  function draw() {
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
