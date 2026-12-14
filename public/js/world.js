// =============================================================
//  Mundo (thread principal): carrega/descarrega chunks em volta do
//  jogador, guarda os blocos para física/edição e conversa com o worker
// =============================================================
import { CHUNK, HEIGHT, SOLID, BLOCKS, R } from './blocks.js';

const FULL = [[0, 0, 0, 1, 1, 1]];

const key = (cx, cz) => cx + ',' + cz;

export class World {
  constructor(renderer) {
    this.renderer = renderer;
    this.chunks = new Map();       // carregados: key -> {cx,cz,blocks,meshes}
    this.pending = new Set();      // pedidos ao worker
    this.dirty = new Set();        // alterados desde o último salvamento
    this.retained = new Map();     // blocos alterados de chunks descarregados
    this.gen = 0;
    this.radius = 6;
    this.maxInflight = 4;
    this.center = [0, 0];
    this.onChunkLoaded = null;
    this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => this.onMessage(e.data);
    this.worker.onerror = (e) => console.error('Erro no worker', e.message || e);
    this.readyResolve = null;
  }

  // Reinicia o mundo (novo jogo ou carregar)
  reset({ seed, worldType, saved, needSpawn, fancyLeaves }) {
    this.unloadAll();
    this.gen++;
    this.dirty.clear();
    this.retained.clear();
    return new Promise((resolve) => {
      this.readyResolve = resolve;
      const transfer = (saved || []).map(([, a]) => a.buffer);
      this.worker.postMessage({ type: 'init', seed, worldType, saved, needSpawn, id: this.gen, opts: { fancyLeaves } }, transfer);
    });
  }

  unloadAll() {
    for (const c of this.chunks.values()) this.disposeChunk(c);
    this.chunks.clear();
    this.pending.clear();
    this.worker.postMessage({ type: 'unloadAll' });
  }

  disposeChunk(c) {
    c.dead = true;
    if (this._lc === c) this._lc = null;
    for (const m of c.meshes) this.renderer.disposeMesh(m);
    c.meshes = [];
  }

  onMessage(msg) {
    if (msg.type === 'ready') {
      if (msg.id !== this.gen) return;
      const r = this.readyResolve; this.readyResolve = null;
      r && r(msg.spawn);
      return;
    }
    if (msg.type === 'error') { console.error('[worker]', msg.message); return; }
    if (msg.type === 'cancel') { this.pending.delete(key(msg.cx, msg.cz)); return; }
    if (msg.gen !== this.gen) return; // mensagem de um mundo anterior
    const k = key(msg.cx, msg.cz);
    if (msg.type === 'chunk') {
      this.pending.delete(k);
      const [pcx, pcz] = this.center;
      if (Math.max(Math.abs(msg.cx - pcx), Math.abs(msg.cz - pcz)) > this.radius + 2) {
        // chegou tarde demais: ignora (o worker mantém os dados)
        return;
      }
      let c = this.chunks.get(k);
      if (c) this.disposeChunk(c);
      const blocks = this.retained.get(k) || msg.blocks;
      c = { cx: msg.cx, cz: msg.cz, blocks, meshes: [] };
      this.chunks.set(k, c);
      this.applyMesh(c, msg.mesh);
      this.onChunkLoaded && this.onChunkLoaded(c);
    } else if (msg.type === 'mesh') {
      const c = this.chunks.get(k);
      if (!c) return;
      this.applyMesh(c, msg.mesh);
    }
  }

  applyMesh(c, m) {
    const old = c.meshes;
    c.meshes = [
      this.renderer.makeChunkMesh(m.opaque, 0, c.cx, c.cz, m.yTop),
      this.renderer.makeChunkMesh(m.cutout, 1, c.cx, c.cz, m.yTop),
      this.renderer.makeChunkMesh(m.trans, 2, c.cx, c.cz, m.yTop),
    ].filter(Boolean);
    for (const o of old) this.renderer.disposeMesh(o);
  }

  // Chamado a cada quadro com a posição do jogador
  update(px, pz) {
    const pcx = Math.floor(px / CHUNK), pcz = Math.floor(pz / CHUNK);
    const R = this.radius;
    if (pcx !== this.center[0] || pcz !== this.center[1] || !this._sentCenter) {
      this.center = [pcx, pcz];
      this._sentCenter = true;
      this.worker.postMessage({ type: 'center', center: this.center, keep: R + 3, cancel: R + 1 });
      // descarregar distantes
      for (const [k, c] of this.chunks) {
        if (Math.max(Math.abs(c.cx - pcx), Math.abs(c.cz - pcz)) > R + 1) {
          this.disposeChunk(c);
          if (this.dirty.has(k)) this.retained.set(k, c.blocks);
          this.chunks.delete(k);
        }
      }
    }
    if (this.pending.size >= this.maxInflight) return;
    // procurar o próximo chunk faltando, do mais perto ao mais longe
    const want = [];
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const d2 = dx * dx + dz * dz;
      if (d2 > (R + 0.5) * (R + 0.5)) continue;
      const k = key(pcx + dx, pcz + dz);
      if (this.chunks.has(k) || this.pending.has(k)) continue;
      want.push([d2, pcx + dx, pcz + dz]);
    }
    if (!want.length) return;
    want.sort((a, b) => a[0] - b[0]);
    for (const [, cx, cz] of want) {
      if (this.pending.size >= this.maxInflight) break;
      this.pending.add(key(cx, cz));
      this.worker.postMessage({ type: 'load', cx, cz, gen: this.gen });
    }
  }

  // Quantos chunks do raio estão prontos (para a tela de carregamento)
  loadProgress(radius) {
    const [pcx, pcz] = this.center;
    let total = 0, ready = 0;
    for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dz * dz > (radius + 0.5) * (radius + 0.5)) continue;
      total++;
      if (this.chunks.has(key(pcx + dx, pcz + dz))) ready++;
    }
    return ready / total;
  }

  setRadius(r) {
    this.radius = r;
    this._sentCenter = false;
  }

  setFancyLeaves(v) {
    this.worker.postMessage({ type: 'opts', opts: { fancyLeaves: v } });
    this.worker.postMessage({ type: 'remeshAll', keys: [...this.chunks.keys()], gen: this.gen });
  }

  isChunkLoadedAt(x, z) {
    return this.chunks.has(key(Math.floor(x / CHUNK), Math.floor(z / CHUNK)));
  }

  getBlock(x, y, z) {
    if (y < 0 || y >= HEIGHT) return 0;
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    let c = this._lc;
    if (!c || c.cx !== cx || c.cz !== cz || c.dead) {
      c = this.chunks.get(key(cx, cz));
      if (!c) return -1;
      this._lc = c; // cache do último chunk lido (acelera física e raios)
    }
    return c.blocks[(x - cx * CHUNK) + ((z - cz * CHUNK) << 4) + (y << 8)];
  }

  isSolid(x, y, z) {
    if (y < 0) return true;
    if (y >= HEIGHT) return false;
    const b = this.getBlock(x, y, z);
    if (b < 0) return true;
    return SOLID[b] === 1;
  }

  // Caixas de colisão do bloco (null = atravessável)
  collisionAt(x, y, z) {
    if (y < 0) return FULL;
    if (y >= HEIGHT) return null;
    const id = this.getBlock(x, y, z);
    if (id < 0) return FULL;
    if (!SOLID[id]) return null;
    return BLOCKS[id].coll || FULL;
  }

  // Várias alterações de uma vez (uma só mensagem ao worker)
  setBlocks(edits) {
    const sent = [];
    for (const [x, y, z, id] of edits) {
      if (y < 0 || y >= HEIGHT) continue;
      const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
      const k = key(cx, cz);
      const c = this.chunks.get(k);
      if (!c) continue;
      const i = (x - cx * CHUNK) + ((z - cz * CHUNK) << 4) + (y << 8);
      if (c.blocks[i] === id) continue;
      c.blocks[i] = id;
      this.dirty.add(k);
      sent.push([x, y, z, id]);
    }
    if (sent.length) { this.worker.postMessage({ type: 'set', edits: sent, gen: this.gen }); this.onEdit && this.onEdit(sent); }
    return sent.length;
  }

  setBlock(x, y, z, id) {
    if (y < 0 || y >= HEIGHT) return false;
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    const k = key(cx, cz);
    const c = this.chunks.get(k);
    if (!c) return false;
    const i = (x - cx * CHUNK) + ((z - cz * CHUNK) << 4) + (y << 8);
    if (c.blocks[i] === id) return false;
    c.blocks[i] = id;
    this.dirty.add(k);
    this.worker.postMessage({ type: 'set', edits: [[x, y, z, id]], gen: this.gen });
    this.onEdit && this.onEdit([[x, y, z, id]]);
    return true;
  }

  // Raycast por voxels (DDA). Retorna {x,y,z,id,face,nx,ny,nz} ou null
  raycast(ox, oy, oz, dx, dy, dz, maxDist, liquids = false) {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const tDeltaX = Math.abs(1 / dx), tDeltaY = Math.abs(1 / dy), tDeltaZ = Math.abs(1 / dz);
    let tMaxX = dx > 0 ? (x + 1 - ox) * tDeltaX : (ox - x) * tDeltaX;
    let tMaxY = dy > 0 ? (y + 1 - oy) * tDeltaY : (oy - y) * tDeltaY;
    let tMaxZ = dz > 0 ? (z + 1 - oz) * tDeltaZ : (oz - z) * tDeltaZ;
    if (!isFinite(tMaxX)) tMaxX = Infinity;
    if (!isFinite(tMaxY)) tMaxY = Infinity;
    if (!isFinite(tMaxZ)) tMaxZ = Infinity;
    let face = -1, t = 0;
    for (let i = 0; i < 256 && t <= maxDist; i++) {
      const id = this.getBlock(x, y, z);
      if (id > 0 && (liquids || (id !== 11 && id !== 41))) {
        const b = BLOCKS[id];
        let boxes = null;
        if (b.render === R.CROSS) boxes = CROSS_BOX;
        else if (b.render === R.TORCH) boxes = TORCH_BOX;
        else if (b.render === R.DUST) boxes = DUST_BOX;
        else if (b.boxes) boxes = b.boxBounds || (b.boxBounds = b.boxes.map((bx) => bx.b.map((v) => v / 16)));
        if (!boxes) {
          const n = face >= 0 ? FACE_N[face] : [0, 1, 0];
          return { x, y, z, id, face: face >= 0 ? face : 2, nx: x + n[0], ny: y + n[1], nz: z + n[2], dist: t,
            px: ox + dx * t, py: oy + dy * t, pz: oz + dz * t };
        }
        let best = null;
        for (const bb of boxes) {
          const r = rayBox(ox, oy, oz, dx, dy, dz, x + bb[0], y + bb[1], z + bb[2], x + bb[3], y + bb[4], z + bb[5], maxDist);
          if (r && (!best || r.t < best.t)) best = r;
        }
        if (best) {
          // face interna da forma: o bloco novo vai para o vizinho do lado clicado
          const n = FACE_N[best.face];
          return { x, y, z, id, face: best.face, nx: x + n[0], ny: y + n[1], nz: z + n[2], dist: best.t,
            px: ox + dx * best.t, py: oy + dy * best.t, pz: oz + dz * best.t };
        }
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) { x += stepX; t = tMaxX; tMaxX += tDeltaX; face = stepX > 0 ? 1 : 0; }
      else if (tMaxY < tMaxZ) { y += stepY; t = tMaxY; tMaxY += tDeltaY; face = stepY > 0 ? 3 : 2; }
      else { z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; face = stepZ > 0 ? 5 : 4; }
    }
    return null;
  }

  // Retira (e copia) os chunks modificados para salvar
  takeDirty() {
    const out = [];
    for (const k of this.dirty) {
      const c = this.chunks.get(k);
      const blocks = c ? c.blocks : this.retained.get(k);
      if (blocks) out.push([k, blocks.slice()]);
    }
    this.dirty.clear();
    this.retained.clear();
    return out;
  }
  // Se o salvamento falhar, marca de novo como pendente
  restoreDirty(keys) { for (const k of keys) this.dirty.add(k); }
  hasUnsaved() { return this.dirty.size > 0; }
}

// face atingida -> normal (0:+X 1:-X 2:+Y 3:-Y 4:+Z 5:-Z)
const FACE_N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

const CROSS_BOX = [[0.1, 0, 0.1, 0.9, 0.85, 0.9]];
const TORCH_BOX = [[0.38, 0, 0.38, 0.62, 0.65, 0.62]];
const DUST_BOX = [[0, 0, 0, 1, 0.07, 1]];

// Interseção raio x caixa: {t, face} ou null
function rayBox(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1, maxD) {
  let tmin = -Infinity, tmax = Infinity, axis = -1;
  const o = [ox, oy, oz], d = [dx, dy, dz], mn = [x0, y0, z0], mx = [x1, y1, z1];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) return null; continue; }
    let t1 = (mn[i] - o[i]) / d[i], t2 = (mx[i] - o[i]) / d[i];
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    if (t1 > tmin) { tmin = t1; axis = i; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (tmax < 0 || tmin > maxD) return null;
  const t = Math.max(0, tmin);
  let face = 2;
  if (axis === 0) face = d[0] > 0 ? 1 : 0;
  else if (axis === 1) face = d[1] > 0 ? 3 : 2;
  else if (axis === 2) face = d[2] > 0 ? 5 : 4;
  return { t, face };
}
