// =============================================================
//  Registro de blocos do Amelie's World
//  Os IDs são permanentes (fazem parte dos mundos salvos).
//  Este módulo não usa DOM: é importado também pelo Web Worker.
// =============================================================

export const CHUNK = 16;
export const HEIGHT = 128;
export const SEA = 62;

export const TILE = 16;          // pixels por textura
export const ATLAS_COLS = 32;    // texturas por linha do atlas
export const ATLAS_SIZE = TILE * ATLAS_COLS; // 512 px

// Tipos de renderização
export const R = {
  NONE: 0,     // ar
  CUBE: 1,     // cubo opaco
  CUTOUT: 2,   // cubo com recortes (folhas, vidro)
  CROSS: 3,    // planta em "X"
  TORCH: 4,    // tocha
  LIQUID: 5,   // água / lava (topo rebaixado)
  TRANS: 6,    // cubo translúcido (gelo, vidro colorido)
  BOX: 7,      // formato feito de caixas (meio-blocos, escadas, portas...)
  DUST: 8,     // pó de pedra-vermelha (no chão)
  ITEM: 9,     // item que não vira bloco (ovos de criaturas)
};

export const BLOCKS = [];   // índice = id
export const TEX = [];      // nomes das texturas (índice = posição no atlas)
const texIndex = new Map();
export const BY_KEY = {};

export function registerTex(name) { return tex(name); }
function tex(name) {
  if (!texIndex.has(name)) { texIndex.set(name, TEX.length); TEX.push(name); }
  return texIndex.get(name);
}

// Ordem das faces: 0:+X  1:-X  2:+Y(topo)  3:-Y(base)  4:+Z  5:-Z
function faceNames(t, key) {
  if (!t) t = key;
  if (typeof t === 'string') return [t, t, t, t, t, t];
  const side = t.side || t.all;
  const top = t.top || t.all;
  const bottom = t.bottom || top;
  return [t.px || side, t.nx || side, top, bottom, t.pz || side, t.nz || side];
}

/**
 * Define um bloco.
 * o.render    tipo de renderização (R.*)
 * o.solid     colisão
 * o.opaque    bloqueia luz e esconde faces vizinhas
 * o.lightOp   quanto reduz a luz do céu (0..15)
 * o.light     luz emitida (0..15)
 * o.tint      'grass' | 'foliage' | null  (cor do bioma)
 * o.cat       aba do inventário criativo
 * o.sound     material para os sons
 * o.selfCull  esconde faces entre blocos iguais (vidro, água)
 */
function def(id, key, name, o = {}) {
  const render = o.render ?? R.CUBE;
  const opaque = o.opaque ?? (render === R.CUBE);
  const b = {
    id, key, name, render,
    solid: o.solid ?? (render === R.CUBE || render === R.CUTOUT || render === R.TRANS),
    opaque,
    lightOp: o.lightOp ?? (opaque ? 15 : 0),
    light: o.light ?? 0,
    tint: o.tint ?? null,
    tintFaces: o.tintFaces ?? null, // faces específicas com tinta
    cat: o.cat ?? null,
    hidden: o.hidden ?? false,
    family: o.family ?? id,          // item que representa o bloco
    sound: o.sound ?? 'stone',
    selfCull: o.selfCull ?? false,
    needsSupport: o.needsSupport ?? false,
    placeVariants: o.placeVariants ?? null,
    faces: faceNames(o.tex, key).map(tex),
    rot: o.rot ?? [0, 0, 0, 0, 0, 0],  // rotação de 90° da textura por face
    color: o.color ?? null,
  };
  if (o.boxes) o = { ...o, boxes: o.boxes.map((bx) => ({ b: bx.b, tile: bx.tiles ? tex(bx.tiles) : null })) };
  if (o.itemIcon) tex(o.itemIcon);
  for (const k of ['boxes', 'coll', 'kind', 'state', 'climb', 'rs', 'egg', 'group', 'itemIcon', 'partial', 'full', 'interact'])
    if (o[k] !== undefined) b[k] = o[k];
  BLOCKS[id] = b;
  BY_KEY[key] = b;
  return b;
}

// ---------- Ar ----------
BLOCKS[0] = {
  id: 0, key: 'air', name: 'Ar', render: R.NONE, solid: false, opaque: false,
  lightOp: 0, light: 0, faces: [0, 0, 0, 0, 0, 0], rot: [0, 0, 0, 0, 0, 0], hidden: true, family: 0,
  selfCull: false, tint: null, sound: 'stone',
};

// ---------- Naturais ----------
def(1, 'grass', 'Bloco de grama', { tex: { top: 'grass_top', side: 'grass_side', bottom: 'dirt' }, tint: 'grass', tintFaces: [2], cat: 'nature', sound: 'grass' });
def(2, 'dirt', 'Terra', { cat: 'nature', sound: 'gravel' });
def(3, 'stone', 'Pedra', { cat: 'build' });
def(4, 'cobblestone', 'Pedregulho', { cat: 'build' });
def(5, 'oak_planks', 'Tábuas de carvalho', { cat: 'build', sound: 'wood' });
def(6, 'oak_log', 'Tronco de carvalho', { tex: { top: 'oak_log_top', side: 'oak_log' }, cat: 'nature', sound: 'wood', placeVariants: 'log' });
def(7, 'oak_leaves', 'Folhas de carvalho', { render: R.CUTOUT, lightOp: 1, tint: 'foliage', cat: 'nature', sound: 'grass' });
def(8, 'sand', 'Areia', { cat: 'nature', sound: 'sand' });
def(9, 'gravel', 'Cascalho', { cat: 'nature', sound: 'gravel' });
def(10, 'glass', 'Vidro', { render: R.CUTOUT, selfCull: true, cat: 'build', sound: 'glass' });
def(11, 'water', 'Água', { render: R.LIQUID, solid: false, opaque: false, lightOp: 2, selfCull: true, cat: 'nature', sound: 'water' });
def(12, 'bedrock', 'Rocha-matriz', { cat: 'nature' });
def(13, 'coal_ore', 'Minério de carvão', { cat: 'nature' });
def(14, 'iron_ore', 'Minério de ferro', { cat: 'nature' });
def(15, 'gold_ore', 'Minério de ouro', { cat: 'nature' });
def(16, 'diamond_ore', 'Minério de diamante', { cat: 'nature' });
def(17, 'redstone_ore', 'Minério de redstone', { cat: 'nature' });
def(18, 'lapis_ore', 'Minério de lápis-lazúli', { cat: 'nature' });
def(19, 'emerald_ore', 'Minério de esmeralda', { cat: 'nature' });
def(20, 'birch_log', 'Tronco de bétula', { tex: { top: 'birch_log_top', side: 'birch_log' }, cat: 'nature', sound: 'wood', placeVariants: 'log' });
def(21, 'birch_leaves', 'Folhas de bétula', { render: R.CUTOUT, lightOp: 1, tint: 'birch', cat: 'nature', sound: 'grass' });
def(22, 'birch_planks', 'Tábuas de bétula', { cat: 'build', sound: 'wood' });
def(23, 'spruce_log', 'Tronco de abeto', { tex: { top: 'spruce_log_top', side: 'spruce_log' }, cat: 'nature', sound: 'wood', placeVariants: 'log' });
def(24, 'spruce_leaves', 'Folhas de abeto', { render: R.CUTOUT, lightOp: 1, tint: 'spruce', cat: 'nature', sound: 'grass' });
def(25, 'spruce_planks', 'Tábuas de abeto', { cat: 'build', sound: 'wood' });
def(26, 'sandstone', 'Arenito', { tex: { top: 'sandstone_top', side: 'sandstone_side', bottom: 'sandstone_bottom' }, cat: 'build' });
def(27, 'snow', 'Bloco de neve', { cat: 'nature', sound: 'snow' });
def(28, 'snowy_grass', 'Grama com neve', { tex: { top: 'snow', side: 'grass_snow_side', bottom: 'dirt' }, cat: 'nature', sound: 'snow' });
def(29, 'ice', 'Gelo', { render: R.TRANS, lightOp: 2, selfCull: true, cat: 'nature', sound: 'glass' });
def(30, 'clay', 'Argila', { cat: 'nature', sound: 'gravel' });
def(31, 'bricks', 'Tijolos', { cat: 'build' });
def(32, 'stone_bricks', 'Tijolos de pedra', { cat: 'build' });
def(33, 'mossy_cobblestone', 'Pedregulho com musgo', { cat: 'build' });
def(34, 'obsidian', 'Obsidiana', { cat: 'build' });
def(35, 'bookshelf', 'Estante de livros', { tex: { top: 'oak_planks', side: 'bookshelf' }, cat: 'deco', sound: 'wood' });
def(36, 'crafting_table', 'Bancada de trabalho', { tex: { top: 'crafting_table_top', side: 'crafting_table_side', pz: 'crafting_table_front', nz: 'crafting_table_front', bottom: 'oak_planks' }, cat: 'deco', sound: 'wood' });
def(37, 'furnace', 'Fornalha', { tex: { top: 'furnace_top', side: 'furnace_side', nz: 'furnace_front' }, cat: 'deco', placeVariants: 'facing' });
def(38, 'tnt', 'TNT', { tex: { top: 'tnt_top', side: 'tnt_side', bottom: 'tnt_bottom' }, cat: 'deco', sound: 'grass' });
def(39, 'glowstone', 'Pedra luminosa', { light: 15, cat: 'deco', sound: 'glass' });
def(40, 'torch', 'Tocha', { render: R.TORCH, solid: false, light: 14, cat: 'deco', sound: 'wood', needsSupport: true });
def(41, 'lava', 'Lava', { render: R.LIQUID, solid: false, opaque: false, lightOp: 15, light: 15, cat: 'nature', sound: 'water' });

// ---------- Cores ----------
export const COLORS = [
  ['white', 'branco', 'branca', [234, 236, 237]],
  ['orange', 'laranja', 'laranja', [240, 118, 19]],
  ['magenta', 'magenta', 'magenta', [189, 68, 179]],
  ['light_blue', 'azul-claro', 'azul-clara', [58, 175, 217]],
  ['yellow', 'amarelo', 'amarela', [248, 197, 39]],
  ['lime', 'verde-limão', 'verde-limão', [112, 185, 25]],
  ['pink', 'rosa', 'rosa', [237, 141, 172]],
  ['gray', 'cinza', 'cinza', [62, 68, 71]],
  ['light_gray', 'cinza-claro', 'cinza-clara', [142, 142, 134]],
  ['cyan', 'ciano', 'ciano', [21, 137, 145]],
  ['purple', 'roxo', 'roxa', [121, 42, 172]],
  ['blue', 'azul', 'azul', [53, 57, 157]],
  ['brown', 'marrom', 'marrom', [114, 71, 40]],
  ['green', 'verde', 'verde', [84, 109, 27]],
  ['red', 'vermelho', 'vermelha', [160, 39, 34]],
  ['black', 'preto', 'preta', [20, 21, 25]],
];
COLORS.forEach(([k, m, f, c], i) => {
  def(42 + i, `${k}_wool`, `Lã ${f}`, { cat: 'color', sound: 'wool', color: c });
});

def(58, 'gold_block', 'Bloco de ouro', { cat: 'build', sound: 'metal' });
def(59, 'iron_block', 'Bloco de ferro', { cat: 'build', sound: 'metal' });
def(60, 'diamond_block', 'Bloco de diamante', { cat: 'build', sound: 'metal' });
def(61, 'emerald_block', 'Bloco de esmeralda', { cat: 'build', sound: 'metal' });
def(62, 'redstone_block', 'Bloco de redstone', { cat: 'build', sound: 'metal' });
def(63, 'lapis_block', 'Bloco de lápis-lazúli', { cat: 'build' });
def(64, 'coal_block', 'Bloco de carvão', { cat: 'build' });
def(65, 'cactus', 'Cacto', { tex: { top: 'cactus_top', side: 'cactus_side', bottom: 'cactus_bottom' }, cat: 'nature', sound: 'wool' });
def(66, 'carved_pumpkin', 'Abóbora esculpida', { tex: { top: 'pumpkin_top', side: 'pumpkin_side', nz: 'pumpkin_face', bottom: 'pumpkin_top' }, cat: 'deco', sound: 'wood', placeVariants: 'facing' });
def(67, 'jack_o_lantern', 'Lanterna de abóbora', { tex: { top: 'pumpkin_top', side: 'pumpkin_side', nz: 'jack_face', bottom: 'pumpkin_top' }, light: 15, cat: 'deco', sound: 'wood', placeVariants: 'facing' });
def(68, 'melon', 'Melancia', { tex: { top: 'melon_top', side: 'melon_side' }, cat: 'nature', sound: 'wood' });
def(69, 'hay_block', 'Fardo de feno', { tex: { top: 'hay_top', side: 'hay_side' }, cat: 'deco', sound: 'grass' });
def(70, 'sponge', 'Esponja', { cat: 'deco', sound: 'grass' });
def(71, 'quartz_block', 'Bloco de quartzo', { tex: { top: 'quartz_top', side: 'quartz_side' }, cat: 'build' });
def(72, 'terracotta', 'Terracota', { cat: 'build' });
def(73, 'granite', 'Granito', { cat: 'nature' });
def(74, 'diorite', 'Diorito', { cat: 'nature' });
def(75, 'andesite', 'Andesito', { cat: 'nature' });
def(76, 'netherrack', 'Netherrack', { cat: 'nature' });
def(77, 'sea_lantern', 'Lanterna do mar', { light: 15, cat: 'deco', sound: 'glass' });
def(78, 'smooth_stone', 'Pedra lisa', { cat: 'build' });
def(79, 'mossy_stone_bricks', 'Tijolos de pedra com musgo', { cat: 'build' });

// ---------- Plantas ----------
const plant = (id, key, name, o = {}) => def(id, key, name, {
  render: R.CROSS, solid: false, cat: 'nature', sound: 'grass', needsSupport: true, ...o,
});
plant(80, 'tall_grass', 'Grama alta', { tint: 'grass' });
plant(81, 'fern', 'Samambaia', { tint: 'grass' });
plant(82, 'dandelion', 'Dente-de-leão');
plant(83, 'poppy', 'Papoula');
plant(84, 'blue_orchid', 'Orquídea azul');
plant(85, 'oxeye_daisy', 'Margarida');
plant(86, 'red_mushroom', 'Cogumelo vermelho', { light: 0 });
plant(87, 'brown_mushroom', 'Cogumelo marrom', { light: 1 });
plant(88, 'dead_bush', 'Arbusto morto');
plant(89, 'oak_sapling', 'Muda de carvalho');
plant(90, 'birch_sapling', 'Muda de bétula');
plant(91, 'spruce_sapling', 'Muda de abeto');

COLORS.forEach(([k, m, f, c], i) => {
  def(92 + i, `${k}_concrete`, `Concreto ${m}`, { cat: 'color', color: c });
});
COLORS.forEach(([k, m, f, c], i) => {
  def(108 + i, `${k}_stained_glass`, `Vidro ${m}`, { render: R.TRANS, selfCull: true, cat: 'color', sound: 'glass', color: c });
});
COLORS.forEach(([k, m, f, c], i) => {
  def(124 + i, `${k}_terracotta`, `Terracota ${f}`, { cat: 'color', color: c });
});
def(140, 'dark_oak_planks', 'Tábuas de carvalho-escuro', { cat: 'build', sound: 'wood' });
def(141, 'chiseled_stone_bricks', 'Tijolos de pedra talhados', { cat: 'build' });
def(142, 'purpur_block', 'Bloco de púrpura', { cat: 'build' });
def(143, 'prismarine', 'Prismarinho', { cat: 'build' });
def(144, 'end_stone', 'Pedra do Fim', { cat: 'nature' });
def(145, 'mud_bricks', 'Tijolos de lama', { cat: 'build' });

// ---------- Variantes com orientação (ocultas no inventário) ----------
// Troncos deitados: eixo X e eixo Z
function logVariants(baseId, startId) {
  const b = BLOCKS[baseId];
  const top = TEX[b.faces[2]], side = TEX[b.faces[0]];
  // eixo X: faces ±X mostram os anéis
  def(startId, b.key + '_x', b.name, {
    tex: { px: top, nx: top, top: side, bottom: side, pz: side, nz: side },
    rot: [0, 0, 1, 1, 1, 1], family: baseId, hidden: true, sound: 'wood',
  });
  // eixo Z: faces ±Z mostram os anéis
  def(startId + 1, b.key + '_z', b.name, {
    tex: { px: side, nx: side, top: side, bottom: side, pz: top, nz: top },
    rot: [1, 1, 0, 0, 0, 0], family: baseId, hidden: true, sound: 'wood',
  });
  b.variants = { y: baseId, x: startId, z: startId + 1 };
}
logVariants(6, 200);
logVariants(20, 202);
logVariants(23, 204);

// Blocos com "frente": base olha para -Z; variantes para +X, +Z, -X
function facingVariants(baseId, startId) {
  const b = BLOCKS[baseId];
  const f = b.faces.map((i) => TEX[i]);
  const front = f[5], side = f[0], top = f[2], bottom = f[3];
  const mk = (id, dir) => def(id, `${b.key}_${dir}`, b.name, {
    tex: {
      top, bottom,
      px: dir === 'px' ? front : side,
      nx: dir === 'nx' ? front : side,
      pz: dir === 'pz' ? front : side,
      nz: side,
    },
    family: baseId, hidden: true, light: b.light, sound: b.sound,
  });
  mk(startId, 'px'); mk(startId + 1, 'pz'); mk(startId + 2, 'nx');
  b.variants = { nz: baseId, px: startId, pz: startId + 1, nx: startId + 2 };
}
facingVariants(37, 206);
facingVariants(66, 209);
facingVariants(67, 212);


// =============================================================
//  Blocos com formato (caixas em 1/16 de bloco) e estados
//  Direções: 0 = norte (−Z), 1 = leste (+X), 2 = sul (+Z), 3 = oeste (−X)
// =============================================================
export const FACING_NAMES = ['norte', 'leste', 'sul', 'oeste'];

// Gira uma caixa 90° (sentido horário visto de cima) k vezes
export function rotY(bx, k) {
  let [x0, y0, z0, x1, y1, z1] = bx;
  for (let i = 0; i < (k & 3); i++) {
    const nx0 = 16 - z1, nx1 = 16 - z0, nz0 = x0, nz1 = x1;
    x0 = nx0; x1 = nx1; z0 = nz0; z1 = nz1;
  }
  return [x0, y0, z0, x1, y1, z1];
}
const toColl = (boxes) => boxes.map((b) => b.b.map((v) => v / 16));
const texOf = (base) => {
  const n = base.faces.map((i) => TEX[i]);
  return { px: n[0], nx: n[1], top: n[2], bottom: n[3], pz: n[4], nz: n[5] };
};

// ---------- Meio-blocos ----------
function slab(id, baseKey, name, cat = 'build') {
  const base = BY_KEY[baseKey];
  const t = texOf(base);
  def(id, baseKey + '_slab', name, {
    render: R.BOX, solid: true, opaque: false, lightOp: 0, partial: 1, tex: t, cat, sound: base.sound,
    boxes: [{ b: [0, 0, 0, 16, 8, 16] }], kind: 'slab', state: { half: 0, base: id }, full: base.id,
  });
  def(id + 1, baseKey + '_slab_top', name, {
    render: R.BOX, solid: true, opaque: false, lightOp: 0, partial: 1, tex: t, sound: base.sound, hidden: true, family: id,
    boxes: [{ b: [0, 8, 0, 16, 16, 16] }], kind: 'slab', state: { half: 1, base: id }, full: base.id,
  });
  for (const k of [id, id + 1]) BLOCKS[k].coll = toColl(BLOCKS[k].boxes);
}
[
  ['smooth_stone', 'Meio-bloco de pedra lisa'], ['cobblestone', 'Meio-bloco de pedregulho'],
  ['oak_planks', 'Meio-bloco de carvalho'], ['spruce_planks', 'Meio-bloco de abeto'],
  ['birch_planks', 'Meio-bloco de bétula'], ['bricks', 'Meio-bloco de tijolos'],
  ['stone_bricks', 'Meio-bloco de tijolos de pedra'], ['sandstone', 'Meio-bloco de arenito'],
  ['quartz_block', 'Meio-bloco de quartzo'], ['dark_oak_planks', 'Meio-bloco de carvalho-escuro'],
].forEach(([k, n], i) => slab(256 + i * 2, k, n));

// ---------- Escadas ----------
export const stairsId = (base, facing, half) => base + facing + half * 4;
function stairs(id, baseKey, name) {
  const base = BY_KEY[baseKey];
  const t = texOf(base);
  for (let half = 0; half < 2; half++) for (let f = 0; f < 4; f++) {
    const boxes = half === 0
      ? [{ b: [0, 0, 0, 16, 8, 16] }, { b: rotY([0, 8, 0, 16, 16, 8], f) }]
      : [{ b: [0, 8, 0, 16, 16, 16] }, { b: rotY([0, 0, 0, 16, 8, 8], f) }];
    const sid = stairsId(id, f, half);
    def(sid, `${baseKey}_stairs_${f}_${half}`, name, {
      render: R.BOX, solid: true, opaque: false, lightOp: 0, partial: 1, tex: t, cat: sid === id ? 'build' : null,
      hidden: sid !== id, family: id, sound: base.sound, boxes, coll: toColl(boxes),
      kind: 'stairs', state: { facing: f, half, base: id },
    });
  }
}
[
  ['oak_planks', 'Escada de carvalho'], ['spruce_planks', 'Escada de abeto'], ['birch_planks', 'Escada de bétula'],
  ['cobblestone', 'Escada de pedregulho'], ['stone_bricks', 'Escada de tijolos de pedra'], ['bricks', 'Escada de tijolos'],
  ['sandstone', 'Escada de arenito'], ['quartz_block', 'Escada de quartzo'],
].forEach(([k, n], i) => stairs(280 + i * 8, k, n));

// ---------- Portas ----------
export const doorId = (base, facing, open, upper) => base + facing + open * 4 + upper * 8;
function door(id, type, name, iron = false) {
  for (let upper = 0; upper < 2; upper++) for (let open = 0; open < 2; open++) for (let f = 0; f < 4; f++) {
    const box = open ? rotY([0, 0, 0, 3, 16, 16], f) : rotY([0, 0, 0, 16, 16, 3], f);
    const tile = `${type}_door_${upper ? 'top' : 'bottom'}`;
    const did = doorId(id, f, open, upper);
    const boxes = [{ b: box }];
    def(did, `${type}_door_${f}_${open}_${upper}`, name, {
      render: R.BOX, group: 'cutout', solid: true, opaque: false, lightOp: 0, tex: tile,
      cat: did === id ? 'deco' : null, hidden: did !== id, family: id, sound: iron ? 'metal' : 'wood',
      boxes, coll: toColl(boxes), kind: 'door', state: { facing: f, open, upper, base: id, iron },
      itemIcon: `${type}_door_item`, rs: 'door', interact: !iron,
    });
  }
}
door(350, 'oak', 'Porta de carvalho');
door(366, 'spruce', 'Porta de abeto');
door(382, 'birch', 'Porta de bétula');
door(398, 'iron', 'Porta de ferro', true);

// ---------- Escada de mão ----------
for (let f = 0; f < 4; f++) {
  const boxes = [{ b: rotY([0, 0, 15, 16, 16, 16], f) }];
  def(420 + f, `ladder_${f}`, 'Escada de mão', {
    render: R.BOX, group: 'cutout', solid: false, opaque: false, lightOp: 0, tex: 'ladder',
    cat: f === 0 ? 'deco' : null, hidden: f !== 0, family: 420, sound: 'wood', boxes,
    kind: 'ladder', state: { facing: f, base: 420 }, climb: true, itemIcon: 'ladder',
  });
}

// ---------- Pedra-vermelha (redstone) ----------
export const dustId = (power) => 430 + power;
for (let p = 0; p < 16; p++) {
  def(430 + p, p ? `redstone_dust_${p}` : 'redstone_dust', 'Pó de pedra-vermelha', {
    render: R.DUST, solid: false, opaque: false, tex: 'redstone_dust', cat: p ? null : 'redstone',
    hidden: p > 0, family: 430, sound: 'sand', needsSupport: true, kind: 'dust', state: { power: p, base: 430 },
    rs: 'dust', itemIcon: 'redstone_item',
  });
}
def(446, 'redstone_torch', 'Tocha de pedra-vermelha', { render: R.TORCH, solid: false, light: 7, tex: 'redstone_torch', cat: 'redstone', sound: 'wood', needsSupport: true, rs: 'source' });
const leverBase = [{ b: [5, 0, 4, 11, 2, 12], tiles: 'cobblestone' }];
def(447, 'lever', 'Alavanca', {
  render: R.BOX, group: 'cutout', solid: false, opaque: false, tex: 'lever', cat: 'redstone', sound: 'wood', needsSupport: true,
  boxes: [...leverBase, { b: [7, 2, 3, 9, 10, 5] }], kind: 'lever', state: { on: 0 }, rs: 'lever', interact: true, itemIcon: 'lever_item',
});
def(448, 'lever_on', 'Alavanca', {
  render: R.BOX, group: 'cutout', solid: false, opaque: false, tex: 'lever', hidden: true, family: 447, sound: 'wood', needsSupport: true,
  boxes: [...leverBase, { b: [7, 2, 11, 9, 10, 13] }], kind: 'lever', state: { on: 1 }, rs: 'lever', interact: true,
});
def(449, 'stone_button', 'Botão de pedra', {
  render: R.BOX, solid: false, opaque: false, tex: 'stone', cat: 'redstone', needsSupport: true,
  boxes: [{ b: [5, 0, 6, 11, 2, 10] }], kind: 'button', state: { on: 0 }, rs: 'button', interact: true,
});
def(450, 'stone_button_on', 'Botão de pedra', {
  render: R.BOX, solid: false, opaque: false, tex: 'stone', hidden: true, family: 449, needsSupport: true,
  boxes: [{ b: [5, 0, 6, 11, 1, 10] }], kind: 'button', state: { on: 1 }, rs: 'button', interact: true,
});
def(451, 'stone_pressure_plate', 'Placa de pressão de pedra', {
  render: R.BOX, solid: false, opaque: false, tex: 'stone', cat: 'redstone', needsSupport: true,
  boxes: [{ b: [1, 0, 1, 15, 2, 15] }], kind: 'plate', state: { on: 0 }, rs: 'plate',
});
def(452, 'stone_pressure_plate_on', 'Placa de pressão de pedra', {
  render: R.BOX, solid: false, opaque: false, tex: 'stone', hidden: true, family: 451, needsSupport: true,
  boxes: [{ b: [1, 0, 1, 15, 1, 15] }], kind: 'plate', state: { on: 1 }, rs: 'plate',
});
def(453, 'redstone_lamp', 'Lâmpada de pedra-vermelha', { tex: 'redstone_lamp', cat: 'redstone', sound: 'glass', kind: 'lamp', state: { on: 0 }, rs: 'lamp' });
def(454, 'redstone_lamp_on', 'Lâmpada de pedra-vermelha', { tex: 'redstone_lamp_on', light: 15, hidden: true, family: 453, sound: 'glass', kind: 'lamp', state: { on: 1 }, rs: 'lamp' });

// ---------- Ovos de criaturas (itens) ----------
[['pig', 'Ovo de porco'], ['cow', 'Ovo de vaca'], ['sheep', 'Ovo de ovelha'], ['chicken', 'Ovo de galinha']].forEach(([m, n], i) => {
  def(500 + i, `${m}_spawn_egg`, n, { render: R.ITEM, solid: false, opaque: false, tex: `egg_${m}`, cat: 'mobs', egg: m, sound: 'grass' });
});


// ---------- Sobrevivência: baú, fornalha acesa e cama ----------
def(470, 'chest', 'Baú', { tex: { top: 'chest_top', bottom: 'chest_top', side: 'chest_side', nz: 'chest_front' }, cat: 'deco', sound: 'wood', placeVariants: 'facing', kind: 'chest' });
facingVariants(470, 471);
for (const k of [470, 471, 472, 473]) BLOCKS[k].kind = 'chest';
def(474, 'furnace_lit', 'Fornalha', { tex: { top: 'furnace_top', side: 'furnace_side', nz: 'furnace_front_on' }, light: 13, hidden: true, family: 37, kind: 'furnace' });
facingVariants(474, 475);
for (const k of [474, 475, 476, 477]) { BLOCKS[k].family = 37; BLOCKS[k].kind = 'furnace'; BLOCKS[k].lit = true; }
for (const k of [37, 206, 207, 208]) BLOCKS[k].kind = 'furnace';
export const FURNACE_LIT = { 37: 474, 206: 475, 207: 476, 208: 477, 474: 474, 475: 475, 476: 476, 477: 477 };
export const FURNACE_UNLIT = { 474: 37, 475: 206, 476: 207, 477: 208, 37: 37, 206: 206, 207: 207, 208: 208 };
BLOCKS[36].kind = 'table';
// cama: f = para onde a cabeceira aponta; head = 1 na metade da cabeceira
export const bedId = (facing, head) => 480 + facing + head * 4;
for (let head = 0; head < 2; head++) for (let f = 0; f < 4; f++) {
  const part = head ? 'head' : 'foot';
  const boxes = [{ b: [0, 0, 0, 16, 9, 16] }];
  def(bedId(f, head), `bed_${f}_${head}`, 'Cama', {
    render: R.BOX, solid: true, opaque: false, lightOp: 0,
    tex: { top: `bed_${part}_top_${f}`, bottom: 'oak_planks', side: `bed_${part}_side` },
    cat: bedId(f, head) === 480 ? 'deco' : null, hidden: bedId(f, head) !== 480, family: 480, sound: 'wool',
    boxes, coll: [[0, 0, 0, 1, 9 / 16, 1]], kind: 'bed', state: { facing: f, head }, itemIcon: 'bed_item', interact: true,
  });
}

// Blocos existentes que participam da pedra-vermelha
BLOCKS[62].rs = 'source';     // bloco de pedra-vermelha
BLOCKS[38].rs = 'tnt';        // TNT
// TNT: acende com tocha na mão (clique direito) ou com pedra-vermelha
BLOCKS[17].name = 'Minério de pedra-vermelha';
BLOCKS[62].name = 'Bloco de pedra-vermelha';
BLOCKS[76].name = 'Rocha infernal';
BLOCKS[62].cat = 'redstone';
BLOCKS[38].cat = 'redstone';

// ---------- Tabelas rápidas para o mesher / física ----------
export const MAX_ID = 1024;
export const OPAQUE = new Uint8Array(MAX_ID);
export const SOLID = new Uint8Array(MAX_ID);
export const LIGHT_OP = new Uint8Array(MAX_ID);
export const EMIT = new Uint8Array(MAX_ID);
export const RENDER = new Uint8Array(MAX_ID);
export const SELF_CULL = new Uint8Array(MAX_ID);
export const PARTIAL = new Uint8Array(MAX_ID);   // bloqueia a luz só para baixo (meio-blocos, escadas)
for (let i = 0; i < MAX_ID; i++) {
  const b = BLOCKS[i];
  if (!b) continue;
  OPAQUE[i] = b.opaque ? 1 : 0;
  SOLID[i] = b.solid ? 1 : 0;
  LIGHT_OP[i] = b.lightOp;
  EMIT[i] = b.light;
  RENDER[i] = b.render;
  SELF_CULL[i] = b.selfCull ? 1 : 0;
  PARTIAL[i] = b.partial ? 1 : 0;
}

export const isValidId = (id) => id >= 0 && id < MAX_ID && !!BLOCKS[id];

// Abas do inventário criativo
export const CATEGORIES = [
  { id: 'build', name: 'Construção', icon: 'bricks' },
  { id: 'color', name: 'Coloridos', icon: 'red_wool' },
  { id: 'nature', name: 'Natureza', icon: 'grass' },
  { id: 'deco', name: 'Decoração e luz', icon: 'torch' },
  { id: 'redstone', name: 'Pedra-vermelha', icon: 'redstone_dust' },
  { id: 'mobs', name: 'Criaturas', icon: 'pig_spawn_egg' },
];

export function itemsInCategory(cat) {
  return BLOCKS.filter((b) => b && !b.hidden && b.cat === cat);
}
export function allItems() {
  return BLOCKS.filter((b) => b && !b.hidden && b.cat);
}

/**
 * Decide qual variante colocar, conforme a face clicada e a direção do jogador.
 * face: 0..5 (normal da face atingida), yaw: ângulo da câmera
 */
export function variantFor(id, face, yaw) {
  const b = BLOCKS[id];
  if (!b || !b.variants) return id;
  if (b.placeVariants === 'log') {
    if (face === 0 || face === 1) return b.variants.x;
    if (face === 4 || face === 5) return b.variants.z;
    return b.variants.y;
  }
  if (b.placeVariants === 'facing') {
    // a frente do bloco aponta para o jogador
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw); // direção que o jogador olha
    if (Math.abs(fx) > Math.abs(fz)) return fx > 0 ? b.variants.nx : b.variants.px;
    return fz > 0 ? b.variants.nz : b.variants.pz;
  }
  return id;
}
