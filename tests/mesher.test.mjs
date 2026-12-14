import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChunkMesh, computeTints } from '../public/js/mesher.js';
import { WorldGen } from '../public/js/worldgen.js';
import { BY_KEY } from '../public/js/blocks.js';

const SIZE = 16 * 16 * 128;
const tints = { grass: new Uint8Array(768).fill(200), foliage: new Uint8Array(768).fill(150) };
const i = (x, y, z) => x + (z << 4) + (y << 8);

function emptyWorld(edit) {
  const chunks = new Map();
  return (cx, cz) => {
    const k = cx + ',' + cz;
    if (!chunks.has(k)) { const a = new Uint8Array(SIZE); if (cx === 0 && cz === 0) edit(a); chunks.set(k, a); }
    return chunks.get(k);
  };
}

test('um bloco sozinho gera 6 faces (24 vértices)', () => {
  const get = emptyWorld((a) => { a[i(5, 10, 5)] = BY_KEY.stone.id; });
  const m = buildChunkMesh(get, 0, 0, tints);
  assert.equal(m.opaque.pos.length / 3, 24);
  assert.equal(m.opaque.index.length, 36);
  assert.equal(m.cutout.index.length, 0);
});

test('faces entre blocos vizinhos são ocultadas', () => {
  const get = emptyWorld((a) => { a[i(5, 10, 5)] = 3; a[i(6, 10, 5)] = 3; });
  const m = buildChunkMesh(get, 0, 0, tints);
  assert.equal(m.opaque.pos.length / 3, 40); // 10 faces visíveis
});

test('índices válidos e posições dentro do chunk em terreno real', () => {
  const g = new WorldGen(2024);
  const cache = new Map();
  const get = (cx, cz) => { const k = cx + ',' + cz; if (!cache.has(k)) cache.set(k, g.generateChunk(cx, cz).blocks); return cache.get(k); };
  const m = buildChunkMesh(get, 0, 0, computeTints(g, 0, 0), { fancyLeaves: true });
  for (const grp of [m.opaque, m.cutout, m.trans]) {
    const n = grp.pos.length / 3;
    assert.equal(n % 4, 0);
    for (const v of grp.index) assert.ok(v < n);
    for (let k = 0; k < grp.pos.length; k += 3) {
      assert.ok(grp.pos[k] <= 256 && grp.pos[k + 2] <= 256 && grp.pos[k + 1] <= 128 * 16);
    }
  }
  assert.ok(m.opaque.index.length > 1000);
});

test('tocha ilumina o chão ao redor (luz de bloco)', () => {
  // caverna fechada: teto de pedra, chão de pedra, tocha no meio
  const get = emptyWorld((a) => {
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) { a[i(x, 9, z)] = 3; a[i(x, 20, z)] = 3; }
    a[i(8, 10, 8)] = BY_KEY.torch.id;
  });
  const m = buildChunkMesh(get, 0, 0, tints);
  // procurar vértice do topo do chão perto da tocha (y = 10*16)
  let maxBlk = 0, farBlk = 99;
  const { pos, light } = m.opaque;
  for (let v = 0; v < pos.length / 3; v++) {
    if (pos[v * 3 + 1] !== 160) continue;
    const dx = pos[v * 3] / 16 - 8.5, dz = pos[v * 3 + 2] / 16 - 8.5;
    const d = Math.hypot(dx, dz);
    if (d < 2) maxBlk = Math.max(maxBlk, light[v * 4 + 1]);
    if (d > 7) farBlk = Math.min(farBlk, light[v * 4 + 1]);
  }
  assert.ok(maxBlk >= 12 * 16, `luz perto da tocha: ${maxBlk}`);
  assert.ok(farBlk < maxBlk, 'a luz deve diminuir com a distância');
});
