// =============================================================
//  Jogo: loop principal, ações do jogador, tempo, salvar/carregar
// =============================================================
import * as THREE from '../lib/three.min.js';
import { BLOCKS, BY_KEY, R, SOLID, OPAQUE, CHUNK, HEIGHT, variantFor, stairsId, doorId } from './blocks.js';
import { Player } from './player.js';
import { Redstone } from './redstone.js';
import { Mobs } from './mobs.js';
import { Weather } from './weather.js';
import { WorldGen, BIOME_NAMES } from './worldgen.js';
import { hashString } from './noise.js';

const DEFAULT_HOTBAR = ['grass', 'dirt', 'stone', 'cobblestone', 'oak_planks', 'oak_log', 'glass', 'bricks', 'torch'].map((k) => BY_KEY[k].id);
const REPLACEABLE = new Set(['tall_grass', 'fern', 'dead_bush', 'water', 'lava'].map((k) => BY_KEY[k].id));
const FACE_NAMES = ['leste', 'oeste', 'cima', 'baixo', 'sul', 'norte'];
const LADDER_FACING = { 0: 1, 1: 3, 4: 2, 5: 0 }; // face clicada -> direção da escada de mão

// Direção para onde a jogadora olha: 0 norte, 1 leste, 2 sul, 3 oeste
export function facingFromYaw(yaw) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  if (Math.abs(fx) > Math.abs(fz)) return fx > 0 ? 1 : 3;
  return fz > 0 ? 2 : 0;
}

export function seedFrom(text) {
  if (!text) return Math.floor(Math.random() * 2147483647);
  if (/^-?\d+$/.test(text)) return Number(text) >>> 0;
  return hashString(text);
}

export class Game {
  constructor(app) {
    this.app = app;
    this.renderer = app.renderer;
    this.world = app.world;
    this.input = app.input;
    this.ui = app.ui;
    this.sound = app.sound;
    this.settings = app.settings;
    this.player = new Player(this.world);
    this.redstone = new Redstone(this);
    this.mobs = new Mobs(this);
    this.weather = new Weather(this);
    this.shake = 0;
    this.world.onEdit = (edits) => {
      this.redstone.onEdit(edits);
      for (const [x, , z] of edits) this.weather.forget(x, z);
    };
    this.world.onChunkLoaded = (c) => this.mobs.onChunkLoaded(c, this.meta ? this.meta.seed : 101);
    this.state = 'idle';
    this.meta = null;
    this.hotbar = DEFAULT_HOTBAR.slice();
    this.selected = 0;
    this.time = 1000;
    this.hudHidden = false;
    this.debug = false;
    this.breakTimer = 0; this.placeTimer = 0;
    this.breaking = false; this.placing = false;
    this.touchBreakAim = null;
    this.lastStepDist = 0;
    this.autosaveTimer = 0;
    this.fpsFrames = 0; this.fpsTime = 0; this.fps = 0;
    this.panoramaYaw = 0;
    this.screenshot = false;
    this.genInfo = null;
    this.wasInWater = false;
    this.view = 0; // 0 = 1ª pessoa, 1 = 3ª pessoa (atrás), 2 = 3ª pessoa (frente)
    this.tmpV = new THREE.Vector3();
    this.bindInput();
    this.last = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  // ------------------------------------------------------------
  bindInput() {
    const i = this.input;
    i.on('breakStart', () => { this.breaking = true; this.breakTimer = 0; this.doBreak(); });
    i.on('breakEnd', () => { this.breaking = false; });
    i.on('placeStart', () => { this.placing = true; this.placeTimer = 0; this.doPlace(); });
    i.on('placeEnd', () => { this.placing = false; });
    i.on('pick', () => this.doPick());
    i.on('releaseAll', () => { this.breaking = false; this.placing = false; this.touchBreakAim = null; });
    i.on('scroll', (d) => this.select((this.selected + d + 9) % 9));
    i.on('toggleFly', () => this.toggleFly());
    i.on('unlocked', () => { if (this.state === 'playing') this.app.pause(); });
    i.on('inventory', () => this.app.openInventory());
    i.on('pause', () => this.app.pause());
    i.on('cycleView', () => this.cycleView());
    // Toque
    i.on('touchTap', (x, y) => {
      if (this.settings.get('aimMode') === 'crosshair') this.doPlace();
      else this.doPlace(x, y);
    });
    i.on('touchBreakStart', (x, y) => {
      this.touchBreakAim = this.settings.get('aimMode') === 'crosshair' ? { center: true } : { x, y };
      this.breaking = true; this.breakTimer = 0; this.doBreak(this.touchBreakAim.x, this.touchBreakAim.y);
    });
    i.on('touchBreakMove', (x, y) => { if (this.touchBreakAim && !this.touchBreakAim.center) this.touchBreakAim = { x, y }; });
    i.on('touchBreakEnd', () => { this.breaking = false; this.touchBreakAim = null; });
    i.on('centerBreakStart', () => { this.breaking = true; this.breakTimer = 0; this.touchBreakAim = { center: true }; this.doBreak(); });
    i.on('centerBreakEnd', () => { this.breaking = false; this.touchBreakAim = null; });
    i.on('centerPlaceStart', () => { this.placing = true; this.placeTimer = 0; this.doPlace(); });
    i.on('centerPlaceEnd', () => { this.placing = false; });
    i.on('key', (code) => this.onKey(code));
  }

  onKey(code) {
    if (this.state === 'inventory') {
      if (this.ui.invKeyHandler && this.ui.invKeyHandler(code)) return;
      if (code === 'KeyE' || code === 'Escape') this.app.closeInventory();
      return;
    }
    if (this.state !== 'playing') {
      if (code === 'Escape' && this.state === 'paused' && this.ui.current === 'pause' && !this.ui.dialogOpen) this.app.resume();
      return;
    }
    const m = /^Digit([1-9])$/.exec(code);
    if (m) { this.select(Number(m[1]) - 1); return; }
    switch (code) {
      case 'KeyE': this.app.openInventory(); break;
      case 'Escape': if (!this.input.locked()) this.app.pause(); break;
      case 'F1': this.hudHidden = !this.hudHidden; this.app.refreshHud(); break;
      case 'F2': this.screenshot = true; break;
      case 'F5': this.cycleView(); break;
      case 'F3': this.debug = !this.debug; document.getElementById('debug').classList.toggle('hidden', !this.debug); break;
    }
  }

  // ------------------------------------------------------------
  select(i) {
    this.selected = i;
    this.ui.updateHotbar(this.hotbar, this.selected);
    const id = this.hotbar[i];
    this.ui.showItemName(id ? BLOCKS[id].name : '');
    this.renderer.setHandItem(id);
  }
  setHotbar(slot, id) {
    this.hotbar[slot] = id;
    this.ui.updateHotbar(this.hotbar, this.selected);
    if (slot === this.selected) this.renderer.setHandItem(id);
  }
  setTime(t) { this.time = t; this.ui.toast('Hora alterada'); }
  cycleView() {
    if (this.state !== 'playing') return;
    this.view = (this.view + 1) % 3;
    this.ui.toast(['Câmera: 1ª pessoa', 'Câmera: 3ª pessoa (atrás)', 'Câmera: 3ª pessoa (frente)'][this.view], 1200);
  }
  lookDir() {
    const p = this.player, cp = Math.cos(p.pitch);
    return { x: -Math.sin(p.yaw) * cp, y: Math.sin(p.pitch), z: -Math.cos(p.yaw) * cp };
  }

  toggleFly() {
    if (this.state !== 'playing') return;
    this.player.flying = !this.player.flying;
    if (this.player.flying) { this.player.vel.y = 2; this.player.onGround = false; }
    this.app.refreshHud();
  }

  // ------------------------------------------------------------
  // Raio a partir da câmera (centro da tela ou ponto tocado)
  // Raio a partir dos olhos (centro da tela) ou do ponto tocado.
  // Retorna o bloco mirado e, se houver, a criatura mais perto.
  ray(sx, sy, withMobs = false) {
    const cam = this.renderer.camera;
    let reach = this.settings.get('controls') === 'touch' ? 7.5 : 5.5;
    let o, d;
    if (sx === undefined) {
      o = this.player.eyePos; d = this.lookDir();
    } else {
      o = { x: cam.position.x, y: cam.position.y, z: cam.position.z };
      const v = this.tmpV;
      v.set((sx / window.innerWidth) * 2 - 1, -(sy / window.innerHeight) * 2 + 1, 0.5).unproject(cam).sub(cam.position).normalize();
      d = { x: v.x, y: v.y, z: v.z };
      if (this.view) reach += this.camDist || 0;
    }
    const hit = this.world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, reach);
    if (!withMobs) return hit;
    const mh = this.mobs.raycast(o, d, reach);
    if (mh && (!hit || mh.dist < hit.dist)) return { mob: mh.mob, dist: mh.dist, dir: d };
    return hit;
  }

  // Remove um bloco (e o que depende dele)
  removeBlock(x, y, z, id, particles = true) {
    const b = BLOCKS[id];
    const edits = [[x, y, z, 0]];
    if (b.kind === 'door') {
      const oy = b.state.upper ? y - 1 : y + 1;
      const other = this.world.getBlock(x, oy, z);
      if (other > 0 && BLOCKS[other].kind === 'door') edits.push([x, oy, z, 0]);
    }
    const above = this.world.getBlock(x, y + 1, z);
    if (above > 0 && (BLOCKS[above].needsSupport || (BLOCKS[above].kind === 'door' && !BLOCKS[above].state.upper))) {
      edits.push([x, y + 1, z, 0]);
      if (BLOCKS[above].kind === 'door') edits.push([x, y + 2, z, 0]);
      if (particles) this.renderer.spawnBreakParticles(x, y + 1, z, above, 0.8);
    }
    // escadas de mão encostadas neste bloco caem
    for (const [dx, dz, f] of [[0, 1, 2], [0, -1, 0], [1, 0, 1], [-1, 0, 3]]) {
      const n = this.world.getBlock(x + dx, y, z + dz);
      if (n > 0 && BLOCKS[n].kind === 'ladder' && BLOCKS[n].state.facing === f) edits.push([x + dx, y, z + dz, 0]);
    }
    this.world.setBlocks(edits);
    if (particles) this.renderer.spawnBreakParticles(x, y, z, id, this.renderer.dayFactor * 0.7 + 0.3);
    this.sound.block(b.sound, 'break');
  }

  doBreak(sx, sy) {
    if (this.state !== 'playing') return;
    const hit = this.ray(sx, sy, true);
    this.renderer.swing = 1;
    if (!hit) return;
    if (hit.mob) {
      const len = Math.hypot(hit.dir.x, hit.dir.z) || 1;
      hit.mob.hurt(hit.dir.x / len, hit.dir.z / len, 1);
      return;
    }
    this.removeBlock(hit.x, hit.y, hit.z, hit.id);
  }

  // Clique direito / toque: primeiro tenta usar (porta, alavanca...), senão coloca
  doPlace(sx, sy, repeat = false) {
    if (this.state !== 'playing') return;
    const hit = this.ray(sx, sy, true);
    if (!hit) return;
    const held = this.hotbar[this.selected];
    if (hit.mob) {
      if (held && BLOCKS[held].egg) this.spawnEgg(held, hit.mob.pos.x, hit.mob.pos.y, hit.mob.pos.z);
      return;
    }
    const hb = BLOCKS[hit.id];
    // acender TNT segurando uma tocha
    if (hit.id === 38 && (held === 40 || held === 446) && !this.player.sneaking) {
      if (!repeat) { this.renderer.swing = 1; this.redstone.prime(hit.x, hit.y, hit.z); }
      return;
    }
    if (hb.interact && !this.player.sneaking) {
      if (repeat) return;
      this.interact(hit, hb);
      this.placeTimer = -0.15; // evita repetir rápido
      return;
    }
    if (!held) return;
    const nb = BLOCKS[held];
    if (nb.egg) { this.spawnEgg(held, hit.nx + 0.5, hit.ny, hit.nz + 0.5); return; }
    const w = this.world;

    // meio-bloco sobre meio-bloco igual vira bloco inteiro
    if (nb.kind === 'slab' && hb.kind === 'slab' && hb.state.base === nb.state.base &&
      ((hb.state.half === 0 && hit.face === 2) || (hb.state.half === 1 && hit.face === 3))) {
      if (w.setBlock(hit.x, hit.y, hit.z, hb.full)) { this.renderer.swing = 1; this.sound.block(nb.sound, 'place'); }
      return;
    }
    let x = hit.nx, y = hit.ny, z = hit.nz;
    if (REPLACEABLE.has(hit.id) && hit.id !== held) { x = hit.x; y = hit.y; z = hit.z; }
    if (y < 0 || y >= HEIGHT) return;
    const cur = w.getBlock(x, y, z);
    if (nb.kind === 'slab' && cur > 0 && BLOCKS[cur].kind === 'slab' && BLOCKS[cur].state.base === nb.state.base) {
      if (w.setBlock(x, y, z, BLOCKS[cur].full)) { this.renderer.swing = 1; this.sound.block(nb.sound, 'place'); }
      return;
    }
    if (cur < 0 || (cur !== 0 && !REPLACEABLE.has(cur))) return;

    const fy = hit.py - Math.floor(hit.py); // altura do ponto clicado dentro do bloco
    const upperHalf = hit.face === 3 || (hit.face !== 2 && fy > 0.5 && fy < 0.999);
    const yaw = this.player.yaw;
    let id = held;
    const edits = [];
    const below = w.getBlock(x, y - 1, z);
    const supportOk = below > 0 && SOLID[below] && (OPAQUE[below] || (BLOCKS[below].kind === 'slab' && BLOCKS[below].state.half === 1) ||
      (BLOCKS[below].kind === 'stairs' && BLOCKS[below].state.half === 1));

    if (nb.kind === 'slab') id = nb.state.base + (upperHalf ? 1 : 0);
    else if (nb.kind === 'stairs') id = stairsId(nb.state.base, facingFromYaw(yaw), upperHalf ? 1 : 0);
    else if (nb.kind === 'ladder') {
      const f = LADDER_FACING[hit.face];
      if (f === undefined || !OPAQUE[hit.id]) { this.ui.toast('A escada de mão precisa ser colocada na lateral de um bloco'); return; }
      id = nb.state.base + f;
    } else if (nb.kind === 'door') {
      const up = w.getBlock(x, y + 1, z);
      if (!supportOk || (up !== 0 && !REPLACEABLE.has(up)) || y + 1 >= HEIGHT) return;
      const f = facingFromYaw(yaw);
      id = doorId(nb.state.base, f, 0, 0);
      edits.push([x, y + 1, z, doorId(nb.state.base, f, 0, 1)]);
    } else if (nb.needsSupport) {
      if (!supportOk) return;
    } else id = variantFor(held, hit.face, yaw);

    // não colocar dentro da jogadora ou de uma criatura
    const nbB = BLOCKS[id];
    if (SOLID[id]) {
      const boxes = nbB.coll || [[0, 0, 0, 1, 1, 1]];
      const hits = (e, cx, cy, cz) => boxes.some((bx) => cx + bx[3] > e.pos.x - e.hw && cx + bx[0] < e.pos.x + e.hw &&
        cz + bx[5] > e.pos.z - e.hw && cz + bx[2] < e.pos.z + e.hw && cy + bx[4] > e.pos.y && cy + bx[1] < e.pos.y + e.height);
      for (const e of [this.player, ...this.mobs.list]) {
        if (hits(e, x, y, z)) return;
        if (nb.kind === 'door' && hits(e, x, y + 1, z)) return;
      }
    }
    edits.unshift([x, y, z, id]);
    if (w.setBlocks(edits)) {
      this.renderer.swing = 1;
      this.sound.block(nb.sound, 'place');
    }
  }

  interact(hit, b) {
    const { x, y, z } = hit;
    this.renderer.swing = 1;
    if (b.kind === 'door') {
      const st = b.state;
      const open = st.open ? 0 : 1;
      const edits = [[x, y, z, doorId(st.base, st.facing, open, st.upper)]];
      const oy = st.upper ? y - 1 : y + 1;
      const other = this.world.getBlock(x, oy, z);
      if (other > 0 && BLOCKS[other].kind === 'door') edits.push([x, oy, z, doorId(st.base, st.facing, open, st.upper ? 0 : 1)]);
      this.world.setBlocks(edits);
      this.sound.door(open, st.iron);
    } else if (b.kind === 'lever') this.redstone.toggleLever(x, y, z, hit.id);
    else if (b.kind === 'button') { if (!b.state.on) this.redstone.pressButton(x, y, z); }
  }

  spawnEgg(id, x, y, z) {
    const type = BLOCKS[id].egg;
    const m = this.mobs.spawn(type, x, y, z, true);
    if (m) {
      this.renderer.swing = 1;
      this.renderer.spawnSmoke(x, y + 0.4, z, 6);
      this.sound.mob(type, 'idle', 1);
    } else this.ui.toast('Há criaturas demais por perto');
  }

  doPick() {
    const hit = this.ray();
    if (!hit) return;
    const fam = BLOCKS[hit.id].family;
    const idx = this.hotbar.indexOf(fam);
    if (idx >= 0) this.select(idx);
    else this.setHotbar(this.selected, fam), this.select(this.selected);
  }

  // ------------------------------------------------------------
  // Fundo animado do menu (panorama do mundo girando)
  async startPanorama() {
    this.state = 'menu';
    this.meta = null;
    this.mobs.clear();
    this.redstone.reset();
    this.world.setRadius(this.settings.get('controls') === 'touch' ? 3 : 5);
    const spawn = await this.world.reset({ seed: 101, worldType: 'normal', saved: [], needSpawn: true, fancyLeaves: this.settings.get('fancyLeaves') });
    this.panoramaPos = { x: spawn[0], y: spawn[1] + 22, z: spawn[2] };
    this.time = 1800;
  }

  // Inicia um mundo salvo (ou recém-criado)
  async startWorld(meta, saved) {
    this.state = 'loading';
    const loader = this.ui.loading(saved.length ? 'Carregando o mundo…' : 'Gerando o terreno…');
    this.meta = meta;
    this.genInfo = new WorldGen(meta.seed, meta.type);
    this.mobs.clear();
    this.redstone.reset();
    this.weather.load(meta.weather);
    this.world.setRadius(this.settings.get('renderDistance'));
    const spawn = await this.world.reset({
      seed: meta.seed, worldType: meta.type, saved, needSpawn: !meta.player, fancyLeaves: this.settings.get('fancyLeaves'),
    });
    if (!meta.player) {
      meta.player = { pos: { x: spawn[0], y: spawn[1], z: spawn[2] }, yaw: Math.PI * 0.75, pitch: -0.15, flying: false };
      meta.spawn = { x: spawn[0], y: spawn[1], z: spawn[2] };
    }
    this.player.setState(meta.player);
    this.player.autoJump = this.settings.get('autoJump') && this.settings.get('controls') === 'touch';
    this.hotbar = (meta.hotbar && meta.hotbar.length === 9) ? meta.hotbar.slice() : DEFAULT_HOTBAR.slice();
    this.selected = meta.selected || 0;
    this.time = meta.time ?? 1000;
    this.autosaveTimer = 0;

    // Espera os chunks em volta do jogador
    const need = Math.min(2, this.settings.get('renderDistance'));
    await new Promise((resolve) => {
      const tick = () => {
        this.world.update(this.player.pos.x, this.player.pos.z);
        const p = this.world.loadProgress(need);
        loader.set(p);
        if (p >= 1 && this.world.isChunkLoadedAt(this.player.pos.x, this.player.pos.z)) resolve();
        else setTimeout(tick, 50);
      };
      tick();
    });
    // não nascer dentro de blocos
    let guard = 0;
    while (this.player.overlaps(this.player.pos.x, this.player.pos.y, this.player.pos.z, 1.8) && guard++ < HEIGHT) this.player.pos.y += 1;
    this.mobs.restore(meta.mobs);

    this.state = 'playing';
    this.ui.clear();
    this.select(this.selected);
    this.app.refreshHud();
    this.input.enabled = true;
    this.input.lock();
    this.last = performance.now();
    if (this.app.autoPerf) this.app.autoPerf.reset();
  }

  // ------------------------------------------------------------
  async save(showToast = false) {
    if (!this.meta) return false;
    const m = this.meta;
    m.player = this.player.getState();
    m.time = Math.floor(this.time);
    m.hotbar = this.hotbar.slice();
    m.selected = this.selected;
    m.lastPlayed = Date.now();
    m.savedOnce = true;
    m.mobs = this.mobs.serialize();
    m.weather = this.weather.save();
    const items = this.world.takeDirty();
    try {
      await this.app.storage.saveChunks(m.id, items);
      await this.app.storage.putWorld(m);
      if (showToast) this.ui.toast('💾 Jogo salvo!');
      return true;
    } catch (e) {
      console.error(e);
      this.world.restoreDirty(items.map((it) => it[0]));
      this.ui.toast(e && e.name === 'QuotaExceededError' ? '⚠ Sem espaço no aparelho para salvar. Libere espaço e tente de novo.' : '⚠ Não foi possível salvar agora. Tente de novo em alguns segundos.', 5000);
      return false;
    }
  }

  // ------------------------------------------------------------
  loop(now) {
    requestAnimationFrame(this.loop);
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (!(dt > 0)) dt = 0.016;
    dt = Math.min(dt, 0.05);
    this.renderer.time += dt;

    if (this.app.autoPerf) this.app.autoPerf.frame(dt);
    this.fpsFrames++; this.fpsTime += dt;
    if (this.fpsTime >= 0.5) { this.fps = Math.round(this.fpsFrames / this.fpsTime); this.fpsFrames = 0; this.fpsTime = 0; this.app.updateFps(this.fps); }

    const cam = this.renderer.camera;
    const st = this.state;
    if (st === 'idle') { this.renderer.render(false); return; }

    if (st === 'menu') {
      if (!this.panoramaPos) return;
      this.panoramaYaw += dt * 0.05;
      cam.position.set(this.panoramaPos.x, this.panoramaPos.y, this.panoramaPos.z);
      cam.rotation.set(-0.3, this.panoramaYaw, 0);
      this.world.update(cam.position.x, cam.position.z);
      this.renderer.settings.renderDistance = this.world.radius;
      this.renderer.updateEnvironment(this.time, cam.position, 0, { rain: this.weather.rain * 0, flash: 0 });
      this.mobs.update(dt, { pos: { x: cam.position.x, y: cam.position.y, z: cam.position.z } }, 0.3 + 0.7 * this.renderer.dayFactor, this.world.radius);
      this.renderer.setHighlight(null);
      this.renderer.updatePlayerModel(this.player, false, 1);
      this.renderer.updateParticles(dt, null);
      this.renderer.render(false);
      return;
    }

    const p = this.player;
    const playing = st === 'playing';
    if (playing) {
      const [lx, ly] = this.input.consumeLook();
      p.yaw -= lx;
      p.pitch = Math.max(-Math.PI / 2 + 0.001, Math.min(Math.PI / 2 - 0.001, p.pitch - ly));
      p.update(dt, this.input);
      this.app.setFlyingClass(p.flying);
      this.redstone.tick(dt);
      this.mobs.update(dt, p, 0.3 + 0.7 * this.renderer.dayFactor, this.world.radius);
      if (this.settings.get('dayCycle')) this.time = (this.time + dt * 20) % 24000;

      // ações repetidas enquanto segura
      if (this.breaking) {
        this.breakTimer += dt;
        if (this.breakTimer >= 0.25) {
          this.breakTimer = 0;
          const a = this.touchBreakAim;
          if (a && !a.center) this.doBreak(a.x, a.y); else this.doBreak();
        }
      }
      if (this.placing) {
        this.placeTimer += dt;
        if (this.placeTimer >= 0.22) { this.placeTimer = 0; this.doPlace(undefined, undefined, true); }
      }
      // passos
      if (p.distWalked - this.lastStepDist > 1.7) {
        this.lastStepDist = p.distWalked;
        const below = this.world.getBlock(Math.floor(p.pos.x), Math.floor(p.pos.y - 0.2), Math.floor(p.pos.z));
        if (below > 0) this.sound.block(BLOCKS[below].sound, 'step');
      }
      if (p.inWater && !this.wasInWater && p.vel.y < -4) this.sound.splash();
      this.wasInWater = p.inWater;

      // salvamento automático a cada 2 min
      if (this.settings.get('autosave')) {
        this.autosaveTimer += dt;
        if (this.autosaveTimer > 120) { this.autosaveTimer = 0; this.save(false); }
      }
    }
    this.world.update(p.pos.x, p.pos.z);

    // Câmera
    const bob = { x: 0, y: 0 };
    if (this.settings.get('viewBobbing') && p.bobAmount > 0.01) {
      bob.x = Math.cos(p.bobPhase) * 0.045 * p.bobAmount;
      bob.y = Math.abs(Math.sin(p.bobPhase)) * 0.07 * p.bobAmount;
    }
    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
    const view = (playing || st === 'paused' || st === 'inventory') ? this.view : 0;
    if (view === 0) {
      cam.position.set(p.pos.x + cy * bob.x, p.pos.y + p.eye + bob.y, p.pos.z - sy * bob.x);
      cam.rotation.set(p.pitch, p.yaw, 0);
      this.camDist = 0;
    } else {
      // 3ª pessoa: afasta a câmera sem atravessar blocos
      const e = p.eyePos, d = this.lookDir();
      const sgn = view === 1 ? -1 : 1;
      const hit = this.world.raycast(e.x, e.y, e.z, d.x * sgn, d.y * sgn, d.z * sgn, 4);
      const dist = hit ? Math.max(0.3, hit.dist - 0.25) : 4;
      this.camDist = dist;
      cam.position.set(e.x + d.x * sgn * dist, e.y + d.y * sgn * dist, e.z + d.z * sgn * dist);
      if (view === 1) cam.rotation.set(p.pitch, p.yaw, 0);
      else cam.rotation.set(-p.pitch, p.yaw + Math.PI, 0);
    }
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const a = this.shake * 0.25;
      cam.position.x += (Math.random() - 0.5) * a; cam.position.y += (Math.random() - 0.5) * a; cam.position.z += (Math.random() - 0.5) * a;
    }
    this.renderer.updatePlayerModel(p, view !== 0, 0.3 + 0.7 * this.renderer.dayFactor);
    const fov = this.settings.get('fov') * (1 + p.fovBoost);
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    this.renderer.settings.renderDistance = this.world.radius;
    cam.updateMatrixWorld();

    if (playing) this.weather.update(dt, cam.position);
    this.renderer.updateEnvironment(this.time, cam.position, p.eyeInWater, { rain: this.weather.rain, flash: this.weather.flash });
    this.app.setWaterOverlay(p.eyeInWater);

    // Bloco mirado
    let hit = null;
    if (playing) {
      const touch = this.settings.get('controls') === 'touch';
      if (!touch || this.settings.get('aimMode') === 'crosshair') hit = this.ray();
      else if (this.input.touchAim) hit = this.ray(this.input.touchAim.x, this.input.touchAim.y);
    }
    this.renderer.setHighlight(this.hudHidden ? null : hit);
    this.renderer.updateHand(dt, { x: bob.x * 0.8, y: -bob.y * 0.6 }, 0.25 + 0.75 * this.renderer.dayFactor);
    this.renderer.updateParticles(dt, this.world);
    this.renderer.render(view === 0 && !this.hudHidden && (playing || st === 'paused' || st === 'inventory'));

    if (this.screenshot) { this.screenshot = false; this.takeScreenshot(); }
    if (this.debug && playing) this.updateDebug(hit);
  }

  takeScreenshot() {
    this.renderer.canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      const d = new Date();
      a.href = URL.createObjectURL(blob);
      a.download = `amelies-world_${d.toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
      document.body.append(a); a.click(); a.remove();
      this.ui.toast('📷 Captura de tela salva');
    });
  }

  updateDebug(hit) {
    const p = this.player;
    const bx = Math.floor(p.pos.x), by = Math.floor(p.pos.y), bz = Math.floor(p.pos.z);
    let biome = '-';
    if (this.genInfo) biome = BIOME_NAMES[this.genInfo.column(bx, bz).biome] || '-';
    const deg = ((-p.yaw * 180 / Math.PI) % 360 + 540) % 360 - 180;
    const dir = Math.abs(deg) < 45 ? 'Norte (−Z)' : Math.abs(deg) > 135 ? 'Sul (+Z)' : deg > 0 ? 'Leste (+X)' : 'Oeste (−X)';
    const hours = Math.floor(((this.time / 1000) + 6) % 24), mins = Math.floor(((this.time % 1000) / 1000) * 60);
    const lines = [
      `Amelie's World 2.0 (${this.fps} quadros/s)`,
      `XYZ: ${p.pos.x.toFixed(2)} / ${p.pos.y.toFixed(2)} / ${p.pos.z.toFixed(2)}`,
      `Jogadora: Amelie   Bloco: ${bx} ${by} ${bz}   Região: ${Math.floor(bx / CHUNK)} ${Math.floor(bz / CHUNK)}`,
      `Direção: ${dir} (${deg.toFixed(1)}°)`,
      `Bioma: ${biome}`,
      `Hora: ${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}   Regiões: ${this.world.chunks.size}   Criaturas: ${this.mobs.list.length}   Clima: ${this.weather.raining ? (this.weather.snow ? 'neve' : 'chuva') : 'limpo'}`,
      `Mundo: ${this.meta ? this.meta.name : '-'} • semente ${this.meta ? this.meta.seed : '-'}`,
    ];
    if (hit) lines.push(`Mirando: ${BLOCKS[hit.id].name} (${hit.x} ${hit.y} ${hit.z}), face de ${FACE_NAMES[hit.face]}`);
    const el = document.getElementById('debug');
    el.innerHTML = lines.map((l) => `<span>${l.replace(/</g, '&lt;')}</span>`).join('\n');
  }
}

export { DEFAULT_HOTBAR };
