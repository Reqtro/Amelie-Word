import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldGen } from '../public/js/worldgen.js';
import { Simplex } from '../public/js/noise.js';
import { BLOCKS, HEIGHT, SOLID, SEA } from '../public/js/blocks.js';

const at = (b, x, y, z) => b[x + (z << 4) + (y << 8)];

test('ruído é determinístico e limitado', () => {
  const a = new Simplex(7), b = new Simplex(7), c = new Simplex(8);
  let diff = 0;
  for (let i = 0; i < 500; i++) {
    const x = i * 0.37, y = i * 0.11;
    const v = a.noise2(x, y);
    assert.equal(v, b.noise2(x, y));
    assert.ok(v >= -1.0001 && v <= 1.0001);
    const w = a.noise3(x, y, i * 0.2);
    assert.ok(w >= -1.0001 && w <= 1.0001);
    if (v !== c.noise2(x, y)) diff++;
  }
  assert.ok(diff > 400, 'sementes diferentes devem gerar ruídos diferentes');
});

test('chunk normal: tamanho, rocha-matriz, IDs válidos, determinismo', () => {
  const g = new WorldGen(12345);
  const { blocks } = g.generateChunk(3, -2);
  assert.equal(blocks.length, 16 * 16 * HEIGHT);
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) assert.equal(at(blocks, x, 0, z), 12);
  for (const id of blocks) assert.ok(BLOCKS[id], `id inválido ${id}`);
  const again = new WorldGen(12345).generateChunk(3, -2).blocks;
  assert.deepEqual(again, blocks);
});

test('muitas sementes: terreno tem água, árvores e cavernas', () => {
  const g = new WorldGen(99);
  let water = 0, logs = 0, air = 0;
  for (let cx = -4; cx < 4; cx++) for (let cz = -4; cz < 4; cz++) {
    const b = g.generateChunk(cx, cz).blocks;
    for (let y = 1; y < 60; y++) for (let i = 0; i < 256; i++) if (b[i + (y << 8)] === 0) air++;
    for (const id of b) { if (id === 11) water++; if (id === 6 || id === 20 || id === 23) logs++; }
  }
  assert.ok(water > 0, 'sem água'); assert.ok(logs > 0, 'sem árvores'); assert.ok(air > 50, 'sem cavernas');
});

test('mundo plano tem 4 camadas', () => {
  const g = new WorldGen(1, 'flat');
  const b = g.generateChunk(0, 0).blocks;
  assert.deepEqual([0, 1, 2, 3, 4].map((y) => at(b, 5, y, 5)), [12, 2, 2, 1, 0]);
  assert.deepEqual(g.findSpawn(), [0.5, 4, 0.5]);
});

test('ponto de nascimento fica em terra firme, sem blocos na cabeça', () => {
  for (const seed of [1, 2, 3, 42, 12345, 777777]) {
    const g = new WorldGen(seed);
    const [x, y, z] = g.findSpawn();
    assert.ok(y > SEA, `semente ${seed} nasce na água`);
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    const b = g.generateChunk(cx, cz).blocks;
    const lx = Math.floor(x) - cx * 16, lz = Math.floor(z) - cz * 16;
    assert.ok(SOLID[at(b, lx, y - 1, lz)], `semente ${seed}: chão não é sólido`);
    assert.ok(!SOLID[at(b, lx, y, lz)] && !SOLID[at(b, lx, y + 1, lz)], `semente ${seed}: preso em bloco`);
  }
});
