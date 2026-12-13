// =============================================================
//  Salvamento local com IndexedDB (funciona offline, por aparelho)
// =============================================================
const DB_NAME = 'amelies-world';
const DB_VER = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('worlds')) db.createObjectStore('worlds', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('chunks')) {
        const s = db.createObjectStore('chunks', { keyPath: ['worldId', 'key'] });
        s.createIndex('byWorld', 'worldId');
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // Safari pode fechar a conexão quando o app vai para segundo plano
      db.onclose = () => { dbp = null; };
      db.onversionchange = () => { db.close(); dbp = null; };
      resolve(db);
    };
    req.onerror = () => { dbp = null; reject(req.error); };
    req.onblocked = () => { /* outra aba aberta: espera */ };
  });
  return dbp;
}

function txOnce(stores, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    let t;
    try { t = db.transaction(stores, mode); } catch (e) { dbp = null; reject(e); return; }
    let result;
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transação abortada'));
    result = fn(t);
  }));
}
// Tenta de novo uma vez se a conexão tiver caído (comum no iOS)
function tx(stores, mode, fn) {
  return txOnce(stores, mode, fn).catch((e) => {
    if (e && (e.name === 'InvalidStateError' || e.name === 'UnknownError' || /closing|closed/i.test(e.message || ''))) {
      dbp = null;
      return txOnce(stores, mode, fn);
    }
    throw e;
  });
}
const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

// ---------- Compressão RLE ----------
// Formato 2 (atual): pares [quantidade, id] em 16 bits.
// Formato 1 (versão antiga): pares em 8 bits — ainda é lido.
export function rleEncode(arr) {
  const out = new Uint16Array(arr.length * 2);
  let o = 0, i = 0;
  while (i < arr.length) {
    const v = arr[i];
    let n = 1;
    while (i + n < arr.length && arr[i + n] === v && n < 65535) n++;
    out[o++] = n; out[o++] = v;
    i += n;
  }
  return out.slice(0, o);
}
export function rleDecode(rle, size, fmt = 2) {
  const src = fmt === 2 ? new Uint16Array(rle.buffer || rle, rle.byteOffset || 0, (rle.byteLength || rle.length) / 2) : new Uint8Array(rle.buffer || rle);
  const out = new Uint16Array(size);
  let o = 0;
  for (let i = 0; i + 1 < src.length && o < size; i += 2) {
    out.fill(src[i + 1], o, Math.min(size, o + src[i]));
    o += src[i];
  }
  return out;
}

const CHUNK_SIZE = 16 * 16 * 128;

export const Storage = {
  async listWorlds() {
    const list = await tx(['worlds'], 'readonly', (t) => reqP(t.objectStore('worlds').getAll()));
    const worlds = await list;
    return (worlds || []).sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
  },
  async getWorld(id) {
    return tx(['worlds'], 'readonly', (t) => reqP(t.objectStore('worlds').get(id))).then((r) => r);
  },
  async putWorld(meta) {
    await tx(['worlds'], 'readwrite', (t) => { t.objectStore('worlds').put(meta); });
  },
  async deleteWorld(id) {
    await tx(['worlds', 'chunks'], 'readwrite', (t) => {
      t.objectStore('worlds').delete(id);
      const idx = t.objectStore('chunks').index('byWorld');
      const r = idx.openKeyCursor(IDBKeyRange.only(id));
      r.onsuccess = () => {
        const c = r.result;
        if (c) { t.objectStore('chunks').delete(c.primaryKey); c.continue(); }
      };
    });
  },
  async loadChunks(worldId) {
    let rows = [];
    await tx(['chunks'], 'readonly', (t) => {
      const r = t.objectStore('chunks').index('byWorld').getAll(IDBKeyRange.only(worldId));
      r.onsuccess = () => { rows = r.result || []; };
    });
    return rows.map((row) => [row.key, rleDecode(row.fmt === 2 ? new Uint16Array(row.data) : new Uint8Array(row.data), CHUNK_SIZE, row.fmt === 2 ? 2 : 1)]);
  },
  async saveChunks(worldId, items) {
    if (!items.length) return;
    await tx(['chunks'], 'readwrite', (t) => {
      const s = t.objectStore('chunks');
      for (const [key, blocks] of items) s.put({ worldId, key, fmt: 2, data: rleEncode(blocks).buffer });
    });
  },
  async countChunks(worldId) {
    let n = 0;
    await tx(['chunks'], 'readonly', (t) => {
      const r = t.objectStore('chunks').index('byWorld').count(IDBKeyRange.only(worldId));
      r.onsuccess = () => { n = r.result; };
    });
    return n;
  },

  // ---------- Exportar / importar mundo (arquivo .amelies-world.json) ----------
  async exportWorld(id) {
    const meta = await this.getWorld(id);
    let rows = [];
    await tx(['chunks'], 'readonly', (t) => {
      const r = t.objectStore('chunks').index('byWorld').getAll(IDBKeyRange.only(id));
      r.onsuccess = () => { rows = r.result || []; };
    });
    const b64 = (buf) => {
      const u = new Uint8Array(buf);
      let s = '';
      for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
      return btoa(s);
    };
    const data = { format: 'amelies-world', version: 2, meta, chunks: rows.map((r) => [r.key, b64(r.data), r.fmt || 1]) };
    return new Blob([JSON.stringify(data)], { type: 'application/json' });
  },
  async importWorld(text) {
    const data = JSON.parse(text);
    if (!['amelies-world', 'blocraft-world'].includes(data.format) || !data.meta) throw new Error('Este arquivo não é um mundo do Amelie\'s World.');
    const meta = { ...data.meta, id: 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) };
    meta.name = (meta.name || 'Mundo') + ' (importado)';
    const unb64 = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };
    await tx(['worlds', 'chunks'], 'readwrite', (t) => {
      t.objectStore('worlds').put(meta);
      const s = t.objectStore('chunks');
      for (const [key, d, fmt] of data.chunks || []) s.put({ worldId: meta.id, key, fmt: fmt || 1, data: unb64(d) });
    });
    return meta;
  },
};
