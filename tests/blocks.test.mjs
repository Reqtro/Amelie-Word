import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCKS, TEX, CATEGORIES, itemsInCategory, allItems, variantFor, BY_KEY, R, MAX_ID, ATLAS_COLS } from '../public/js/blocks.js';
import '../public/js/items.js';
import { hasGenerator, tilePixels } from '../public/js/textures.js';

test('IDs dos blocos são únicos e consistentes', () => {
  const keys = new Set();
  BLOCKS.forEach((b, i) => {
    if (!b) return;
    assert.equal(b.id, i, `id do bloco ${b.key}`);
    assert.ok(!keys.has(b.key), `chave repetida ${b.key}`);
    keys.add(b.key);
    assert.ok(b.name && b.name.length > 1, `nome de ${b.key}`);
    assert.equal(b.faces.length, 6);
    assert.ok(i < MAX_ID);
  });
});

test('todas as texturas (blocos e itens) têm gerador e cabem no atlas', () => {
  assert.ok(TEX.length <= ATLAS_COLS * ATLAS_COLS, `atlas cheio: ${TEX.length}`);
  for (const name of TEX) {
    assert.ok(hasGenerator(name), `sem gerador: ${name}`);
    const px = tilePixels(name);
    assert.equal(px.length, 16 * 16 * 4);
  }
});

test('inventário criativo tem mais de 140 itens e todas as abas preenchidas', () => {
  assert.ok(allItems().length >= 140, `itens: ${allItems().length}`);
  for (const c of CATEGORIES) assert.ok(itemsInCategory(c.id).length >= 4, c.id);
  for (const b of allItems()) assert.ok(b.render !== R.NONE);
});

test('variantes: tronco deitado e blocos com frente', () => {
  const log = BY_KEY.oak_log.id;
  assert.equal(variantFor(log, 2, 0), log);                    // topo -> em pé
  assert.equal(BLOCKS[variantFor(log, 0, 0)].key, 'oak_log_x'); // lateral X
  assert.equal(BLOCKS[variantFor(log, 4, 0)].key, 'oak_log_z'); // lateral Z
  const furnace = BY_KEY.furnace.id;
  // olhando para -Z (yaw 0) a frente aponta para +Z (para o jogador)
  assert.equal(BLOCKS[variantFor(furnace, 2, 0)].key, 'furnace_pz');
  assert.equal(variantFor(furnace, 2, Math.PI), furnace);
  for (const b of BLOCKS) if (b && b.hidden && b.id) assert.ok(BLOCKS[b.family] && !BLOCKS[b.family].hidden);
});
