// =============================================================
//  Renderização: cena three.js, shaders dos blocos, céu, sol/lua,
//  estrelas, nuvens, contorno do bloco mirado, partículas e mão.
// =============================================================
import * as THREE from '../lib/three.min.js';
import { BLOCKS, R, TEX, ATLAS_COLS, ATLAS_SIZE, TILE } from './blocks.js';
import { createAtlas } from './textures.js';
import { ITEMS } from './items.js';
import { mulberry32 } from './noise.js';

const UV_TILE = TILE * 16;

const CHUNK_VERT = /* glsl */`
  attribute vec2 aUv;
  attribute vec4 aLight;
  attribute vec4 aTint;
  uniform float uSkyLight;
  uniform vec3 uSkyTint;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uTime;
  uniform float uMinLight;
  uniform float uGamma;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vFog;
  varying float vFlag;
  float curve(float l) { return l / (3.0 * (1.0 - l) + 1.0); }
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    vUv = aUv / 8192.0;
    float sky = clamp(aLight.x / 240.0, 0.0, 1.0) * uSkyLight;
    float blk = clamp(aLight.y / 240.0, 0.0, 1.0);
    float shade = aLight.z / 255.0;
    vec3 skyC = curve(sky) * uSkyTint;
    vec3 blkC = curve(blk) * vec3(1.0, 0.88, 0.7);
    vec3 light = max(max(skyC, blkC), vec3(uMinLight));
    light = pow(light, vec3(uGamma));
    vFlag = aLight.w;
    if (vFlag > 1.5) light = vec3(1.0);
    vColor = light * shade * aTint.rgb;
    if (vFlag > 0.5 && vFlag < 1.5) {
      vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
      vColor *= 0.92 + 0.08 * sin(uTime * 2.0 + wp.x * 0.7 + wp.z * 0.5);
    }
    vFog = smoothstep(uFogNear, uFogFar, length(mv.xyz));
  }
`;
const CHUNK_FRAG = /* glsl */`
  uniform sampler2D uAtlas;
  uniform vec3 uFogColor;
  uniform float uAlphaTest;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vFog;
  varying float vFlag;
  void main() {
    vec4 t = texture2D(uAtlas, vUv);
    if (t.a < uAlphaTest) discard;
    vec3 c = t.rgb * vColor;
    c = mix(c, uFogColor, vFog);
    gl_FragColor = vec4(c, t.a);
  }
`;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    this.gl.autoClear = false;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.05, 1200);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.time = 0;
    this.chunkVert = CHUNK_VERT;
    this.chunkFrag = CHUNK_FRAG;

    // Atlas de texturas
    this.atlasCanvas = createAtlas();
    const tex = new THREE.CanvasTexture(this.atlasCanvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.flipY = false;
    tex.colorSpace = THREE.NoColorSpace;
    this.atlas = tex;

    this.uniforms = {
      uAtlas: { value: tex },
      uSkyLight: { value: 1 },
      uSkyTint: { value: new THREE.Color(1, 1, 1) },
      uFogColor: { value: new THREE.Color(0.75, 0.85, 1) },
      uFogNear: { value: 60 },
      uFogFar: { value: 100 },
      uTime: { value: 0 },
      uMinLight: { value: 0.035 },
      uGamma: { value: 1 },
    };
    const mk = (alphaTest, extra = {}) => new THREE.ShaderMaterial({
      vertexShader: CHUNK_VERT,
      fragmentShader: CHUNK_FRAG,
      uniforms: { ...this.uniforms, uAlphaTest: { value: alphaTest } },
      ...extra,
    });
    this.matOpaque = mk(0.0);
    this.matCutout = mk(0.5, { side: THREE.DoubleSide });
    this.matTrans = mk(0.02, { transparent: true, depthWrite: true });

    this.chunkGroup = new THREE.Group();
    this.scene.add(this.chunkGroup);

    this.buildSky();
    this.buildCelestial();
    this.buildStars();
    this.buildClouds();
    this.buildHighlight();
    this.buildParticles();
    this.buildHand();
    this.buildPlayerModel();

    this.underwater = false;
    this.dayFactor = 1;
    this.settings = { renderDistance: 6, clouds: true, fov: 70 };
    this.resize();
  }

  // Brilho (0 = sombrio, 1 = claro)
  setBrightness(v) {
    this.uniforms.uMinLight.value = 0.02 + 0.1 * v;
    this.uniforms.uGamma.value = 1.15 - 0.45 * v;
  }

  // ---------- Malhas de chunk ----------
  makeChunkMesh(g, kind, cx, cz, yTop) {
    if (!g || !g.index.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(g.pos, 3));
    geo.setAttribute('aUv', new THREE.BufferAttribute(g.uv, 2));
    geo.setAttribute('aLight', new THREE.BufferAttribute(g.light, 4));
    geo.setAttribute('aTint', new THREE.BufferAttribute(g.tint, 4, true));
    geo.setIndex(new THREE.BufferAttribute(g.index, 1));
    const hy = (yTop + 1) * 8;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(128, hy, 128), Math.sqrt(128 * 128 * 2 + hy * hy));
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(256, hy * 2, 256));
    const mat = kind === 0 ? this.matOpaque : kind === 1 ? this.matCutout : this.matTrans;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx * 16, 0, cz * 16);
    mesh.scale.setScalar(1 / 16);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.renderOrder = kind === 2 ? 2 : 0;
    this.chunkGroup.add(mesh);
    return mesh;
  }
  disposeMesh(m) {
    if (!m) return;
    this.chunkGroup.remove(m);
    m.geometry.dispose();
  }

  // ---------- Céu ----------
  buildSky() {
    const geo = new THREE.SphereGeometry(500, 24, 12);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false,
      uniforms: {
        uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(1, 0, 0) }, uSunset: { value: 0 }, uVoid: { value: new THREE.Color(0.05, 0.05, 0.1) },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform float uSunset; uniform vec3 uVoid; varying vec3 vDir;
        void main(){
          float h = vDir.y;
          vec3 c = mix(uHorizon, uTop, smoothstep(-0.02, 0.4, h));
          if (h < -0.02) c = mix(uHorizon, uVoid, smoothstep(-0.55, -1.0, h) * 0.6);
          float s = max(0.0, dot(normalize(vec3(vDir.x, 0.0, vDir.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))));
          c = mix(c, vec3(1.0, 0.55, 0.25), uSunset * pow(s, 6.0) * (1.0 - smoothstep(0.0, 0.45, abs(h))) * 0.85);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(geo, this.skyMat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  buildCelestial() {
    const mkTex = (draw) => {
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const ctx = c.getContext('2d'); draw(ctx);
      const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const sunTex = mkTex((ctx) => {
      ctx.fillStyle = 'rgba(255,220,120,0.35)'; ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = 'rgba(255,240,170,0.7)'; ctx.fillRect(4, 4, 24, 24);
      ctx.fillStyle = '#fffbe0'; ctx.fillRect(8, 8, 16, 16);
    });
    const moonTex = mkTex((ctx) => {
      ctx.fillStyle = 'rgba(200,210,240,0.25)'; ctx.fillRect(4, 4, 24, 24);
      ctx.fillStyle = '#e8ecf4'; ctx.fillRect(8, 8, 16, 16);
      ctx.fillStyle = '#b8bfd0'; ctx.fillRect(11, 10, 4, 4); ctx.fillRect(18, 16, 3, 3); ctx.fillRect(12, 18, 2, 2); ctx.fillRect(19, 10, 2, 2);
    });
    const mat = (t) => new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
    this.celestial = new THREE.Group();
    const sun = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), mat(sunTex));
    sun.position.set(0, 0, 0); sun.rotation.y = -Math.PI / 2; sun.position.x = 420;
    const moon = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), mat(moonTex));
    moon.rotation.y = Math.PI / 2; moon.position.x = -420;
    this.sun = sun; this.moon = moon;
    this.celestial.add(sun, moon);
    this.celestial.renderOrder = -9;
    sun.renderOrder = moon.renderOrder = -9;
    this.scene.add(this.celestial);
  }

  buildStars() {
    const rnd = mulberry32(4242);
    const pos = [];
    for (let i = 0; i < 900; i++) {
      const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      pos.push(Math.cos(a) * r * 450, u * 450, Math.sin(a) * r * 450);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false });
    this.stars = new THREE.Points(geo, this.starMat);
    this.stars.renderOrder = -9;
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
  }

  buildClouds() {
    const N = 32, CELL = 12, H = 4;
    const rnd = mulberry32(777);
    let grid = new Float32Array(N * N).map(() => rnd());
    for (let pass = 0; pass < 2; pass++) {
      const g2 = new Float32Array(N * N);
      for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
        let s = 0;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) s += grid[((x + dx + N) % N) + ((z + dz + N) % N) * N];
        g2[x + z * N] = s / 9;
      }
      grid = g2;
    }
    const filled = (x, z) => grid[((x + N) % N) + ((z + N) % N) * N] > 0.52;
    const pos = [], col = [];
    const quad = (a, b, c, d, br) => {
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      for (let i = 0; i < 6; i++) col.push(br, br, br);
    };
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      if (!filled(x, z)) continue;
      const x0 = x * CELL, x1 = x0 + CELL, z0 = z * CELL, z1 = z0 + CELL, y0 = 0, y1 = H;
      quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 1.0);
      quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0.72);
      if (!filled(x + 1, z)) quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 0.82);
      if (!filled(x - 1, z)) quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], 0.82);
      if (!filled(x, z + 1)) quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0.9);
      if (!filled(x, z - 1)) quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0.9);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.cloudMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, fog: false, side: THREE.FrontSide });
    this.clouds = new THREE.Group();
    this.cloudPeriod = N * CELL;
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(geo, this.cloudMat);
      m.renderOrder = 3;
      m.frustumCulled = false;
      this.clouds.add(m);
    }
    this.clouds.position.y = 122;
    this.scene.add(this.clouds);
  }

  buildHighlight() {
    const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    this.highlight = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55 }));
    this.highlight.visible = false;
    this.highlight.renderOrder = 5;
    this.scene.add(this.highlight);
  }

  setHighlight(hit) {
    if (!hit) { this.highlight.visible = false; return; }
    const b = BLOCKS[hit.id];
    let sx = 1, sy = 1, sz = 1, oy = 0;
    if (b.render === R.CROSS) { sx = sz = 0.8; sy = 0.85; oy = -0.075; }
    else if (b.render === R.TORCH) { sx = sz = 0.2; sy = 0.65; oy = -0.175; }
    this.highlight.scale.set(sx + 0.004, sy + 0.004, sz + 0.004);
    this.highlight.position.set(hit.x + 0.5, hit.y + 0.5 + oy, hit.z + 0.5);
    this.highlight.visible = true;
  }

  // ---------- Partículas ----------
  buildParticles() {
    this.maxParticles = 320;
    this.particles = [];
    const geo = new THREE.BufferGeometry();
    this.pPos = new Float32Array(this.maxParticles * 4 * 3);
    this.pUv = new Float32Array(this.maxParticles * 4 * 2);
    this.pCol = new Float32Array(this.maxParticles * 4 * 3);
    const idx = new Uint16Array(this.maxParticles * 6);
    for (let i = 0; i < this.maxParticles; i++) {
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.pUv, 2).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uAtlas: this.uniforms.uAtlas, uFogColor: this.uniforms.uFogColor, uFogNear: this.uniforms.uFogNear, uFogFar: this.uniforms.uFogFar },
      vertexShader: `attribute vec3 color; varying vec2 vUv; varying vec3 vC; varying float vFog; uniform float uFogNear; uniform float uFogFar;
        void main(){ vUv = uv; vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); vFog = smoothstep(uFogNear,uFogFar,length(mv.xyz)); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uAtlas; uniform vec3 uFogColor; varying vec2 vUv; varying vec3 vC; varying float vFog;
        void main(){ vec4 t = texture2D(uAtlas, vUv); if (t.a < 0.5) discard; gl_FragColor = vec4(mix(t.rgb*vC, uFogColor, vFog), 1.0); }`,
    });
    this.pMesh = new THREE.Mesh(geo, mat);
    this.pMesh.frustumCulled = false;
    this.scene.add(this.pMesh);
  }

  spawnBreakParticles(x, y, z, id, brightness = 1, tint = null, itemId = 0) {
    const b = itemId ? { faces: [ITEMS[itemId] ? ITEMS[itemId].tile : 0], render: R.ITEM } : BLOCKS[id];
    if (!b || b.render === R.NONE) return;
    const tile = b.faces[0];
    const col = tile % ATLAS_COLS, row = Math.floor(tile / ATLAS_COLS);
    const t = tint || (b.tint === 'grass' ? [0.57, 0.74, 0.35] : b.tint === 'foliage' ? [0.47, 0.67, 0.18] : b.tint === 'birch' ? [0.5, 0.65, 0.33] : b.tint === 'spruce' ? [0.38, 0.6, 0.38] : [1, 1, 1]);
    const useT = b.tintFaces ? [1, 1, 1] : t;
    for (let i = 0; i < 26; i++) {
      if (this.particles.length >= this.maxParticles) this.particles.shift();
      const ox = Math.random(), oy = Math.random(), oz = Math.random();
      const pu = Math.floor(Math.random() * 12), pv = Math.floor(Math.random() * 12);
      this.particles.push({
        x: x + ox, y: y + oy, z: z + oz,
        vx: (ox - 0.5) * 4, vy: Math.random() * 3 + 1, vz: (oz - 0.5) * 4,
        life: 0.5 + Math.random() * 0.6,
        size: 0.08 + Math.random() * 0.06,
        u0: (col * 16 + pu) / ATLAS_SIZE, v0: (row * 16 + pv) / ATLAS_SIZE, du: 4 / ATLAS_SIZE,
        c: [useT[0] * brightness, useT[1] * brightness, useT[2] * brightness],
      });
    }
  }

  // Chama e fumacinha de tochas e fornalhas acesas
  spawnFlame(x, y, z, smoke = true) {
    const tile = TEX.indexOf('white_wool');
    const col = tile % ATLAS_COLS, row = Math.floor(tile / ATLAS_COLS);
    const base = { u0: (col * 16 + 4) / ATLAS_SIZE, v0: (row * 16 + 4) / ATLAS_SIZE, du: 4 / ATLAS_SIZE, drag: true };
    if (this.particles.length >= this.maxParticles) return;
    this.particles.push({ ...base, x: x + (Math.random() - 0.5) * 0.06, y, z: z + (Math.random() - 0.5) * 0.06, vx: 0, vy: 0.25, vz: 0, life: 0.35, size: 0.07, grav: -0.02, c: [1.4, 0.75, 0.2] });
    if (smoke && Math.random() < 0.5) this.particles.push({ ...base, x, y: y + 0.12, z, vx: (Math.random() - 0.5) * 0.15, vy: 0.5 + Math.random() * 0.3, vz: (Math.random() - 0.5) * 0.15, life: 0.9 + Math.random() * 0.6, size: 0.06 + Math.random() * 0.05, grav: -0.01, c: [0.35, 0.35, 0.35] });
  }

  spawnSmoke(x, y, z, n = 20) {
    const tile = TEX.indexOf('white_wool');
    const col = tile % ATLAS_COLS, row = Math.floor(tile / ATLAS_COLS);
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= this.maxParticles) this.particles.shift();
      const g = 0.45 + Math.random() * 0.4;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 1.6, y: y + (Math.random() - 0.5) * 1.2, z: z + (Math.random() - 0.5) * 1.6,
        vx: (Math.random() - 0.5) * 2, vy: 0.8 + Math.random() * 1.5, vz: (Math.random() - 0.5) * 2,
        life: 0.8 + Math.random() * 0.9, size: 0.14 + Math.random() * 0.16, grav: -0.05, drag: true,
        u0: (col * 16 + 4) / ATLAS_SIZE, v0: (row * 16 + 4) / ATLAS_SIZE, du: 4 / ATLAS_SIZE, c: [g, g, g],
      });
    }
  }

  updateParticles(dt, world) {
    const cam = this.camera;
    const right = new THREE.Vector3(), up = new THREE.Vector3();
    cam.matrixWorld.extractBasis(right, up, new THREE.Vector3());
    let n = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      p.vy -= 16 * dt * (p.grav ?? 1);
      if (p.drag) { p.vx *= 1 - dt * 2; p.vz *= 1 - dt * 2; }
      const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt, nz = p.z + p.vz * dt;
      if (world && world.isSolid(Math.floor(nx), Math.floor(ny), Math.floor(nz))) {
        p.vx *= 0.3; p.vz *= 0.3; p.vy = 0;
      } else { p.x = nx; p.y = ny; p.z = nz; }
    }
    for (const p of this.particles) {
      const s = p.size;
      const rx = right.x * s, ry = right.y * s, rz = right.z * s;
      const ux = up.x * s, uy = up.y * s, uz = up.z * s;
      const o = n * 12;
      this.pPos.set([
        p.x - rx - ux, p.y - ry - uy, p.z - rz - uz,
        p.x + rx - ux, p.y + ry - uy, p.z + rz - uz,
        p.x + rx + ux, p.y + ry + uy, p.z + rz + uz,
        p.x - rx + ux, p.y - ry + uy, p.z - rz + uz,
      ], o);
      this.pUv.set([p.u0, p.v0 + p.du, p.u0 + p.du, p.v0 + p.du, p.u0 + p.du, p.v0, p.u0, p.v0], n * 8);
      for (let k = 0; k < 4; k++) this.pCol.set(p.c, n * 12 + k * 3);
      n++;
    }
    const geo = this.pMesh.geometry;
    geo.setDrawRange(0, n * 6);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.uv.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    this.pMesh.visible = n > 0;
  }

  // ---------- Mão / item segurado ----------
  buildHand() {
    this.handScene = new THREE.Scene();
    this.handCamera = new THREE.PerspectiveCamera(70, 1, 0.01, 10);
    this.handMat = new THREE.ShaderMaterial({
      vertexShader: CHUNK_VERT, fragmentShader: CHUNK_FRAG,
      uniforms: {
        ...this.uniforms,
        uFogNear: { value: 1000 }, uFogFar: { value: 2000 },
        uSkyLight: { value: 1 }, uAlphaTest: { value: 0.5 }, uMinLight: { value: 0.42 },
      },
      side: THREE.DoubleSide,
    });
    this.handMesh = null;
    this.handPivot = new THREE.Group();
    this.handScene.add(this.handPivot);
    this.swing = 0;
    this.handId = -1;
    this.equip = 1;
  }

  // Geometria de um bloco solto (mão, TNT acesa). Retorna { geo, flat }
  blockGeometry(id) {
    const b = id >= 1024 ? { render: R.ITEM, faces: [ITEMS[id] ? ITEMS[id].tile : 0], tint: null } : BLOCKS[id];
    const pos = [], uv = [], light = [], tint = [];
    const tintC = b.tint === 'grass' ? [145, 189, 89] : b.tint === 'foliage' ? [119, 171, 47] : b.tint === 'birch' ? [128, 167, 85] : b.tint === 'spruce' ? [97, 153, 97] : [255, 255, 255];
    const tileUV = (tile) => [(tile % ATLAS_COLS) * UV_TILE, Math.floor(tile / ATLAS_COLS) * UV_TILE];
    const push = (p, u, sh, t) => { pos.push(...p); uv.push(...u); light.push(240, 0, sh, 0); tint.push(...t, 255); };
    const flatTile = b.itemIcon ? TEX.indexOf(b.itemIcon) : (b.render === R.CROSS || b.render === R.TORCH || b.render === R.ITEM) ? b.faces[0] : -1;
    if (flatTile >= 0) {
      const [tu, tv] = tileUV(flatTile);
      const t = b.tint && !b.itemIcon ? tintC : [255, 255, 255];
      push([0, 0, 0], [tu, tv + UV_TILE], 255, t); push([1, 0, 0], [tu + UV_TILE, tv + UV_TILE], 255, t);
      push([1, 1, 0], [tu + UV_TILE, tv], 255, t); push([0, 1, 0], [tu, tv], 255, t);
    } else {
      const F = [
        [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
        [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
        [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
      ];
      const SH = [153, 153, 255, 128, 204, 204];
      const boxes = b.boxes ? b.boxes.map((bx) => ({ B: bx.b, tile: bx.tile })) : [{ B: [0, 0, 0, 16, 16, 16], tile: null }];
      for (const { B, tile } of boxes) for (let f = 0; f < 6; f++) {
        const [tu, tv] = tileUV(tile ?? b.faces[f]);
        const t = (b.tint && (!b.tintFaces || b.tintFaces.includes(f))) ? tintC : [255, 255, 255];
        for (let k = 0; k < 4; k++) {
          const q = F[f][k];
          const vx = q[0] ? B[3] : B[0], vy = q[1] ? B[4] : B[1], vz = q[2] ? B[5] : B[2];
          let u, v;
          if (f === 0) { u = 16 - vz; v = 16 - vy; } else if (f === 1) { u = vz; v = 16 - vy; }
          else if (f === 2 || f === 3) { u = vx; v = vz; } else if (f === 4) { u = vx; v = 16 - vy; } else { u = 16 - vx; v = 16 - vy; }
          push([vx / 16, vy / 16, vz / 16], [tu + u * 16, tv + v * 16], SH[f], t);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('aLight', new THREE.Float32BufferAttribute(light, 4));
    geo.setAttribute('aTint', new THREE.BufferAttribute(new Uint8Array(tint), 4, true));
    const quads = pos.length / 12, index = [];
    for (let q = 0; q < quads; q++) index.push(q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3);
    geo.setIndex(index);
    return { geo, flat: flatTile >= 0 };
  }

  setHandItem(id) {
    if (id === this.handId) return;
    this.handId = id;
    this.equip = 0;
    if (this.handMesh) { this.handPivot.remove(this.handMesh); this.handMesh.geometry.dispose(); this.handMesh = null; }
    if (!id) return;
    const { geo, flat } = this.blockGeometry(id);
    const m = new THREE.Mesh(geo, this.handMat);
    if (flat) m.position.set(-0.5, -0.5, 0);
    else m.position.set(-0.5, -0.5, -0.5);
    const holder = new THREE.Group();
    holder.add(m);
    this.handMesh = holder;
    holder.geometry = { dispose: () => geo.dispose() };
    this.handPivot.add(holder);
    this.handFlat = flat;
  }

  // ---------- Blocos soltos (TNT acesa) ----------
  addEntityBlock(id, x, y, z) {
    if (!this.entityMat) {
      this.entityMat = new THREE.ShaderMaterial({ vertexShader: CHUNK_VERT, fragmentShader: CHUNK_FRAG, uniforms: { ...this.uniforms, uAlphaTest: { value: 0.5 }, uMinLight: { value: 0.5 } } });
      this.flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false });
      this.flashGeo = new THREE.BoxGeometry(1.02, 1.02, 1.02);
    }
    const { geo } = this.blockGeometry(id);
    const g = new THREE.Group();
    const m = new THREE.Mesh(geo, this.entityMat);
    m.position.set(-0.5, -0.5, -0.5);
    const f = new THREE.Mesh(this.flashGeo, this.flashMat);
    g.add(m, f);
    g.position.set(x + 0.5, y + 0.5, z + 0.5);
    g.userData.geo = geo; g.userData.flash = f;
    this.scene.add(g);
    return g;
  }
  flashEntityBlock(g, on, scale) { g.userData.flash.visible = on; g.scale.setScalar(scale); }
  removeEntityBlock(g) { if (!g) return; this.scene.remove(g); g.userData.geo.dispose(); }

  updateHand(dt, bob, light) {
    if (this.swing > 0) this.swing = Math.max(0, this.swing - dt * 4);
    this.equip = Math.min(1, this.equip + dt * 5);
    const s = Math.sin((1 - this.swing) * Math.PI) * (this.swing > 0 ? 1 : 0);
    const p = this.handPivot;
    const eq = (1 - this.equip) * 0.6;
    p.position.set(0.56 - s * 0.25 + bob.x * 0.6, -0.52 - eq + bob.y * 0.6 + s * 0.12, -0.85 - s * 0.15);
    if (this.handFlat) {
      // ferramentas e itens: menores, inclinados como se estivessem na mão
      p.position.x += 0.04; p.position.y += 0.12;
      p.rotation.set(0.15 - s * 0.8, -0.5, 0.35);
      p.scale.setScalar(0.34);
    } else {
      p.rotation.set(0.05 - s * 0.9, Math.PI / 4 + 0.15 + s * 0.3, 0);
      p.scale.setScalar(0.36);
    }
    this.handMat.uniforms.uSkyLight.value = light;
  }

  // ---------- Amelie (visão em 3ª pessoa) ----------
  buildPlayerModel() {
    const px = 1 / 16;
    const SH = [0.66, 0.66, 1.0, 0.55, 0.84, 0.84];
    this.modelMats = [];
    const tex = (w, h, draw) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const SKIN = '#f1c6a6', HAIR = '#8a4b22', HAIR2 = '#6e3a19', SHIRT = '#b46ad8', SHIRT2 = '#9a55bf', JEANS = '#3f63a8', SHOE = '#f4f4f4';
    const face = tex(8, 8, (x) => {
      x.fillStyle = SKIN; x.fillRect(0, 0, 8, 8);
      x.fillStyle = HAIR; x.fillRect(0, 0, 8, 2); x.fillRect(0, 2, 1, 4); x.fillRect(7, 2, 1, 4); x.fillRect(1, 2, 2, 1); x.fillRect(5, 2, 1, 1);
      x.fillStyle = '#ffffff'; x.fillRect(1, 4, 2, 1); x.fillRect(5, 4, 2, 1);
      x.fillStyle = '#2f7a46'; x.fillRect(2, 4, 1, 1); x.fillRect(5, 4, 1, 1);
      x.fillStyle = '#e59a9a'; x.fillRect(1, 5, 1, 1); x.fillRect(6, 5, 1, 1);
      x.fillStyle = '#c26a6a'; x.fillRect(3, 6, 2, 1);
    });
    const hairBack = tex(8, 8, (x) => { x.fillStyle = HAIR; x.fillRect(0, 0, 8, 8); x.fillStyle = HAIR2; for (let i = 1; i < 8; i += 2) x.fillRect(i, 2, 1, 6); });
    const hairSide = tex(8, 8, (x) => { x.fillStyle = HAIR; x.fillRect(0, 0, 8, 8); x.fillStyle = SKIN; x.fillRect(3, 4, 3, 3); x.fillStyle = HAIR2; x.fillRect(0, 3, 1, 5); });
    const shirtFront = tex(8, 12, (x) => {
      x.fillStyle = SHIRT; x.fillRect(0, 0, 8, 12); x.fillStyle = SHIRT2; x.fillRect(0, 10, 8, 2);
      x.fillStyle = '#ffffff'; x.fillRect(3, 4, 1, 1); x.fillRect(4, 4, 1, 1); x.fillRect(2, 5, 4, 1); x.fillRect(3, 6, 2, 1); // coraçãozinho
      x.fillStyle = HAIR; x.fillRect(0, 0, 1, 4); x.fillRect(7, 0, 1, 4); // pontas do cabelo
    });
    const box = (w, h, d, faces, pivot, offset) => {
      const geo = new THREE.BoxGeometry(w * px, h * px, d * px);
      const mats = faces.map((c, i) => {
        const m = new THREE.MeshBasicMaterial(c instanceof THREE.Texture ? { map: c } : { color: c });
        m.userData.base = new THREE.Color(c instanceof THREE.Texture ? 0xffffff : c).multiplyScalar(SH[i]);
        this.modelMats.push(m);
        return m;
      });
      const mesh = new THREE.Mesh(geo, mats);
      mesh.position.set(offset[0] * px, offset[1] * px, offset[2] * px);
      const g = new THREE.Group();
      g.position.set(pivot[0] * px, pivot[1] * px, pivot[2] * px);
      g.add(mesh);
      return g;
    };
    const root = new THREE.Group();
    this.model = { root };
    // cabeça: +x, −x, topo, base, costas (+z), rosto (−z)
    this.model.head = box(8, 8, 8, [hairSide, hairSide, HAIR, SKIN, hairBack, face], [0, 24, 0], [0, 4, 0]);
    // cabelo comprido caindo nas costas
    const hair = box(8, 9, 1.4, [HAIR, HAIR, HAIR, HAIR2, hairBack, HAIR], [0, 0, 0], [0, 3.5, 4.6]);
    this.model.head.add(hair);
    this.model.body = box(8, 12, 4, [SHIRT, SHIRT, SHIRT, SHIRT, SHIRT, shirtFront], [0, 12, 0], [0, 6, 0]);
    this.model.armR = box(3, 12, 4, [SKIN, SKIN, SHIRT, SKIN, SKIN, SKIN], [5.5, 24, 0], [0, -6, 0]);
    this.model.armL = box(3, 12, 4, [SKIN, SKIN, SHIRT, SKIN, SKIN, SKIN], [-5.5, 24, 0], [0, -6, 0]);
    for (const arm of [this.model.armR, this.model.armL]) {
      const sleeve = box(3.3, 4, 4.3, [SHIRT, SHIRT, SHIRT, SHIRT2, SHIRT, SHIRT], [0, 0, 0], [0, -2, 0]);
      arm.add(sleeve);
    }
    this.model.legR = box(4, 12, 4, [JEANS, JEANS, JEANS, SHOE, JEANS, JEANS], [2, 12, 0], [0, -6, 0]);
    this.model.legL = box(4, 12, 4, [JEANS, JEANS, JEANS, SHOE, JEANS, JEANS], [-2, 12, 0], [0, -6, 0]);
    for (const leg of [this.model.legR, this.model.legL]) leg.add(box(4.2, 2, 4.2, [SHOE, SHOE, SHOE, SHOE, SHOE, SHOE], [0, 0, 0], [0, -11, 0]));
    for (const k of ['head', 'body', 'armR', 'armL', 'legR', 'legL']) root.add(this.model[k]);

    // Plaquinha com o nome
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(28, 8, 200, 48);
    x.font = '36px Pixelify, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#ffffff'; x.fillText('Amelie', 128, 34);
    const nt = new THREE.CanvasTexture(c); nt.colorSpace = THREE.SRGBColorSpace;
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: nt, depthTest: false, transparent: true }));
    tag.scale.set(1.0, 0.25, 1); tag.position.set(0, 2.35, 0); tag.renderOrder = 10;
    root.add(tag);
    this.nameTagCanvas = { c, x, nt };

    root.scale.setScalar(0.9);
    root.visible = false;
    this.scene.add(root);
  }

  // Peças de armadura por cima do corpo (capacete, peitoral, calças, botas)
  buildArmorModel() {
    const px = 1 / 16;
    this.armorMat = [0, 1, 2, 3].map(() => new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const mk = (w, h, d, part, pos, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w * px, h * px, d * px), mat); m.position.set(pos[0] * px, pos[1] * px, pos[2] * px); part.add(m); return m; };
    const M = this.model, A = this.armorMat;
    this.armorParts = [
      [mk(9, 9, 9, M.head, [0, 4, 0], A[0])],
      [mk(9, 12.6, 5, M.body, [0, 6, 0], A[1]), mk(3.8, 5, 4.8, M.armR, [0, -2, 0], A[1]), mk(3.8, 5, 4.8, M.armL, [0, -2, 0], A[1])],
      [mk(4.6, 8, 4.6, M.legR, [0, -4, 0], A[2]), mk(4.6, 8, 4.6, M.legL, [0, -4, 0], A[2])],
      [mk(4.8, 4, 4.8, M.legR, [0, -10, 0], A[3]), mk(4.8, 4, 4.8, M.legL, [0, -10, 0], A[3])],
    ];
  }

  updatePlayerModel(p, visible, light, armor = null) {
    const m = this.model;
    m.root.visible = visible;
    if (!visible) return;
    if (!this.armorParts) this.buildArmorModel();
    for (let i = 0; i < 4; i++) {
      const a = armor && armor[i] ? ITEMS[armor[i].id] : null;
      for (const mesh of this.armorParts[i]) mesh.visible = !!a;
      if (a) this.armorMat[i].color.setRGB(a.armor.color[0] / 255 * light, a.armor.color[1] / 255 * light, a.armor.color[2] / 255 * light);
    }
    m.root.position.set(p.pos.x, p.pos.y, p.pos.z);
    m.root.rotation.y = p.yaw;
    const walk = Math.sin(p.bobPhase) * 0.9 * p.bobAmount;
    m.legR.rotation.x = walk; m.legL.rotation.x = -walk;
    m.armL.rotation.x = walk * 0.8;
    const swing = this.swing > 0 ? Math.sin((1 - this.swing) * Math.PI) : 0;
    m.armR.rotation.x = -walk * 0.8 + swing * 1.4;
    m.armR.rotation.z = swing * 0.2;
    m.head.rotation.x = p.pitch * 0.9;
    const sneak = p.sneaking ? 0.45 : 0;
    m.body.rotation.x = -sneak;
    m.head.position.z = -sneak * 0.25; m.armR.position.z = m.armL.position.z = -sneak * 0.2;
    if (p.flying) { m.legR.rotation.x = 0.15; m.legL.rotation.x = 0.1; }
    for (const mat of this.modelMats) mat.color.copy(mat.userData.base).multiplyScalar(light);
  }

  // ---------- Tempo / céu ----------
  updateEnvironment(time, camPos, eyeInWater, weather = { rain: 0, flash: 0 }) {
    // time: 0..24000 (0 = nascer do sol)
    const a = (time / 24000) * Math.PI * 2;
    const sunDir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
    const day = THREE.MathUtils.smoothstep(sunDir.y, -0.2, 0.25);
    const sunset = Math.max(0, 1 - Math.abs(sunDir.y) * 3.2) * (sunDir.y > -0.3 ? 1 : 0);

    const top = new THREE.Color(0.47, 0.65, 1.0).lerp(new THREE.Color(0.0, 0.0, 0.03), 1 - day);
    const hor = new THREE.Color(0.75, 0.85, 1.0).lerp(new THREE.Color(0.02, 0.03, 0.07), 1 - day);
    hor.lerp(new THREE.Color(0.95, 0.6, 0.38), sunset * 0.45 * (1 - weather.rain));
    // chuva: céu cinza e mais escuro
    const rain = weather.rain;
    if (rain > 0) {
      const g = (0.28 + 0.32 * day);
      top.lerp(new THREE.Color(g * 0.95, g, g * 1.08), rain * 0.85);
      hor.lerp(new THREE.Color(g * 1.1, g * 1.12, g * 1.2), rain * 0.8);
    }
    if (weather.flash > 0) { top.lerp(new THREE.Color(0.85, 0.88, 1), weather.flash * 0.8); hor.lerp(new THREE.Color(0.8, 0.83, 0.95), weather.flash * 0.6); }
    this.sun.material.opacity = 1 - rain;
    this.moon.material.opacity = 1 - rain;
    this.skyMat.uniforms.uTop.value.copy(top);
    this.skyMat.uniforms.uHorizon.value.copy(hor);
    this.skyMat.uniforms.uSunDir.value.copy(sunDir);
    this.skyMat.uniforms.uSunset.value = sunset;

    this.sky.position.copy(camPos);
    this.celestial.position.copy(camPos);
    this.celestial.rotation.set(0, 0, a);
    this.stars.position.copy(camPos);
    this.stars.rotation.z = a;
    this.starMat.opacity = Math.max(0, 1 - day * 1.6) * 0.9 * (1 - rain);
    this.stars.visible = this.starMat.opacity > 0.01;

    // Luz
    this.uniforms.uSkyLight.value = (0.22 + 0.78 * day) * (1 - rain * 0.3) + weather.flash * 0.5;
    const tint = new THREE.Color(0.62, 0.68, 0.95).lerp(new THREE.Color(1, 1, 1), day);
    tint.lerp(new THREE.Color(1.0, 0.82, 0.68), sunset * 0.3);
    this.uniforms.uSkyTint.value.copy(tint);
    this.uniforms.uTime.value = this.time;

    // Névoa
    const rd = this.settings.renderDistance * 16;
    if (eyeInWater === 11) {
      this.uniforms.uFogColor.value.setRGB(0.05, 0.16, 0.42).multiplyScalar(0.3 + 0.7 * day);
      this.uniforms.uFogNear.value = 0; this.uniforms.uFogFar.value = 22;
    } else if (eyeInWater === 41) {
      this.uniforms.uFogColor.value.setRGB(0.6, 0.15, 0.02);
      this.uniforms.uFogNear.value = 0; this.uniforms.uFogFar.value = 2.5;
    } else {
      this.uniforms.uFogColor.value.copy(hor);
      this.uniforms.uFogNear.value = rd * (0.55 - rain * 0.3);
      this.uniforms.uFogFar.value = rd * (0.96 - rain * 0.2);
    }
    // Nuvens
    this.clouds.visible = this.settings.clouds;
    if (this.clouds.visible) {
      const drift = (this.time * 0.6) % this.cloudPeriod;
      const P = this.cloudPeriod;
      const bx = Math.floor((camPos.x - drift) / P) * P + drift;
      const bz = Math.floor(camPos.z / P) * P;
      let i = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        this.clouds.children[i++].position.set(bx + dx * P - P / 2, 0, bz + dz * P - P / 2);
      }
      const cb = (0.25 + 0.75 * day) * (1 - rain * 0.45);
      this.cloudMat.color.setRGB(cb, cb, cb * (1 + (1 - day) * 0.1));
      if (sunset > 0.1) this.cloudMat.color.lerp(new THREE.Color(1, 0.75, 0.6), sunset * 0.35);
    }
    this.dayFactor = day * (1 - rain * 0.3);
    return { day, sunset };
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, this.pixelRatioCap || 2);
    this.gl.setPixelRatio(pr);
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.handCamera.aspect = w / h;
    this.handCamera.updateProjectionMatrix();
  }

  render(showHand) {
    this.gl.clear();
    this.gl.render(this.scene, this.camera);
    if (showHand && this.handMesh) {
      this.gl.clearDepth();
      this.gl.render(this.handScene, this.handCamera);
    }
  }
}
