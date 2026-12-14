import test from 'node:test';
import assert from 'node:assert/strict';
import { BY_KEY } from '../public/js/blocks.js';
import { IK, ITEMS, matchRecipe, RECIPES, SMELT, fuelOf, breakTime, canHarvest, dropsFor, toolId, maxStack, ingredientsOf } from '../public/js/items.js';
import { Inventory } from '../public/js/inventory.js';

const grid = (rows, size) => {
  const g = new Array(size * size).fill(0);
  rows.forEach((r, y) => r.forEach((id, x) => { g[y * size + x] = id; }));
  return g;
};

test('areia na fornalha vira vidro e carvão é combustível', () => {
  assert.equal(SMELT[IK.sand], IK.glass);
  assert.equal(SMELT[IK.iron_ore], IK.iron_ingot);
  assert.ok(fuelOf(IK.coal) > 0);
  assert.ok(fuelOf(IK.oak_planks) > 0);
  assert.equal(fuelOf(IK.sand), 0);
});

test('receitas básicas: tábuas, graveto, bancada, picareta, tocha, fornalha, baú, cama', () => {
  const P = IK.oak_planks;
  assert.equal(matchRecipe(grid([[IK.oak_log]], 2), 2).out, P);
  assert.equal(matchRecipe(grid([[P], [P]], 2), 2).out, IK.stick);
  assert.equal(matchRecipe(grid([[P, P], [P, P]], 2), 2).out, IK.crafting_table);
  const S = IK.stick, C = IK.cobblestone;
  assert.equal(matchRecipe(grid([[C, C, C], [0, S, 0], [0, S, 0]], 3), 3).out, toolId('stone', 'pickaxe'));
  assert.equal(matchRecipe(grid([[IK.coal], [S]], 2), 2).out, IK.torch);
  assert.equal(matchRecipe(grid([[C, C, C], [C, 0, C], [C, C, C]], 3), 3).out, IK.furnace);
  assert.equal(matchRecipe(grid([[P, P, P], [P, 0, P], [P, P, P]], 3), 3).out, IK.chest);
  const W = IK.white_wool;
  const bed = matchRecipe(grid([[W, W, W], [P, P, P]], 3), 3);
  assert.ok(bed && bed.out === 480, 'cama');
  assert.equal(matchRecipe(grid([[P, 0], [0, P]], 2), 2), null);
});

test('todas as receitas apontam para itens/blocos existentes', () => {
  for (const rc of RECIPES) {
    assert.ok(rc.out > 0 && (rc.out >= 1024 ? ITEMS[rc.out] : true), `saída ${rc.out}`);
    for (const [ing] of ingredientsOf(rc)) assert.ok(ing !== undefined && ing !== null, `ingrediente de ${rc.out}`);
  }
});

test('mineração: pedra exige picareta e ferramenta certa é mais rápida', () => {
  const stone = BY_KEY.stone.id;
  assert.ok(!canHarvest(stone, 0));
  assert.ok(canHarvest(stone, toolId('wooden', 'pickaxe')));
  assert.ok(breakTime(stone, toolId('wooden', 'pickaxe')) < breakTime(stone, 0));
  assert.deepEqual(dropsFor(stone, toolId('wooden', 'pickaxe'), () => 0.5), [[IK.cobblestone, 1]]);
  assert.deepEqual(dropsFor(stone, 0, () => 0.5), []);
  assert.ok(!canHarvest(BY_KEY.iron_ore.id, toolId('wooden', 'pickaxe')));
  assert.ok(canHarvest(BY_KEY.iron_ore.id, toolId('stone', 'pickaxe')));
  assert.ok(dropsFor(BY_KEY.oak_log.id, 0).length === 1);
});

test('inventário: empilha até 64, ferramentas não empilham, sobra é devolvida', () => {
  const inv = new Inventory();
  assert.equal(inv.add(IK.cobblestone, 100), 0);
  assert.equal(inv.slots[0].n, 64);
  assert.equal(inv.slots[1].n, 36);
  inv.add(toolId('iron', 'pickaxe'), 1);
  inv.add(toolId('iron', 'pickaxe'), 1);
  assert.equal(inv.count(toolId('iron', 'pickaxe')), 2);
  assert.equal(maxStack(IK.water_bucket), 1);
  const full = new Inventory();
  for (let i = 0; i < 36; i++) full.slots[i] = { id: IK.dirt, n: 64, d: 0 };
  assert.equal(full.add(IK.stone, 5), 5);
  const data = JSON.parse(JSON.stringify(inv.serialize()));
  const inv2 = new Inventory(); inv2.load(data);
  assert.equal(inv2.count(IK.cobblestone), 100);
});
