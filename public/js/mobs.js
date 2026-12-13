// =============================================================
//  Criaturas pacíficas: porco, vaca, ovelha e galinha.
//  Andam, param, olham para a Amelie, fogem quando tocadas,
//  pulam degraus e evitam penhascos. Nascem na grama ao carregar
//  o terreno e também com os ovos do inventário criativo.
// =============================================================
import * as THREE from '../lib/three.min.js';
import { Body } from './player.js';
import { mulberry32, hash2 } from './noise.js';
import { CHUNK, HEIGHT, SOLID } from './blocks.js';

export const MOB_TYPES = {
  pig: { name: 'Porco', hw: 0.45, h: 0.9, speed: 1.1, hp: 3 },
  cow: { name: 'Vaca', hw: 0.45, h: 1.4, speed: 0.9, hp: 4 },
  sheep: { name: 'Ovelha', hw: 0.45, h: 1.3, speed: 1.0, hp: 3 },
  chicken: { name: 'Galinha', hw: 0.2, h: 0.7, speed: 1.2, hp: 2 },
};

// ---------------- Pele (textura) e modelo ----------------
// Cada caixa recebe uma região própria da textura, pintada por uma função
class Skin {
  constructor(size = 128) {
    this.c = document.createElement('canvas');
    this.c.width = this.c.height = size;
    this.ctx = this.c.getContext('2d');
    this.size = size; this.x = 0; this.y = 0; this.rowH = 0;
    this.rng = mulberry32(99);
  }
  alloc(w, h) {
    if (this.x + w > this.size) { this.x = 0; this.y += this.rowH; this.rowH = 0; }
    const r = [this.x, this.y, w, h];
    this.x += w; this.rowH = Math.max(this.rowH, h);
    return r;
  }
  // pinta com cor base + ruído; extra(ctx, x, y, w, h, face) desenha detalhes
  paint(r, color, noise = 0.08, extra = null, face = 0) {
    const [x, y, w, h] = r, ctx = this.ctx;
    const c = new THREE.Color(color);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const f = 1 - noise / 2 + this.rng() * noise;
      ctx.fillStyle = `rgb(${Math.min(255, c.r * 255 * f) | 0},${Math.min(255, c.g * 255 * f) | 0},${Math.min(255, c.b * 255 * f) | 0})`;
      ctx.fillRect(x + i, y + j, 1, 1);
    }
    if (extra) extra(ctx, x, y, w, h, face);
  }
  texture() {
    const t = new THREE.CanvasTexture(this.c);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
}

// Caixa (em pixels de 1/16 de bloco) com as 6 faces pintadas
function skinBox(skin, w, h, d, faces) {
  const geo = new THREE.BoxGeometry(w / 16, h / 16, d / 16);
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // +x -x +y -y +z -z
  const uv = geo.attributes.uv;
  const S = skin.size;
  // brilho por face (como nos blocos): topo claro, laterais médias, base escura
  const SH = [0.72, 0.72, 1.0, 0.5, 0.86, 0.86];
  const col = new Float32Array(24 * 3);
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) col.set([SH[f], SH[f], SH[f]], (f * 4 + k) * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (let f = 0; f < 6; f++) {
    const [fw, fh] = dims[f];
    const r = skin.alloc(Math.max(1, Math.round(fw)), Math.max(1, Math.round(fh)));
    const spec = faces[f] || faces.all;
    skin.paint(r, spec.color, spec.noise ?? 0.08, spec.extra || null, f);
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      const u = uv.getX(i), v = uv.getY(i);
      uv.setXY(i, (r[0] + u * r[2]) / S, 1 - (r[1] + (1 - v) * r[3]) / S);
    }
  }
  return geo;
}
const sameFaces = (color, extra, noise) => ({ all: { color, extra, noise } });

// Rosto: olhos e detalhes desenhados na face da frente (−Z)
const face = (draw) => (ctx, x, y, w, h, f) => { if (f === 5) draw(ctx, x, y, w, h); };
const px = (ctx, color, x, y, w = 1, h = 1) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };

function buildSpecies(type) {
  const skin = new Skin(128);
  const parts = {};
  const P = (name, geo, pivot, offset) => { parts[name] = { geo, pivot, offset }; };
  if (type === 'pig') {
    const pink = '#f0a5a2';
    P('body', skinBox(skin, 10, 8, 16, sameFaces(pink, null, 0.1)), [0, 10, 0], [0, 0, 0]);
    P('head', skinBox(skin, 8, 8, 8, { all: { color: pink }, 5: { color: pink, extra: face((c, x, y) => { px(c, '#fff', x + 1, y + 2, 2, 1); px(c, '#222', x + 1, y + 2); px(c, '#fff', x + 5, y + 2, 2, 1); px(c, '#222', x + 6, y + 2); }) } }), [0, 11, -8], [0, 1, -3]);
    P('snout', skinBox(skin, 4, 3, 1, { all: { color: '#e88f8e' }, 5: { color: '#e88f8e', extra: face((c, x, y) => { px(c, '#9c4f55', x, y + 1); px(c, '#9c4f55', x + 3, y + 1); }) } }), [0, 11, -8], [0, -0.5, -7.5]);
    for (const [n, x, z] of [['legFL', -3, -5], ['legFR', 3, -5], ['legBL', -3, 5], ['legBR', 3, 5]]) {
      P(n, skinBox(skin, 4, 6, 4, { all: { color: pink }, 3: { color: '#d27f80' } }), [x, 6, z], [0, -3, 0]);
    }
  } else if (type === 'cow') {
    const brown = '#5a3b26';
    const spots = (c, x, y, w, h) => { for (let k = 0; k < (w * h) / 18; k++) px(c, '#eeeeee', x + Math.floor(Math.random() * (w - 2)), y + Math.floor(Math.random() * (h - 2)), 3, 2); };
    P('body', skinBox(skin, 12, 10, 18, sameFaces(brown, spots, 0.1)), [0, 16, 0], [0, 0, 0]);
    P('head', skinBox(skin, 8, 8, 6, { all: { color: brown }, 5: { color: brown, extra: face((c, x, y) => { px(c, '#eee', x + 2, y + 5, 4, 3); px(c, '#bbb', x + 2, y + 6, 1, 1); px(c, '#bbb', x + 5, y + 6, 1, 1); px(c, '#fff', x + 1, y + 2, 2, 1); px(c, '#111', x + 1, y + 2); px(c, '#fff', x + 5, y + 2, 2, 1); px(c, '#111', x + 6, y + 2); }) } }), [0, 19, -9], [0, 1, -3]);
    P('hornL', skinBox(skin, 1, 3, 1, sameFaces('#e0d8c8')), [0, 19, -9], [-4.5, 5.5, -3]);
    P('hornR', skinBox(skin, 1, 3, 1, sameFaces('#e0d8c8')), [0, 19, -9], [4.5, 5.5, -3]);
    for (const [n, x, z] of [['legFL', -4, -6], ['legFR', 4, -6], ['legBL', -4, 6], ['legBR', 4, 6]]) {
      P(n, skinBox(skin, 4, 11, 4, { all: { color: brown }, 3: { color: '#2b1d12' } }), [x, 11, z], [0, -5.5, 0]);
    }
  } else if (type === 'sheep') {
    const wool = '#ececec', face_ = '#c9b9a6';
    const curls = (c, x, y, w, h) => { for (let k = 0; k < (w * h) / 6; k++) px(c, '#d6d6d6', x + Math.floor(Math.random() * w), y + Math.floor(Math.random() * h)); };
    P('body', skinBox(skin, 12, 11, 17, sameFaces(wool, curls, 0.06)), [0, 15, 0], [0, 0, 0]);
    P('head', skinBox(skin, 6, 6, 7, { all: { color: wool, extra: curls }, 5: { color: face_, extra: face((c, x, y) => { px(c, '#fff', x, y + 2, 2, 1); px(c, '#222', x, y + 2); px(c, '#fff', x + 4, y + 2, 2, 1); px(c, '#222', x + 5, y + 2); px(c, '#e4a3a3', x + 2, y + 4, 2, 1); }) } }), [0, 18, -9], [0, 1, -3]);
    for (const [n, x, z] of [['legFL', -3.5, -6], ['legFR', 3.5, -6], ['legBL', -3.5, 6], ['legBR', 3.5, 6]]) {
      P(n, skinBox(skin, 4, 10, 4, { all: { color: face_ }, 2: { color: wool } }), [x, 10, z], [0, -5, 0]);
    }
  } else { // galinha
    const white = '#f2f2f2';
    P('body', skinBox(skin, 6, 6, 8, sameFaces(white, null, 0.05)), [0, 8, 0], [0, 0, 0]);
    P('head', skinBox(skin, 4, 6, 3, { all: { color: white }, 5: { color: white, extra: face((c, x, y) => { px(c, '#111', x, y + 1); px(c, '#111', x + 3, y + 1); }) } }), [0, 10, -4], [0, 2, -1]);
    P('beak', skinBox(skin, 4, 2, 2, sameFaces('#f2b120')), [0, 10, -4], [0, 2, -3.5]);
    P('wattle', skinBox(skin, 2, 2, 1, sameFaces('#d42a2a')), [0, 10, -4], [0, 0, -3]);
    P('wingL', skinBox(skin, 1, 4, 6, sameFaces('#e4e4e4')), [-3.5, 10, 0], [0, -2, 0]);
    P('wingR', skinBox(skin, 1, 4, 6, sameFaces('#e4e4e4')), [3.5, 10, 0], [0, -2, 0]);
    P('legL', skinBox(skin, 1, 5, 1, sameFaces('#f2b120')), [-1.5, 5, 1], [0, -2.5, 0]);
    P('legR', skinBox(skin, 1, 5, 1, sameFaces('#f2b120')), [1.5, 5, 1], [0, -2.5, 0]);
  }
  return { parts, texture: skin.texture() };
}

// ---------------- Criatura ----------------
export class Mob extends Body {
  constructor(manager, type, x, y, z, custom = false) {
    const T = MOB_TYPES[type];
    super(manager.world, T.hw, T.h);
    this.manager = manager;
    this.type = type;
    this.T = T;
    this.custom = custom;
    this.pos.x = x; this.pos.y = y; this.pos.z = z;
    this.yaw = Math.random() * Math.PI * 2;
    this.headYaw = 0;
    this.state = 'idle';
    this.timer = 1 + Math.random() * 3;
    this.hp = T.hp;
    this.hurtTime = 0;
    this.walkPhase = 0;
    this.walkAmt = 0;
    this.soundTimer = 6 + Math.random() * 20;
    this.dead = false;
    this.mesh = manager.makeMesh(type);
  }

  hurt(dirX, dirZ, power = 1) {
    if (this.dead) return;
    this.hp -= power;
    this.hurtTime = 0.4;
    this.vel.x = dirX * 6; this.vel.z = dirZ * 6; this.vel.y = 5;
    this.state = 'panic'; this.timer = 3.5;
    this.yaw = Math.atan2(-dirX, -dirZ) + Math.PI;
    this.manager.game.sound.mob(this.type, 'hurt', 1);
    if (this.hp <= 0) this.dead = true;
  }

  think(dt, player) {
    this.timer -= dt;
    if (this.timer <= 0) {
      if (this.state === 'panic' || Math.random() < 0.45) { this.state = 'idle'; this.timer = 2 + Math.random() * 4; }
      else { this.state = 'walk'; this.timer = 2 + Math.random() * 4; this.yaw = Math.random() * Math.PI * 2; }
    }
    // olha para a jogadora quando ela chega perto
    const dx = player.pos.x - this.pos.x, dz = player.pos.z - this.pos.z;
    const near = dx * dx + dz * dz < 36;
    let targetHead = 0;
    if (near && this.state === 'idle') {
      let a = Math.atan2(-dx, -dz) - this.yaw;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      targetHead = Math.max(-1, Math.min(1, a));
    }
    this.headYaw += (targetHead - this.headYaw) * Math.min(1, dt * 5);
  }

  update(dt, player) {
    this.think(dt, player);
    this.sense();
    const moving = this.state !== 'idle';
    const speed = this.T.speed * (this.state === 'panic' ? 2.2 : 1);
    let tx = 0, tz = 0;
    if (moving) {
      tx = -Math.sin(this.yaw) * speed; tz = -Math.cos(this.yaw) * speed;
      // evita penhascos e lava/água funda à frente
      const fx = Math.floor(this.pos.x - Math.sin(this.yaw) * (this.hw + 0.6));
      const fz = Math.floor(this.pos.z - Math.cos(this.yaw) * (this.hw + 0.6));
      const fy = Math.floor(this.pos.y);
      let ground = false;
      for (let d = 0; d <= 3 && !ground; d++) if (SOLID[Math.max(0, this.world.getBlock(fx, fy - d, fz))] || this.world.getBlock(fx, fy - d, fz) < 0) ground = true;
      const ahead = this.world.getBlock(fx, fy, fz);
      if ((!ground && this.onGround) || ahead === 41) { this.yaw += Math.PI * (0.6 + Math.random() * 0.8); tx = tz = 0; }
    }
    const k = 1 - Math.exp(-(this.onGround ? 10 : 2) * dt);
    if (this.hurtTime <= 0.25) { this.vel.x += (tx - this.vel.x) * k; this.vel.z += (tz - this.vel.z) * k; }

    if (this.inWater) { this.vel.y = Math.min(this.vel.y + 20 * dt, 2.5); }
    else {
      this.vel.y -= 32 * dt;
      if (this.type === 'chicken' && this.vel.y < -3) this.vel.y = -3; // bate as asas ao cair
    }
    if (this.vel.y < -40) this.vel.y = -40;

    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(this.vel.x), Math.abs(this.vel.y), Math.abs(this.vel.z)) * dt / 0.3));
    const sdt = dt / steps;
    let ground = false;
    this.horizontalHit = false;
    const ox = this.pos.x, oz = this.pos.z;
    for (let s = 0; s < steps; s++) {
      if (this.moveAxis(1, this.vel.y * sdt)) { if (this.vel.y < 0) ground = true; this.vel.y = 0; }
      const r = this.moveHorizontal(this.vel.x * sdt, this.vel.z * sdt, this.onGround || ground);
      if (r.hx) { this.vel.x = 0; this.horizontalHit = true; }
      if (r.hz) { this.vel.z = 0; this.horizontalHit = true; }
    }
    this.onGround = ground;
    // pula um bloco quando bate num degrau
    if (this.horizontalHit && this.onGround && moving) this.vel.y = 7.6;
    if (this.horizontalHit && moving && Math.random() < dt * 0.8) this.yaw += Math.PI / 2;

    const moved = Math.hypot(this.pos.x - ox, this.pos.z - oz);
    this.walkPhase += moved * 4;
    this.walkAmt += ((moved / Math.max(dt, 1e-3) > 0.3 ? 1 : 0) - this.walkAmt) * Math.min(1, dt * 8);
    if (this.hurtTime > 0) this.hurtTime -= dt;

    // sons de vez em quando
    this.soundTimer -= dt;
    if (this.soundTimer <= 0) {
      this.soundTimer = 10 + Math.random() * 25;
      const d = Math.hypot(player.pos.x - this.pos.x, player.pos.z - this.pos.z);
      if (d < 18) this.manager.game.sound.mob(this.type, 'idle', 1 - d / 18);
    }
    if (this.pos.y < -10) this.dead = true;
  }
}

// ---------------- Gerenciador ----------------
export class Mobs {
  constructor(game) {
    this.game = game;
    this.world = game.world;
    this.scene = game.renderer.scene;
    this.list = [];
    this.species = {};
    this.spawnedChunks = new Set();
    this.max = 16;
    const sc = document.createElement('canvas'); sc.width = sc.height = 32;
    const g = sc.getContext('2d');
    const grad = g.createRadialGradient(16, 16, 2, 16, 16, 15);
    grad.addColorStop(0, 'rgba(0,0,0,0.45)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 32, 32);
    this.shadowTex = new THREE.CanvasTexture(sc);
    this.shadowMat = new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false });
    this.shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  }

  makeMesh(type) {
    if (!this.species[type]) {
      const s = buildSpecies(type);
      this.species[type] = s;
    }
    const sp = this.species[type];
    const mat = new THREE.MeshBasicMaterial({ map: sp.texture, vertexColors: true });
    const root = new THREE.Group();
    const parts = {};
    for (const [name, p] of Object.entries(sp.parts)) {
      const g = new THREE.Group();
      g.position.set(p.pivot[0] / 16, p.pivot[1] / 16, p.pivot[2] / 16);
      const m = new THREE.Mesh(p.geo, mat);
      m.position.set(p.offset[0] / 16, p.offset[1] / 16, p.offset[2] / 16);
      g.add(m);
      root.add(g);
      parts[name] = g;
    }
    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadow.scale.setScalar(MOB_TYPES[type].hw * 2.6);
    shadow.position.y = 0.02;
    shadow.renderOrder = 1;
    root.add(shadow);
    root.userData = { parts, mat };
    this.scene.add(root);
    return root;
  }

  spawn(type, x, y, z, custom = false) {
    if (this.list.length >= this.max + 16) return null;
    const m = new Mob(this, type, x, y, z, custom);
    if (m.overlaps(x, y, z)) m.pos.y = Math.ceil(y) + 0.01;
    this.list.push(m);
    return m;
  }

  remove(m, puff = false) {
    this.scene.remove(m.mesh);
    m.mesh.userData.mat.dispose();
    const i = this.list.indexOf(m);
    if (i >= 0) this.list.splice(i, 1);
    if (puff) {
      this.game.renderer.spawnSmoke(m.pos.x, m.pos.y + m.height / 2, m.pos.z, 14);
      this.game.sound.mob(m.type, 'death', 1);
    }
  }

  clearNatural() { for (const m of [...this.list]) if (!m.custom) this.remove(m); }

  clear() {
    for (const m of [...this.list]) this.remove(m);
    this.spawnedChunks.clear();
  }

  // Ao carregar um pedaço de terreno, às vezes nasce um grupo de animais
  onChunkLoaded(c, seed) {
    const k = c.cx + ',' + c.cz;
    if (this.spawnedChunks.has(k) || !this.game.settings.get('mobs')) return;
    this.spawnedChunks.add(k);
    const natural = this.list.filter((m) => !m.custom).length;
    if (natural >= this.max) return;
    const rng = mulberry32(hash2(c.cx, c.cz, seed ^ 0xa11e));
    if (rng() > 0.16) return;
    const types = ['pig', 'cow', 'sheep', 'chicken'];
    const type = types[Math.floor(rng() * 4)];
    const n = 2 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) {
      const lx = Math.floor(rng() * 16), lz = Math.floor(rng() * 16);
      for (let y = HEIGHT - 2; y > 1; y--) {
        const id = c.blocks[lx + (lz << 4) + (y << 8)];
        if (!id) continue;
        if ((id === 1 || id === 28) && !c.blocks[lx + (lz << 4) + ((y + 1) << 8)]) {
          const m = this.spawn(type, c.cx * CHUNK + lx + 0.5, y + 1.01, c.cz * CHUNK + lz + 0.5);
          if (m) m.homeChunk = k;
        }
        break;
      }
    }
  }

  // Raio contra as criaturas (para bater nelas)
  raycast(o, d, maxDist) {
    let best = null;
    for (const m of this.list) {
      const w = m.hw + 0.1;
      const t = rayAABB(o, d, m.pos.x - w, m.pos.y, m.pos.z - w, m.pos.x + w, m.pos.y + m.height, m.pos.z + w);
      if (t !== null && t <= maxDist && (!best || t < best.dist)) best = { mob: m, dist: t };
    }
    return best;
  }

  update(dt, player, light, radius) {
    const keep = (radius + 1.5) * CHUNK;
    for (const m of [...this.list]) {
      if (!this.world.isChunkLoadedAt(m.pos.x, m.pos.z)) {
        if (!m.custom) { this.remove(m); if (m.homeChunk) this.spawnedChunks.delete(m.homeChunk); }
        continue;
      }
      const d = Math.hypot(m.pos.x - player.pos.x, m.pos.z - player.pos.z);
      if (!m.custom && d > keep) { this.remove(m); if (m.homeChunk) this.spawnedChunks.delete(m.homeChunk); continue; }
      if (d < 64) m.update(dt, player); // longe demais: fica parada (economiza)
      if (m.dead) { this.remove(m, true); continue; }
      this.pose(m, light);
    }
  }

  pose(m, light) {
    const root = m.mesh, P = root.userData.parts;
    root.position.set(m.pos.x, m.pos.y, m.pos.z);
    root.rotation.y = m.yaw;
    const sw = Math.sin(m.walkPhase) * 0.7 * m.walkAmt;
    if (P.legFL) { P.legFL.rotation.x = sw; P.legBR.rotation.x = sw; P.legFR.rotation.x = -sw; P.legBL.rotation.x = -sw; }
    if (P.legL) { P.legL.rotation.x = sw; P.legR.rotation.x = -sw; }
    if (P.wingL) { const f = m.onGround ? 0 : Math.sin(performance.now() / 50) * 0.6; P.wingL.rotation.z = -f; P.wingR.rotation.z = f; }
    for (const n of ['head', 'snout', 'hornL', 'hornR', 'beak', 'wattle']) if (P[n]) P[n].rotation.y = m.headYaw;
    const mat = root.userData.mat;
    if (m.hurtTime > 0) mat.color.setRGB(1, 0.45 * light + 0.1, 0.45 * light + 0.1);
    else mat.color.setRGB(light, light, light);
  }

  // Criaturas criadas com ovo são salvas junto com o mundo
  serialize() {
    return this.list.filter((m) => m.custom).map((m) => ({ type: m.type, x: m.pos.x, y: m.pos.y, z: m.pos.z, yaw: m.yaw }));
  }
  restore(list) {
    for (const s of list || []) if (MOB_TYPES[s.type]) {
      const m = this.spawn(s.type, s.x, s.y, s.z, true);
      if (m) m.yaw = s.yaw || 0;
    }
  }
}

function rayAABB(o, d, x0, y0, z0, x1, y1, z1) {
  let tmin = 0, tmax = Infinity;
  const O = [o.x, o.y, o.z], D = [d.x, d.y, d.z], mn = [x0, y0, z0], mx = [x1, y1, z1];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(D[i]) < 1e-9) { if (O[i] < mn[i] || O[i] > mx[i]) return null; continue; }
    let t1 = (mn[i] - O[i]) / D[i], t2 = (mx[i] - O[i]) / D[i];
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}
