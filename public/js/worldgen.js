// =============================================================
//  Geração procedural do mundo: relevo, biomas, rios, cavernas,
//  minérios, árvores e plantas. Determinística a partir da semente.
// =============================================================
import { CHUNK, HEIGHT, SEA, BY_KEY } from './blocks.js';
import { Simplex, mulberry32, rand2, hash2, smoothstep, lerp, clamp } from './noise.js';

const ID = Object.fromEntries(Object.entries(BY_KEY).map(([k, b]) => [k, b.id]));

export const BIOME = {
  OCEAN: 0, BEACH: 1, PLAINS: 2, FOREST: 3, BIRCH: 4, TAIGA: 5,
  SNOWY: 6, DESERT: 7, MOUNTAINS: 8, FROZEN_OCEAN: 9, RIVER: 10,
};
export const BIOME_NAMES = [
  'Oceano', 'Praia', 'Planície', 'Floresta', 'Floresta de bétulas', 'Taiga',
  'Tundra nevada', 'Deserto', 'Montanhas', 'Oceano congelado', 'Rio',
];

const idx = (x, y, z) => x + (z << 4) + (y << 8);

// Cores de grama/folhagem conforme o clima (estilo "colormap")
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const G_COLD = [128, 180, 151], G_TEMP_DRY = [145, 189, 89], G_TEMP_WET = [110, 192, 82],
  G_HOT_DRY = [191, 183, 85], G_HOT_WET = [96, 196, 62];
const F_COLD = [96, 161, 123], F_TEMP_DRY = [119, 171, 47], F_TEMP_WET = [82, 170, 45],
  F_HOT_DRY = [174, 164, 42], F_HOT_WET = [72, 180, 40];

export class WorldGen {
  constructor(seed, type = 'normal') {
    this.seed = seed >>> 0;
    this.type = type;
    const s = this.seed;
    this.nCont = new Simplex(s ^ 0x1234);
    this.nErosion = new Simplex(s ^ 0x2345);
    this.nDetail = new Simplex(s ^ 0x3456);
    this.nRidge = new Simplex(s ^ 0x4567);
    this.nTemp = new Simplex(s ^ 0x5678);
    this.nHum = new Simplex(s ^ 0x6789);
    this.nRiver = new Simplex(s ^ 0x789a);
    this.nCaveA = new Simplex(s ^ 0x89ab);
    this.nCaveB = new Simplex(s ^ 0x9abc);
    this.nCheese = new Simplex(s ^ 0xabcd);
    this.nSurf = new Simplex(s ^ 0xbcde);
  }

  // ---------- Clima ----------
  climate(x, z) {
    const t = clamp(this.nTemp.fbm2(x * 0.0014, z * 0.0014, 3) * 1.7, -1, 1);
    const h = clamp(this.nHum.fbm2(x * 0.0018 + 300, z * 0.0018 - 200, 3) * 1.7, -1, 1);
    return [t, h];
  }

  grassTint(x, z) {
    const [t, h] = this.climate(x, z);
    const H = (h + 1) / 2;
    const cold = G_COLD, temp = mix3(G_TEMP_DRY, G_TEMP_WET, H), hot = mix3(G_HOT_DRY, G_HOT_WET, H * H);
    return t < 0 ? mix3(cold, temp, smoothstep(-0.55, -0.05, t)) : mix3(temp, hot, smoothstep(0.25, 0.7, t));
  }
  foliageTint(x, z) {
    const [t, h] = this.climate(x, z);
    const H = (h + 1) / 2;
    const cold = F_COLD, temp = mix3(F_TEMP_DRY, F_TEMP_WET, H), hot = mix3(F_HOT_DRY, F_HOT_WET, H * H);
    return t < 0 ? mix3(cold, temp, smoothstep(-0.55, -0.05, t)) : mix3(temp, hot, smoothstep(0.25, 0.7, t));
  }

  // ---------- Relevo ----------
  column(x, z) {
    if (this.type === 'flat') return { h: 3, biome: BIOME.PLAINS, t: 0, hum: 0, river: 1, mount: 0 };
    const c = this.nCont.fbm2(x * 0.0011, z * 0.0011, 4);
    const e = this.nErosion.fbm2(x * 0.0023 + 100, z * 0.0023, 3);
    const d = this.nDetail.fbm2(x * 0.011, z * 0.011, 4);
    const land = smoothstep(-0.28, -0.08, c);
    let base = lerp(SEA - 16 + c * 12, SEA + 3 + Math.max(0, c) * 22, land);
    const m = smoothstep(0.12, 0.55, e) * land;
    let ridge = 1 - Math.abs(this.nRidge.fbm2(x * 0.0045, z * 0.0045, 4));
    ridge *= ridge;
    let h = base + d * (3 + 7 * land) + m * ridge * 52 + m * 6;

    // Rios
    const rv = Math.abs(this.nRiver.fbm2(x * 0.0021, z * 0.0021, 3));
    let river = 1;
    if (land > 0.5 && rv < 0.045) {
      river = smoothstep(0.0, 0.045, rv);
      const target = SEA - 3;
      if (h > target) h = lerp(target, h, river * river * (1 - m * 0.6) + m * 0.6 * river);
    }
    h = clamp(Math.floor(h), 4, HEIGHT - 12);

    const [t, hum] = this.climate(x, z);
    let biome;
    if (h < SEA - 1) biome = t < -0.45 ? BIOME.FROZEN_OCEAN : (river < 1 && land > 0.5 ? BIOME.RIVER : BIOME.OCEAN);
    else if (h <= SEA + 1 && (land < 0.97 || river < 0.6)) biome = (river < 0.6 ? BIOME.RIVER : BIOME.BEACH);
    else if (m > 0.45 && h > 86) biome = BIOME.MOUNTAINS;
    else if (t > 0.38 && hum < 0.1) biome = BIOME.DESERT;
    else if (t < -0.5) biome = BIOME.SNOWY;
    else if (t < -0.18) biome = BIOME.TAIGA;
    else if (hum > 0.3) biome = (t < 0.15 ? BIOME.BIRCH : BIOME.FOREST);
    else if (hum > 0.05) biome = BIOME.FOREST;
    else biome = BIOME.PLAINS;
    return { h, biome, t, hum, river, mount: m };
  }

  // Cavernas: túneis "espaguete" + cavernas amplas profundas
  isCave(x, y, z, h) {
    if (y < 2 || y > h) return false;
    if (h < SEA + 2 && y > h - 5) return false;      // não drenar lagos/oceanos
    if (y > h - 3 && this.nSurf.noise2(x * 0.05, z * 0.05) < 0.35) return false; // poucas aberturas
    const a = this.nCaveA.noise3(x * 0.032, y * 0.052, z * 0.032);
    const b = this.nCaveB.noise3(x * 0.032, y * 0.052, z * 0.032);
    if (a * a + b * b < 0.0075) return true;
    if (y < 46) {
      const ch = this.nCheese.noise3(x * 0.017, y * 0.03, z * 0.017);
      if (ch > 0.62 - (46 - y) * 0.004) return true;
    }
    return false;
  }

  // ---------- Geração de um chunk ----------
  generateChunk(cx, cz) {
    const blocks = new Uint16Array(CHUNK * CHUNK * HEIGHT);
    const x0 = cx * CHUNK, z0 = cz * CHUNK;

    if (this.type === 'flat') {
      for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
        blocks[idx(x, 0, z)] = ID.bedrock;
        blocks[idx(x, 1, z)] = ID.dirt;
        blocks[idx(x, 2, z)] = ID.dirt;
        blocks[idx(x, 3, z)] = ID.grass;
      }
      return { blocks };
    }

    const cols = new Array(256);
    const rng = mulberry32(hash2(cx, cz, this.seed ^ 0x51ed));

    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const wx = x0 + x, wz = z0 + z;
      const col = this.column(wx, wz);
      cols[x + z * 16] = col;
      const { h, biome } = col;
      const surfN = this.nSurf.noise2(wx * 0.08, wz * 0.08);
      const dirtDepth = 3 + Math.floor((surfN + 1) * 1.5);

      let top = ID.grass, filler = ID.dirt;
      switch (biome) {
        case BIOME.DESERT: top = ID.sand; filler = ID.sand; break;
        case BIOME.BEACH: top = ID.sand; filler = ID.sand; break;
        case BIOME.SNOWY: top = ID.snowy_grass; break;
        case BIOME.MOUNTAINS:
          if (h > 102 || (h > 96 && surfN > 0)) { top = ID.snow; filler = ID.stone; }
          else if (h > 90 || surfN > 0.45) { top = ID.stone; filler = ID.stone; }
          break;
        case BIOME.OCEAN: case BIOME.FROZEN_OCEAN: case BIOME.RIVER:
          if (h >= SEA - 5) { top = ID.sand; filler = ID.sand; }
          else if (surfN > 0.5) { top = ID.clay; filler = ID.clay; }
          else if (surfN > -0.1) { top = ID.gravel; filler = ID.gravel; }
          else { top = ID.dirt; filler = ID.dirt; }
          break;
      }
      if (biome === BIOME.TAIGA && surfN > 0.62) top = ID.dirt; // manchas de terra

      for (let y = 0; y <= h; y++) {
        let id;
        if (y === 0) id = ID.bedrock;
        else if (y < 4 && rng() < (4 - y) / 4) id = ID.bedrock;
        else if (y === h) id = top;
        else if (y > h - dirtDepth) id = filler;
        else if (biome === BIOME.DESERT && y > h - dirtDepth - 4) id = ID.sandstone;
        else if (biome === BIOME.BEACH && y > h - dirtDepth - 2) id = ID.sandstone;
        else id = ID.stone;
        blocks[idx(x, y, z)] = id;
      }
      // Água
      for (let y = h + 1; y <= SEA; y++) blocks[idx(x, y, z)] = ID.water;
      if (h < SEA && col.t < -0.45) blocks[idx(x, SEA, z)] = ID.ice;
    }

    // Cavernas
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const wx = x0 + x, wz = z0 + z;
      const h = cols[x + z * 16].h;
      for (let y = 2; y <= h; y++) {
        const i = idx(x, y, z);
        const b = blocks[i];
        if (b === ID.bedrock || b === ID.water) continue;
        if (this.isCave(wx, y, wz, h)) {
          blocks[i] = y <= 10 ? ID.lava : 0;
        }
      }
    }

    // Minérios e variações de pedra (veias)
    const vein = (id, count, size, ymin, ymax) => {
      for (let v = 0; v < count; v++) {
        let px = rng() * 16, py = ymin + rng() * (ymax - ymin), pz = rng() * 16;
        const n = Math.max(1, Math.floor(size * (0.5 + rng())));
        for (let k = 0; k < n; k++) {
          const ix = px | 0, iy = py | 0, iz = pz | 0;
          if (ix >= 0 && ix < 16 && iz >= 0 && iz < 16 && iy > 0 && iy < HEIGHT) {
            const i = idx(ix, iy, iz);
            if (blocks[i] === ID.stone) blocks[i] = id;
          }
          px += rng() * 2 - 1; py += rng() * 2 - 1; pz += rng() * 2 - 1;
        }
      }
    };
    vein(ID.granite, 3, 24, 5, 80);
    vein(ID.diorite, 3, 24, 5, 80);
    vein(ID.andesite, 3, 24, 5, 80);
    vein(ID.gravel, 2, 18, 5, 60);
    vein(ID.dirt, 2, 18, 5, 70);
    vein(ID.coal_ore, 16, 10, 5, 110);
    vein(ID.iron_ore, 12, 7, 5, 64);
    vein(ID.gold_ore, 3, 6, 5, 32);
    vein(ID.redstone_ore, 5, 6, 5, 16);
    vein(ID.lapis_ore, 2, 5, 5, 30);
    vein(ID.diamond_ore, 2, 5, 5, 16);
    if (cols[0].biome === BIOME.MOUNTAINS) vein(ID.emerald_ore, 3, 2, 5, 90);

    // Estruturas que podem atravessar chunks: árvores e cactos
    const M = 3;
    for (let wz = z0 - M; wz < z0 + 16 + M; wz++) {
      for (let wx = x0 - M; wx < x0 + 16 + M; wx++) {
        if (rand2(wx, wz, this.seed ^ 0x7a3e) > 0.06) continue; // descarte rápido
        const inside = wx >= x0 && wx < x0 + 16 && wz >= z0 && wz < z0 + 16;
        const col = inside ? cols[(wx - x0) + (wz - z0) * 16] : this.column(wx, wz);
        const kind = this.treeKind(wx, wz, col);
        if (!kind) continue;
        const { h } = col;
        const tr = mulberry32(hash2(wx, wz, this.seed ^ 0x3eed));
        if (kind === 'cactus') this.placeCactus(blocks, x0, z0, wx, h + 1, wz, tr);
        else this.placeTree(blocks, x0, z0, wx, h + 1, wz, kind, tr);
      }
    }

    // Plantas (apenas dentro do chunk)
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const { h, biome } = cols[x + z * 16];
      if (h + 1 >= HEIGHT) continue;
      const top = blocks[idx(x, h, z)], above = idx(x, h + 1, z);
      if (blocks[above] !== 0) continue;
      const r = rand2(x0 + x, z0 + z, this.seed ^ 0xf10a);
      if (top === ID.grass) {
        if (biome === BIOME.PLAINS) {
          if (r < 0.16) blocks[above] = ID.tall_grass;
          else if (r < 0.175) blocks[above] = ID.dandelion;
          else if (r < 0.19) blocks[above] = ID.poppy;
          else if (r < 0.195) blocks[above] = ID.oxeye_daisy;
        } else if (biome === BIOME.FOREST || biome === BIOME.BIRCH) {
          if (r < 0.09) blocks[above] = ID.tall_grass;
          else if (r < 0.1) blocks[above] = ID.poppy;
          else if (r < 0.105) blocks[above] = ID.dandelion;
          else if (r < 0.108) blocks[above] = ID.red_mushroom;
          else if (r < 0.111) blocks[above] = ID.brown_mushroom;
          else if (r < 0.113) blocks[above] = ID.blue_orchid;
        } else if (biome === BIOME.TAIGA) {
          if (r < 0.06) blocks[above] = ID.fern;
          else if (r < 0.1) blocks[above] = ID.tall_grass;
          else if (r < 0.103) blocks[above] = ID.brown_mushroom;
        } else if (r < 0.05) blocks[above] = ID.tall_grass;
      } else if (top === ID.sand && biome === BIOME.DESERT) {
        if (r < 0.006) blocks[above] = ID.dead_bush;
      } else if (top === ID.snowy_grass && r < 0.01) {
        blocks[above] = ID.fern;
      }
    }
    return { blocks };
  }

  // Tipo de árvore/cacto nesta coluna (ou null) — determinístico
  treeKind(wx, wz, col) {
    const r = rand2(wx, wz, this.seed ^ 0x7a3e);
    if (r > 0.06) return null;
    const { h, biome } = col || this.column(wx, wz);
    if (h < SEA || h > HEIGHT - 14) return null;
    let density = 0, kind = null;
    switch (biome) {
      case BIOME.FOREST: density = 0.05; kind = r < 0.012 ? 'birch' : 'oak'; break;
      case BIOME.BIRCH: density = 0.045; kind = r < 0.035 ? 'birch' : 'oak'; break;
      case BIOME.TAIGA: density = 0.04; kind = 'spruce'; break;
      case BIOME.SNOWY: density = 0.008; kind = 'spruce'; break;
      case BIOME.PLAINS: density = 0.0035; kind = 'oak'; break;
      case BIOME.MOUNTAINS: density = 0.006; kind = 'spruce'; break;
      case BIOME.DESERT: density = 0.006; kind = 'cactus'; break;
    }
    if (r >= density || !kind) return null;
    if (this.isCave(wx, h, wz, h)) return null;
    if (biome === BIOME.MOUNTAINS && h > 92) return null;
    return kind;
  }

  setIn(blocks, x0, z0, wx, y, wz, id, replaceSolid = false) {
    const x = wx - x0, z = wz - z0;
    if (x < 0 || x > 15 || z < 0 || z > 15 || y < 0 || y >= HEIGHT) return;
    const i = idx(x, y, z);
    const cur = blocks[i];
    if (cur === 0 || replaceSolid || cur === ID.tall_grass || cur === ID.fern ||
      cur === ID.dandelion || cur === ID.poppy || cur === ID.oxeye_daisy) blocks[i] = id;
  }

  placeCactus(blocks, x0, z0, wx, y, wz, rng) {
    const hgt = 1 + Math.floor(rng() * 3);
    for (let k = 0; k < hgt; k++) this.setIn(blocks, x0, z0, wx, y + k, wz, ID.cactus);
  }

  placeTree(blocks, x0, z0, wx, y, wz, kind, rng) {
    const set = (x, yy, z, id, force) => this.setIn(blocks, x0, z0, x, yy, z, id, force);
    // a base do tronco vira terra
    set(wx, y - 1, wz, ID.dirt, true);
    if (kind === 'spruce') {
      const hgt = 6 + Math.floor(rng() * 4);
      const leavesStart = y + 2 + Math.floor(rng() * 2);
      let radius = 0;
      for (let yy = y + hgt; yy >= leavesStart; yy--) {
        const level = y + hgt - yy;
        radius = level === 0 ? 0 : (level % 2 === 1 ? 1 : Math.min(3, 1 + Math.floor(level / 2)));
        if (yy === y + hgt) { set(wx, yy + 1, wz, ID.spruce_leaves); }
        for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) {
          if (Math.abs(dx) + Math.abs(dz) > radius + (radius > 1 ? 1 : 0)) continue;
          set(wx + dx, yy, wz + dz, ID.spruce_leaves);
        }
      }
      for (let k = 0; k < hgt; k++) set(wx, y + k, wz, ID.spruce_log, true);
      return;
    }
    const birch = kind === 'birch';
    const hgt = (birch ? 5 : 4) + Math.floor(rng() * 3);
    const leaves = birch ? ID.birch_leaves : ID.oak_leaves;
    const log = birch ? ID.birch_log : ID.oak_log;
    const top = y + hgt;
    for (let yy = top - 3; yy <= top; yy++) {
      const r = yy >= top - 1 ? 1 : 2;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        const corner = Math.abs(dx) === r && Math.abs(dz) === r;
        if (corner && (yy === top || rng() < 0.5)) continue;
        set(wx + dx, yy, wz + dz, leaves);
      }
    }
    for (let k = 0; k < hgt; k++) set(wx, y + k, wz, log, true);
  }

  // Ponto de nascimento: procura terra firme perto da origem
  findSpawn() {
    if (this.type === 'flat') return [0.5, 4, 0.5];
    const clear = (x, z) => {
      for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (this.treeKind(x + dx, z + dz)) return false;
      return true;
    };
    for (const pass of [0, 1]) {
      for (let r = 0; r < 700; r += 8) {
        const steps = Math.max(1, Math.floor((2 * Math.PI * r) / 8));
        for (let s = 0; s < steps; s++) {
          const a = (s / steps) * Math.PI * 2;
          const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r);
          const c = this.column(x, z);
          if (c.h <= SEA + 1 || c.biome === BIOME.MOUNTAINS || c.biome === BIOME.OCEAN || c.biome === BIOME.BEACH || c.biome === BIOME.RIVER) continue;
          if (pass === 0 && c.biome !== BIOME.PLAINS && c.biome !== BIOME.FOREST && c.biome !== BIOME.BIRCH) continue;
          if (this.isCave(x, c.h, z, c.h)) continue;
          if (!clear(x, z)) continue;
          return [x + 0.5, c.h + 1, z + 0.5];
        }
      }
    }
    return [0.5, HEIGHT - 20, 0.5];
  }
}
