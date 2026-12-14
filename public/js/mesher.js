// =============================================================
//  Mesher: converte os blocos de um chunk em malhas 3D.
//  - Oculta faces escondidas (face culling)
//  - Iluminação por inundação (luz do céu + luz de blocos)
//  - Iluminação suave + oclusão de ambiente (AO) por vértice
//  - Três grupos: opaco, recortado (folhas/vidro/plantas) e translúcido
// =============================================================
import {
  CHUNK, HEIGHT, BLOCKS, R, OPAQUE, LIGHT_OP, EMIT, RENDER, SELF_CULL, PARTIAL,
  TILE, ATLAS_COLS, MAX_ID,
} from './blocks.js';

// Pó de pedra-vermelha: com o que ele se conecta e sua cor por potência
const RS_CONN = new Uint8Array(MAX_ID), IS_DUST = new Uint8Array(MAX_ID);
BLOCKS.forEach((b, i) => {
  if (!b) return;
  if (b.kind === 'dust') IS_DUST[i] = 1;
  if (['dust', 'source', 'lever', 'button', 'plate'].includes(b.rs)) RS_CONN[i] = 1;
});
const DUST_COLORS = [];
for (let p = 0; p < 16; p++) DUST_COLORS.push([p ? 120 + p * 9 : 82, p ? 12 + p * 2 : 6, p ? 8 + p : 4]);

export const PAD = 15;                    // margem para a luz se espalhar
const W = CHUNK + PAD * 2;                // 46
const WW = W * W;
const VOL = WW * HEIGHT;

// Buffers reutilizados entre chamadas (o worker processa um chunk por vez)
const vox = new Uint16Array(VOL);
const sky = new Uint8Array(VOL);
const blk = new Uint8Array(VOL);
const QSIZE = 1 << 20;
const queue = new Int32Array(QSIZE);

const UV_TILE = TILE * 16;      // unidades de UV por textura (1/16 de texel)
const UV_INSET = 1;

const L = (x, y, z) => x + z * W + y * WW;

// ---------------- Construtor de buffers ----------------
class Group {
  constructor() {
    this.cap = 1024;
    this.n = 0; // vértices
    this.pos = new Uint16Array(this.cap * 3);
    this.uv = new Uint16Array(this.cap * 2);
    this.light = new Uint8Array(this.cap * 4);
    this.tint = new Uint8Array(this.cap * 4);
  }
  grow() {
    this.cap *= 2;
    const g = (a, k) => { const b = new a.constructor(this.cap * k); b.set(a); return b; };
    this.pos = g(this.pos, 3); this.uv = g(this.uv, 2);
    this.light = g(this.light, 4); this.tint = g(this.tint, 4);
  }
  vert(px, py, pz, u, v, s, b, sh, r, g, bl, flag) {
    if (this.n >= this.cap) this.grow();
    const i = this.n++;
    this.pos[i * 3] = px; this.pos[i * 3 + 1] = py; this.pos[i * 3 + 2] = pz;
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = v;
    this.light[i * 4] = s; this.light[i * 4 + 1] = b; this.light[i * 4 + 2] = sh; this.light[i * 4 + 3] = flag;
    this.tint[i * 4] = r; this.tint[i * 4 + 1] = g; this.tint[i * 4 + 2] = bl; this.tint[i * 4 + 3] = 255;
  }
  finish() {
    const quads = this.n / 4;
    const index = new Uint32Array(quads * 6);
    for (let q = 0; q < quads; q++) {
      const v = q * 4, o = q * 6;
      index[o] = v; index[o + 1] = v + 1; index[o + 2] = v + 2;
      index[o + 3] = v; index[o + 4] = v + 2; index[o + 5] = v + 3;
    }
    return {
      pos: this.pos.slice(0, this.n * 3), uv: this.uv.slice(0, this.n * 2),
      light: this.light.slice(0, this.n * 4), tint: this.tint.slice(0, this.n * 4), index,
    };
  }
}

// ---------------- Tabelas das faces ----------------
// 0:+X 1:-X 2:+Y 3:-Y 4:+Z 5:-Z
const DIR = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const FACE_VERTS = [
  [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]],
  [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
  [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]],
  [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
  [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
];
const FACE_UV = [
  [[0, 1], [1, 1], [1, 0], [0, 0]],
  [[0, 1], [1, 1], [1, 0], [0, 0]],
  [[0, 1], [1, 1], [1, 0], [0, 0]],
  [[0, 0], [1, 0], [1, 1], [0, 1]],
  [[0, 1], [1, 1], [1, 0], [0, 0]],
  [[0, 1], [1, 1], [1, 0], [0, 0]],
];
const SHADE = [0.6, 0.6, 1.0, 0.5, 0.8, 0.8];
const AO_F = [0.5, 0.68, 0.84, 1.0];

// Para cada face/vértice: deslocamentos dos vizinhos (lado1, lado2, canto) no plano da frente
const AO_OFF = FACE_VERTS.map((verts, f) => {
  const axis = DIR[f].findIndex((c) => c !== 0);
  const others = [0, 1, 2].filter((a) => a !== axis);
  return verts.map((v) => {
    const s1 = [0, 0, 0], s2 = [0, 0, 0];
    s1[others[0]] = v[others[0]] ? 1 : -1;
    s2[others[1]] = v[others[1]] ? 1 : -1;
    return [s1, s2, [s1[0] + s2[0], s1[1] + s2[1], s1[2] + s2[2]]];
  });
});

function tileUV(tile) {
  const col = tile % ATLAS_COLS, row = (tile / ATLAS_COLS) | 0;
  return [col * UV_TILE, row * UV_TILE];
}

// ---------------- Luz ----------------
function computeLight(yTop) {
  // 1) Luz do céu: colunas de cima para baixo
  const skyTop = new Int16Array(WW);
  for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
    let light = 15, top = yTop + 1;
    for (let y = yTop; y >= 0; y--) {
      const i = x + z * W + y * WW;
      const op = LIGHT_OP[vox[i]];
      if (op >= 15) light = 0;
      else if (op > 0) light = light > op ? light - op : 0;
      sky[i] = light;
      if (light === 15) top = y;
      if (PARTIAL[vox[i]]) light = 0; // meio-blocos e escadas fazem sombra embaixo
    }
    skyTop[x + z * W] = top;
  }
  // 2) Semear a propagação lateral (bordas de sombra)
  let head = 0, tail = 0;
  for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
    const c = x + z * W;
    let maxN = skyTop[c];
    if (x > 0 && skyTop[c - 1] > maxN) maxN = skyTop[c - 1];
    if (x < W - 1 && skyTop[c + 1] > maxN) maxN = skyTop[c + 1];
    if (z > 0 && skyTop[c - W] > maxN) maxN = skyTop[c - W];
    if (z < W - 1 && skyTop[c + W] > maxN) maxN = skyTop[c + W];
    for (let y = skyTop[c]; y < maxN && y <= yTop; y++) {
      queue[tail] = c + y * WW; tail = (tail + 1) & (QSIZE - 1);
    }
  }
  spread(sky, head, tail, yTop);

  // 3) Luz de blocos (tochas, pedra luminosa, lava...)
  blk.fill(0, 0, (yTop + 1) * WW);
  head = 0; tail = 0;
  const lim = (yTop + 1) * WW;
  for (let i = 0; i < lim; i++) {
    const e = EMIT[vox[i]];
    if (e) { blk[i] = e; queue[tail] = i; tail = (tail + 1) & (QSIZE - 1); }
  }
  spread(blk, head, tail, yTop);
}

function spread(arr, head, tail, yTop) {
  while (head !== tail) {
    const i = queue[head]; head = (head + 1) & (QSIZE - 1);
    const lv = arr[i];
    if (lv <= 1) continue;
    const y = (i / WW) | 0;
    const r = i - y * WW;
    const z = (r / W) | 0;
    const x = r - z * W;
    for (let d = 0; d < 6; d++) {
      let n;
      if (d === 0) { if (x >= W - 1) continue; n = i + 1; }
      else if (d === 1) { if (x <= 0) continue; n = i - 1; }
      else if (d === 2) { if (y >= yTop) continue; n = i + WW; }
      else if (d === 3) { if (y <= 0 || PARTIAL[vox[i]]) continue; n = i - WW; }
      else if (d === 4) { if (z >= W - 1) continue; n = i + W; }
      else { if (z <= 0) continue; n = i - W; }
      const op = LIGHT_OP[vox[n]];
      if (op >= 15) continue;
      const nl = lv - 1 - op;
      if (nl > arr[n]) {
        arr[n] = nl;
        queue[tail] = n; tail = (tail + 1) & (QSIZE - 1);
      }
    }
  }
}

// ---------------- Mesher principal ----------------
/**
 * getChunk(cx, cz) -> Uint8Array dos blocos (deve existir para os 9 chunks)
 * tints: { grass: Uint8Array(256*3), foliage: Uint8Array(256*3) }
 */
export function buildChunkMesh(getChunk, cx, cz, tints, opts = {}) {
  const fancyLeaves = opts.fancyLeaves !== false;

  // 1) Copiar a vizinhança 3x3 para o volume local
  let maxY = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const data = getChunk(cx + dx, cz + dz);
    const sx0 = dx === -1 ? CHUNK - PAD : 0, sx1 = dx === 1 ? PAD : CHUNK;
    const sz0 = dz === -1 ? CHUNK - PAD : 0, sz1 = dz === 1 ? PAD : CHUNK;
    const ox = (dx + 1) === 0 ? -(CHUNK - PAD) : (dx === 0 ? PAD : PAD + CHUNK);
    const oz = (dz + 1) === 0 ? -(CHUNK - PAD) : (dz === 0 ? PAD : PAD + CHUNK);
    for (let y = 0; y < HEIGHT; y++) {
      for (let z = sz0; z < sz1; z++) {
        const src = (z << 4) + (y << 8);
        const dst = (z + oz) * W + y * WW + ox;
        for (let x = sx0; x < sx1; x++) {
          const v = data[src + x];
          vox[dst + x] = v;
          if (v && y > maxY) maxY = y;
        }
      }
    }
  }
  const yTop = Math.min(HEIGHT - 1, maxY + 1);
  computeLight(yTop);

  const opaque = new Group(), cutout = new Group(), trans = new Group();

  const blockAt = (x, y, z) => {
    if (y < 0) return 12; // rocha-matriz
    if (y > yTop) return 0;
    return vox[L(x, y, z)];
  };
  const skyAt = (x, y, z) => (y > yTop ? 15 : y < 0 ? 0 : sky[L(x, y, z)]);
  const blkAt = (x, y, z) => (y > yTop || y < 0 ? 0 : blk[L(x, y, z)]);

  const tmpS = [0, 0, 0, 0], tmpB = [0, 0, 0, 0], tmpA = [0, 0, 0, 0];

  // Emite uma face de cubo com luz suave + AO
  function cubeFace(g, b, f, x, y, z, lx, lz, tint, yScale, flag) {
    const tile = b.faces[f];
    const [tu, tv] = tileUV(tile);
    const d = DIR[f];
    const fx = x + d[0], fy = y + d[1], fz = z + d[2];
    const verts = FACE_VERTS[f];
    const offs = AO_OFF[f];
    for (let v = 0; v < 4; v++) {
      const [s1, s2, c] = offs[v];
      const o1 = OPAQUE[blockAt(fx + s1[0], fy + s1[1], fz + s1[2])];
      const o2 = OPAQUE[blockAt(fx + s2[0], fy + s2[1], fz + s2[2])];
      const oc = (o1 && o2) ? 1 : OPAQUE[blockAt(fx + c[0], fy + c[1], fz + c[2])];
      const ao = (o1 && o2) ? 0 : 3 - (o1 + o2 + oc);
      let ss = skyAt(fx, fy, fz), bb = blkAt(fx, fy, fz), n = 1;
      if (!o1) { ss += skyAt(fx + s1[0], fy + s1[1], fz + s1[2]); bb += blkAt(fx + s1[0], fy + s1[1], fz + s1[2]); n++; }
      if (!o2) { ss += skyAt(fx + s2[0], fy + s2[1], fz + s2[2]); bb += blkAt(fx + s2[0], fy + s2[1], fz + s2[2]); n++; }
      if (!oc) { ss += skyAt(fx + c[0], fy + c[1], fz + c[2]); bb += blkAt(fx + c[0], fy + c[1], fz + c[2]); n++; }
      tmpS[v] = Math.round((ss / n) * 16);  // 0..240
      tmpB[v] = Math.round((bb / n) * 16);
      tmpA[v] = Math.round(255 * SHADE[f] * AO_F[ao]);
    }
    // Escolhe a diagonal para evitar artefatos de AO
    const br = (k) => tmpA[k] * (Math.max(tmpS[k], tmpB[k]) + 16);
    const flip = br(0) + br(2) < br(1) + br(3);
    const rot = b.rot[f];
    for (let k = 0; k < 4; k++) {
      const v = flip ? (k + 1) & 3 : k;
      const p = verts[v];
      const uvc = FACE_UV[f][rot ? (v + 1) & 3 : v];
      const side = f !== 2 && f !== 3;
      const vv = uvc[1] ? UV_TILE - UV_INSET : UV_INSET + (side ? (16 - yScale) * 16 : 0);
      g.vert(
        (lx + p[0]) * 16, (y + p[1]) * 16 - (p[1] === 1 ? 16 - yScale : 0), (lz + p[2]) * 16,
        tu + (uvc[0] ? UV_TILE - UV_INSET : UV_INSET), tv + vv,
        tmpS[v], tmpB[v], tmpA[v], tint[0], tint[1], tint[2], flag,
      );
    }
  }

  const WHITE = [255, 255, 255];
  const BIRCH = [128, 167, 85], SPRUCE = [97, 153, 97];
  const colTint = [0, 0, 0], colFol = [0, 0, 0];

  for (let lz = 0; lz < CHUNK; lz++) for (let lx = 0; lx < CHUNK; lx++) {
    const x = lx + PAD, z = lz + PAD;
    const ci = (lx + lz * 16) * 3;
    colTint[0] = tints.grass[ci]; colTint[1] = tints.grass[ci + 1]; colTint[2] = tints.grass[ci + 2];
    colFol[0] = tints.foliage[ci]; colFol[1] = tints.foliage[ci + 1]; colFol[2] = tints.foliage[ci + 2];
    for (let y = 0; y <= yTop; y++) {
      const id = vox[L(x, y, z)];
      if (!id) continue;
      const b = BLOCKS[id];
      const rt = RENDER[id];
      let tintAll = WHITE;
      if (b.tint === 'grass') tintAll = colTint;
      else if (b.tint === 'foliage') tintAll = colFol;
      else if (b.tint === 'birch') tintAll = BIRCH;
      else if (b.tint === 'spruce') tintAll = SPRUCE;

      if (rt === R.CUBE || rt === R.CUTOUT || rt === R.TRANS) {
        const g = rt === R.CUBE ? opaque : rt === R.CUTOUT ? cutout : trans;
        const isLeaf = rt === R.CUTOUT && b.lightOp === 1;
        for (let f = 0; f < 6; f++) {
          const d = DIR[f];
          const nb = blockAt(x + d[0], y + d[1], z + d[2]);
          if (OPAQUE[nb]) continue;
          if (nb === id && (SELF_CULL[id] || (isLeaf && !fancyLeaves))) continue;
          if (rt === R.TRANS && RENDER[nb] === R.TRANS && SELF_CULL[nb] && BLOCKS[nb].family === b.family) continue;
          const tint = b.tintFaces ? (b.tintFaces.includes(f) ? tintAll : WHITE) : tintAll;
          cubeFace(g, b, f, x, y, z, lx, lz, tint, 16, 0);
        }
      } else if (rt === R.LIQUID) {
        const g = id === 11 ? trans : opaque;
        const above = blockAt(x, y + 1, z);
        const full = above === id;
        const ys = full ? 16 : 14;
        const flag = id === 11 ? 1 : 2;
        for (let f = 0; f < 6; f++) {
          const d = DIR[f];
          const nb = blockAt(x + d[0], y + d[1], z + d[2]);
          if (nb === id) continue;
          if (OPAQUE[nb]) continue;
          if (f === 2 && full) continue;
          if (id === 11 && nb === 29) continue; // água sob o gelo não aparece
          cubeFace(g, b, f, x, y, z, lx, lz, WHITE, ys, flag);
        }
      } else if (rt === R.CROSS) {
        const s = sky[L(x, y, z)] * 16, bl = blk[L(x, y, z)] * 16;
        const [tu, tv] = tileUV(b.faces[0]);
        const sh = 235;
        const t = tintAll;
        const quads = [
          [[1, 1], [15, 15]], [[15, 15], [1, 1]],
          [[1, 15], [15, 1]], [[15, 1], [1, 15]],
        ];
        for (const [a, c] of quads) {
          const x0 = lx * 16 + a[0], z0 = lz * 16 + a[1], x1 = lx * 16 + c[0], z1 = lz * 16 + c[1];
          const y0 = y * 16, y1 = y * 16 + 16;
          cutout.vert(x0, y0, z0, tu + UV_INSET, tv + UV_TILE - UV_INSET, s, bl, sh, t[0], t[1], t[2], 0);
          cutout.vert(x1, y0, z1, tu + UV_TILE - UV_INSET, tv + UV_TILE - UV_INSET, s, bl, sh, t[0], t[1], t[2], 0);
          cutout.vert(x1, y1, z1, tu + UV_TILE - UV_INSET, tv + UV_INSET, s, bl, sh, t[0], t[1], t[2], 0);
          cutout.vert(x0, y1, z0, tu + UV_INSET, tv + UV_INSET, s, bl, sh, t[0], t[1], t[2], 0);
        }
      } else if (rt === R.BOX) {
        const g = b.group === 'cutout' ? cutout : opaque;
        const ownS = sky[L(x, y, z)] * 16, ownB = blk[L(x, y, z)] * 16;
        for (const bx of b.boxes) {
          const B = bx.b;
          for (let f = 0; f < 6; f++) {
            const d = DIR[f];
            const onBorder = (f === 0 && B[3] === 16) || (f === 1 && B[0] === 0) || (f === 2 && B[4] === 16) ||
              (f === 3 && B[1] === 0) || (f === 4 && B[5] === 16) || (f === 5 && B[2] === 0);
            const nb = blockAt(x + d[0], y + d[1], z + d[2]);
            if (onBorder && OPAQUE[nb]) continue;
            let ls = ownS, lb = ownB;
            if (!OPAQUE[nb]) { ls = Math.max(ls, skyAt(x + d[0], y + d[1], z + d[2]) * 16); lb = Math.max(lb, blkAt(x + d[0], y + d[1], z + d[2]) * 16); }
            const [tu, tv] = tileUV(bx.tile ?? b.faces[f]);
            const sh = Math.round(255 * SHADE[f]);
            const verts = FACE_VERTS[f];
            for (let k = 0; k < 4; k++) {
              const p = verts[k];
              const vx = p[0] ? B[3] : B[0], vy = p[1] ? B[4] : B[1], vz = p[2] ? B[5] : B[2];
              let u, v;
              if (f === 0) { u = 16 - vz; v = 16 - vy; } else if (f === 1) { u = vz; v = 16 - vy; }
              else if (f === 2 || f === 3) { u = vx; v = vz; } else if (f === 4) { u = vx; v = 16 - vy; } else { u = 16 - vx; v = 16 - vy; }
              const uu = tu + u * 16 + (u === 0 ? UV_INSET : u === 16 ? -UV_INSET : 0);
              const vv2 = tv + v * 16 + (v === 0 ? UV_INSET : v === 16 ? -UV_INSET : 0);
              g.vert(lx * 16 + vx, y * 16 + vy, lz * 16 + vz, uu, vv2, ls, lb, sh, 255, 255, 255, 0);
            }
          }
        }
      } else if (rt === R.DUST) {
        const col = DUST_COLORS[b.state.power];
        const s = sky[L(x, y, z)] * 16, bl = Math.max(blk[L(x, y, z)] * 16, b.state.power * 8);
        const conn = (dx, dz) => {
          const n = blockAt(x + dx, y, z + dz);
          if (RS_CONN[n]) return true;
          if (IS_DUST[blockAt(x + dx, y + 1, z + dz)] && !OPAQUE[blockAt(x, y + 1, z)]) return true;
          return IS_DUST[blockAt(x + dx, y - 1, z + dz)] && !OPAQUE[n];
        };
        const ex = conn(1, 0) || conn(-1, 0), ez = conn(0, 1) || conn(0, -1);
        const [tu, tv] = tileUV(b.faces[0]);
        const Y = y * 16 + 1, X0 = lx * 16, Z0 = lz * 16;
        const T = UV_TILE - UV_INSET, I = UV_INSET;
        if (ex || !ez) { // linha leste-oeste
          cutout.vert(X0, Y, Z0 + 16, tu + I, tv + T, s, bl, 255, col[0], col[1], col[2], 0);
          cutout.vert(X0 + 16, Y, Z0 + 16, tu + T, tv + T, s, bl, 255, col[0], col[1], col[2], 0);
          cutout.vert(X0 + 16, Y, Z0, tu + T, tv + I, s, bl, 255, col[0], col[1], col[2], 0);
          cutout.vert(X0, Y, Z0, tu + I, tv + I, s, bl, 255, col[0], col[1], col[2], 0);
        }
        if (ez || !ex) { // linha norte-sul (textura girada)
          cutout.vert(X0, Y, Z0 + 16, tu + T, tv + I, s, bl, 255, col[0], col[1], col[2], 0);
          cutout.vert(X0 + 16, Y, Z0 + 16, tu + T, tv + T, s, bl, 255, col[0], col[1], col[2], 0);
          cutout.vert(X0 + 16, Y, Z0, tu + I, tv + T, s, bl, 255, col[0], col[1], col[2], 0);
          cutout.vert(X0, Y, Z0, tu + I, tv + I, s, bl, 255, col[0], col[1], col[2], 0);
        }
      } else if (rt === R.TORCH) {
        const s = sky[L(x, y, z)] * 16, bl = 15 * 16;
        const [tu, tv] = tileUV(b.faces[0]);
        const X0 = lx * 16 + 7, X1 = lx * 16 + 9, Z0 = lz * 16 + 7, Z1 = lz * 16 + 9;
        const Y0 = y * 16, Y1 = y * 16 + 10;
        const u0 = tu + 7 * 16, u1 = tu + 9 * 16, vt = tv + 6 * 16, vb = tv + 16 * 16;
        const sides = [
          [[X1, Y0, Z1], [X1, Y0, Z0], [X1, Y1, Z0], [X1, Y1, Z1], 0.6],
          [[X0, Y0, Z0], [X0, Y0, Z1], [X0, Y1, Z1], [X0, Y1, Z0], 0.6],
          [[X0, Y0, Z1], [X1, Y0, Z1], [X1, Y1, Z1], [X0, Y1, Z1], 0.8],
          [[X1, Y0, Z0], [X0, Y0, Z0], [X0, Y1, Z0], [X1, Y1, Z0], 0.8],
        ];
        for (const [a, bq, c, dd, sh] of sides) {
          const shv = Math.round(255 * sh);
          cutout.vert(a[0], a[1], a[2], u0, vb, s, bl, shv, 255, 255, 255, 0);
          cutout.vert(bq[0], bq[1], bq[2], u1, vb, s, bl, shv, 255, 255, 255, 0);
          cutout.vert(c[0], c[1], c[2], u1, vt, s, bl, shv, 255, 255, 255, 0);
          cutout.vert(dd[0], dd[1], dd[2], u0, vt, s, bl, shv, 255, 255, 255, 0);
        }
        // topo (chama)
        cutout.vert(X0, Y1, Z1, u0, tv + 8 * 16, s, bl, 255, 255, 255, 255, 0);
        cutout.vert(X1, Y1, Z1, u1, tv + 8 * 16, s, bl, 255, 255, 255, 255, 0);
        cutout.vert(X1, Y1, Z0, u1, tv + 6 * 16, s, bl, 255, 255, 255, 255, 0);
        cutout.vert(X0, Y1, Z0, u0, tv + 6 * 16, s, bl, 255, 255, 255, 255, 0);
      }
    }
  }

  return {
    opaque: opaque.finish(),
    cutout: cutout.finish(),
    trans: trans.finish(),
    yTop,
  };
}

// Tabelas de tinta por coluna, calculadas a partir do gerador
export function computeTints(gen, cx, cz) {
  const grass = new Uint8Array(256 * 3), foliage = new Uint8Array(256 * 3);
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const wx = cx * 16 + x, wz = cz * 16 + z;
    const g = gen.type === 'flat' ? [145, 189, 89] : gen.grassTint(wx, wz);
    const f = gen.type === 'flat' ? [119, 171, 47] : gen.foliageTint(wx, wz);
    const i = (x + z * 16) * 3;
    grass[i] = g[0]; grass[i + 1] = g[1]; grass[i + 2] = g[2];
    foliage[i] = f[0]; foliage[i + 1] = f[1]; foliage[i + 2] = f[2];
  }
  return { grass, foliage };
}
