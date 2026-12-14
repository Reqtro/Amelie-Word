// =============================================================
//  Itens da sobrevivência: materiais, ferramentas, armaduras,
//  comidas; dureza dos blocos, o que cada bloco dá ao quebrar,
//  receitas de criação, fundição na fornalha e combustíveis.
//  IDs < 1024 são blocos; IDs >= 1024 são itens.
// =============================================================
import { BLOCKS, BY_KEY, registerTex, COLORS } from './blocks.js';

export const ITEM_BASE = 1024;
export const ITEMS = [];          // ITEMS[id] para id >= 1024
export const IK = {};             // chave -> id (itens e blocos)
for (const b of BLOCKS) if (b) IK[b.key] = b.id;

function item(id, key, name, o = {}) {
  const it = {
    id, key, name, tile: registerTex(o.tex || key),
    stack: o.stack ?? 64, food: o.food ?? 0, sat: o.sat ?? 0,
    fuel: o.fuel ?? 0, tool: o.tool ?? null, armor: o.armor ?? null,
    dur: o.dur ?? 0, dmg: o.dmg ?? 1, returns: o.returns ?? 0,
    use: o.use ?? null,
  };
  ITEMS[id] = it;
  IK[key] = id;
  return it;
}

// ---------- Materiais ----------
item(1024, 'stick', 'Graveto', { fuel: 5 });
item(1025, 'coal', 'Carvão', { fuel: 80 });
item(1026, 'charcoal', 'Carvão vegetal', { fuel: 80 });
item(1027, 'iron_ingot', 'Barra de ferro');
item(1028, 'gold_ingot', 'Barra de ouro');
item(1029, 'diamond', 'Diamante');
item(1030, 'emerald', 'Esmeralda');
item(1031, 'lapis', 'Lápis-lazúli');
item(1032, 'glowstone_dust', 'Pó de pedra luminosa');
item(1033, 'clay_ball', 'Bola de argila');
item(1034, 'brick', 'Tijolo');
item(1035, 'flint', 'Sílex');
item(1036, 'string', 'Linha');
item(1037, 'feather', 'Pena');
item(1038, 'gunpowder', 'Pólvora');
item(1039, 'bone', 'Osso');
item(1040, 'leather', 'Couro');
// ---------- Comidas (fome que recupera, saturação) ----------
item(1041, 'rotten_flesh', 'Carne podre', { food: 4, sat: 0.8 });
item(1042, 'apple', 'Maçã', { food: 4, sat: 2.4 });
item(1043, 'porkchop', 'Costeleta de porco crua', { food: 3, sat: 1.8 });
item(1044, 'cooked_porkchop', 'Costeleta de porco assada', { food: 8, sat: 12.8 });
item(1045, 'beef', 'Carne crua', { food: 3, sat: 1.8 });
item(1046, 'steak', 'Bife', { food: 8, sat: 12.8 });
item(1047, 'chicken_raw', 'Frango cru', { food: 2, sat: 1.2 });
item(1048, 'cooked_chicken', 'Frango assado', { food: 6, sat: 7.2 });
item(1049, 'mutton', 'Carneiro cru', { food: 2, sat: 1.2 });
item(1050, 'cooked_mutton', 'Carneiro assado', { food: 6, sat: 9.6 });
item(1051, 'melon_slice', 'Fatia de melancia', { food: 2, sat: 1.2 });
item(1052, 'bowl', 'Tigela', { fuel: 5 });
item(1053, 'mushroom_stew', 'Ensopado de cogumelos', { food: 6, sat: 7.2, stack: 1, returns: 1052 });
// ---------- Utilidades ----------
item(1054, 'bucket', 'Balde', { stack: 16, use: 'bucket' });
item(1055, 'water_bucket', 'Balde de água', { stack: 1, use: 'water' });
item(1056, 'lava_bucket', 'Balde de lava', { stack: 1, use: 'lava', fuel: 1000, returns: 1054 });
item(1057, 'flint_and_steel', 'Isqueiro', { stack: 1, dur: 64, use: 'ignite' });
item(1058, 'bow', 'Arco', { stack: 1, dur: 384, use: 'bow', fuel: 15 });
item(1059, 'arrow', 'Flecha');

// ---------- Ferramentas ----------
export const TIERS = [
  { key: 'wooden', name: 'madeira', tier: 0, speed: 2, dur: 59, dmg: 0, fuel: 10 },
  { key: 'stone', name: 'pedra', tier: 1, speed: 4, dur: 131, dmg: 1 },
  { key: 'iron', name: 'ferro', tier: 2, speed: 6, dur: 250, dmg: 2 },
  { key: 'golden', name: 'ouro', tier: 0, speed: 12, dur: 32, dmg: 0 },
  { key: 'diamond', name: 'diamante', tier: 3, speed: 8, dur: 1561, dmg: 3 },
];
export const TOOL_TYPES = [
  { key: 'pickaxe', name: 'Picareta', base: 2 },
  { key: 'axe', name: 'Machado', base: 3 },
  { key: 'shovel', name: 'Pá', base: 1.5 },
  { key: 'sword', name: 'Espada', base: 4 },
];
TIERS.forEach((t, m) => TOOL_TYPES.forEach((tt, k) => {
  item(1100 + m * 4 + k, `${t.key}_${tt.key}`, `${tt.name} de ${t.name}`, {
    stack: 1, dur: t.dur, dmg: tt.base + t.dmg, fuel: t.fuel || 0,
    tool: { type: tt.key, tier: t.tier, speed: t.speed, mat: t.key },
  });
}));
export const toolId = (mat, type) => 1100 + TIERS.findIndex((t) => t.key === mat) * 4 + TOOL_TYPES.findIndex((t) => t.key === type);

// ---------- Armaduras ----------
export const ARMOR_MATS = [
  { key: 'leather', name: 'couro', pts: [1, 3, 2, 1], mul: 5, color: [150, 92, 52] },
  { key: 'iron', name: 'ferro', pts: [2, 6, 5, 2], mul: 15, color: [210, 210, 210] },
  { key: 'golden', name: 'ouro', pts: [2, 5, 3, 1], mul: 7, color: [245, 208, 60] },
  { key: 'diamond', name: 'diamante', pts: [3, 8, 6, 3], mul: 33, color: [90, 225, 215] },
];
export const ARMOR_PARTS = [
  { key: 'helmet', name: 'Capacete', durMul: 11 },
  { key: 'chestplate', name: 'Peitoral', durMul: 16 },
  { key: 'leggings', name: 'Calças', durMul: 15 },
  { key: 'boots', name: 'Botas', durMul: 13 },
];
ARMOR_MATS.forEach((m, i) => ARMOR_PARTS.forEach((p, k) => {
  item(1200 + i * 4 + k, `${m.key}_${p.key}`, `${p.name} de ${m.name}`, {
    stack: 1, dur: m.mul * p.durMul, armor: { slot: k, pts: m.pts[k], mat: m.key, color: m.color },
  });
}));

// ---------- Consultas ----------
export const isItem = (id) => id >= ITEM_BASE;
export function info(id) {
  if (!id) return null;
  if (id >= ITEM_BASE) return ITEMS[id] || null;
  const b = BLOCKS[id];
  if (!b) return null;
  return { id, key: b.key, name: b.name, stack: 64, food: id === 68 ? 0 : 0, fuel: blockFuel(id), block: true };
}
export const nameOf = (id) => (info(id) ? info(id).name : '');
export const maxStack = (id) => (info(id) ? info(id).stack : 64);
export const maxDur = (id) => (id >= ITEM_BASE && ITEMS[id] ? ITEMS[id].dur : 0);

// ---------- Dureza e ferramenta certa ----------
const H = {}; // chave -> [dureza, ferramenta, nível mínimo (-1 = mão serve)]
const set = (keys, v) => keys.forEach((k) => { H[k] = v; });
set(['dirt', 'sand', 'clay', 'snow'], [0.5, 'shovel', -1]);
set(['grass', 'gravel', 'snowy_grass'], [0.6, 'shovel', -1]);
set(['stone', 'smooth_stone', 'stone_bricks', 'mossy_stone_bricks', 'chiseled_stone_bricks', 'granite', 'diorite', 'andesite', 'prismarine', 'purpur_block', 'mud_bricks'], [1.5, 'pickaxe', 0]);
set(['cobblestone', 'mossy_cobblestone', 'bricks'], [2, 'pickaxe', 0]);
set(['sandstone', 'quartz_block'], [0.8, 'pickaxe', 0]);
set(['coal_ore'], [3, 'pickaxe', 0]);
set(['iron_ore', 'lapis_ore'], [3, 'pickaxe', 1]);
set(['gold_ore', 'diamond_ore', 'redstone_ore', 'emerald_ore'], [3, 'pickaxe', 2]);
set(['obsidian'], [50, 'pickaxe', 3]);
set(['iron_block', 'lapis_block'], [5, 'pickaxe', 1]);
set(['gold_block', 'diamond_block', 'emerald_block'], [5, 'pickaxe', 2]);
set(['coal_block', 'redstone_block'], [5, 'pickaxe', 0]);
set(['furnace', 'furnace_lit'], [3.5, 'pickaxe', 0]);
set(['end_stone'], [3, 'pickaxe', 0]);
set(['netherrack'], [0.4, 'pickaxe', 0]);
set(['terracotta'], [1.25, 'pickaxe', 0]);
set(['ice'], [0.5, 'pickaxe', -1]);
set(['oak_planks', 'birch_planks', 'spruce_planks', 'dark_oak_planks', 'oak_log', 'birch_log', 'spruce_log'], [2, 'axe', -1]);
set(['crafting_table', 'chest'], [2.5, 'axe', -1]);
set(['bookshelf'], [1.5, 'axe', -1]);
set(['carved_pumpkin', 'jack_o_lantern', 'melon'], [1, 'axe', -1]);
set(['oak_leaves', 'birch_leaves', 'spruce_leaves'], [0.2, null, -1]);
set(['glass', 'glowstone', 'sea_lantern', 'redstone_lamp', 'redstone_lamp_on'], [0.3, null, -1]);
set(['cactus'], [0.4, null, -1]);
set(['sponge', 'hay_block'], [0.6, null, -1]);
set(['tnt', 'torch', 'redstone_torch', 'redstone_dust'], [0, null, -1]);
set(['bedrock', 'water', 'lava'], [-1, null, -1]);

function hardnessEntry(id) {
  const b = BLOCKS[id];
  if (!b) return [1, null, -1];
  const fam = BLOCKS[b.family] || b;
  let e = H[b.key] || H[fam.key];
  if (e) return e;
  if (b.render === 3) return [0, null, -1];                 // plantas
  if (/_wool$/.test(b.key)) return [0.8, null, -1];
  if (/_concrete$/.test(b.key)) return [1.8, 'pickaxe', 0];
  if (/_terracotta$/.test(b.key)) return [1.25, 'pickaxe', 0];
  if (/_stained_glass$/.test(b.key)) return [0.3, null, -1];
  if (b.kind === 'door') return b.state.iron ? [5, 'pickaxe', 0] : [3, 'axe', -1];
  if (b.kind === 'ladder') return [0.4, 'axe', -1];
  if (b.kind === 'bed') return [0.2, null, -1];
  if (b.kind === 'lever' || b.kind === 'button' || b.kind === 'plate') return [0.5, 'pickaxe', -1];
  if (b.kind === 'slab' || b.kind === 'stairs') {
    const base = b.kind === 'slab' ? BLOCKS[b.full] : null;
    if (base) return hardnessEntry(base.id);
    const k = b.key.replace(/_stairs_\d_\d$/, '');
    if (IK[k] !== undefined && IK[k] !== id) return hardnessEntry(IK[k]);
  }
  return [1, null, -1];
}
export const hardness = (id) => hardnessEntry(id)[0];

// Tempo (segundos) para quebrar o bloco com o item na mão
export function breakTime(blockId, heldId) {
  const [h, tool, need] = hardnessEntry(blockId);
  if (h < 0) return Infinity;
  if (h === 0) return 0;
  const t = heldId >= ITEM_BASE && ITEMS[heldId] ? ITEMS[heldId].tool : null;
  let speed = 1;
  if (t && tool && t.type === tool) speed = t.speed;
  if (t && t.type === 'sword' && BLOCKS[blockId] && /leaves|cactus|melon|pumpkin/.test(BLOCKS[blockId].key)) speed = 1.5;
  const harvest = need < 0 || (t && t.type === tool && t.tier >= need);
  const dmg = speed / h / (harvest ? 30 : 100);
  if (dmg >= 1) return 0;
  return Math.ceil(1 / dmg) / 20;
}
export function canHarvest(blockId, heldId) {
  const [, tool, need] = hardnessEntry(blockId);
  if (need < 0) return true;
  const t = heldId >= ITEM_BASE && ITEMS[heldId] ? ITEMS[heldId].tool : null;
  return !!(t && t.type === tool && t.tier >= need);
}

// O que o bloco deixa cair (lista de [id, quantidade])
export function dropsFor(blockId, heldId, rnd = Math.random) {
  const b = BLOCKS[blockId];
  if (!b || !canHarvest(blockId, heldId)) return [];
  const fam = b.family;
  const k = (BLOCKS[fam] || b).key;
  switch (k) {
    case 'grass': case 'snowy_grass': return [[IK.dirt, 1]];
    case 'stone': return [[IK.cobblestone, 1]];
    case 'coal_ore': return [[IK.coal, 1]];
    case 'diamond_ore': return [[IK.diamond, 1]];
    case 'emerald_ore': return [[IK.emerald, 1]];
    case 'lapis_ore': return [[IK.lapis, 4 + Math.floor(rnd() * 5)]];
    case 'redstone_ore': return [[IK.redstone_dust, 4 + Math.floor(rnd() * 2)]];
    case 'gravel': return rnd() < 0.1 ? [[IK.flint, 1]] : [[IK.gravel, 1]];
    case 'clay': return [[IK.clay_ball, 4]];
    case 'glowstone': return [[IK.glowstone_dust, 2 + Math.floor(rnd() * 3)]];
    case 'melon': return [[IK.melon_slice, 3 + Math.floor(rnd() * 5)]];
    case 'bookshelf': return [[IK.oak_planks, 3]];
    case 'oak_leaves': case 'birch_leaves': case 'spruce_leaves': {
      const out = [];
      const sap = { oak_leaves: 'oak_sapling', birch_leaves: 'birch_sapling', spruce_leaves: 'spruce_sapling' }[k];
      if (rnd() < 0.05) out.push([IK[sap], 1]);
      if (rnd() < 0.02) out.push([IK.stick, 1 + Math.floor(rnd() * 2)]);
      if (k === 'oak_leaves' && rnd() < 0.02) out.push([IK.apple, 1]);
      return out;
    }
    case 'glass': case 'ice': case 'tall_grass': case 'fern': case 'dead_bush':
      if (k === 'dead_bush' && rnd() < 0.5) return [[IK.stick, 1]];
      return [];
    case 'bedrock': case 'water': case 'lava': case 'redstone_lamp_on': return k === 'redstone_lamp_on' ? [[IK.redstone_lamp, 1]] : [];
  }
  if (/_stained_glass$/.test(b.key)) return [];
  if (b.kind === 'slab') return [[b.state.base, 1]];
  if (b.kind === 'door') return b.state.upper ? [] : [[b.family, 1]];
  if (b.kind === 'bed') return b.state.head ? [] : [[480, 1]];
  if (b.kind === 'dust') return [[IK.redstone_dust, 1]];
  if (b.kind === 'lever') return [[IK.lever, 1]];
  if (b.kind === 'button') return [[IK.stone_button, 1]];
  if (b.kind === 'plate') return [[IK.stone_pressure_plate, 1]];
  if (b.kind === 'furnace') return [[IK.furnace, 1]];
  if (b.kind === 'chest') return [[IK.chest, 1]];
  return [[fam, 1]];
}

// ---------- Combustíveis (segundos de queima) ----------
export function blockFuel(id) {
  const b = BLOCKS[id];
  if (!b) return 0;
  const k = (BLOCKS[b.family] || b).key;
  if (/_planks$|_log$/.test(k) || ['crafting_table', 'bookshelf', 'chest', 'ladder_0'].includes(k)) return 15;
  if (/planks_stairs/.test(b.key)) return 15;
  if (b.kind === 'slab' && /planks/.test(b.key)) return 7.5;
  if (/sapling/.test(k)) return 5;
  if (k === 'coal_block') return 800;
  if (/_wool$/.test(k)) return 5;
  return 0;
}
export function fuelOf(id) {
  if (!id) return 0;
  if (id >= ITEM_BASE) return ITEMS[id] ? ITEMS[id].fuel : 0;
  return blockFuel(id);
}

// ---------- Fundição (entrada -> saída) ----------
export const SMELT = {};
const smelt = (a, b) => { SMELT[IK[a]] = IK[b]; };
smelt('sand', 'glass'); smelt('cobblestone', 'stone'); smelt('stone', 'smooth_stone');
smelt('iron_ore', 'iron_ingot'); smelt('gold_ore', 'gold_ingot'); smelt('diamond_ore', 'diamond');
smelt('emerald_ore', 'emerald'); smelt('coal_ore', 'coal'); smelt('lapis_ore', 'lapis');
smelt('redstone_ore', 'redstone_dust'); smelt('clay_ball', 'brick'); smelt('clay', 'terracotta');
smelt('oak_log', 'charcoal'); smelt('birch_log', 'charcoal'); smelt('spruce_log', 'charcoal');
smelt('porkchop', 'cooked_porkchop'); smelt('beef', 'steak'); smelt('chicken_raw', 'cooked_chicken');
smelt('mutton', 'cooked_mutton'); smelt('stone_bricks', 'chiseled_stone_bricks'); smelt('netherrack', 'bricks');
export const SMELT_TIME = 10; // segundos por item

// ---------- Receitas ----------
// Grupos: qualquer um dos itens serve
export const TAGS = {
  planks: [IK.oak_planks, IK.birch_planks, IK.spruce_planks, IK.dark_oak_planks],
  coal: [IK.coal, IK.charcoal],
  wool: COLORS.map(([k]) => IK[`${k}_wool`]),
  stone_mat: [IK.cobblestone],
};
export const RECIPES = [];
// pattern: linhas; key: letra -> id ou 'tag:nome'
function shaped(out, n, pattern, key) { RECIPES.push({ out: IK[out] ?? out, n, pattern, key: resolveKey(key) }); }
function shapeless(out, n, ingredients) { RECIPES.push({ out: IK[out] ?? out, n, shapeless: ingredients.map((x) => resolveIng(x)) }); }
function resolveIng(x) { return typeof x === 'string' && x.startsWith('tag:') ? x : (IK[x] ?? x); }
function resolveKey(key) { const o = {}; for (const [c, v] of Object.entries(key)) o[c] = resolveIng(v); return o; }

shapeless('oak_planks', 4, ['oak_log']);
shapeless('birch_planks', 4, ['birch_log']);
shapeless('spruce_planks', 4, ['spruce_log']);
shaped('stick', 4, ['P', 'P'], { P: 'tag:planks' });
shaped('crafting_table', 1, ['PP', 'PP'], { P: 'tag:planks' });
shaped('torch', 4, ['C', 'S'], { C: 'tag:coal', S: 'stick' });
shaped('furnace', 1, ['CCC', 'C C', 'CCC'], { C: 'cobblestone' });
shaped('chest', 1, ['PPP', 'P P', 'PPP'], { P: 'tag:planks' });
const MATS = { wooden: 'tag:planks', stone: 'cobblestone', iron: 'iron_ingot', golden: 'gold_ingot', diamond: 'diamond' };
for (const [m, ing] of Object.entries(MATS)) {
  shaped(toolId(m, 'pickaxe'), 1, ['MMM', ' S ', ' S '], { M: ing, S: 'stick' });
  shaped(toolId(m, 'axe'), 1, ['MM', 'MS', ' S'], { M: ing, S: 'stick' });
  shaped(toolId(m, 'shovel'), 1, ['M', 'S', 'S'], { M: ing, S: 'stick' });
  shaped(toolId(m, 'sword'), 1, ['M', 'M', 'S'], { M: ing, S: 'stick' });
}
const AMATS = { leather: 'leather', iron: 'iron_ingot', golden: 'gold_ingot', diamond: 'diamond' };
Object.entries(AMATS).forEach(([m, ing], i) => {
  shaped(1200 + i * 4, 1, ['MMM', 'M M'], { M: ing });
  shaped(1201 + i * 4, 1, ['M M', 'MMM', 'MMM'], { M: ing });
  shaped(1202 + i * 4, 1, ['MMM', 'M M', 'M M'], { M: ing });
  shaped(1203 + i * 4, 1, ['M M', 'M M'], { M: ing });
});
shaped('oak_door_0_0_0', 3, ['PP', 'PP', 'PP'], { P: 'oak_planks' });
shaped('birch_door_0_0_0', 3, ['PP', 'PP', 'PP'], { P: 'birch_planks' });
shaped('spruce_door_0_0_0', 3, ['PP', 'PP', 'PP'], { P: 'spruce_planks' });
shaped('iron_door_0_0_0', 3, ['II', 'II', 'II'], { I: 'iron_ingot' });
shaped('ladder_0', 3, ['S S', 'SSS', 'S S'], { S: 'stick' });
for (const k of ['smooth_stone', 'cobblestone', 'oak_planks', 'spruce_planks', 'birch_planks', 'bricks', 'stone_bricks', 'sandstone', 'quartz_block', 'dark_oak_planks']) {
  shaped(`${k}_slab`, 6, ['MMM'], { M: k });
}
for (const k of ['oak_planks', 'spruce_planks', 'birch_planks', 'cobblestone', 'stone_bricks', 'bricks', 'sandstone', 'quartz_block']) {
  shaped(`${k}_stairs_0_0`, 4, ['M  ', 'MM ', 'MMM'], { M: k });
}
shaped('sandstone', 1, ['SS', 'SS'], { S: 'sand' });
shaped('stone_bricks', 4, ['SS', 'SS'], { S: 'stone' });
shaped('bricks', 1, ['BB', 'BB'], { B: 'brick' });
shaped('clay', 1, ['CC', 'CC'], { C: 'clay_ball' });
shaped('glowstone', 1, ['GG', 'GG'], { G: 'glowstone_dust' });
shaped('white_wool', 1, ['SS', 'SS'], { S: 'string' });
shaped('bed_0_0', 1, ['WWW', 'PPP'], { W: 'tag:wool', P: 'tag:planks' });
shaped('tnt', 1, ['GSG', 'SGS', 'GSG'], { G: 'gunpowder', S: 'sand' });
shaped('bow', 1, [' TS', 'T S', ' TS'], { T: 'stick', S: 'string' });
shaped('arrow', 4, ['F', 'S', 'E'], { F: 'flint', S: 'stick', E: 'feather' });
shaped('bucket', 1, ['I I', ' I '], { I: 'iron_ingot' });
shapeless('flint_and_steel', 1, ['iron_ingot', 'flint']);
shaped('bowl', 4, ['P P', ' P '], { P: 'tag:planks' });
shapeless('mushroom_stew', 1, ['bowl', 'red_mushroom', 'brown_mushroom']);
shaped('melon', 1, ['MMM', 'MMM', 'MMM'], { M: 'melon_slice' });
shaped('mossy_cobblestone', 1, ['CF'], { C: 'cobblestone', F: 'fern' });
for (const [blk, ing] of [['iron_block', 'iron_ingot'], ['gold_block', 'gold_ingot'], ['diamond_block', 'diamond'], ['emerald_block', 'emerald'], ['lapis_block', 'lapis'], ['coal_block', 'coal'], ['redstone_block', 'redstone_dust']]) {
  shaped(blk, 1, ['MMM', 'MMM', 'MMM'], { M: ing });
  shapeless(ing, 9, [blk]);
}
shaped('lever', 1, ['S', 'C'], { S: 'stick', C: 'cobblestone' });
shapeless('stone_button', 1, ['stone']);
shaped('stone_pressure_plate', 1, ['SS'], { S: 'stone' });
shaped('redstone_torch', 1, ['R', 'S'], { R: 'redstone_dust', S: 'stick' });
shaped('redstone_lamp', 1, [' R ', 'RGR', ' R '], { R: 'redstone_dust', G: 'glowstone' });
shapeless('jack_o_lantern', 1, ['carved_pumpkin', 'torch']);
shaped('bookshelf', 1, ['PPP', 'LLL', 'PPP'], { P: 'tag:planks', L: 'leather' });
shaped('hay_block', 1, ['SSS', 'SSS', 'SSS'], { S: 'string' });

const ingMatch = (ing, id) => (typeof ing === 'string' && ing.startsWith('tag:') ? TAGS[ing.slice(4)].includes(id) : ing === id);

// Normaliza a grade: devolve [linhas, colunas] da área usada
function trim(grid, size) {
  let r0 = size, r1 = -1, c0 = size, c1 = -1;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (grid[r * size + c]) { r0 = Math.min(r0, r); r1 = Math.max(r1, r); c0 = Math.min(c0, c); c1 = Math.max(c1, c); }
  if (r1 < 0) return null;
  const rows = [];
  for (let r = r0; r <= r1; r++) { const row = []; for (let c = c0; c <= c1; c++) row.push(grid[r * size + c]); rows.push(row); }
  return rows;
}

// grid: array de IDs (0 = vazio), size = 2 ou 3. Retorna { recipe, out, n } ou null
export function matchRecipe(grid, size) {
  const rows = trim(grid, size);
  if (!rows) return null;
  const ids = grid.filter(Boolean);
  for (const rc of RECIPES) {
    if (rc.shapeless) {
      if (rc.shapeless.length !== ids.length) continue;
      const left = ids.slice();
      let ok = true;
      for (const ing of rc.shapeless) {
        const i = left.findIndex((id) => ingMatch(ing, id));
        if (i < 0) { ok = false; break; }
        left.splice(i, 1);
      }
      if (ok) return { recipe: rc, out: rc.out, n: rc.n };
      continue;
    }
    const pat = rc.pattern;
    if (pat.length !== rows.length) continue;
    const w = Math.max(...pat.map((l) => l.length));
    if (w !== rows[0].length) continue;
    for (const mirror of [false, true]) {
      let ok = true;
      for (let r = 0; r < rows.length && ok; r++) for (let c = 0; c < w && ok; c++) {
        const ch = (pat[r][mirror ? w - 1 - c : c] || ' ');
        const id = rows[r][c];
        if (ch === ' ') { if (id) ok = false; } else if (!id || !ingMatch(rc.key[ch], id)) ok = false;
      }
      if (ok) return { recipe: rc, out: rc.out, n: rc.n };
    }
  }
  return null;
}

// Lista de ingredientes (com quantidade) de uma receita
export function ingredientsOf(rc) {
  const need = new Map();
  const add = (ing) => need.set(ing, (need.get(ing) || 0) + 1);
  if (rc.shapeless) rc.shapeless.forEach(add);
  else for (const line of rc.pattern) for (const ch of line) if (ch !== ' ') add(rc.key[ch]);
  return [...need.entries()];
}
export const needsTable = (rc) => !rc.shapeless ? (rc.pattern.length > 2 || Math.max(...rc.pattern.map((l) => l.length)) > 2) : rc.shapeless.length > 4;
export { ingMatch };
