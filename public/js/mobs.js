// =============================================================
//  Criaturas pacíficas: porco, vaca, ovelha e galinha.
//  Andam, param, olham para a Amelie, fogem quando tocadas,
//  pulam degraus e evitam penhascos. Nascem na grama ao carregar
//  o terreno e também com os ovos do inventário criativo.
// =============================================================
import * as THREE from '../lib/three.min.js';
import { Body } from './player.js';
import { mulberry32, hash2 } from './noise.js';
import { CHUNK, HEIGHT, SOLID, OPAQUE, EMIT } from './blocks.js';
import { IK } from './items.js';

// drops: [chave do item, mínimo, máximo]
export const MOB_TYPES = {
  pig: { name: 'Porco', hw: 0.45, h: 0.9, speed: 1.1, hp: 10, drops: [['porkchop', 1, 3]] },
  cow: { name: 'Vaca', hw: 0.45, h: 1.4, speed: 0.9, hp: 10, drops: [['beef', 1, 3], ['leather', 0, 2]] },
  sheep: { name: 'Ovelha', hw: 0.45, h: 1.3, speed: 1.0, hp: 8, drops: [['white_wool', 1, 1], ['mutton', 1, 2]] },
  chicken: { name: 'Galinha', hw: 0.2, h: 0.7, speed: 1.2, hp: 4, drops: [['chicken_raw', 1, 1], ['feather', 0, 2]] },
  // monstros (só atacam no modo sobrevivência)
  zombie: { name: 'Zumbi', hw: 0.3, h: 1.9, speed: 0.9, chase: 2.1, hp: 20, hostile: true, dmg: 3, burns: true, drops: [['rotten_flesh', 0, 2]] },
  skeleton: { name: 'Esqueleto', hw: 0.3, h: 1.95, speed: 1.0, chase: 1.8, hp: 20, hostile: true, ranged: true, burns: true, drops: [['bone', 0, 2], ['arrow', 0, 2]] },
  spider: { name: 'Aranha', hw: 0.6, h: 0.9, speed: 1.2, chase: 2.8, hp: 16, hostile: true, dmg: 2, climbs: true, drops: [['string', 0, 2]] },
  bomber: { name: 'Arbusto explosivo', hw: 0.3, h: 1.6, speed: 1.0, chase: 1.9, hp: 20, hostile: true, explodes: true, drops: [['gunpowder', 0, 2]] },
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
  } else if (type === 'zombie' || type === 'skeleton') {
    const zombie = type === 'zombie';
    const sk = zombie ? '#6f9a5c' : '#d8d6cc', shirt = zombie ? '#7a5a3a' : '#cfcdc2', pants = zombie ? '#4a4a55' : '#bdbbb0';
    const eyes = face((c, x, y) => { px(c, zombie ? '#1d2b14' : '#2a2a2a', x + 1, y + 3, 2, 2); px(c, zombie ? '#1d2b14' : '#2a2a2a', x + 5, y + 3, 2, 2); px(c, zombie ? '#3d5a32' : '#555', x + 2, y + 6, 4, 1); });
    const ribs = (c, x, y, w, h) => { if (!zombie) for (let j = 1; j < h; j += 2) px(c, '#8f8d84', x + 1, y + j, w - 2, 1); else for (let k = 0; k < 6; k++) px(c, '#5a4128', x + Math.floor(Math.random() * w), y + Math.floor(Math.random() * h), 1, 2); };
    const thin = zombie ? 4 : 2;
    P('head', skinBox(skin, 8, 8, 8, { all: { color: sk }, 5: { color: sk, extra: eyes } }), [0, 24, 0], [0, 4, 0]);
    P('body', skinBox(skin, 8, 12, 4, sameFaces(shirt, ribs)), [0, 12, 0], [0, 6, 0]);
    P('armR', skinBox(skin, thin, 12, thin, sameFaces(sk)), [5, 23, 0], [0, -5, 0]);
    P('armL', skinBox(skin, thin, 12, thin, sameFaces(sk)), [-5, 23, 0], [0, -5, 0]);
    P('legR', skinBox(skin, thin, 12, thin, sameFaces(pants)), [2, 12, 0], [0, -6, 0]);
    P('legL', skinBox(skin, thin, 12, thin, sameFaces(pants)), [-2, 12, 0], [0, -6, 0]);
  } else if (type === 'spider') {
    const dark = '#3a3030', red = '#c0281e';
    P('body', skinBox(skin, 10, 8, 12, sameFaces(dark, (c, x, y, w, h) => { for (let k = 0; k < 6; k++) px(c, '#2a2222', x + Math.floor(Math.random() * w), y + Math.floor(Math.random() * h)); })), [0, 9, 3], [0, 0, 0]);
    P('head', skinBox(skin, 8, 7, 7, { all: { color: dark }, 5: { color: dark, extra: face((c, x, y) => { px(c, red, x + 1, y + 2, 2, 1); px(c, red, x + 5, y + 2, 2, 1); px(c, red, x + 2, y + 4); px(c, red, x + 5, y + 4); }) } }), [0, 9, -4], [0, 0, -3]);
    for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) {
      P(`leg${i}${sd > 0 ? 'R' : 'L'}`, skinBox(skin, 14, 2, 2, sameFaces('#2a2222')), [sd * 4, 9, -3 + i * 2.2], [sd * 7, 0, 0]);
    }
  } else if (type === 'bomber') {
    const leaf = '#4f8a2e', dark = '#2f5a1a';
    const leaves = (c, x, y, w, h) => { for (let k = 0; k < (w * h) / 4; k++) px(c, Math.random() < 0.5 ? dark : '#6fae40', x + Math.floor(Math.random() * w), y + Math.floor(Math.random() * h)); };
    P('body', skinBox(skin, 10, 12, 10, sameFaces(leaf, leaves)), [0, 6, 0], [0, 6, 0]);
    P('head', skinBox(skin, 9, 7, 9, { all: { color: leaf, extra: leaves }, 5: { color: leaf, extra: face((c, x, y) => { px(c, '#ff9a1a', x + 1, y + 2, 2, 2); px(c, '#ff9a1a', x + 6, y + 2, 2, 2); px(c, '#1a1a0a', x + 3, y + 5, 3, 1); }) } }), [0, 18, 0], [0, 3.5, 0]);
    for (const [n, x, z] of [['legFL', -3, -3], ['legFR', 3, -3], ['legBL', -3, 3], ['legBR', 3, 3]]) {
      P(n, skinBox(skin, 4, 6, 4, sameFaces('#3d2a18')), [x, 6, z], [0, -3, 0]);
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

  hurt(dirX, dirZ, power = 1, byPlayer = false) {
    if (this.dead || this.hurtTime > 0.3) return;
    this.hp -= power;
    this.hurtTime = 0.45;
    this.vel.x = dirX * 6; this.vel.z = dirZ * 6; this.vel.y = 5;
    if (!this.T.hostile) {
      this.state = 'panic'; this.timer = 3.5;
      this.yaw = Math.atan2(-dirX, -dirZ) + Math.PI;
    }
    this.manager.game.sound.mob(this.type, 'hurt', 1);
    if (this.hp <= 0) {
      this.dead = true;
      if (byPlayer && this.manager.game.survival) {
        for (const [k, a, b] of this.T.drops || []) {
          const n = a + Math.floor(Math.random() * (b - a + 1));
          if (n > 0 && IK[k]) this.manager.game.drops.spawn(IK[k], n, 0, this.pos.x, this.pos.y + 0.5, this.pos.z);
        }
      }
    }
  }

  // Monstros: perseguem e atacam a Amelie (só na sobrevivência)
  hostileAI(dt, player) {
    const g = this.manager.game;
    const dx = player.pos.x - this.pos.x, dy = player.pos.y - this.pos.y, dz = player.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dy, dz);
    const night = g.isDarkOutside();
    const active = g.state === 'playing' || g.state === 'inventory';
    const aggressive = active && g.survival && !g.stats.dead && g.settings.get('difficulty') !== 'peaceful' && dist < 18 && (this.type !== 'spider' || night || this.hp < this.T.hp);
    this.attackCd = (this.attackCd || 0) - dt;
    if (!aggressive) { this.fuse = Math.max(0, (this.fuse || 0) - dt); return false; }
    const yaw = Math.atan2(-dx, -dz);
    this.yaw = yaw; this.headYaw = 0;
    this.state = 'chase';
    if (this.T.ranged) {
      if (dist < 5) { this.yaw = yaw + Math.PI; } // recua
      else if (dist < 15) {
        this.state = 'aim'; this.yaw = yaw;
        if (this.attackCd <= 0 && this.manager.lineOfSight(this, player)) {
          this.attackCd = 2.2;
          this.manager.shootArrow(this, player);
        }
      }
    } else if (this.T.explodes) {
      if (dist < 2.8) { this.state = 'aim'; this.fuse = (this.fuse || 0) + dt; if (this.fuse > 0.05 && !this.hissed) { this.hissed = true; g.sound.fuse(); } }
      else if (dist > 6) { this.fuse = Math.max(0, (this.fuse || 0) - dt); this.hissed = false; }
      if (this.fuse >= 1.5) { this.dead = true; this.silent = true; g.redstone.explode(this.pos.x, this.pos.y + 0.8, this.pos.z, 3); }
    } else if (dist < 1.4 + this.hw && Math.abs(dy) < 1.8 && this.attackCd <= 0) {
      this.attackCd = 1;
      this.manager.game.stats.damage(this.T.dmg, 'mob', this.pos);
      this.attackSwing = 0.3;
    }
    return true;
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
    const chasing = this.T.hostile && this.hostileAI(dt, player);
    if (!chasing) this.think(dt, player);
    this.sense();
    // queimar ao sol (zumbi e esqueleto)
    if (this.T.burns) {
      const g = this.manager.game;
      const sunny = g.renderer.dayFactor > 0.55 && !g.weather.raining && !this.inWater &&
        g.weather.topAt(Math.floor(this.pos.x), Math.floor(this.pos.z), this.pos.y + 30) < this.pos.y + this.height - 0.2;
      this.burning = sunny;
      if (sunny) { this.burnT = (this.burnT || 0) + dt; if (this.burnT > 1) { this.burnT = 0; this.hp -= 1; if (Math.random() < 0.5) g.renderer.spawnSmoke(this.pos.x, this.pos.y + 1.5, this.pos.z, 2); if (this.hp <= 0) this.dead = true; } }
    }
    const moving = this.state !== 'idle' && this.state !== 'aim';
    const speed = chasing ? this.T.chase : this.T.speed * (this.state === 'panic' ? 2.2 : 1);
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
    if (this.T.climbs && this.horizontalHit && moving) this.vel.y = 3.5;
    if (this.horizontalHit && moving && !chasing && Math.random() < dt * 0.8) this.yaw += Math.PI / 2;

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
    this.arrows = [];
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
    for (const a of this.arrows || []) this.scene.remove(a.mesh);
    this.arrows = [];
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

  // ---------------- Monstros ----------------
  hostileCount() { let n = 0; for (const m of this.list) if (m.T.hostile) n++; return n; }

  // Escuro o bastante para monstros? (noite ao ar livre, ou caverna sem tochas)
  isDark(x, y, z) {
    const g = this.game;
    const sky = g.weather.topAt(x, z, y + 40) < y;
    if (sky) return g.isDarkOutside();
    for (let dy = -4; dy <= 4; dy++) for (let dz = -7; dz <= 7; dz++) for (let dx = -7; dx <= 7; dx++) {
      const id = this.world.getBlock(x + dx, y + dy, z + dz);
      if (id > 0 && EMIT[id] >= 7) return false;
    }
    return true;
  }

  spawnHostiles(dt, player) {
    const g = this.game;
    if (!g.survival || g.settings.get('difficulty') === 'peaceful' || !g.settings.get('mobs')) {
      for (const m of [...this.list]) if (m.T.hostile) this.remove(m);
      return;
    }
    this.spawnT = (this.spawnT || 0) + dt;
    if (this.spawnT < 1) return;
    this.spawnT = 0;
    if (this.hostileCount() >= Math.max(3, Math.round(this.max * 0.6))) return;
    const a = Math.random() * Math.PI * 2, r = 18 + Math.random() * 18;
    const x = Math.floor(player.pos.x + Math.cos(a) * r), z = Math.floor(player.pos.z + Math.sin(a) * r);
    if (!this.world.isChunkLoadedAt(x, z)) return;
    const py = Math.floor(player.pos.y);
    for (let y = Math.min(HEIGHT - 3, py + 16); y > Math.max(1, py - 24); y--) {
      const below = this.world.getBlock(x, y - 1, z);
      if (below > 0 && OPAQUE[below] && this.world.getBlock(x, y, z) === 0 && this.world.getBlock(x, y + 1, z) === 0) {
        if (!this.isDark(x, y, z)) return;
        const r2 = Math.random();
        const type = r2 < 0.35 ? 'zombie' : r2 < 0.6 ? 'skeleton' : r2 < 0.8 ? 'spider' : 'bomber';
        this.spawn(type, x + 0.5, y + 0.01, z + 0.5);
        return;
      }
    }
  }

  lineOfSight(m, player) {
    const e = player.eyePos;
    const ox = m.pos.x, oy = m.pos.y + m.height * 0.85, oz = m.pos.z;
    const dx = e.x - ox, dy = e.y - oy, dz = e.z - oz, d = Math.hypot(dx, dy, dz);
    const hit = this.world.raycast(ox, oy, oz, dx / d, dy / d, dz / d, d);
    return !hit;
  }

  // ---------------- Flechas ----------------
  arrowMesh() {
    if (!this.arrowGeo) {
      this.arrowGeo = new THREE.BoxGeometry(0.06, 0.06, 0.55);
      this.arrowMat = new THREE.MeshBasicMaterial({ color: 0x8a6a3a });
    }
    const m = new THREE.Mesh(this.arrowGeo, this.arrowMat);
    this.scene.add(m);
    return m;
  }
  shootArrow(from, player) {
    const ox = from.pos.x, oy = from.pos.y + from.height * 0.85, oz = from.pos.z;
    const e = player.eyePos;
    const dx = e.x - ox, dz = e.z - oz, dh = Math.hypot(dx, dz);
    const speed = 22, t = dh / speed;
    const vy = (e.y - 0.4 - oy) / t + 10 * t; // compensa a gravidade
    this.arrows.push({ x: ox, y: oy, z: oz, vx: dx / dh * speed, vy, vz: dz / dh * speed, owner: from, life: 8, stuck: false, mesh: this.arrowMesh(), dmg: 3 });
    this.game.sound.bow();
  }
  shootBow() {
    const g = this.game;
    if ((this.bowCd || 0) > 0) return;
    const slot = g.selected;
    if (g.survival) {
      if (!g.inv.count(IK.arrow)) { g.ui.toast('Você precisa de flechas para usar o arco', 1500); return; }
      g.inv.remove(IK.arrow, 1);
      g.inv.damage(slot, 1);
    }
    this.bowCd = 0.7;
    const e = g.player.eyePos, d = g.lookDir();
    this.arrows.push({ x: e.x + d.x * 0.5, y: e.y - 0.1 + d.y * 0.5, z: e.z + d.z * 0.5, vx: d.x * 32, vy: d.y * 32, vz: d.z * 32, owner: 'player', life: 10, stuck: false, mesh: this.arrowMesh(), dmg: 6 });
    g.renderer.swing = 1;
    g.sound.bow();
  }
  updateArrows(dt, player) {
    this.bowCd = Math.max(0, (this.bowCd || 0) - dt);
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.life -= dt;
      if (a.life <= 0) { this.scene.remove(a.mesh); this.arrows.splice(i, 1); continue; }
      if (!a.stuck) {
        a.vy -= 20 * dt;
        const nx = a.x + a.vx * dt, ny = a.y + a.vy * dt, nz = a.z + a.vz * dt;
        if (this.world.isSolid(Math.floor(nx), Math.floor(ny), Math.floor(nz))) { a.stuck = true; a.life = Math.min(a.life, 20); }
        else { a.x = nx; a.y = ny; a.z = nz; }
        // acerta alguém?
        if (a.owner === 'player') {
          for (const m of this.list) {
            if (Math.abs(m.pos.x - a.x) < m.hw + 0.15 && Math.abs(m.pos.z - a.z) < m.hw + 0.15 && a.y > m.pos.y && a.y < m.pos.y + m.height) {
              const l = Math.hypot(a.vx, a.vz) || 1;
              m.hurt(a.vx / l, a.vz / l, a.dmg, true);
              a.life = 0; break;
            }
          }
        } else if (Math.abs(player.pos.x - a.x) < 0.45 && Math.abs(player.pos.z - a.z) < 0.45 && a.y > player.pos.y && a.y < player.pos.y + player.height) {
          this.game.stats.damage(a.dmg, 'arrow', { x: a.x - a.vx, z: a.z - a.vz });
          a.life = 0;
        }
      } else if (a.owner === 'player' && this.game.survival && Math.hypot(player.pos.x - a.x, player.pos.y + 0.5 - a.y, player.pos.z - a.z) < 1.4) {
        if (!this.game.inv.add(IK.arrow, 1)) { this.game.sound.pop(); a.life = 0; }
      }
      a.mesh.position.set(a.x, a.y, a.z);
      if (!a.stuck) a.mesh.lookAt(a.x + a.vx, a.y + a.vy, a.z + a.vz);
    }
  }

  update(dt, player, light, radius) {
    const keep = (radius + 1.5) * CHUNK;
    if (player.eyePos) { this.spawnHostiles(dt, player); this.updateArrows(dt, player); }
    for (const m of [...this.list]) {
      if (!this.world.isChunkLoadedAt(m.pos.x, m.pos.z)) {
        if (!m.custom) { this.remove(m); if (m.homeChunk) this.spawnedChunks.delete(m.homeChunk); }
        continue;
      }
      const d = Math.hypot(m.pos.x - player.pos.x, m.pos.z - player.pos.z);
      if (m.T.hostile && d > 56) { this.remove(m); continue; }
      if (!m.custom && d > keep) { this.remove(m); if (m.homeChunk) this.spawnedChunks.delete(m.homeChunk); continue; }
      if (d < 64) m.update(dt, player); // longe demais: fica parada (economiza)
      if (m.dead) { this.remove(m, !m.silent); continue; }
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
    if (P.armR) {
      const zombie = m.type === 'zombie';
      P.armR.rotation.x = zombie || m.state === 'aim' ? -Math.PI / 2 + (m.attackSwing > 0 ? 0.6 : 0) : -sw;
      P.armL.rotation.x = zombie || m.state === 'aim' ? -Math.PI / 2 : sw;
      if (P.legR) { P.legR.rotation.x = sw; P.legL.rotation.x = -sw; }
      if (m.attackSwing > 0) m.attackSwing -= 1 / 60;
    }
    if (P.leg0R) for (let i = 0; i < 4; i++) {
      const w = Math.sin(m.walkPhase * 1.5 + i * 1.3) * 0.35 * m.walkAmt;
      P[`leg${i}R`].rotation.set(0, (i - 1.5) * 0.35 + w, -0.45);
      P[`leg${i}L`].rotation.set(0, -(i - 1.5) * 0.35 - w, 0.45);
    }
    const mat = root.userData.mat;
    const fuse = m.fuse || 0;
    if (m.hurtTime > 0) mat.color.setRGB(1, 0.45 * light + 0.1, 0.45 * light + 0.1);
    else if (fuse > 0 && Math.floor(fuse * 8) % 2 === 0) mat.color.setRGB(1.6, 1.6, 1.6);
    else if (m.burning) mat.color.setRGB(Math.min(1.4, light * 1.4), light * 0.75, light * 0.4);
    else mat.color.setRGB(light, light, light);
    root.scale.setScalar(1 + fuse * 0.08);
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
