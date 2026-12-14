// =============================================================
//  Pedra-vermelha (redstone) simplificada:
//  Fontes: alavanca, botão, placa de pressão, tocha e bloco de pedra-vermelha.
//  O pó leva o sinal por até 15 blocos (perde 1 por bloco).
//  Recebem sinal: lâmpadas (acendem), portas (abrem) e TNT (explode).
//  Um bloco sólido embaixo de alavanca/botão/placa fica "energizado"
//  e também liga o que estiver encostado nele.
// =============================================================
import { BLOCKS, OPAQUE, HEIGHT, dustId, doorId } from './blocks.js';

const K = (x, y, z) => x + ',' + y + ',' + z;
const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const H4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const TNT = 38;

export class Redstone {
  constructor(game) {
    this.game = game;
    this.world = game.world;
    this.dirty = new Map();       // posições que precisam ser reavaliadas
    this.buttons = new Map();     // botões pressionados -> tempo restante
    this.plates = new Set();      // placas de pressão ligadas
    this.doorPower = new Map();   // portas: estava energizada?
    this.primed = [];             // TNT acesa
    this.applying = false;
    this.world.onEdit = (edits) => this.onEdit(edits);
  }

  reset() {
    this.dirty.clear(); this.buttons.clear(); this.plates.clear(); this.doorPower.clear();
    for (const t of this.primed) this.game.renderer.removeEntityBlock(t.mesh);
    this.primed = [];
  }

  rs(id) { return id > 0 && BLOCKS[id] ? BLOCKS[id].rs : null; }

  // Qualquer edição perto de peças de pedra-vermelha agenda uma atualização
  onEdit(edits) {
    if (this.applying) return;
    for (const [x, y, z, id] of edits) {
      let near = !!this.rs(id);
      if (!near) for (const [dx, dy, dz] of N6) if (this.rs(this.world.getBlock(x + dx, y + dy, z + dz))) { near = true; break; }
      if (!near) for (const [dx, dz] of H4) for (const dy of [-1, 1]) if (this.rs(this.world.getBlock(x + dx, y + dy, z + dz)) === 'dust') near = true;
      if (near) this.dirty.set(K(x, y, z), [x, y, z]);
    }
  }
  touch(x, y, z) { this.dirty.set(K(x, y, z), [x, y, z]); }

  // ---------------- Interação ----------------
  toggleLever(x, y, z, id) {
    const on = BLOCKS[id].state.on;
    this.world.setBlock(x, y, z, on ? 447 : 448);
    this.game.sound.click();
  }
  pressButton(x, y, z) {
    this.world.setBlock(x, y, z, 450);
    this.buttons.set(K(x, y, z), { pos: [x, y, z], t: 1.0 });
    this.game.sound.click();
  }

  prime(x, y, z, fuse = 2.0) {
    if (!this.game.settings.get('tntExplodes')) {
      this.game.ui.toast('A explosão de TNT está desligada nas Opções');
      return;
    }
    if (this.world.getBlock(x, y, z) === TNT) this.world.setBlock(x, y, z, 0);
    const mesh = this.game.renderer.addEntityBlock(TNT, x, y, z);
    this.primed.push({ x, y, z, t: fuse, fuse, mesh });
    this.game.sound.fuse();
  }

  // ---------------- Atualização por quadro ----------------
  tick(dt) {
    // botões voltam sozinhos
    for (const [k, b] of this.buttons) {
      b.t -= dt;
      if (b.t <= 0) {
        this.buttons.delete(k);
        const [x, y, z] = b.pos;
        if (this.world.getBlock(x, y, z) === 450) { this.world.setBlock(x, y, z, 449); this.game.sound.click(); }
      }
    }
    // placas de pressão: liga quando alguém está em cima
    const want = new Set();
    const bodies = [this.game.player, ...this.game.mobs.list];
    for (const e of bodies) {
      if (e.flying) continue;
      const y = Math.floor(e.pos.y + 0.05);
      const w = e.hw * 0.9;
      for (const [ox, oz] of [[-w, -w], [w, -w], [-w, w], [w, w]]) {
        const x = Math.floor(e.pos.x + ox), z = Math.floor(e.pos.z + oz);
        const id = this.world.getBlock(x, y, z);
        if (id === 451 || id === 452) want.add(K(x, y, z));
      }
    }
    for (const k of want) if (!this.plates.has(k)) {
      const [x, y, z] = k.split(',').map(Number);
      this.world.setBlock(x, y, z, 452); this.game.sound.click();
    }
    for (const k of this.plates) if (!want.has(k)) {
      const [x, y, z] = k.split(',').map(Number);
      if (this.world.getBlock(x, y, z) === 452) { this.world.setBlock(x, y, z, 451); this.game.sound.click(); }
    }
    this.plates = want;

    // TNT acesa
    for (let i = this.primed.length - 1; i >= 0; i--) {
      const t = this.primed[i];
      t.t -= dt;
      this.game.renderer.flashEntityBlock(t.mesh, (Math.floor(t.t * 6) % 2) === 0, 1 + (1 - t.t / t.fuse) * 0.12);
      if (t.t <= 0) {
        this.primed.splice(i, 1);
        this.game.renderer.removeEntityBlock(t.mesh);
        this.explode(t.x + 0.5, t.y + 0.5, t.z + 0.5);
      }
    }

    if (this.dirty.size) {
      const seeds = [...this.dirty.values()];
      this.dirty.clear();
      this.recompute(seeds);
    }
  }

  // ---------------- Explosão ----------------
  explode(cx, cy, cz) {
    const R = 3.3;
    const edits = [];
    const chain = [];
    for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++)
      for (let y = Math.max(1, Math.floor(cy - R)); y <= Math.min(HEIGHT - 1, Math.ceil(cy + R)); y++)
        for (let z = Math.floor(cz - R); z <= Math.ceil(cz + R); z++) {
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy, z + 0.5 - cz);
          if (d > R + (Math.random() - 0.5) * 0.8) continue;
          const id = this.world.getBlock(x, y, z);
          if (id <= 0 || id === 12 || id === 34 || id === 11 || id === 41) continue;
          if (id === TNT) { chain.push([x, y, z]); continue; }
          edits.push([x, y, z, 0]);
          if (Math.random() < 0.15) this.game.renderer.spawnBreakParticles(x, y, z, id, 0.8);
        }
    this.world.setBlocks(edits);
    for (const [x, y, z] of chain) this.prime(x, y, z, 0.4 + Math.random() * 0.5);
    this.game.renderer.spawnSmoke(cx, cy, cz, 40);
    this.game.sound.explosion();
    this.game.shake = 0.6;
    // empurra a jogadora e as criaturas
    for (const e of [this.game.player, ...this.game.mobs.list]) {
      const dx = e.pos.x - cx, dy = e.pos.y + 0.9 - cy, dz = e.pos.z - cz;
      const d = Math.hypot(dx, dy, dz);
      if (d < R * 2.2 && d > 0.01) {
        const f = (1 - d / (R * 2.2)) * 14;
        e.vel.x += dx / d * f; e.vel.y += Math.max(3, dy / d * f); e.vel.z += dz / d * f;
        const power = Math.ceil((1 - d / (R * 2.2)) * 22);
        if (e === this.game.player) this.game.stats.damage(power, 'explosion', { x: cx, z: cz });
        else if (e.hurt) e.hurt(dx / d, dz / d, power, false);
      }
    }
  }

  // ---------------- Cálculo do sinal ----------------
  isActiveSource(id) {
    const b = BLOCKS[id];
    if (!b || !b.rs) return false;
    if (b.rs === 'source') return true;
    if (b.rs === 'lever' || b.rs === 'button' || b.rs === 'plate') return !!b.state.on;
    return false;
  }

  // Bloco sólido energizado por alavanca/botão/placa em cima dele ou tocha embaixo
  isStrong(x, y, z) {
    const id = this.world.getBlock(x, y, z);
    if (id <= 0 || !OPAQUE[id]) return false;
    const up = this.world.getBlock(x, y + 1, z);
    if (this.isActiveSource(up) && BLOCKS[up].rs !== 'source') return true;
    const dn = this.world.getBlock(x, y - 1, z);
    return dn === 446;
  }

  recompute(seeds) {
    const w = this.world;
    const visited = new Set();
    const region = [];
    const queue = [];
    for (const [x, y, z] of seeds) {
      queue.push([x, y, z]);
      for (const [dx, dy, dz] of N6) queue.push([x + dx, y + dy, z + dz]);
    }
    const [sx, sy, sz] = seeds[0];
    while (queue.length && visited.size < 6000) {
      const [x, y, z] = queue.pop();
      const k = K(x, y, z);
      if (visited.has(k) || y < 0 || y >= HEIGHT) continue;
      if (Math.abs(x - sx) > 40 || Math.abs(z - sz) > 40) continue;
      visited.add(k);
      const id = w.getBlock(x, y, z);
      if (id <= 0) continue;
      const role = this.rs(id);
      if (role) {
        region.push([x, y, z, id]);
        for (const [dx, dy, dz] of N6) queue.push([x + dx, y + dy, z + dz]);
        if (role === 'dust') for (const [dx, dz] of H4) { queue.push([x + dx, y + 1, z + dz]); queue.push([x + dx, y - 1, z + dz]); }
      } else if (OPAQUE[id] && this.isStrong(x, y, z)) {
        for (const [dx, dy, dz] of N6) queue.push([x + dx, y + dy, z + dz]);
      }
    }
    if (!region.length) return;

    // Potência do pó (propagação do maior para o menor)
    const level = new Map();
    const dust = region.filter((r) => BLOCKS[r[3]].rs === 'dust');
    for (const [x, y, z] of dust) level.set(K(x, y, z), 0);
    const buckets = Array.from({ length: 16 }, () => []);
    for (const [x, y, z] of dust) {
      let src = false;
      for (const [dx, dy, dz] of N6) {
        const nx = x + dx, ny = y + dy, nz = z + dz;
        const nid = w.getBlock(nx, ny, nz);
        if (this.isActiveSource(nid) || (dy !== 1 && this.isStrong(nx, ny, nz))) { src = true; break; }
      }
      if (src) { level.set(K(x, y, z), 15); buckets[15].push([x, y, z]); }
    }
    for (let lv = 15; lv >= 1; lv--) {
      for (const [x, y, z] of buckets[lv]) {
        if (level.get(K(x, y, z)) !== lv) continue;
        for (const [dx, dz] of H4) for (const dy of [0, 1, -1]) {
          const nx = x + dx, ny = y + dy, nz = z + dz;
          const nk = K(nx, ny, nz);
          if (!level.has(nk)) continue;
          if (dy === 1 && OPAQUE[w.getBlock(x, y + 1, z)]) continue;
          if (dy === -1 && OPAQUE[w.getBlock(nx, y, nz)]) continue;
          if (level.get(nk) < lv - 1) { level.set(nk, lv - 1); buckets[lv - 1].push([nx, ny, nz]); }
        }
      }
    }

    const edits = [];
    for (const [x, y, z, id] of dust) {
      const want = dustId(level.get(K(x, y, z)));
      if (want !== id) edits.push([x, y, z, want]);
    }
    const poweredAt = (x, y, z) => {
      for (const [dx, dy, dz] of N6) {
        const nx = x + dx, ny = y + dy, nz = z + dz;
        const nid = w.getBlock(nx, ny, nz);
        if (this.isActiveSource(nid)) return true;
        const lk = level.get(K(nx, ny, nz));
        if (lk && lk > 0) return true;
        if (this.isStrong(nx, ny, nz)) return true;
      }
      return false;
    };
    const primeList = [];
    for (const [x, y, z, id] of region) {
      const b = BLOCKS[id];
      if (b.rs === 'lamp') {
        const want = poweredAt(x, y, z) ? 454 : 453;
        if (want !== id) edits.push([x, y, z, want]);
      } else if (b.rs === 'tnt') {
        if (poweredAt(x, y, z)) primeList.push([x, y, z]);
      } else if (b.rs === 'door' && !b.state.upper) {
        const top = w.getBlock(x, y + 1, z);
        const p = poweredAt(x, y, z) || poweredAt(x, y + 1, z);
        const k = K(x, y, z);
        const was = this.doorPower.get(k) || false;
        if (p !== was) {
          this.doorPower.set(k, p);
          const st = b.state;
          if (!!st.open !== p) {
            edits.push([x, y, z, doorId(st.base, st.facing, p ? 1 : 0, 0)]);
            if (top > 0 && BLOCKS[top].kind === 'door') edits.push([x, y + 1, z, doorId(st.base, st.facing, p ? 1 : 0, 1)]);
            this.game.sound.door(p, st.iron);
          }
        }
      }
    }
    if (edits.length) {
      this.applying = true;
      w.setBlocks(edits);
      this.applying = false;
    }
    for (const [x, y, z] of primeList) this.prime(x, y, z);
  }
}
