import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { rleEncode, rleDecode } from '../public/js/storage.js';
import { WorldGen } from '../public/js/worldgen.js';

const PUB = path.resolve('public');

test('compressão RLE ida e volta', () => {
  const g = new WorldGen(5);
  const b = g.generateChunk(1, 1).blocks;
  const enc = rleEncode(b);
  assert.ok(enc.length < b.length / 3, `compressão fraca: ${enc.length}`);
  assert.deepEqual(rleDecode(enc, b.length), b);
  const rnd = new Uint16Array(5000).map(() => Math.floor(Math.random() * 600));
  assert.deepEqual(rleDecode(rleEncode(rnd), rnd.length), rnd);
  // formato antigo (8 bits) continua legível
  const legacy = new Uint8Array([10, 3, 5, 0, 1, 12]);
  assert.deepEqual(Array.from(rleDecode(legacy, 16, 1)), [3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 0, 0, 0, 0, 0, 12]);
});

test('service worker: todos os arquivos do cache existem', () => {
  const sw = fs.readFileSync(path.join(PUB, 'sw.js'), 'utf8');
  const list = [...sw.matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]).filter(Boolean);
  assert.ok(list.length > 20);
  for (const f of list) assert.ok(fs.existsSync(path.join(PUB, f)), `faltando: ${f}`);
  // todo módulo JS deve estar no cache (para funcionar offline)
  for (const f of fs.readdirSync(path.join(PUB, 'js'))) assert.ok(list.includes('js/' + f), `fora do cache: js/${f}`);
});

test('manifest PWA válido e ícones existentes', () => {
  const m = JSON.parse(fs.readFileSync(path.join(PUB, 'manifest.webmanifest'), 'utf8'));
  assert.ok(m.name && m.short_name && m.start_url && m.display);
  assert.ok(m.icons.some((i) => i.sizes === '192x192'));
  assert.ok(m.icons.some((i) => i.sizes === '512x512'));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  for (const i of [...m.icons, ...(m.screenshots || [])]) assert.ok(fs.existsSync(path.join(PUB, i.src)), `faltando ${i.src}`);
});

test('index.html referencia arquivos existentes', () => {
  const html = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:href|src)="([^"#:]+)"/g)].map((m) => m[1]);
  for (const r of refs) assert.ok(fs.existsSync(path.join(PUB, r)), `faltando: ${r}`);
});
