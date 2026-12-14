// =============================================================
//  Sobrevivência: vida, fome, ar, quedas, fogo/lava, morte;
//  itens soltos no chão; rachaduras ao minerar; fornalhas e baús.
// =============================================================
import * as THREE from '../lib/three.min.js';
import { BLOCKS, FURNACE_LIT, FURNACE_UNLIT } from './blocks.js';
import { ITEMS, info, maxStack, maxDur, SMELT, SMELT_TIME, fuelOf } from './items.js';
import { Body } from './player.js';
import { mulberry32 } from './noise.js';

const DIFF = { peaceful: 0, easy: 1, normal: 2, hard: 3 };

// ---------------- Vida e fome da Amelie ----------------
export class Stats {
  constructor(game) {
    this.game = game;
    this.reset();
  }
  reset() {
    this.health = 20; this.food = 20; this.sat = 5; this.exh = 0;
    this.air = 15; this.fire = 0; this.invuln = 0;
    this.regenT = 0; this.starveT = 0; this.drownT = 0; this.lavaT = 0; this.fireT = 0; this.cactusT = 0; this.voidT = 0;
    this.peak = null; this.dead = false; this.hurtFlash = 0;
    this.lastDistWalked = 0;
  }
  serialize() { return { health: this.health, food: this.food, sat: this.sat, air: this.air }; }
  load(s) {
    this.reset();
    if (s) { this.health = s.health ?? 20; this.food = s.food ?? 20; this.sat = s.sat ?? 5; this.air = s.air ?? 15; }
    if (this.health <= 0) this.health = 20;
  }
  get creative() { return this.game.mode === 'creative'; }
  get difficulty() { return DIFF[this.game.settings.get('difficulty')] ?? 2; }

  exhaust(v) { if (!this.creative) this.exh += v; }

  update(dt) {
    const g = this.game, p = g.player, w = g.world;
    if (this.dead) return;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.hurtFlash > 0) this.hurtFlash -= dt;

    // cansaço -> saturação -> fome
    const walked = p.distWalked - this.lastDistWalked;
    this.lastDistWalked = p.distWalked;
    if (p.sprinting) this.exhaust(walked * 0.1);
    while (this.exh >= 4) {
      this.exh -= 4;
      if (this.sat > 0) this.sat = Math.max(0, this.sat - 1);
      else this.food = Math.max(0, this.food - 1);
    }
    const diff = this.difficulty;
    if (diff === 0) { // pacífico: recupera tudo devagar
      this.regenT += dt;
      if (this.regenT > 1) { this.regenT = 0; this.health = Math.min(20, this.health + 1); this.food = Math.min(20, this.food + 1); }
    } else if (this.food >= 18 && this.health < 20) {
      this.regenT += dt;
      const every = this.food >= 20 && this.sat > 0 ? 0.5 : 4;
      if (this.regenT >= every) { this.regenT = 0; this.health = Math.min(20, this.health + 1); this.exhaust(6); }
    } else this.regenT = 0;
    if (this.food <= 0 && !this.creative) {
      this.starveT += dt;
      const floor = diff === 1 ? 10 : diff === 2 ? 1 : 0;
      if (this.starveT >= 4) { this.starveT = 0; if (this.health > floor) this.damage(1, 'starve'); }
    } else this.starveT = 0;

    // ar embaixo d'água
    if (p.eyeInWater === 11) {
      this.air = Math.max(0, this.air - dt);
      if (this.air <= 0) { this.drownT += dt; if (this.drownT >= 1) { this.drownT = 0; this.damage(2, 'drown'); } }
    } else { this.air = Math.min(15, this.air + dt * 6); this.drownT = 0; }

    // lava, fogo e cacto
    const fx = Math.floor(p.pos.x), fz = Math.floor(p.pos.z);
    const inLava = w.getBlock(fx, Math.floor(p.pos.y + 0.2), fz) === 41 || w.getBlock(fx, Math.floor(p.pos.y + 1), fz) === 41;
    if (inLava) { this.fire = 7; this.lavaT += dt; if (this.lavaT >= 0.5) { this.lavaT = 0; this.damage(4, 'lava'); } }
    if (p.inWater && !inLava) this.fire = 0;
    if (this.fire > 0) {
      this.fire -= dt;
      this.fireT += dt;
      if (this.fireT >= 1 && !inLava) { this.fireT = 0; this.damage(1, 'fire'); }
    }
    let cactus = false;
    p.forBoxes(p.pos.x - p.hw - 0.04, p.pos.y, p.pos.z - p.hw - 0.04, p.pos.x + p.hw + 0.04, p.pos.y + p.height, p.pos.z + p.hw + 0.04, (x0, y0, z0) => {
      if (w.getBlock(Math.floor(x0 + 0.01), Math.floor(y0 + 0.01), Math.floor(z0 + 0.01)) === 65) cactus = true;
    });
    if (cactus) { this.cactusT += dt; if (this.cactusT >= 0.5) { this.cactusT = 0; this.damage(1, 'cactus'); } } else this.cactusT = 0.5;

    // queda
    const air = !p.onGround && !p.inWater && !p.onLadder && !p.flying;
    if (air) this.peak = Math.max(this.peak ?? p.pos.y, p.pos.y);
    else {
      if (this.peak !== null && p.onGround && !p.inWater) {
        const fall = this.peak - p.pos.y;
        if (fall > 3.4) {
          this.damage(Math.floor(fall - 3), 'fall');
          g.sound.block('stone', 'break');
        }
      }
      this.peak = null;
    }
    if (p.inWater || p.onLadder || p.flying) this.peak = null;

    // abaixo do mundo
    if (p.pos.y < -12 && !this.creative) { this.voidT += dt; if (this.voidT > 0.5) { this.voidT = 0; this.damage(4, 'void'); } }
  }

  // Recebe dano; a armadura reduz golpes, flechas, explosões e fogo
  damage(amount, cause = 'generic', from = null) {
    const g = this.game;
    if (this.dead || amount <= 0) return false;
    if (this.creative && cause !== 'void') return false;
    if (this.invuln > 0 && cause !== 'starve' && cause !== 'drown') return false;
    let dmg = amount;
    if (cause === 'mob' || cause === 'arrow') {
      const d = this.difficulty;
      if (d === 0) return false;
      if (d === 1) dmg = Math.min(dmg / 2 + 1, dmg);
      if (d === 3) dmg *= 1.5;
    }
    if (['mob', 'arrow', 'explosion', 'lava', 'fire', 'cactus'].includes(cause)) {
      const pts = g.inv.armorPoints(ITEMS);
      dmg *= 1 - Math.min(20, pts) / 25;
      // a armadura se desgasta
      g.inv.armor.forEach((a, i) => {
        if (!a) return;
        a.d = (a.d || 0) + Math.max(1, Math.floor(amount / 4));
        if (a.d >= maxDur(a.id)) { g.inv.armor[i] = null; g.sound.block('metal', 'break'); g.ui.toast('Uma peça da armadura quebrou!'); }
      });
    }
    dmg = Math.max(0.5, Math.round(dmg * 2) / 2);
    this.health = Math.max(0, this.health - dmg);
    this.invuln = 0.5;
    this.hurtFlash = 0.35;
    this.exhaust(0.1);
    g.sound.hurt();
    g.shake = Math.max(g.shake, 0.25);
    if (from) {
      const p = g.player;
      const dx = p.pos.x - from.x, dz = p.pos.z - from.z, l = Math.hypot(dx, dz) || 1;
      p.vel.x += dx / l * 5; p.vel.z += dz / l * 5; p.vel.y = Math.max(p.vel.y, 4.5);
    }
    if (this.health <= 0) this.die(cause);
    g.app.updateStatsHud();
    return true;
  }

  heal(n) { this.health = Math.min(20, this.health + n); }

  eat(id) {
    const it = ITEMS[id];
    if (!it || !it.food) return false;
    this.food = Math.min(20, this.food + it.food);
    this.sat = Math.min(this.food, this.sat + it.sat);
    return true;
  }

  die(cause) {
    const g = this.game;
    this.dead = true;
    this.health = 0;
    const p = g.player;
    if (!g.settings.get('keepInventory')) {
      const all = [...g.inv.slots, ...g.inv.armor].filter(Boolean);
      for (const s of all) g.drops.spawn(s.id, s.n, s.d || 0, p.pos.x, p.pos.y + 1, p.pos.z, (Math.random() - 0.5) * 6, 3 + Math.random() * 2, (Math.random() - 0.5) * 6);
      g.inv.clear();
    }
    const msgs = {
      fall: 'A Amelie caiu de muito alto', lava: 'A Amelie tentou nadar na lava', fire: 'A Amelie pegou fogo',
      drown: 'A Amelie se afogou', starve: 'A Amelie morreu de fome', cactus: 'A Amelie abraçou um cacto',
      mob: 'A Amelie foi derrotada por um monstro', arrow: 'A Amelie foi atingida por uma flecha',
      explosion: 'A Amelie explodiu', void: 'A Amelie caiu para fora do mundo',
    };
    g.app.showDeath(msgs[cause] || 'A Amelie desmaiou');
  }

  respawn() {
    const g = this.game, m = g.meta;
    const sp = (m && m.bedSpawn) || (m && m.spawn) || { x: 0.5, y: 80, z: 0.5 };
    g.player.pos.x = sp.x; g.player.pos.y = sp.y + 0.1; g.player.pos.z = sp.z;
    g.player.vel.x = g.player.vel.y = g.player.vel.z = 0;
    g.player.flying = false;
    this.reset();
  }
}

// ---------------- Itens soltos no chão ----------------
class DropItem extends Body {
  constructor(world, id, n, d) {
    super(world, 0.125, 0.25);
    this.id = id; this.n = n; this.d = d;
    this.age = 0; this.spin = Math.random() * 6;
  }
}

export class Drops {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.geos = new Map();
    const r = game.renderer;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: r.chunkVert, fragmentShader: r.chunkFrag,
      uniforms: { ...r.uniforms, uAlphaTest: { value: 0.5 }, uMinLight: { value: 0.45 } },
      side: THREE.DoubleSide,
    });
    this.mergeT = 0;
  }
  geometry(id) {
    let g = this.geos.get(id);
    if (!g) { g = this.game.renderer.blockGeometry(id); this.geos.set(id, g); }
    return g;
  }
  spawn(id, n, d, x, y, z, vx = (Math.random() - 0.5) * 2, vy = 3, vz = (Math.random() - 0.5) * 2, delay = 0.6) {
    if (!id || n <= 0) return null;
    const it = new DropItem(this.game.world, id, n, d);
    it.pos.x = x; it.pos.y = y; it.pos.z = z;
    it.vel.x = vx; it.vel.y = vy; it.vel.z = vz;
    it.delay = delay;
    const { geo, flat } = this.geometry(id);
    const mesh = new THREE.Mesh(geo, this.mat);
    const holder = new THREE.Group();
    mesh.position.set(-0.5, flat ? 0 : -0.5, flat ? 0 : -0.5);
    holder.add(mesh);
    holder.scale.setScalar(flat ? 0.42 : 0.28);
    if (n > 1 && !flat) { const m2 = mesh.clone(); m2.position.x += 0.35; m2.position.y += 0.25; holder.add(m2); }
    this.game.renderer.scene.add(holder);
    it.mesh = holder; it.flat = flat;
    this.list.push(it);
    return it;
  }
  remove(it) {
    this.game.renderer.scene.remove(it.mesh);
    const i = this.list.indexOf(it);
    if (i >= 0) this.list.splice(i, 1);
  }
  clear() { for (const it of [...this.list]) this.remove(it); }

  update(dt) {
    const g = this.game, p = g.player;
    const alive = !g.stats.dead;
    this.mergeT += dt;
    for (const it of [...this.list]) {
      it.age += dt;
      if (it.age > 300 || it.pos.y < -30) { this.remove(it); continue; }
      if (!g.world.isChunkLoadedAt(it.pos.x, it.pos.z)) continue;
      it.sense();
      it.vel.y -= (it.inWater ? 6 : 24) * dt;
      if (it.inWater) it.vel.y = Math.max(it.vel.y, -1.5);
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(it.vel.x), Math.abs(it.vel.y), Math.abs(it.vel.z)) * dt / 0.2));
      const sdt = dt / steps;
      let ground = false;
      for (let s = 0; s < steps; s++) {
        if (it.moveAxis(1, it.vel.y * sdt)) { if (it.vel.y < 0) ground = true; it.vel.y = 0; }
        if (it.moveAxis(0, it.vel.x * sdt)) it.vel.x = 0;
        if (it.moveAxis(2, it.vel.z * sdt)) it.vel.z = 0;
      }
      // preso dentro de um bloco: sobe
      if (it.overlaps(it.pos.x, it.pos.y, it.pos.z)) it.pos.y += 4 * dt;
      it.onGround = ground;
      const fr = ground ? Math.exp(-8 * dt) : Math.exp(-0.5 * dt);
      it.vel.x *= fr; it.vel.z *= fr;
      it.spin += dt * 1.6;
      it.mesh.position.set(it.pos.x, it.pos.y + 0.15 + Math.sin(it.age * 2.5) * 0.06, it.pos.z);
      it.mesh.rotation.y = it.spin;
      // recolher
      if (alive && it.age > it.delay && g.state === 'playing') {
        const dx = p.pos.x - it.pos.x, dy = (p.pos.y + 0.8) - it.pos.y, dz = p.pos.z - it.pos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 1.6) {
          const left = g.inv.add(it.id, it.n, it.d);
          if (left < it.n) {
            g.sound.pop();
            if (left === 0) { this.remove(it); continue; }
            it.n = left;
          }
        } else if (dist < 2.2) { it.vel.x += dx * dt * 8; it.vel.z += dz * dt * 8; }
      }
    }
    // junta pilhas iguais próximas
    if (this.mergeT > 1) {
      this.mergeT = 0;
      for (let i = 0; i < this.list.length; i++) for (let j = i + 1; j < this.list.length; j++) {
        const a = this.list[i], b = this.list[j];
        if (a.id !== b.id || maxDur(a.id) || a.n + b.n > maxStack(a.id)) continue;
        if (Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y, a.pos.z - b.pos.z) < 0.8) { a.n += b.n; this.remove(b); j--; }
      }
    }
  }
  serialize() { return this.list.filter((i) => i.age < 280).slice(0, 200).map((i) => ({ id: i.id, n: i.n, d: i.d, x: i.pos.x, y: i.pos.y, z: i.pos.z })); }
  restore(list) { for (const s of list || []) this.spawn(s.id, s.n, s.d || 0, s.x, s.y + 0.2, s.z, 0, 0, 0, 0); }
}

// ---------------- Rachaduras ao minerar ----------------
export class Cracks {
  constructor(scene) {
    const rng = mulberry32(31337);
    const segs = [];
    for (let k = 0; k < 40; k++) {
      let x = 8 + (rng() - 0.5) * 6, y = 8 + (rng() - 0.5) * 6;
      const pts = [[x, y]];
      for (let s = 0; s < 4; s++) { x += (rng() - 0.5) * 7; y += (rng() - 0.5) * 7; pts.push([x, y]); }
      segs.push(pts);
    }
    this.tex = [];
    for (let st = 0; st < 10; st++) {
      const c = document.createElement('canvas'); c.width = c.height = 16;
      const ctx = c.getContext('2d');
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      for (let k = 0; k < 4 + st * 4; k++) for (const [x, y] of segs[k]) ctx.fillRect(Math.max(0, Math.min(15, Math.round(x))), Math.max(0, Math.min(15, Math.round(y))), 1, 1);
      // liga os pontos para formar linhas
      for (let k = 0; k < 4 + st * 4; k++) {
        const pts = segs[k];
        for (let i = 1; i < pts.length; i++) {
          const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
          const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
          for (let t = 0; t <= n; t++) ctx.fillRect(Math.round(x0 + (x1 - x0) * t / n), Math.round(y0 + (y1 - y0) * t / n), 1, 1);
        }
      }
      const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
      this.tex.push(t);
    }
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(1.004, 1.004, 1.004), this.mat);
    this.mesh.visible = false;
    this.mesh.renderOrder = 6;
    scene.add(this.mesh);
  }
  show(x, y, z, progress) {
    if (progress <= 0) { this.mesh.visible = false; return; }
    const st = Math.min(9, Math.floor(progress * 10));
    this.mat.map = this.tex[st];
    this.mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    this.mesh.visible = true;
  }
  hide() { this.mesh.visible = false; }
}

// ---------------- Fornalhas e baús ----------------
export class Containers {
  constructor(game) {
    this.game = game;
    this.map = new Map();
  }
  key(x, y, z) { return x + ',' + y + ',' + z; }
  get(x, y, z, type) {
    const k = this.key(x, y, z);
    let c = this.map.get(k);
    if (!c || c.type !== type) {
      c = type === 'chest' ? { type, slots: new Array(27).fill(null) }
        : { type, slots: [null, null, null], burn: 0, burnMax: 0, cook: 0 };
      c.pos = [x, y, z];
      this.map.set(k, c);
    }
    return c;
  }
  // Ao quebrar: devolve as pilhas que estavam dentro
  removeAt(x, y, z) {
    const k = this.key(x, y, z);
    const c = this.map.get(k);
    this.map.delete(k);
    return c ? c.slots.filter(Boolean) : [];
  }
  clear() { this.map.clear(); }

  // As fornalhas continuam trabalhando mesmo com a tela fechada
  tick(dt) {
    const w = this.game.world;
    for (const c of this.map.values()) {
      if (c.type !== 'furnace') continue;
      const [x, y, z] = c.pos;
      const inp = c.slots[0], fuel = c.slots[1], out = c.slots[2];
      const res = inp ? SMELT[inp.id] : undefined;
      const canOut = res !== undefined && (!out || (out.id === res && out.n < maxStack(res)));
      if (c.burn <= 0 && canOut && fuel && fuelOf(fuel.id) > 0) {
        c.burn = c.burnMax = fuelOf(fuel.id);
        const ret = ITEMS[fuel.id] && ITEMS[fuel.id].returns;
        fuel.n--;
        if (fuel.n <= 0) c.slots[1] = ret ? { id: ret, n: 1, d: 0 } : null;
      }
      if (c.burn > 0) {
        c.burn -= dt;
        if (canOut) {
          c.cook += dt;
          if (c.cook >= SMELT_TIME) {
            c.cook = 0;
            inp.n--; if (inp.n <= 0) c.slots[0] = null;
            if (out) out.n++; else c.slots[2] = { id: res, n: 1, d: 0 };
          }
        } else c.cook = 0;
      } else c.cook = Math.max(0, c.cook - dt * 2);
      // acende/apaga a fornalha no mundo
      const id = w.getBlock(x, y, z);
      if (id > 0 && BLOCKS[id].kind === 'furnace') {
        const want = c.burn > 0 ? FURNACE_LIT[id] : FURNACE_UNLIT[id];
        if (want !== undefined && want !== id) w.setBlock(x, y, z, want);
      }
    }
  }
  serialize() {
    const out = {};
    for (const [k, c] of this.map) {
      if (!c.slots.some(Boolean) && !(c.burn > 0)) continue;
      out[k] = { type: c.type, slots: c.slots.map((s) => (s ? { id: s.id, n: s.n, d: s.d || 0 } : null)), burn: c.burn || 0, burnMax: c.burnMax || 0, cook: c.cook || 0 };
    }
    return out;
  }
  load(data) {
    this.map.clear();
    for (const [k, c] of Object.entries(data || {})) { c.pos = k.split(',').map(Number); this.map.set(k, c); }
  }
}

export { info };
