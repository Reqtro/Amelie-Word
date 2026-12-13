// =============================================================
//  Web Worker: gera chunks e constrói as malhas sem travar o jogo
// =============================================================
import { WorldGen } from './worldgen.js';
import { buildChunkMesh, computeTints } from './mesher.js';
import { CHUNK, HEIGHT, EMIT } from './blocks.js';

let gen = null;
let opts = { fancyLeaves: true };
const chunks = new Map();     // "cx,cz" -> Uint16Array
const modified = new Set();   // chunks editados (nunca descartados)
const tintCache = new Map();
let center = [0, 0], keepRadius = 12;

const key = (cx, cz) => cx + ',' + cz;

function getChunk(cx, cz) {
  const k = key(cx, cz);
  let c = chunks.get(k);
  if (!c) {
    c = gen.generateChunk(cx, cz).blocks;
    chunks.set(k, c);
  }
  return c;
}

function tints(cx, cz) {
  const k = key(cx, cz);
  let t = tintCache.get(k);
  if (!t) { t = computeTints(gen, cx, cz); tintCache.set(k, t); }
  return t;
}

function mesh(cx, cz) {
  const m = buildChunkMesh(getChunk, cx, cz, tints(cx, cz), opts);
  return m;
}

function transferList(m) {
  const list = [];
  for (const g of [m.opaque, m.cutout, m.trans]) list.push(g.pos.buffer, g.uv.buffer, g.light.buffer, g.tint.buffer, g.index.buffer);
  return list;
}

function evict() {
  const [px, pz] = center;
  for (const k of chunks.keys()) {
    if (modified.has(k)) continue;
    const [cx, cz] = k.split(',').map(Number);
    if (Math.max(Math.abs(cx - px), Math.abs(cz - pz)) > keepRadius) {
      chunks.delete(k);
      tintCache.delete(k);
    }
  }
}

// Fila com prioridade simples: edições primeiro
const queue = [];
let busy = false;
function pump() {
  if (busy) return;
  busy = true;
  setTimeout(() => {
    busy = false;
    const job = queue.shift();
    if (job) { try { run(job); } catch (e) { postMessage({ type: 'error', message: String(e && e.stack || e) }); } }
    if (queue.length) pump();
  }, 0);
}

function run(job) {
  if (job.type === 'load') {
    const { cx, cz } = job;
    const data = getChunk(cx, cz);
    const m = mesh(cx, cz);
    const copy = data.slice();
    postMessage({ type: 'chunk', cx, cz, blocks: copy, mesh: m, gen: job.gen }, [copy.buffer, ...transferList(m)]);
  } else if (job.type === 'remesh') {
    const { cx, cz } = job;
    if (!chunks.has(key(cx, cz))) return;
    const m = mesh(cx, cz);
    postMessage({ type: 'mesh', cx, cz, mesh: m, gen: job.gen }, transferList(m));
  }
}

onmessage = (e) => {
  const msg = e.data;
  switch (msg.type) {
    case 'init': {
      gen = new WorldGen(msg.seed, msg.worldType);
      chunks.clear(); modified.clear(); tintCache.clear(); queue.length = 0;
      opts = { ...opts, ...(msg.opts || {}) };
      for (const [k, arr] of msg.saved || []) { chunks.set(k, arr); modified.add(k); }
      postMessage({ type: 'ready', spawn: msg.needSpawn ? gen.findSpawn() : null, id: msg.id });
      break;
    }
    case 'opts':
      opts = { ...opts, ...msg.opts };
      break;
    case 'load':
      queue.push({ type: 'load', cx: msg.cx, cz: msg.cz, gen: msg.gen });
      pump();
      break;
    case 'center':
      center = msg.center; keepRadius = msg.keep;
      // descarta pedidos que ficaram longe demais
      for (let i = queue.length - 1; i >= 0; i--) {
        const j = queue[i];
        if (j.type === 'load' && Math.max(Math.abs(j.cx - center[0]), Math.abs(j.cz - center[1])) > msg.cancel) {
          queue.splice(i, 1);
          postMessage({ type: 'cancel', cx: j.cx, cz: j.cz });
        }
      }
      evict();
      break;
    case 'set': {
      // Edições: [x, y, z, id] em coordenadas do mundo
      const touched = new Set();
      for (const [x, y, z, id] of msg.edits) {
        if (y < 0 || y >= HEIGHT) continue;
        const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
        const data = getChunk(cx, cz);
        const lx = x - cx * CHUNK, lz = z - cz * CHUNK;
        const i = lx + (lz << 4) + (y << 8);
        const old = data[i];
        data[i] = id;
        modified.add(key(cx, cz));
        // remalhar o chunk e os vizinhos que podem ser afetados (luz/faces)
        touched.add(key(cx, cz));
        const R = (EMIT[old] || EMIT[id]) ? 15 : 4;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = lx + dx * R, nz = lz + dz * R;
          if ((dx === 0 || nx < 0 || nx > 15) && (dz === 0 || nz < 0 || nz > 15)) touched.add(key(cx + dx, cz + dz));
        }
      }
      // primeiro o chunk da edição, depois os vizinhos
      const order = [...touched];
      for (let i = queue.length - 1; i >= 0; i--) {
        if (queue[i].type === 'remesh' && touched.has(key(queue[i].cx, queue[i].cz))) queue.splice(i, 1);
      }
      const jobs = order.map((k) => { const [cx, cz] = k.split(',').map(Number); return { type: 'remesh', cx, cz, gen: msg.gen }; });
      queue.unshift(...jobs);
      pump();
      break;
    }
    case 'remeshAll': {
      for (const k of msg.keys) { const [cx, cz] = k.split(',').map(Number); queue.push({ type: 'remesh', cx, cz, gen: msg.gen }); }
      pump();
      break;
    }
    case 'unloadAll':
      queue.length = 0;
      break;
  }
};
