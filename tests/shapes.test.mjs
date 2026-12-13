import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCKS, R, rotY, stairsId, doorId, dustId, BY_KEY } from '../public/js/blocks.js';
import { buildChunkMesh } from '../public/js/mesher.js';

test('caixas dos blocos com formato são válidas', () => {
  for (const b of BLOCKS) {
    if (!b || !b.boxes) continue;
    for (const { b: B } of b.boxes) {
      assert.equal(B.length, 6, b.key);
      for (const v of B) assert.ok(v >= 0 && v <= 16, `${b.key}: ${B}`);
      assert.ok(B[0] < B[3] && B[1] < B[4] && B[2] < B[5], `${b.key}: caixa vazia ${B}`);
    }
    if (b.solid) assert.ok(b.coll && b.coll.length, `${b.key} sólido sem colisão`);
  }
});

test('girar 4 vezes volta à caixa original', () => {
  const box = [0, 8, 0, 16, 16, 8];
  assert.deepEqual(rotY(box, 4), box);
  assert.deepEqual(rotY(box, 1), [8, 8, 0, 16, 16, 16]); // degrau vai para o leste
});

test('IDs de estados batem com os nomes', () => {
  const s = BY_KEY.oak_planks_stairs_0_0.id;
  assert.equal(BLOCKS[stairsId(s, 3, 1)].key, 'oak_planks_stairs_3_1');
  const d = BY_KEY.oak_door_0_0_0.id;
  assert.equal(BLOCKS[doorId(d, 2, 1, 1)].key, 'oak_door_2_1_1');
  assert.equal(BLOCKS[dustId(15)].state.power, 15);
  for (const b of BLOCKS) if (b && b.kind === 'slab') assert.ok(BLOCKS[b.full] && BLOCKS[b.full].render === R.CUBE, b.key);
});

const SIZE = 16 * 16 * 128;
const tints = { grass: new Uint8Array(768).fill(200), foliage: new Uint8Array(768).fill(150) };
const i = (x, y, z) => x + (z << 4) + (y << 8);
const world = (edit) => { const m = new Map(); return (cx, cz) => { const k = cx + ',' + cz; if (!m.has(k)) { const a = new Uint16Array(SIZE); if (!cx && !cz) edit(a); m.set(k, a); } return m.get(k); }; };

test('meio-bloco e pó geram malha; meio-bloco faz sombra embaixo', () => {
  const slab = BY_KEY.stone_bricks_slab.id;
  const get = world((a) => {
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) { a[i(x, 10, z)] = 3; a[i(x, 20, z)] = slab; }
    a[i(3, 11, 3)] = dustId(0);
  });
  const m = buildChunkMesh(get, 0, 0, tints);
  assert.ok(m.opaque.pos.length > 0);
  assert.ok(m.cutout.pos.length >= 4 * 3, 'pó sem malha');
  // topo do chão (y=11) embaixo do teto de meio-blocos deve ficar mais escuro que 15
  let maxSky = 0;
  for (let v = 0; v < m.opaque.pos.length / 3; v++) {
    const px = m.opaque.pos[v * 3] / 16, pz = m.opaque.pos[v * 3 + 2] / 16;
    if (m.opaque.pos[v * 3 + 1] === 11 * 16 && px >= 6 && px <= 10 && pz >= 6 && pz <= 10) maxSky = Math.max(maxSky, m.opaque.light[v * 4]);
  }
  assert.ok(maxSky > 0 && maxSky <= 10 * 16, `luz no centro embaixo do teto: ${maxSky / 16}`);
});
