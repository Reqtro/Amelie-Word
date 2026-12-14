// =============================================================
//  Inventário com pilhas de itens: 36 espaços (0–8 = barra) +
//  4 de armadura. Pilha = { id, n (quantidade), d (desgaste) }
// =============================================================
import { maxStack, maxDur } from './items.js';

export const stack = (id, n = 1, d = 0) => ({ id, n, d });
export const cloneStack = (s) => (s ? { id: s.id, n: s.n, d: s.d || 0 } : null);
export const sameKind = (a, b) => !!a && !!b && a.id === b.id && !maxDur(a.id) && !maxDur(b.id);

export class Inventory {
  constructor(size = 36) {
    this.slots = new Array(size).fill(null);
    this.armor = [null, null, null, null];
    this.onChange = null;
  }
  changed() { this.onChange && this.onChange(); }
  get(i) { return this.slots[i]; }
  set(i, s) { this.slots[i] = s && s.n > 0 ? s : null; this.changed(); }
  clear() { this.slots.fill(null); this.armor.fill(null); this.changed(); }

  // Coloca itens: primeiro completa pilhas iguais, depois ocupa vazios
  // (barra de itens primeiro). Retorna a sobra.
  add(id, n = 1, d = 0) {
    let left = n;
    const max = maxStack(id);
    if (!maxDur(id)) {
      for (let i = 0; i < this.slots.length && left > 0; i++) {
        const s = this.slots[i];
        if (s && s.id === id && s.n < max) { const k = Math.min(left, max - s.n); s.n += k; left -= k; }
      }
    }
    for (let i = 0; i < this.slots.length && left > 0; i++) {
      if (!this.slots[i]) { const k = Math.min(left, max); this.slots[i] = { id, n: k, d }; left -= k; }
    }
    if (left !== n) this.changed();
    return left;
  }
  addStack(s) { return s ? this.add(s.id, s.n, s.d || 0) : 0; }

  count(match) {
    const f = typeof match === 'function' ? match : (id) => id === match;
    let c = 0;
    for (const s of this.slots) if (s && f(s.id)) c += s.n;
    return c;
  }
  // Remove n unidades de itens que combinam; devolve quantos removeu
  remove(match, n = 1) {
    const f = typeof match === 'function' ? match : (id) => id === match;
    let left = n;
    for (let i = this.slots.length - 1; i >= 0 && left > 0; i--) {
      const s = this.slots[i];
      if (s && f(s.id)) { const k = Math.min(left, s.n); s.n -= k; left -= k; if (s.n <= 0) this.slots[i] = null; }
    }
    if (left !== n) this.changed();
    return n - left;
  }
  // Tira 1 do espaço indicado
  consume(i, k = 1) {
    const s = this.slots[i];
    if (!s) return;
    s.n -= k;
    if (s.n <= 0) this.slots[i] = null;
    this.changed();
  }
  // Desgasta a ferramenta no espaço i; devolve true se quebrou
  damage(i, k = 1) {
    const s = this.slots[i];
    const max = s ? maxDur(s.id) : 0;
    if (!max) return false;
    s.d = (s.d || 0) + k;
    if (s.d >= max) { this.slots[i] = null; this.changed(); return true; }
    this.changed();
    return false;
  }
  armorPoints(ITEMS) {
    let p = 0;
    for (const a of this.armor) if (a && ITEMS[a.id] && ITEMS[a.id].armor) p += ITEMS[a.id].armor.pts;
    return p;
  }
  isEmpty() { return this.slots.every((s) => !s) && this.armor.every((s) => !s); }

  serialize() { return { slots: this.slots.map(cloneStack), armor: this.armor.map(cloneStack) }; }
  load(data) {
    this.slots.fill(null); this.armor.fill(null);
    if (data && data.slots) data.slots.forEach((s, i) => { if (i < this.slots.length && s && s.id) this.slots[i] = cloneStack(s); });
    if (data && data.armor) data.armor.forEach((s, i) => { if (i < 4 && s && s.id) this.armor[i] = cloneStack(s); });
    this.changed();
  }
}
