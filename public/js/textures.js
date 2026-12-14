// =============================================================
//  Texturas pixel-art 16x16 geradas por código (nenhuma imagem
//  externa). Gera o atlas usado no jogo e os ícones dos itens.
// =============================================================
import { TEX, TILE, ATLAS_COLS, ATLAS_SIZE, BLOCKS, BY_KEY, R, COLORS } from './blocks.js';
import { mulberry32, hashString } from './noise.js';
import { ITEMS } from './items.js';

const S = TILE;
const cl = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

// ---------------- Pintor de uma textura ----------------
class Painter {
  constructor(name) {
    this.d = new Uint8ClampedArray(S * S * 4);
    this.rng = mulberry32(hashString(name) ^ 0x9e3779b9);
  }
  r() { return this.rng(); }
  ri(n) { return Math.floor(this.rng() * n); }
  pick(arr) { return arr[this.ri(arr.length)]; }
  set(x, y, c, a = 255) {
    x = ((x % S) + S) % S; y = ((y % S) + S) % S;
    const i = (y * S + x) * 4;
    this.d[i] = c[0]; this.d[i + 1] = c[1]; this.d[i + 2] = c[2]; this.d[i + 3] = c[3] ?? a;
  }
  get(x, y) {
    x = ((x % S) + S) % S; y = ((y % S) + S) % S;
    const i = (y * S + x) * 4;
    return [this.d[i], this.d[i + 1], this.d[i + 2], this.d[i + 3]];
  }
  shade(c, f) { return [cl(c[0] * f), cl(c[1] * f), cl(c[2] * f)]; }
  fill(c, shades = [0.9, 1, 1, 1.08], a = 255) {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) this.set(x, y, this.shade(c, this.pick(shades)), a);
  }
  mul(x, y, f) { const c = this.get(x, y); this.set(x, y, this.shade(c, f), c[3]); }
  rect(x0, y0, w, h, c, a = 255) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, c, a);
  }
  clear() { this.d.fill(0); }
  // mancha aleatória (passeio aleatório)
  blob(cx, cy, n, colorFn) {
    let x = cx, y = cy;
    for (let k = 0; k < n; k++) {
      this.set(x, y, colorFn(k));
      const d = this.ri(4);
      if (d === 0) x++; else if (d === 1) x--; else if (d === 2) y++; else y--;
    }
  }
  copyFrom(p) { this.d.set(p.d); }
}

// Distância toroidal (para texturas que se repetem sem emenda)
function tdist(ax, ay, bx, by) {
  let dx = Math.abs(ax - bx), dy = Math.abs(ay - by);
  if (dx > S / 2) dx = S - dx;
  if (dy > S / 2) dy = S - dy;
  return Math.sqrt(dx * dx + dy * dy);
}

// ---------------- Geradores base ----------------
function stone(p, base = [125, 125, 125]) {
  p.fill(base, [0.84, 0.9, 0.96, 1, 1, 1.04, 1.1]);
  for (let k = 0; k < 9; k++) {
    const x = p.ri(16), y = p.ri(16), len = 2 + p.ri(3);
    for (let i = 0; i < len; i++) p.set(x + i, y, p.shade(base, 0.76));
  }
  for (let k = 0; k < 6; k++) p.set(p.ri(16), p.ri(16), p.shade(base, 1.18));
}

function cobble(p, base = [122, 122, 122], mossy = false) {
  const pts = [];
  for (let i = 0; i < 9; i++) pts.push([p.r() * 16, p.r() * 16, 0.78 + p.r() * 0.38]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let d1 = 99, d2 = 99, cell = 0;
    for (let i = 0; i < pts.length; i++) {
      const d = tdist(x + 0.5, y + 0.5, pts[i][0], pts[i][1]);
      if (d < d1) { d2 = d1; d1 = d; cell = i; } else if (d < d2) d2 = d;
    }
    let c;
    if (d2 - d1 < 1.1) c = p.shade(base, 0.52);
    else {
      const f = pts[cell][2] * (0.94 + p.r() * 0.12);
      c = p.shade(base, f + (d1 < 1.6 ? 0.08 : 0));
    }
    p.set(x, y, c);
  }
  if (mossy) moss(p);
}

function moss(p) {
  const greens = [[76, 108, 42], [92, 128, 48], [64, 92, 36], [106, 140, 58]];
  for (let k = 0; k < 7; k++) {
    const cx = p.ri(16), cy = p.ri(16);
    p.blob(cx, cy, 6 + p.ri(10), () => p.pick(greens));
  }
}

function dirt(p) {
  const base = [134, 96, 67];
  p.fill(base, [0.7, 0.82, 0.92, 1, 1, 1.08]);
  for (let k = 0; k < 7; k++) p.set(p.ri(16), p.ri(16), [150, 140, 128]);
  for (let k = 0; k < 6; k++) p.set(p.ri(16), p.ri(16), p.shade(base, 0.6));
}

function planks(p, base) {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let f = 0.92 + p.r() * 0.12;
    if (y % 4 === 3) f = 0.68;
    p.set(x, y, p.shade(base, f));
  }
  // emendas verticais
  for (let b = 0; b < 4; b++) {
    const sx = (b * 7 + 3 + p.ri(3)) % 16;
    for (let y = b * 4; y < b * 4 + 3; y++) p.set(sx, y, p.shade(base, 0.72));
    // veios
    for (let k = 0; k < 2; k++) {
      const gx = p.ri(16), gy = b * 4 + p.ri(3), len = 2 + p.ri(4);
      for (let i = 0; i < len; i++) p.set(gx + i, gy, p.shade(base, 0.84));
    }
    // "pregos"
    if (p.r() < 0.5) p.set((sx + 2) % 16, b * 4 + 1, p.shade(base, 0.6));
  }
}

function logSide(p, base, darkF = 0.7) {
  const colF = [];
  for (let x = 0; x < S; x++) colF.push(0.8 + p.r() * 0.32);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    p.set(x, y, p.shade(base, colF[x] * (0.93 + p.r() * 0.12)));
  }
  for (let k = 0; k < 6; k++) {
    const x = p.ri(16), y = p.ri(16), len = 3 + p.ri(5);
    for (let i = 0; i < len; i++) p.set(x, y + i, p.shade(base, darkF));
  }
}

function logTop(p, inner, ring, bark) {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    let c;
    if (d > 6.6) c = p.shade(bark, 0.85 + p.r() * 0.25);
    else c = (Math.floor(d) % 2 === 0) ? p.shade(inner, 0.95 + p.r() * 0.1) : p.shade(ring, 0.95 + p.r() * 0.1);
    p.set(x, y, c);
  }
}

function leaves(p, density = 0.2, dense = false) {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (p.r() < density) { p.set(x, y, [0, 0, 0], 0); continue; }
    const f = p.pick(dense ? [0.55, 0.68, 0.8, 0.92] : [0.6, 0.74, 0.86, 1, 1.1]);
    p.set(x, y, p.shade([175, 175, 175], f));
  }
}

function ore(p, colors) {
  stone(p);
  for (let k = 0; k < 5; k++) {
    const cx = 1 + p.ri(14), cy = 1 + p.ri(14);
    p.blob(cx, cy, 3 + p.ri(3), () => p.pick(colors));
  }
}

function metal(p, base, style = 0) {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let f = 0.96 + p.r() * 0.06;
    if (x === 0 || y === 0) f = 1.22;
    else if (x === 15 || y === 15) f = 0.62;
    else if (style === 0 && (x + y) % 11 === 0) f = 1.12;
    else if (style === 1 && x % 4 === 0) f = 0.88;
    p.set(x, y, p.shade(base, f));
  }
}

function speckled(p, base, specks, n = 30) {
  p.fill(base, [0.92, 0.97, 1, 1.03]);
  for (let k = 0; k < n; k++) p.set(p.ri(16), p.ri(16), p.pick(specks));
}

function bricksPattern(p, brick, mortar, h = 4, w = 8) {
  for (let y = 0; y < S; y++) {
    const row = Math.floor(y / h);
    const off = (row % 2) * (w / 2);
    for (let x = 0; x < S; x++) {
      if (y % h === h - 1 || (x + off) % w === w - 1) p.set(x, y, p.shade(mortar, 0.9 + p.r() * 0.15));
      else {
        const f = 0.9 + p.r() * 0.15 + ((y % h === 0) ? 0.08 : 0);
        p.set(x, y, p.shade(brick, f));
      }
    }
  }
}

function stoneBricks(p, mossy = false) {
  const base = [122, 121, 122];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const row = y < 8 ? 0 : 1;
    const off = row ? 4 : 0;
    const lx = (x + off) % 8, ly = y % 8;
    let f = 0.92 + p.r() * 0.1;
    if (ly === 7 || lx === 7) f = 0.62;
    else if (ly === 0 || lx === 0) f = 1.14;
    p.set(x, y, p.shade(base, f));
  }
  if (mossy) moss(p);
}

function wool(p, c) {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = (x + (y % 4 < 2 ? 0 : 2) + (y % 2)) % 4;
    const f = [0.9, 0.96, 1.02, 0.97][k] * (0.95 + p.r() * 0.08);
    p.set(x, y, p.shade(c, f));
  }
}

function glassTex(p, edge = [220, 238, 240], interior = null) {
  p.clear();
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const border = x === 0 || y === 0 || x === 15 || y === 15;
    if (border) {
      const f = (x === 0 || y === 0) ? 1 : 0.85;
      p.set(x, y, p.shade(edge, f), interior ? 220 : 255);
    } else if (interior) p.set(x, y, interior, 120);
  }
  const streaks = [[3, 4], [4, 3], [5, 2], [10, 12], [11, 11], [12, 10], [11, 12], [12, 11]];
  for (const [x, y] of streaks) p.set(x, y, interior ? p.shade(interior, 1.35) : [255, 255, 255], interior ? 170 : 200);
}

function plantBase(p) { p.clear(); }
function stem(p, x, y0, y1, c = [74, 120, 36]) { for (let y = y0; y <= y1; y++) p.set(x, y, c); }

// Fonte 3x5 para o "TNT"
const FONT = {
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  N: ['#.#', '###', '###', '#.#', '#.#'],
};

const TERRACOTTA = {
  white: [209, 178, 161], orange: [161, 83, 37], magenta: [149, 88, 108], light_blue: [113, 108, 137],
  yellow: [186, 133, 35], lime: [103, 117, 52], pink: [161, 78, 78], gray: [57, 42, 35],
  light_gray: [135, 106, 97], cyan: [86, 91, 91], purple: [118, 70, 86], blue: [74, 59, 91],
  brown: [77, 51, 35], green: [76, 83, 42], red: [143, 61, 46], black: [37, 22, 16],
};

// ---------------- Tabela de geradores por nome ----------------
const GEN = {
  stone: (p) => stone(p),
  cobblestone: (p) => cobble(p),
  mossy_cobblestone: (p) => cobble(p, [122, 122, 122], true),
  dirt: (p) => dirt(p),
  grass_top: (p) => p.fill([182, 182, 182], [0.74, 0.82, 0.9, 0.96, 1, 1.06]),
  grass_side: (p) => {
    dirt(p);
    const g = [96, 138, 56];
    for (let x = 0; x < S; x++) {
      let depth = 3 + (p.r() < 0.5 ? 1 : 0);
      if (p.r() < 0.18) depth += 1 + p.ri(2);
      for (let y = 0; y < depth; y++) p.set(x, y, p.shade(g, p.pick([0.82, 0.92, 1, 1.08])));
    }
  },
  grass_snow_side: (p) => {
    dirt(p);
    for (let x = 0; x < S; x++) {
      let depth = 3 + (p.r() < 0.5 ? 1 : 0);
      if (p.r() < 0.2) depth += 1 + p.ri(2);
      for (let y = 0; y < depth; y++) p.set(x, y, p.shade([238, 246, 248], p.pick([0.9, 0.96, 1])));
    }
  },
  snow: (p) => p.fill([242, 250, 252], [0.93, 0.97, 1, 1]),
  sand: (p) => { p.fill([219, 207, 160], [0.9, 0.95, 1, 1, 1.04]); for (let k = 0; k < 8; k++) p.set(p.ri(16), p.ri(16), [190, 176, 130]); },
  sandstone_top: (p) => p.fill([218, 206, 157], [0.95, 0.98, 1, 1.02]),
  sandstone_bottom: (p) => {
    p.fill([214, 201, 150], [0.94, 0.98, 1, 1.02]);
    for (let k = 0; k < 4; k++) { const x = p.ri(16), y = p.ri(16); for (let i = 0; i < 3; i++) p.set(x + i, y + (i % 2), [180, 165, 115]); }
  },
  sandstone_side: (p) => {
    const base = [216, 203, 155];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let f = 0.94 + p.r() * 0.08;
      if (y < 3) f += 0.05;
      if (y === 3) f = 0.82;
      if (y > 11 && p.r() < 0.15) f = 0.86;
      p.set(x, y, p.shade(base, f));
    }
  },
  gravel: (p) => {
    const pal = [[136, 126, 125], [110, 104, 103], [162, 155, 152], [88, 84, 85], [127, 124, 123], [150, 138, 128]];
    p.fill([126, 120, 119], [0.9, 1, 1.05]);
    for (let k = 0; k < 22; k++) { const c = p.pick(pal); const x = p.ri(16), y = p.ri(16); p.set(x, y, c); p.set(x + 1, y, c); if (p.r() < 0.5) p.set(x, y + 1, p.shade(c, 0.8)); }
  },
  clay: (p) => { p.fill([160, 166, 179], [0.95, 0.98, 1, 1.03]); for (let k = 0; k < 8; k++) p.set(p.ri(16), p.ri(16), [176, 182, 194]); },
  bedrock: (p) => {
    const pal = [[85, 85, 85], [60, 60, 60], [40, 40, 40], [112, 112, 112], [26, 26, 26]];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) p.set(x, y, p.pick(pal));
    for (let k = 0; k < 10; k++) { const c = p.pick(pal); const x = p.ri(16), y = p.ri(16); p.rect(x, y, 2, 2, c); }
  },
  obsidian: (p) => {
    p.fill([20, 17, 30], [0.8, 1, 1.15]);
    for (let k = 0; k < 14; k++) p.set(p.ri(16), p.ri(16), [58, 38, 92]);
    for (let k = 0; k < 6; k++) p.set(p.ri(16), p.ri(16), [92, 72, 130]);
  },
  water: (p) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const w = Math.sin((x + y * 0.5) * 0.8) * 0.06;
      p.set(x, y, p.shade([56, 98, 220], 0.9 + w + p.r() * 0.1), 178);
    }
  },
  lava: (p) => {
    const cols = [[200, 70, 12], [228, 112, 20], [250, 160, 40], [255, 205, 80]];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const v = (Math.sin(x * 0.9 + p.r()) + Math.cos(y * 0.7 + x * 0.3) + 2) / 4;
      p.set(x, y, cols[Math.min(3, Math.floor(v * 4 * (0.85 + p.r() * 0.3)))]);
    }
  },
  ice: (p) => {
    p.fill([150, 185, 252], [0.94, 1, 1.04], 200);
    for (let k = 0; k < 5; k++) { const x = p.ri(16), y = p.ri(16); for (let i = 0; i < 3; i++) p.set(x + i, y - i, [215, 230, 255], 215); }
  },
  glass: (p) => glassTex(p),
  oak_log: (p) => logSide(p, [109, 85, 51]),
  oak_log_top: (p) => logTop(p, [176, 143, 90], [152, 120, 72], [100, 78, 46]),
  birch_log: (p) => {
    p.fill([216, 215, 208], [0.92, 0.97, 1, 1.02]);
    for (let k = 0; k < 9; k++) {
      const x = p.ri(16), y = p.ri(16), len = 2 + p.ri(3);
      for (let i = 0; i < len; i++) p.set(x + i, y, k % 3 ? [52, 50, 46] : [90, 88, 82]);
    }
  },
  birch_log_top: (p) => logTop(p, [200, 182, 128], [178, 160, 108], [216, 215, 208]),
  spruce_log: (p) => logSide(p, [60, 42, 24], 0.65),
  spruce_log_top: (p) => logTop(p, [118, 89, 54], [98, 72, 42], [58, 40, 22]),
  oak_planks: (p) => planks(p, [162, 130, 78]),
  birch_planks: (p) => planks(p, [196, 178, 123]),
  spruce_planks: (p) => planks(p, [115, 85, 49]),
  dark_oak_planks: (p) => planks(p, [70, 45, 22]),
  oak_leaves: (p) => leaves(p, 0.22),
  birch_leaves: (p) => leaves(p, 0.2),
  spruce_leaves: (p) => leaves(p, 0.16, true),
  coal_ore: (p) => ore(p, [[48, 48, 48], [30, 30, 30], [70, 70, 70]]),
  iron_ore: (p) => ore(p, [[216, 175, 147], [190, 145, 115], [232, 204, 180]]),
  gold_ore: (p) => ore(p, [[252, 238, 75], [215, 175, 35], [255, 252, 170]]),
  diamond_ore: (p) => ore(p, [[93, 236, 245], [38, 178, 188], [205, 255, 255]]),
  redstone_ore: (p) => ore(p, [[175, 0, 0], [255, 40, 40], [120, 0, 0]]),
  lapis_ore: (p) => ore(p, [[30, 62, 172], [52, 92, 212], [20, 40, 120]]),
  emerald_ore: (p) => ore(p, [[23, 221, 98], [10, 150, 60], [125, 255, 172]]),
  bricks: (p) => bricksPattern(p, [150, 74, 58], [168, 158, 148]),
  stone_bricks: (p) => stoneBricks(p),
  mossy_stone_bricks: (p) => stoneBricks(p, true),
  chiseled_stone_bricks: (p) => {
    const base = [122, 121, 122];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      let f = 0.95 + p.r() * 0.08;
      if (d > 7) f = 0.65; else if (d > 6) f = 1.15; else if (Math.floor(d) === 4) f = 0.7; else if (Math.floor(d) === 3) f = 1.1;
      p.set(x, y, p.shade(base, f));
    }
  },
  smooth_stone: (p) => {
    p.fill([158, 158, 158], [0.97, 1, 1.02]);
    for (let i = 0; i < 16; i++) { p.set(i, 0, [176, 176, 176]); p.set(0, i, [176, 176, 176]); p.set(i, 15, [118, 118, 118]); p.set(15, i, [118, 118, 118]); }
  },
  granite: (p) => speckled(p, [149, 103, 85], [[182, 132, 110], [118, 78, 62], [205, 170, 155]], 40),
  diorite: (p) => speckled(p, [190, 190, 190], [[140, 140, 140], [225, 225, 225], [110, 110, 112]], 40),
  andesite: (p) => speckled(p, [136, 136, 137], [[110, 110, 110], [162, 162, 162], [120, 122, 120]], 40),
  netherrack: (p) => {
    p.fill([111, 54, 52], [0.75, 0.85, 1, 1.1]);
    for (let k = 0; k < 16; k++) p.set(p.ri(16), p.ri(16), [72, 26, 26]);
    for (let k = 0; k < 8; k++) p.set(p.ri(16), p.ri(16), [150, 76, 74]);
  },
  end_stone: (p) => speckled(p, [219, 222, 158], [[196, 196, 132], [232, 236, 178], [180, 182, 120]], 30),
  purpur_block: (p) => {
    const base = [169, 125, 169];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let f = 0.94 + p.r() * 0.1;
      if (x % 8 === 0 || y % 8 === 0) f = 1.14; if (x % 8 === 7 || y % 8 === 7) f = 0.8;
      p.set(x, y, p.shade(base, f));
    }
  },
  prismarine: (p) => {
    p.fill([99, 156, 151], [0.85, 0.95, 1, 1.08]);
    for (let k = 0; k < 6; k++) p.blob(p.ri(16), p.ri(16), 6, () => p.pick([[80, 128, 130], [118, 182, 168], [90, 140, 150]]));
  },
  mud_bricks: (p) => bricksPattern(p, [137, 103, 79], [112, 84, 64], 4, 8),
  bookshelf: (p) => {
    planks(p, [162, 130, 78]);
    const books = [[142, 40, 40], [40, 70, 142], [50, 112, 50], [162, 130, 60], [112, 60, 112], [150, 150, 150], [40, 110, 110]];
    for (const [y0, y1] of [[2, 6], [9, 13]]) {
      let x = 1;
      while (x < 15) {
        const w = Math.min(15 - x, 1 + p.ri(2));
        const c = p.pick(books);
        const top = y0 + p.ri(2);
        for (let xx = x; xx < x + w; xx++) {
          for (let y = y0; y <= y1; y++) p.set(xx, y, y < top ? [44, 32, 20] : p.shade(c, y === top ? 1.2 : 0.92 + p.r() * 0.1));
        }
        x += w;
        if (x < 15 && p.r() < 0.3) { for (let y = y0; y <= y1; y++) p.set(x, y, [44, 32, 20]); x++; }
      }
    }
  },
  crafting_table_top: (p) => {
    planks(p, [170, 136, 82]);
    for (let i = 0; i < 16; i++) { p.set(i, 0, [92, 66, 38]); p.set(0, i, [92, 66, 38]); p.set(i, 15, [72, 52, 30]); p.set(15, i, [72, 52, 30]); }
    for (let i = 2; i < 14; i++) { p.set(i, 5, [110, 82, 48]); p.set(i, 10, [110, 82, 48]); p.set(5, i, [110, 82, 48]); p.set(10, i, [110, 82, 48]); }
  },
  crafting_table_side: (p) => {
    planks(p, [162, 130, 78]);
    p.rect(0, 0, 16, 3, [108, 80, 46]);
    for (let x = 0; x < 16; x++) p.set(x, 3, [80, 58, 34]);
    // serrote e martelo
    p.rect(3, 6, 1, 7, [100, 72, 40]); p.rect(2, 6, 3, 2, [150, 150, 150]);
    for (let y = 6; y < 13; y++) p.set(10 + ((y - 6) >> 1), y, [170, 170, 170]);
    p.rect(9, 12, 2, 2, [100, 72, 40]);
  },
  crafting_table_front: (p) => {
    planks(p, [162, 130, 78]);
    p.rect(0, 0, 16, 3, [108, 80, 46]);
    for (let x = 0; x < 16; x++) p.set(x, 3, [80, 58, 34]);
    // picareta
    for (let x = 4; x < 12; x++) p.set(x, 6 + Math.abs(x - 7.5) * 0.3 | 0, [160, 160, 160]);
    p.rect(7, 7, 2, 7, [100, 72, 40]);
  },
  furnace_side: (p) => { cobble(p, [128, 128, 128]); },
  furnace_top: (p) => {
    p.fill([110, 110, 110], [0.94, 1, 1.04]);
    for (let i = 0; i < 16; i++) { p.set(i, 0, [140, 140, 140]); p.set(0, i, [140, 140, 140]); p.set(i, 15, [80, 80, 80]); p.set(15, i, [80, 80, 80]); }
  },
  furnace_front: (p) => {
    cobble(p, [128, 128, 128]);
    p.rect(3, 8, 10, 6, [28, 28, 28]);
    p.rect(4, 9, 8, 4, [12, 12, 12]);
    for (let x = 3; x < 13; x += 2) p.set(x, 5, [60, 60, 60]);
    p.rect(3, 4, 10, 1, [90, 90, 90]);
  },
  tnt_side: (p) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) p.set(x, y, p.shade([219, 68, 26], (x % 4 === 3 ? 0.78 : 1) * (0.95 + p.r() * 0.08)));
    p.rect(0, 5, 16, 6, [232, 232, 226]);
    const letters = ['T', 'N', 'T'];
    letters.forEach((ch, li) => {
      FONT[ch].forEach((row, ry) => {
        for (let rx = 0; rx < 3; rx++) if (row[rx] === '#') p.set(2 + li * 4 + rx, 6 + ry, [30, 30, 30]);
      });
    });
  },
  tnt_top: (p) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) p.set(x, y, p.shade([200, 60, 24], 0.92 + p.r() * 0.1));
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const d = Math.hypot(x - 7.5, y - 7.5); if (d < 3) p.set(x, y, [70, 70, 70]); else if (d < 4) p.set(x, y, [150, 40, 15]); }
    p.set(7, 7, [210, 210, 210]); p.set(8, 8, [210, 210, 210]);
  },
  tnt_bottom: (p) => { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) p.set(x, y, p.shade([170, 50, 20], 0.92 + p.r() * 0.1)); },
  glowstone: (p) => {
    const pts = []; for (let i = 0; i < 7; i++) pts.push([p.r() * 16, p.r() * 16, p.r()]);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let d1 = 99, d2 = 99, c = 0;
      for (let i = 0; i < pts.length; i++) { const d = tdist(x, y, pts[i][0], pts[i][1]); if (d < d1) { d2 = d1; d1 = d; c = i; } else if (d < d2) d2 = d; }
      let col;
      if (d2 - d1 < 1) col = [140, 98, 52];
      else if (d1 < 1.5) col = [255, 238, 170];
      else col = pts[c][2] > 0.5 ? [232, 192, 110] : [206, 160, 86];
      p.set(x, y, col);
    }
  },
  torch: (p) => {
    plantBase(p);
    for (let y = 8; y < 16; y++) { p.set(7, y, [112, 82, 46]); p.set(8, y, [92, 66, 36]); }
    p.set(7, 6, [255, 255, 170]); p.set(8, 6, [255, 228, 80]);
    p.set(7, 7, [255, 200, 40]); p.set(8, 7, [240, 150, 20]);
    p.set(7, 5, [255, 240, 120], 200); p.set(8, 5, [255, 200, 60], 160);
  },
  cactus_side: (p) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let f = 0.92 + p.r() * 0.1;
      if (x === 0 || x === 15) f = 0.7;
      if (x % 4 === 2) f = 0.78;
      p.set(x, y, p.shade([88, 130, 44], f));
    }
    for (let k = 0; k < 10; k++) { const x = 2 + 4 * p.ri(4), y = p.ri(16); p.set(x, y, [222, 222, 170]); }
  },
  cactus_top: (p) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      p.set(x, y, p.shade([96, 140, 50], d > 6.5 ? 0.72 : (Math.floor(d) % 3 === 0 ? 0.85 : 1) * (0.95 + p.r() * 0.08)));
    }
  },
  cactus_bottom: (p) => p.fill([86, 124, 44], [0.85, 0.95, 1]),
  pumpkin_side: (p) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let f = 0.94 + p.r() * 0.08;
      if (x % 4 === 0) f = 0.76; else if (x % 4 === 2) f = 1.06;
      p.set(x, y, p.shade([227, 141, 25], f));
    }
  },
  pumpkin_top: (p) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const a = Math.atan2(y - 7.5, x - 7.5);
      const f = (Math.floor((a + Math.PI) / (Math.PI / 6)) % 2 ? 0.86 : 1) * (0.95 + p.r() * 0.08);
      p.set(x, y, p.shade([222, 136, 22], f));
    }
    p.rect(7, 7, 2, 2, [110, 80, 30]);
  },
  pumpkin_face: (p) => { GEN.pumpkin_side(p); carve(p, [56, 32, 8], [40, 22, 4]); },
  jack_face: (p) => { GEN.pumpkin_side(p); carve(p, [255, 222, 90], [255, 176, 40]); },
  melon_side: (p) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const f = (Math.floor(x / 2) % 2 ? 0.78 : 1) * (0.94 + p.r() * 0.1);
      p.set(x, y, p.shade([112, 164, 32], f));
    }
  },
  melon_top: (p) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      p.set(x, y, p.shade([112, 164, 32], (Math.floor(d) % 3 === 0 ? 0.8 : 1) * (0.94 + p.r() * 0.1)));
    }
  },
  hay_side: (p) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let c = p.shade([204, 170, 46], (x % 3 === 0 ? 0.84 : 1) * (0.92 + p.r() * 0.12));
      if (y === 3 || y === 4 || y === 11 || y === 12) c = p.shade([150, 92, 32], 0.9 + p.r() * 0.15);
      p.set(x, y, c);
    }
  },
  hay_top: (p) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      p.set(x, y, p.shade([200, 168, 46], (Math.floor(d) % 2 ? 0.82 : 1) * (0.92 + p.r() * 0.12)));
    }
  },
  sponge: (p) => {
    p.fill([196, 191, 75], [0.92, 1, 1.05]);
    for (let k = 0; k < 14; k++) { const x = p.ri(16), y = p.ri(16); p.set(x, y, [140, 132, 40]); if (p.r() < 0.5) p.set(x + 1, y, [160, 150, 50]); }
  },
  quartz_side: (p) => p.fill([236, 230, 223], [0.97, 0.99, 1, 1.01]),
  quartz_top: (p) => {
    p.fill([236, 230, 223], [0.97, 0.99, 1, 1.01]);
    for (let i = 0; i < 16; i++) { p.set(i, 0, [246, 242, 238]); p.set(0, i, [246, 242, 238]); p.set(i, 15, [210, 204, 196]); p.set(15, i, [210, 204, 196]); }
  },
  terracotta: (p) => p.fill([152, 94, 67], [0.95, 0.98, 1, 1.02]),
  sea_lantern: (p) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let c = [172, 199, 190];
      if (x === 0 || y === 0 || x === 15 || y === 15) c = [130, 168, 158];
      else if ((x === 7 || x === 8) || (y === 7 || y === 8)) c = [150, 186, 176];
      else if ((x + y) % 5 === 0) c = [238, 250, 246];
      p.set(x, y, p.shade(c, 0.96 + p.r() * 0.08));
    }
  },
  gold_block: (p) => metal(p, [246, 208, 62]),
  iron_block: (p) => metal(p, [220, 220, 220], 1),
  diamond_block: (p) => metal(p, [98, 219, 214]),
  emerald_block: (p) => metal(p, [42, 203, 88]),
  redstone_block: (p) => { metal(p, [171, 26, 8], 1); for (let k = 0; k < 10; k++) p.set(1 + p.ri(14), 1 + p.ri(14), [230, 60, 40]); },
  lapis_block: (p) => speckled(p, [31, 67, 140], [[60, 100, 190], [22, 50, 110], [90, 130, 210]], 40),
  coal_block: (p) => speckled(p, [20, 20, 20], [[42, 42, 42], [12, 12, 12], [55, 55, 55]], 40),
  // ---- plantas ----
  tall_grass: (p) => {
    plantBase(p);
    for (let x = 1; x < 15; x++) {
      if (p.r() < 0.35) continue;
      const h = 5 + p.ri(10);
      for (let y = 15; y > 15 - h; y--) p.set(x + (y < 8 && p.r() < 0.3 ? (p.r() < 0.5 ? 1 : -1) : 0), y, p.shade([200, 200, 200], p.pick([0.62, 0.75, 0.88, 1])));
    }
  },
  fern: (p) => {
    plantBase(p);
    stem(p, 7, 3, 15, [150, 150, 150]); stem(p, 8, 5, 15, [130, 130, 130]);
    for (let y = 4; y < 15; y += 2) {
      const w = Math.min(6, 2 + ((y - 4) >> 1));
      for (let i = 1; i <= w; i++) { p.set(7 - i, y + (i >> 1), [190, 190, 190]); p.set(8 + i, y + (i >> 1), [170, 170, 170]); }
    }
  },
  dandelion: (p) => {
    plantBase(p); stem(p, 7, 8, 15); p.set(6, 12, [74, 120, 36]); p.set(8, 11, [74, 120, 36]);
    p.rect(6, 5, 4, 3, [255, 236, 80]); p.set(7, 6, [250, 196, 30]); p.set(8, 6, [250, 196, 30]); p.set(7, 4, [255, 246, 140]);
  },
  poppy: (p) => {
    plantBase(p); stem(p, 7, 9, 15); p.set(8, 12, [74, 120, 36]); p.set(9, 11, [74, 120, 36]);
    p.rect(5, 4, 6, 5, [237, 48, 44]); p.rect(6, 3, 4, 1, [210, 30, 30]); p.set(7, 6, [60, 10, 10]); p.set(8, 6, [60, 10, 10]); p.set(5, 4, [0, 0, 0], 0); p.set(10, 4, [0, 0, 0], 0);
  },
  blue_orchid: (p) => {
    plantBase(p); stem(p, 7, 8, 15); p.set(6, 11, [74, 120, 36]);
    p.rect(5, 4, 5, 4, [60, 170, 232]); p.set(7, 5, [190, 235, 255]); p.set(4, 5, [40, 140, 210]); p.set(10, 5, [40, 140, 210]); p.set(7, 3, [90, 190, 240]);
  },
  oxeye_daisy: (p) => {
    plantBase(p); stem(p, 7, 8, 15); p.set(8, 12, [74, 120, 36]);
    p.rect(5, 3, 5, 5, [240, 240, 236]); p.rect(6, 4, 3, 3, [240, 204, 40]); p.set(5, 3, [0, 0, 0], 0); p.set(9, 3, [0, 0, 0], 0); p.set(5, 7, [0, 0, 0], 0); p.set(9, 7, [0, 0, 0], 0);
  },
  red_mushroom: (p) => {
    plantBase(p); p.rect(7, 10, 2, 6, [230, 220, 200]);
    p.rect(4, 6, 8, 4, [220, 40, 40]); p.rect(5, 5, 6, 1, [200, 30, 30]);
    p.set(6, 7, [250, 250, 250]); p.set(9, 6, [250, 250, 250]); p.set(10, 8, [250, 250, 250]);
  },
  brown_mushroom: (p) => {
    plantBase(p); p.rect(7, 11, 2, 5, [220, 208, 186]);
    p.rect(4, 8, 8, 3, [152, 112, 82]); p.rect(5, 7, 6, 1, [170, 128, 96]);
  },
  dead_bush: (p) => {
    plantBase(p); const c = [124, 82, 40];
    stem(p, 8, 8, 15, c);
    for (let i = 0; i < 5; i++) { p.set(8 - i, 8 - i, c); p.set(8 + i, 9 - i, c); }
    p.set(5, 10, c); p.set(4, 11, c); p.set(11, 11, c); p.set(12, 10, c); p.set(6, 2, c);
  },
  oak_sapling: (p) => sapling(p, [62, 130, 30], [94, 160, 50], [110, 82, 46]),
  birch_sapling: (p) => sapling(p, [110, 150, 70], [140, 180, 90], [200, 200, 190]),
  spruce_sapling: (p) => sapling(p, [40, 80, 50], [60, 100, 64], [70, 50, 30]),
};

function carve(p, c1, c2) {
  // olhos triangulares e boca
  for (const ex of [3, 10]) { p.set(ex + 1, 4, c1); p.rect(ex, 5, 3, 2, c1); }
  p.rect(3, 10, 10, 2, c2); p.rect(4, 12, 8, 1, c1); p.set(6, 9, c1); p.set(9, 9, c1);
}

function sapling(p, a, b, trunk) {
  plantBase(p); stem(p, 8, 9, 15, trunk);
  for (let k = 0; k < 40; k++) {
    const x = 4 + p.ri(8), y = 2 + p.ri(9);
    if (Math.hypot(x - 8, y - 6) < 4.2) p.set(x, y, p.r() < 0.5 ? a : b);
  }
}

// Cores (lã, concreto, vidro colorido, terracota)
COLORS.forEach(([k, , , c]) => {
  GEN[`${k}_wool`] = (p) => wool(p, c);
  GEN[`${k}_concrete`] = (p) => p.fill(c, [0.97, 0.99, 1, 1.01]);
  GEN[`${k}_stained_glass`] = (p) => glassTex(p, [cl(c[0] * 0.85), cl(c[1] * 0.85), cl(c[2] * 0.85)], c);
  GEN[`${k}_terracotta`] = (p) => p.fill(TERRACOTTA[k], [0.95, 0.98, 1, 1.02]);
});


// ---------------- Portas, escada de mão, pedra-vermelha, ovos ----------------
function doorTex(p, base, upper, style) {
  p.clear();
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const frame = x < 2 || x > 13 || (upper ? y < 2 : y > 13);
    let f = 0.92 + p.r() * 0.1;
    if (frame) f *= 0.78;
    else if (style !== 'iron' && (x === 7 || x === 8)) f *= 0.82;      // emenda central
    else if (style === 'iron' && (x + y) % 7 === 0) f *= 1.08;
    p.set(x, y, p.shade(base, f));
  }
  if (upper) {
    // janelas (recortes transparentes)
    const panes = style === 'birch' ? [[3, 3, 4, 4], [9, 3, 4, 4], [3, 9, 4, 4], [9, 9, 4, 4]]
      : style === 'iron' ? [[4, 3, 8, 6]]
        : style === 'spruce' ? [[3, 4, 3, 5], [10, 4, 3, 5]]
          : [[3, 3, 4, 5], [9, 3, 4, 5]];
    for (const [x0, y0, w, h] of panes) for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) p.set(x, y, [0, 0, 0], 0);
    if (style === 'iron') for (const [x, y] of [[3, 12], [12, 12], [3, 14], [12, 14]]) p.set(x, y, [120, 120, 120]);
  } else {
    // painéis + maçaneta
    for (const [x0, y0] of [[3, 2], [9, 2], [3, 8], [9, 8]]) {
      for (let y = y0; y < y0 + 5; y++) for (let x = x0; x < x0 + 4; x++) p.mul(x, y, x === x0 || y === y0 ? 1.12 : 0.9);
    }
    p.set(12, 1, style === 'iron' ? [90, 90, 90] : [60, 60, 60]); p.set(12, 2, [40, 40, 40]);
  }
}
function doorItem(p, base, style) {
  p.clear();
  for (let y = 0; y < S; y++) for (let x = 4; x < 12; x++) {
    let f = 0.92 + p.r() * 0.1;
    if (x === 4 || x === 11 || y === 0 || y === 15) f *= 0.75;
    p.set(x, y, p.shade(base, f));
  }
  const holes = style === 'iron' ? [[6, 2], [7, 2], [8, 2], [9, 2], [6, 3], [7, 3], [8, 3], [9, 3]] : [[6, 2], [6, 3], [9, 2], [9, 3]];
  for (const [x, y] of holes) p.set(x, y, [0, 0, 0], 0);
  p.set(10, 8, [40, 40, 40]);
}
const DOORS = { oak: [162, 130, 78], spruce: [104, 76, 44], birch: [214, 200, 146], iron: [205, 205, 205] };
for (const [k, c] of Object.entries(DOORS)) {
  GEN[`${k}_door_top`] = (p) => doorTex(p, c, true, k);
  GEN[`${k}_door_bottom`] = (p) => doorTex(p, c, false, k);
  GEN[`${k}_door_item`] = (p) => doorItem(p, c, k);
}
GEN.ladder = (p) => {
  p.clear();
  const wood = [128, 98, 56];
  for (let y = 0; y < S; y++) for (const x of [2, 3, 12, 13]) p.set(x, y, p.shade(wood, (x === 3 || x === 13 ? 0.8 : 1) * (0.92 + p.r() * 0.1)));
  for (const y of [1, 5, 9, 13]) for (let x = 2; x < 14; x++) { p.set(x, y, p.shade(wood, 1.05 + p.r() * 0.08)); p.set(x, y + 1, p.shade(wood, 0.78)); }
};
GEN.redstone_dust = (p) => {
  p.clear();
  for (let x = 0; x < S; x++) {
    for (const y of [7, 8]) p.set(x, y, p.shade([235, 235, 235], 0.85 + p.r() * 0.2));
    if (p.r() < 0.45) p.set(x, p.r() < 0.5 ? 6 : 9, p.shade([210, 210, 210], 0.8 + p.r() * 0.2));
  }
};
GEN.redstone_item = (p) => {
  p.clear();
  for (let k = 0; k < 60; k++) {
    const x = 3 + p.ri(10), y = 6 + p.ri(8);
    if (Math.hypot(x - 7.5, (y - 10) * 1.4) < 5.2) p.set(x, y, p.pick([[200, 20, 10], [255, 50, 30], [140, 0, 0]]));
  }
};
GEN.redstone_torch = (p) => {
  p.clear();
  for (let y = 8; y < 16; y++) { p.set(7, y, [112, 82, 46]); p.set(8, y, [92, 66, 36]); }
  p.set(7, 6, [255, 120, 100]); p.set(8, 6, [255, 40, 20]);
  p.set(7, 7, [220, 20, 10]); p.set(8, 7, [170, 10, 5]);
  p.set(7, 5, [255, 90, 70], 200); p.set(8, 5, [255, 60, 40], 160);
};
GEN.lever = (p) => p.fill([116, 86, 50], [0.85, 0.95, 1.05]);
GEN.lever_item = (p) => {
  p.clear();
  for (let y = 12; y < 15; y++) for (let x = 3; x < 13; x++) p.set(x, y, p.shade([122, 122, 122], 0.8 + p.r() * 0.3));
  for (let i = 0; i < 9; i++) { p.set(5 + Math.floor(i * 0.6), 11 - i, [116, 86, 50]); p.set(6 + Math.floor(i * 0.6), 11 - i, [90, 64, 36]); }
  p.set(10, 2, [200, 40, 30]); p.set(11, 2, [200, 40, 30]);
};
GEN.redstone_lamp = (p) => {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const edge = x === 0 || y === 0 || x === 15 || y === 15;
    const grid = x % 5 === 0 || y % 5 === 0;
    p.set(x, y, edge ? [70, 44, 26] : grid ? p.shade([96, 60, 34], 0.9 + p.r() * 0.1) : p.shade([140, 92, 56], 0.85 + p.r() * 0.2));
  }
};
GEN.redstone_lamp_on = (p) => {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const edge = x === 0 || y === 0 || x === 15 || y === 15;
    const grid = x % 5 === 0 || y % 5 === 0;
    p.set(x, y, edge ? [150, 96, 50] : grid ? p.shade([214, 150, 80], 0.95 + p.r() * 0.1) : p.shade([255, 226, 160], 0.92 + p.r() * 0.08));
  }
};
function egg(p, base, spot) {
  p.clear();
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (x - 7.5) / 5.2, dy = (y - 8.6) / (y < 8.6 ? 7 : 6);
    if (dx * dx + dy * dy > 1) continue;
    const light = x < 7 && y < 8 ? 1.15 : x > 9 || y > 12 ? 0.8 : 1;
    p.set(x, y, p.shade(base, light * (0.95 + p.r() * 0.08)));
  }
  for (let k = 0; k < 7; k++) {
    const x = 4 + p.ri(8), y = 3 + p.ri(11);
    if (p.get(x, y)[3]) { p.set(x, y, spot); if (p.get(x + 1, y)[3]) p.set(x + 1, y, spot); }
  }
}
GEN.egg_pig = (p) => egg(p, [240, 160, 160], [205, 100, 110]);
GEN.egg_cow = (p) => egg(p, [70, 52, 38], [170, 170, 170]);
GEN.egg_sheep = (p) => egg(p, [232, 232, 232], [255, 182, 182]);
GEN.egg_chicken = (p) => egg(p, [200, 200, 200], [230, 40, 40]);

// ---------------- Itens da sobrevivência ----------------
// Desenha a partir de um "mapa" de letras: X principal, D escuro, L claro, outras do pal
function spr(p, rows, pal, ox = 0, oy = 0) {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const c = pal[ch];
      if (c) p.set(x + ox, y + oy, c);
    }
  });
}
const shadeSet = (c) => ({ X: c, D: c.map((v) => Math.round(v * 0.62)), L: c.map((v) => Math.min(255, Math.round(v * 1.25 + 25))) });
const STICK_C = { S: [137, 103, 39], s: [96, 72, 28] };
function handle(p, to = 9) {
  for (let x = 2; x <= to; x++) { p.set(x, 15 - x, STICK_C.S); p.set(x, 16 - x, STICK_C.s); }
}
const TOOL_COLORS = {
  wooden: [150, 115, 60], stone: [128, 128, 128], iron: [216, 216, 216], golden: [246, 214, 66], diamond: [88, 226, 216],
};
const TOOL_SHAPES = {
  pickaxe: ['.....XXXX.......', '....XLLLLXX.....', '.........XLX....', '..........XLX...', '...........XLX..', '...........XLX..', '............XDX.', '............XDX.', '.............XX.'],
  axe: ['......XXX.......', '.....XLLLX......', '....XLLLLX......', '....XLLLDXX.....', '.....XDDX.X.....', '......XX........'],
  shovel: ['...........XXX..', '..........XLLLX.', '..........XLLLX.', '..........XLLDX.', '...........XDX..', '............X...'],
};
function toolSprite(p, mat, type) {
  p.clear();
  const c = shadeSet(TOOL_COLORS[mat]);
  if (type === 'sword') {
    for (let i = 0; i < 9; i++) { p.set(5 + i, 10 - i, c.L); p.set(6 + i, 10 - i, c.X); p.set(6 + i, 11 - i, c.D); }
    p.set(14, 1, c.X); p.set(3, 9, [80, 60, 30]); p.set(4, 10, [80, 60, 30]); p.set(5, 11, [80, 60, 30]); p.set(6, 12, [80, 60, 30]); p.set(7, 13, [80, 60, 30]);
    for (let x = 2; x <= 5; x++) { p.set(x, 16 - x, STICK_C.S); }
    p.set(1, 14, [80, 60, 30]);
    return;
  }
  handle(p, type === 'shovel' ? 10 : 9);
  spr(p, TOOL_SHAPES[type], c, 0, type === 'pickaxe' ? 1 : 1);
}
const ARMOR_SPR = {
  helmet: ['....XXXXXXXX....', '...XLLLLLLLLX...', '...XLXXXXXXDX...', '...XX......XX...', '...XD......DX...', '...DD......DD...'],
  chestplate: ['..XX........XX..', '..XLX......XLX..', '..XLXXXXXXXXLX..', '..XLLLLLLLLLDX..', '...XLXXXXXXDX...', '...XLXXXXXXDX...', '...XLXXXXXXDX...', '...XLXXXXXXDX...', '...XXXXXXXXXX...'],
  leggings: ['....XXXXXXXX....', '....XLLLLLLX....', '....XLXXXXDX....', '....XLX..XDX....', '....XLX..XDX....', '....XLX..XDX....', '....XLX..XDX....', '....XXX..XXX....'],
  boots: ['...XXX....XXX...', '...XLX....XLX...', '...XLX....XLX...', '..XXLX...XXLX...', '..XDDX...XDDX...'],
};
const ARMOR_C = { leather: [150, 92, 52], iron: [210, 210, 210], golden: [245, 208, 60], diamond: [90, 225, 215] };
for (const [m, col] of Object.entries(ARMOR_C)) {
  for (const [part, rows] of Object.entries(ARMOR_SPR)) {
    GEN[`${m}_${part}`] = (p) => { p.clear(); spr(p, rows, shadeSet(col), 0, Math.floor((16 - rows.length) / 2)); };
  }
}
for (const m of Object.keys(TOOL_COLORS)) for (const t of ['pickaxe', 'axe', 'shovel', 'sword']) GEN[`${m}_${t}`] = (p) => toolSprite(p, m, t);

function lump(p, c, r = 4.6, cx = 7.5, cy = 8, spots = null) {
  p.clear();
  const S2 = shadeSet(c);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = Math.hypot((x - cx) * 1.05, y - cy) + (p.r() - 0.5) * 0.9;
    if (d > r) continue;
    p.set(x, y, d > r - 1 ? S2.D : (x < cx - 1 && y < cy - 1 ? S2.L : S2.X));
  }
  if (spots) for (let k = 0; k < 6; k++) { const x = Math.round(cx - r / 2 + p.r() * r), y = Math.round(cy - r / 2 + p.r() * r); if (p.get(x, y)[3]) p.set(x, y, spots); }
}
function pile(p, cols) {
  p.clear();
  for (let k = 0; k < 70; k++) { const x = 3 + p.ri(10), y = 6 + p.ri(8); if (Math.hypot(x - 7.5, (y - 10.5) * 1.5) < 5.4) p.set(x, y, p.pick(cols)); }
}
const INGOT = ['.....LLLLLLL....', '....LXXXXXXXD...', '...LXXXXXXXXXD..', '..LXXXXXXXXXXD..', '..DDDDDDDDDDDD..'];
const GEM = ['.....LLLLL......', '....LXXXXXD.....', '...LXLXXXXXD....', '...XXXXXXXXD....', '....DXXXXXD.....', '.....DXXXD......', '......DXD.......', '.......D........'];
const FOODS = {
  porkchop: [[236, 140, 140], [250, 240, 225]], cooked_porkchop: [[176, 112, 70], [235, 220, 195]],
  beef: [[200, 50, 45], [240, 200, 190]], steak: [[140, 85, 50], [190, 140, 100]],
  mutton: [[205, 70, 70], [245, 230, 220]], cooked_mutton: [[150, 90, 55], [215, 190, 160]],
};
const CHOP = ['....XXXXX.......', '...XXLXXXXX.....', '..XXXXXXXXXX....', '..XXXXXXLXXXX...', '..DXXXXXXXXXXW..', '...DXXXXXXXXWWW.', '....DDXXXXXDWW..', '......DDDDD.....'];
const DRUM = ['.......XXXX.....', '......XLXXXX....', '.....XXXXXXXX...', '.....XXXXXXXD...', '.....DXXXXXD....', '......DXXXD.....', '.......WW.......', '......WWWW......', '.......WW.......'];
Object.assign(GEN, {
  stick: (p) => { p.clear(); for (let x = 3; x <= 12; x++) { p.set(x, 15 - x, STICK_C.S); p.set(x + 1, 15 - x, STICK_C.s); } },
  coal: (p) => lump(p, [52, 52, 52], 4.8, 7.5, 8, [90, 90, 90]),
  charcoal: (p) => lump(p, [62, 48, 36], 4.8, 7.5, 8, [100, 80, 60]),
  iron_ingot: (p) => { p.clear(); spr(p, INGOT, shadeSet([216, 216, 216]), 0, 6); },
  gold_ingot: (p) => { p.clear(); spr(p, INGOT, shadeSet([246, 210, 60]), 0, 6); },
  brick: (p) => { p.clear(); spr(p, INGOT, shadeSet([170, 80, 60]), 0, 6); },
  diamond: (p) => { p.clear(); spr(p, GEM, shadeSet([92, 230, 220]), 1, 4); },
  emerald: (p) => { p.clear(); spr(p, GEM, shadeSet([40, 205, 95]), 1, 4); },
  lapis: (p) => { p.clear(); for (const [x, y] of [[4, 6], [9, 5], [6, 10], [11, 9], [8, 12]]) { p.rect(x, y, 2, 2, [40, 80, 200]); p.set(x, y, [90, 130, 230]); } },
  glowstone_dust: (p) => pile(p, [[250, 220, 120], [220, 170, 70], [255, 240, 170]]),
  gunpowder: (p) => pile(p, [[90, 90, 90], [60, 60, 60], [130, 130, 130]]),
  clay_ball: (p) => lump(p, [160, 166, 180], 3.8),
  flint: (p) => { p.clear(); spr(p, ['....LX....', '...LXXD...', '..LXXXXD..', '..XXXXXXD.', '.XXXXXXDD.', '.DXXXXDD..', '..DDDDD...'], shadeSet([70, 70, 74]), 3, 4); },
  string: (p) => { p.clear(); for (let x = 2; x < 14; x++) p.set(x, 8 + Math.round(Math.sin(x * 0.9) * 2), [235, 235, 235]); },
  feather: (p) => { p.clear(); for (let i = 0; i < 10; i++) { p.set(4 + i, 12 - i, [250, 250, 250]); p.set(4 + i, 11 - i, [225, 225, 225]); p.set(5 + i, 12 - i, [210, 210, 210]); } p.set(3, 13, [140, 140, 140]); p.set(2, 14, [140, 140, 140]); },
  bone: (p) => { p.clear(); for (let i = 3; i <= 12; i++) p.set(i, 15 - i, [235, 232, 220]); for (const [x, y] of [[2, 12], [2, 13], [3, 14], [12, 2], [13, 2], [13, 3]]) p.set(x, y, [245, 242, 232]); },
  leather: (p) => { p.clear(); for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) if (p.r() > 0.06 || (x > 4 && x < 11)) p.set(x, y, p.shade([150, 92, 52], 0.85 + p.r() * 0.25)); },
  rotten_flesh: (p) => { lump(p, [120, 120, 60], 4.6, 7.5, 8, [160, 70, 60]); },
  apple: (p) => { lump(p, [214, 30, 36], 4.6, 7.5, 9); p.set(8, 3, [100, 70, 30]); p.set(8, 4, [100, 70, 30]); p.set(9, 3, [70, 150, 40]); p.set(10, 2, [70, 150, 40]); p.set(5, 7, [255, 140, 140]); },
  chicken_raw: (p) => { p.clear(); spr(p, DRUM, { ...shadeSet([240, 190, 170]), W: [245, 245, 235] }, 1, 3); },
  cooked_chicken: (p) => { p.clear(); spr(p, DRUM, { ...shadeSet([200, 130, 60]), W: [245, 240, 225] }, 1, 3); },
  melon_slice: (p) => { p.clear(); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const d = Math.hypot(x - 7.5, y - 3); if (y >= 4 && d < 9) p.set(x, y, d > 7.8 ? [60, 130, 30] : d > 7 ? [190, 230, 140] : [230, 60, 60]); } for (const [x, y] of [[5, 7], [9, 6], [7, 9], [10, 9]]) p.set(x, y, [30, 20, 20]); },
  bowl: (p) => { p.clear(); for (let x = 3; x < 13; x++) for (let y = 8; y < 13; y++) if (Math.hypot(x - 7.5, (y - 8) * 1.4) < 5.2) p.set(x, y, p.shade([140, 100, 55], y === 8 ? 1.2 : 0.9)); },
  mushroom_stew: (p) => { GEN.bowl(p); for (let x = 4; x < 12; x++) p.set(x, 8, [170, 120, 80]); for (let x = 5; x < 11; x++) p.set(x, 7, [190, 140, 95]); },
  bucket: (p) => { p.clear(); for (let y = 4; y < 14; y++) { const w = 5 - Math.floor((y - 4) / 4); for (let x = 7 - w; x <= 8 + w; x++) p.set(x, y, p.shade([190, 190, 195], x <= 7 - w + 1 ? 1.15 : x >= 8 + w - 1 ? 0.75 : 1)); } for (let x = 2; x < 14; x++) p.set(x, 4, [120, 120, 125]); },
  water_bucket: (p) => { GEN.bucket(p); for (let x = 3; x < 13; x++) p.set(x, 5, [60, 110, 230]); for (let x = 4; x < 12; x++) p.set(x, 6, [50, 95, 210]); },
  lava_bucket: (p) => { GEN.bucket(p); for (let x = 3; x < 13; x++) p.set(x, 5, [250, 150, 30]); for (let x = 4; x < 12; x++) p.set(x, 6, [220, 90, 20]); },
  flint_and_steel: (p) => { p.clear(); for (let a = 0; a < 24; a++) { const t = a / 24 * Math.PI * 1.6 + 0.6; p.set(Math.round(6 + Math.cos(t) * 3.5), Math.round(6 + Math.sin(t) * 3.5), [170, 170, 175]); } spr(p, ['.LX.', 'LXXD', 'XXDD', '.DD.'], shadeSet([70, 70, 74]), 9, 9); },
  bow: (p) => { p.clear(); for (let a = 0; a <= 20; a++) { const t = -Math.PI / 2 + a / 20 * Math.PI; p.set(Math.round(4 + Math.cos(t) * 3 + (a / 20) * 8), Math.round(2 + a / 20 * 11 - Math.cos(t) * 0), [130, 90, 40]); } for (let i = 0; i < 12; i++) p.set(3 + i, 2 + i, [230, 230, 230]); },
  arrow: (p) => { p.clear(); for (let i = 3; i <= 11; i++) p.set(i, 15 - i, [137, 103, 39]); spr(p, ['.LL', 'LXD', '.D.'], shadeSet([150, 150, 155]), 11, 2); for (const [x, y] of [[2, 12], [3, 13], [2, 13], [1, 13], [3, 14], [1, 12]]) p.set(x, y, [240, 240, 240]); },
  chest_top: (p) => { planks(p, [162, 120, 62]); for (let i = 0; i < 16; i++) { p.set(i, 0, [80, 56, 28]); p.set(0, i, [80, 56, 28]); p.set(i, 15, [80, 56, 28]); p.set(15, i, [80, 56, 28]); } },
  chest_side: (p) => { GEN.chest_top(p); for (let x = 0; x < 16; x++) { p.set(x, 5, [70, 48, 24]); p.set(x, 6, [110, 78, 40]); } },
  chest_front: (p) => { GEN.chest_side(p); p.rect(7, 4, 2, 4, [170, 170, 175]); p.set(7, 7, [90, 90, 95]); p.set(8, 7, [90, 90, 95]); },
  furnace_front_on: (p) => { GEN.furnace_front(p); for (let y = 9; y < 13; y++) for (let x = 4; x < 12; x++) p.set(x, y, p.pick([[255, 200, 60], [255, 140, 30], [240, 90, 20], [255, 240, 150]])); },
  bed_item: (p) => { p.clear(); p.rect(1, 7, 14, 4, [180, 30, 30]); p.rect(1, 7, 4, 3, [240, 240, 240]); p.rect(1, 11, 14, 2, [150, 110, 60]); p.set(1, 13, [120, 85, 45]); p.set(14, 13, [120, 85, 45]); for (let x = 5; x < 15; x++) p.set(x, 7, [210, 60, 60]); },
  bed_head_side: (p) => { p.clear(); for (let x = 0; x < 16; x++) { for (let y = 7; y < 10; y++) p.set(x, y, x < 6 ? [235, 235, 235] : [180, 30, 30]); for (let y = 10; y < 13; y++) p.set(x, y, [170, 32, 32]); for (let y = 13; y < 16; y++) if (x < 3 || x > 12 || y === 13) p.set(x, y, [130, 96, 52]); } },
  bed_foot_side: (p) => { p.clear(); for (let x = 0; x < 16; x++) { for (let y = 7; y < 13; y++) p.set(x, y, y === 7 ? [210, 60, 60] : [175, 30, 30]); for (let y = 13; y < 16; y++) if (x < 3 || x > 12 || y === 13) p.set(x, y, [130, 96, 52]); } },
});
for (const [k, [c, w]] of Object.entries(FOODS)) GEN[k] = (p) => { p.clear(); spr(p, CHOP, { ...shadeSet(c), W: w }, 0, 4); };
// camas: o desenho do topo gira conforme a direção
function rotatePixels(d, k) {
  let src = d;
  for (let r = 0; r < (k & 3); r++) {
    const out = new Uint8ClampedArray(src.length);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4, nx = S - 1 - y, ny = x, o = (ny * S + nx) * 4;
      out[o] = src[i]; out[o + 1] = src[i + 1]; out[o + 2] = src[i + 2]; out[o + 3] = src[i + 3];
    }
    src = out;
  }
  return src;
}
const bedTop = (p, head) => {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let c = p.shade([178, 30, 32], 0.92 + p.r() * 0.1);
    if (head && y >= 1 && y <= 6 && x >= 1 && x <= 14) c = p.shade([238, 238, 238], 0.94 + p.r() * 0.06);
    if (!head && y <= 1) c = [214, 70, 70];
    if (x === 0 || x === 15) c = p.shade(c, 0.8);
    p.set(x, y, c);
  }
};
for (let f = 0; f < 4; f++) {
  GEN[`bed_head_top_${f}`] = (p) => { bedTop(p, true); p.d.set(rotatePixels(p.d, f)); };
  GEN[`bed_foot_top_${f}`] = (p) => { bedTop(p, false); p.d.set(rotatePixels(p.d, f)); };
}

export function hasGenerator(name) { return !!GEN[name]; }

// Gera os pixels (RGBA) de uma textura pelo nome
export function tilePixels(name) {
  const p = new Painter(name);
  const g = GEN[name];
  if (g) g(p);
  else { // textura ausente: xadrez magenta
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) p.set(x, y, ((x >> 2) + (y >> 2)) % 2 ? [255, 0, 255] : [0, 0, 0]);
  }
  return p.d;
}

// ---------------- Canvas (somente no navegador) ----------------
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

const tileCache = new Map();
function tileCanvas(name, tint = null, shade = 1) {
  const key = name + '|' + (tint ? tint.join(',') : '') + '|' + shade;
  if (tileCache.has(key)) return tileCache.get(key);
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const px = tilePixels(name);
  for (let i = 0; i < px.length; i += 4) {
    let r = px[i], g = px[i + 1], b = px[i + 2];
    if (tint) { r = r * tint[0] / 255; g = g * tint[1] / 255; b = b * tint[2] / 255; }
    img.data[i] = r * shade; img.data[i + 1] = g * shade; img.data[i + 2] = b * shade; img.data[i + 3] = px[i + 3];
  }
  ctx.putImageData(img, 0, 0);
  tileCache.set(key, c);
  return c;
}

export function createAtlas() {
  const c = makeCanvas(ATLAS_SIZE, ATLAS_SIZE);
  const ctx = c.getContext('2d');
  TEX.forEach((name, i) => {
    const col = i % ATLAS_COLS, row = Math.floor(i / ATLAS_COLS);
    ctx.drawImage(tileCanvas(name), col * S, row * S);
  });
  return c;
}

// Cores padrão dos ícones (bioma "planície")
const ICON_TINT = { grass: [145, 189, 89], foliage: [119, 171, 47], birch: [128, 167, 85], spruce: [97, 153, 97] };

const iconCache = new Map();
/** Ícone do item (isométrico para blocos, plano para itens) — data URL */
export function blockIcon(id, size = 64) {
  const key = id + ':' + size;
  if (iconCache.has(key)) return iconCache.get(key);
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  if (id >= 1024) {
    const it = ITEMS[id];
    if (it) ctx.drawImage(tileCanvas(TEX[it.tile]), 0, 0, size, size);
    const u = c.toDataURL(); iconCache.set(key, u); return u;
  }
  const b = BLOCKS[id];
  const tint = b.tint ? ICON_TINT[b.tint] : null;
  const flatName = b.itemIcon || ((b.render === R.CROSS || b.render === R.TORCH || b.render === R.ITEM) ? TEX[b.faces[0]] : null);
  if (flatName) {
    ctx.drawImage(tileCanvas(flatName, b.itemIcon ? null : tint), 0, 0, size, size);
  } else {
    const m = size * 0.06, H = size - 2 * m;
    // projeção isométrica: (x,y,z) em [0,1] -> tela
    const P = (x, y, z) => [m + (x + z) * H / 2, m + H / 4 + (x - z) * H / 4 + (1 - y) * H / 2];
    const faceTint = (f) => (b.tintFaces ? (b.tintFaces.includes(f) ? tint : null) : tint);
    const boxes = b.boxes ? b.boxes.map((bx) => ({ b: bx.b.map((v) => v / 16), tile: bx.tile })) : [{ b: [0, 0, 0, 1, 1, 1], tile: null }];
    boxes.sort((A, B) => (A.b[0] + A.b[3] - A.b[2] - A.b[5] + A.b[1] + A.b[4]) - (B.b[0] + B.b[3] - B.b[2] - B.b[5] + B.b[1] + B.b[4]));
    const quad = (tile, sx, sy, sw, sh, O, U, V) => {
      ctx.setTransform(U[0] - O[0], U[1] - O[1], V[0] - O[0], V[1] - O[1], O[0], O[1]);
      ctx.drawImage(tile, sx, sy, Math.max(0.5, sw), Math.max(0.5, sh), 0, 0, 1, 1);
    };
    for (const { b: [x0, y0, z0, x1, y1, z1], tile } of boxes) {
      const name = (f) => TEX[tile ?? b.faces[f]];
      // face −Z (esquerda)
      quad(tileCanvas(name(5), faceTint(5), 0.8), x0 * 16, (1 - y1) * 16, (x1 - x0) * 16, (y1 - y0) * 16, P(x0, y1, z0), P(x1, y1, z0), P(x0, y0, z0));
      // face +X (direita)
      quad(tileCanvas(name(0), faceTint(0), 0.62), z0 * 16, (1 - y1) * 16, (z1 - z0) * 16, (y1 - y0) * 16, P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z0));
      // topo
      quad(tileCanvas(name(2), faceTint(2), 1), x0 * 16, z0 * 16, (x1 - x0) * 16, (z1 - z0) * 16, P(x0, y1, z0), P(x1, y1, z0), P(x0, y1, z1));
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  const url = c.toDataURL();
  iconCache.set(key, url);
  return url;
}

/** Textura repetível (data URL) para fundos de menu */
export function tileDataURL(name, scale = 4, darken = 1) {
  const c = makeCanvas(S * scale, S * scale);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tileCanvas(name, null, darken), 0, 0, S * scale, S * scale);
  return c.toDataURL();
}

export { BY_KEY };
