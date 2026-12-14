// =============================================================
//  Telas de inventário com pilhas: mochila (2×2), bancada (3×3),
//  fornalha, baú, menu criativo e livro de receitas.
//  Mouse: clique = pegar/colocar, botão direito = metade/1,
//  Shift+clique = mover rápido. Toque: tocar = pegar/colocar,
//  segurar = metade/1, ou escolha o modo nos botões do topo.
// =============================================================
import { h } from './ui.js';
import { BLOCKS, CATEGORIES, itemsInCategory, allItems } from './blocks.js';
import {
  ITEMS, IK, TAGS, nameOf, maxStack, maxDur, matchRecipe, RECIPES, ingredientsOf, needsTable, ingMatch,
  fuelOf, SMELT, SMELT_TIME, toolId,
} from './items.js';
import { blockIcon } from './textures.js';

const ITEM_CATS = [
  { id: 'tools', name: 'Ferramentas, armas e armaduras', icon: () => toolId('iron', 'pickaxe') },
  { id: 'food', name: 'Comida', icon: () => IK.apple },
  { id: 'materials', name: 'Materiais', icon: () => IK.iron_ingot },
];
const itemCat = (it) => (it.tool || it.armor || it.use || it.key === 'arrow' ? 'tools' : it.food ? 'food' : 'materials');
const itemList = (cat) => ITEMS.filter((it) => it && itemCat(it) === cat);
const TAG_NAMES = { planks: 'Tábuas (qualquer)', coal: 'Carvão ou carvão vegetal', wool: 'Lã (qualquer cor)', stone_mat: 'Pedregulho' };
const ARMOR_HINT = ['Capacete', 'Peitoral', 'Calças', 'Botas'];

const st = (id, n = 1, d = 0) => ({ id, n, d });
const clone = (s) => (s ? { id: s.id, n: s.n, d: s.d || 0 } : null);
const same = (a, b) => !!a && !!b && a.id === b.id && !maxDur(a.id) && !maxDur(b.id);

// Desenha uma pilha dentro de um espaço (ícone + quantidade + barra de desgaste)
export function fillSlot(el, s) {
  const key = s ? `${s.id}|${s.n}|${s.d || 0}` : '';
  if (el._key === key) return;
  el._key = key;
  el.innerHTML = '';
  if (!s) return;
  el.append(h('img', { src: blockIcon(s.id, 48), alt: '', draggable: 'false' }));
  if (s.n > 1) el.append(h('span', { class: 'cnt' }, String(s.n)));
  const md = maxDur(s.id);
  if (md && s.d > 0) {
    const f = Math.max(0, 1 - s.d / md);
    el.append(h('span', { class: 'dur' }, h('i', { style: { width: Math.round(f * 100) + '%', background: `hsl(${Math.round(f * 120)},85%,45%)` } })));
  }
}

const ingName = (ing) => (typeof ing === 'string' && ing.startsWith('tag:') ? TAG_NAMES[ing.slice(4)] || ing.slice(4) : nameOf(ing));
const ingSample = (ing) => (typeof ing === 'string' && ing.startsWith('tag:') ? TAGS[ing.slice(4)][0] : ing);

export class InvScreen {
  /**
   * kind: 'inventory' | 'creative' | 'table' | 'furnace' | 'chest'
   */
  constructor(ui, kind, data = null) {
    this.ui = ui;
    this.app = ui.app;
    this.game = ui.app.game;
    this.inv = this.game.inv;
    this.kind = kind;
    this.data = data;
    this.cursor = null;
    this.slots = [];           // { el, ref }
    this.touchMode = 'move';   // move | split | quick
    this.gridSize = kind === 'table' ? 3 : (kind === 'inventory' || kind === 'creative') ? 2 : 0;
    this.grid = new Array(this.gridSize * this.gridSize).fill(null);
    this.creativeTab = ui.invTab && (ui.invTab === 'search' || ui.invTab === 'bag' || CATEGORIES.some((c) => c.id === ui.invTab) || ITEM_CATS.some((c) => c.id === ui.invTab)) ? ui.invTab : 'build';
    this.showBook = kind === 'table' || (kind === 'inventory' && this.ui.bookOpen);
    this.bookCraftable = true;
    this.build();
  }

  // ------------------------------------------------------------
  //  Referências de espaços
  // ------------------------------------------------------------
  invRef(i) {
    return { get: () => this.inv.slots[i], set: (s) => { this.inv.slots[i] = s && s.n > 0 ? s : null; }, accepts: () => true, area: i < 9 ? 'hot' : 'main', i };
  }
  armorRef(k) {
    return {
      get: () => this.inv.armor[k], set: (s) => { this.inv.armor[k] = s && s.n > 0 ? s : null; },
      accepts: (s) => !!(ITEMS[s.id] && ITEMS[s.id].armor && ITEMS[s.id].armor.slot === k), area: 'armor', max: 1,
    };
  }
  gridRef(i) {
    return { get: () => this.grid[i], set: (s) => { this.grid[i] = s && s.n > 0 ? s : null; }, accepts: () => true, area: 'grid' };
  }
  arrRef(arr, i, area, accepts = () => true) {
    return { get: () => arr[i], set: (s) => { arr[i] = s && s.n > 0 ? s : null; }, accepts, area };
  }
  craftResult() {
    if (!this.gridSize) return null;
    const ids = this.grid.map((s) => (s ? s.id : 0));
    const m = matchRecipe(ids, this.gridSize);
    return m ? st(m.out, m.n) : null;
  }

  // ------------------------------------------------------------
  //  Interações
  // ------------------------------------------------------------
  onSlot(ref, action) {
    // action: 'left' | 'right' | 'quick'
    const sound = this.app.sound;
    if (ref.output) return this.takeOutput(ref, action);
    if (ref.palette) return this.paletteClick(ref, action);
    if (ref.trash) { if (this.cursor) { this.cursor = null; sound.pop(); } else if (action === 'quick' && this.game.mode === 'creative') { this.inv.slots.fill(null); this.inv.armor.fill(null); } return this.refresh(); }
    if (action === 'quick') { this.quickMove(ref); return this.refresh(); }
    const s = ref.get();
    const max = (id) => Math.min(ref.max || 64, maxStack(id));
    const C = this.cursor;
    if (action === 'left') {
      if (!C) { if (s) { this.cursor = s; ref.set(null); } }
      else if (!s) { if (ref.accepts(C)) { const k = Math.min(C.n, max(C.id)); ref.set({ ...C, n: k }); C.n -= k; if (C.n <= 0) this.cursor = null; } }
      else if (same(s, C)) { const k = Math.min(C.n, max(s.id) - s.n); s.n += k; C.n -= k; if (C.n <= 0) this.cursor = null; }
      else if (ref.accepts(C) && C.n <= max(C.id)) { ref.set(C); this.cursor = s; }
    } else if (action === 'right') {
      if (!C) { if (s) { const k = Math.ceil(s.n / 2); this.cursor = { ...s, n: k }; s.n -= k; if (s.n <= 0) ref.set(null); } }
      else if (!s) { if (ref.accepts(C)) { ref.set({ ...C, n: 1 }); C.n--; if (C.n <= 0) this.cursor = null; } }
      else if (same(s, C) && s.n < max(s.id)) { s.n++; C.n--; if (C.n <= 0) this.cursor = null; }
      else if (ref.accepts(C) && C.n <= max(C.id)) { ref.set(C); this.cursor = s; }
    }
    sound.click();
    this.refresh();
  }

  takeOutput(ref, action) {
    const sound = this.app.sound;
    if (ref.furnaceOut) {
      const s = ref.get(); if (!s) return;
      if (action === 'quick') { const left = this.inv.add(s.id, s.n, s.d); if (left) s.n = left; else ref.set(null); }
      else if (!this.cursor) { this.cursor = s; ref.set(null); }
      else if (same(this.cursor, s) && this.cursor.n + s.n <= maxStack(s.id)) { this.cursor.n += s.n; ref.set(null); }
      sound.pop(); return this.refresh();
    }
    // fabricação
    let crafted = 0;
    for (let guard = 0; guard < 64; guard++) {
      const r = this.craftResult();
      if (!r) break;
      if (action === 'quick') {
        if (!this.canFit(r)) break;
        this.inv.add(r.id, r.n);
      } else {
        if (this.cursor && !(same(this.cursor, r) && this.cursor.n + r.n <= maxStack(r.id))) break;
        if (this.cursor) this.cursor.n += r.n; else this.cursor = r;
      }
      for (let i = 0; i < this.grid.length; i++) {
        const g = this.grid[i]; if (!g) continue;
        const ret = ITEMS[g.id] && ITEMS[g.id].returns;
        g.n--; if (g.n <= 0) this.grid[i] = ret ? st(ret) : null;
      }
      crafted++;
      if (action !== 'quick') break;
    }
    if (crafted) { sound.pop(); this.game.stats.exhaust(0); }
    this.refresh();
  }

  canFit(s) {
    let left = s.n;
    const max = maxStack(s.id);
    for (const x of this.inv.slots) {
      if (!x) left -= max; else if (same(x, s)) left -= max - x.n;
      if (left <= 0) return true;
    }
    return false;
  }

  paletteClick(ref, action) {
    const id = ref.id;
    if (this.cursor) { this.cursor = null; this.app.sound.pop(); return this.refresh(); }
    if (action === 'quick') this.inv.add(id, maxStack(id));
    else this.cursor = st(id, action === 'right' ? 1 : maxStack(id));
    this.app.sound.click();
    this.refresh();
  }

  // Shift+clique: manda a pilha para o "outro lado"
  quickMove(ref) {
    const s = ref.get(); if (!s) return;
    const area = ref.area;
    const toInv = (from) => { const left = this.inv.add(from.id, from.n, from.d); if (left) from.n = left; else ref.set(null); };
    const range = (a, b) => { // tenta pôr nos espaços do inventário [a, b)
      const max = maxStack(s.id);
      for (let i = a; i < b && s.n > 0; i++) { const x = this.inv.slots[i]; if (same(x, s) && x.n < max) { const k = Math.min(s.n, max - x.n); x.n += k; s.n -= k; } }
      for (let i = a; i < b && s.n > 0; i++) if (!this.inv.slots[i]) { this.inv.slots[i] = { ...s }; s.n = 0; }
      if (s.n <= 0) ref.set(null);
    };
    if (area === 'hot' || area === 'main') {
      if (this.kind === 'chest') { this.moveInto(s, this.data.slots, 0, 27); if (s.n <= 0) ref.set(null); return; }
      if (this.kind === 'furnace') {
        const sl = this.data.slots;
        const target = SMELT[s.id] !== undefined ? 0 : fuelOf(s.id) > 0 ? 1 : -1;
        if (target >= 0) {
          const x = sl[target];
          if (!x) { sl[target] = { ...s }; ref.set(null); return; }
          if (same(x, s)) { const k = Math.min(s.n, maxStack(s.id) - x.n); x.n += k; s.n -= k; if (s.n <= 0) ref.set(null); return; }
        }
      }
      // armadura vai direto para o corpo
      const it = ITEMS[s.id];
      if (it && it.armor && !this.inv.armor[it.armor.slot] && (this.kind === 'inventory' || this.kind === 'creative')) { this.inv.armor[it.armor.slot] = s; ref.set(null); return; }
      if (area === 'hot') range(9, 36); else range(0, 9);
      return;
    }
    toInv(s);
  }
  moveInto(s, arr, a, b) {
    const max = maxStack(s.id);
    for (let i = a; i < b && s.n > 0; i++) { const x = arr[i]; if (same(x, s) && x.n < max) { const k = Math.min(s.n, max - x.n); x.n += k; s.n -= k; } }
    for (let i = a; i < b && s.n > 0; i++) if (!arr[i]) { arr[i] = { ...s }; s.n = 0; }
  }

  // Item solto fora da janela: cai no chão
  dropCursor(one = false) {
    const C = this.cursor; if (!C) return;
    const n = one ? 1 : C.n;
    this.game.dropStack({ ...C, n });
    C.n -= n; if (C.n <= 0) this.cursor = null;
    this.refresh();
  }

  // ------------------------------------------------------------
  //  Livro de receitas
  // ------------------------------------------------------------
  haveFor(rc) {
    if (this.game.mode === 'creative') return true;
    const pool = [...this.inv.slots, ...this.grid].filter(Boolean).map((s) => ({ id: s.id, n: s.n }));
    for (const [ing, n] of ingredientsOf(rc)) {
      let need = n;
      for (const p of pool) { if (need <= 0) break; if (p.n > 0 && ingMatch(ing, p.id)) { const k = Math.min(need, p.n); p.n -= k; need -= k; } }
      if (need > 0) return false;
    }
    return true;
  }
  fillFromRecipe(rc) {
    // devolve o que estava na grade
    for (let i = 0; i < this.grid.length; i++) if (this.grid[i]) { const left = this.inv.add(this.grid[i].id, this.grid[i].n, this.grid[i].d); if (left) this.game.dropStack({ ...this.grid[i], n: left }); this.grid[i] = null; }
    const creative = this.game.mode === 'creative';
    const take = (ing) => {
      if (creative) return st(ingSample(ing));
      for (let i = 0; i < this.inv.slots.length; i++) {
        const s = this.inv.slots[i];
        if (s && ingMatch(ing, s.id) && !maxDur(s.id)) { s.n--; const out = st(s.id); if (s.n <= 0) this.inv.slots[i] = null; return out; }
      }
      return null;
    };
    const G = this.gridSize;
    if (rc.shapeless) rc.shapeless.forEach((ing, k) => { this.grid[k] = take(ing); });
    else rc.pattern.forEach((line, r) => [...line].forEach((ch, c) => { if (ch !== ' ') this.grid[r * G + c] = take(rc.key[ch]); }));
    this.app.sound.click();
    this.refresh();
  }
  renderBook() {
    const box = this.bookList;
    if (!box) return;
    box.innerHTML = '';
    const list = RECIPES.filter((rc) => this.gridSize === 3 || !needsTable(rc));
    let shown = 0;
    const seen = new Set();
    for (const rc of list) {
      const ok = this.haveFor(rc);
      if (this.bookCraftable && !ok) continue;
      const k = rc.out + ':' + (ok ? 1 : 0);
      if (seen.has(k)) continue;
      seen.add(k);
      shown++;
      const el = h('div', { class: 'islot recipe' + (ok ? '' : ' missing'), title: nameOf(rc.out) });
      fillSlot(el, st(rc.out, rc.n));
      el.addEventListener('click', () => {
        if (ok) this.fillFromRecipe(rc);
        else this.ui.toast(`${nameOf(rc.out)}: precisa de ` + ingredientsOf(rc).map(([ing, n]) => `${n}× ${ingName(ing)}`).join(', '), 3500);
      });
      el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') this.ui.showTooltip(nameOf(rc.out) + (ok ? '' : ' (faltam ingredientes)'), e); });
      el.addEventListener('pointerleave', () => this.ui.hideTooltip());
      box.append(el);
    }
    if (!shown) box.append(h('div', { class: 'book-empty' }, this.bookCraftable ? 'Nenhuma receita disponível com os itens que você tem. Colete madeira primeiro!' : 'Nenhuma receita.'));
  }

  // ------------------------------------------------------------
  //  Construção da tela
  // ------------------------------------------------------------
  slotEl(ref, cls = '') {
    const el = h('div', { class: 'islot ' + cls });
    const entry = { el, ref };
    this.slots.push(entry);
    let press = null;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (e.pointerType === 'mouse') {
        const action = e.shiftKey ? 'quick' : e.button === 2 ? 'right' : e.button === 0 ? 'left' : null;
        if (action) this.onSlot(ref, action);
        return;
      }
      // toque: decide no soltar (segurar = metade/1)
      press = { t: performance.now(), done: false };
      press.timer = setTimeout(() => { if (press && !press.done) { press.done = true; this.onSlot(ref, 'right'); if (navigator.vibrate) try { navigator.vibrate(15); } catch (_) { /* */ } } }, 420);
      this.moveCursorEl(e.clientX, e.clientY);
    });
    el.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse' || !press) return;
      clearTimeout(press.timer);
      if (!press.done) this.onSlot(ref, this.touchMode === 'split' ? 'right' : this.touchMode === 'quick' ? 'quick' : 'left');
      press = null;
    });
    el.addEventListener('pointercancel', () => { if (press) clearTimeout(press.timer); press = null; });
    el.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.hovered = ref;
      const s = ref.palette ? st(ref.id) : ref.get && ref.get();
      if (s) this.ui.showTooltip(this.tipText(s), e);
      else if (ref.hint) this.ui.showTooltip(ref.hint, e);
    });
    el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.ui.moveTooltip(e); });
    el.addEventListener('pointerleave', () => { this.hovered = null; this.ui.hideTooltip(); });
    return el;
  }
  tipText(s) {
    let t = nameOf(s.id);
    const it = ITEMS[s.id];
    if (it) {
      if (it.food) t += ` • fome +${it.food / 2}🍗`;
      if (it.armor) t += ` • armadura +${it.armor.pts}`;
      if (it.tool && it.dmg > 1) t += ` • dano ${it.dmg}`;
      if (it.dur) t += ` • ${it.dur - (s.d || 0)}/${it.dur}`;
    }
    return t;
  }

  invRows(container) {
    const main = h('div', { class: 'inv-rows' });
    for (let i = 9; i < 36; i++) main.append(this.slotEl(this.invRef(i)));
    const hot = h('div', { class: 'inv-rows hot' });
    for (let i = 0; i < 9; i++) hot.append(this.slotEl(this.invRef(i), 'hotslot'));
    container.append(h('div', { class: 'inv-label' }, 'Inventário'), main, hot);
  }

  craftArea() {
    const G = this.gridSize;
    const grid = h('div', { class: 'craft-grid', style: { gridTemplateColumns: `repeat(${G}, var(--slot))` } });
    for (let i = 0; i < G * G; i++) grid.append(this.slotEl(this.gridRef(i)));
    const out = this.slotEl({ get: () => this.craftResult(), set: () => {}, accepts: () => false, output: true }, 'big');
    return h('div', { class: 'craft-area' }, grid, h('div', { class: 'craft-arrow' }, '➜'), out);
  }

  armorCol() {
    const col = h('div', { class: 'armor-col' });
    for (let k = 0; k < 4; k++) { const r = this.armorRef(k); r.hint = ARMOR_HINT[k]; col.append(this.slotEl(r, 'armor a' + k)); }
    return col;
  }

  bookPanel() {
    const list = h('div', { class: 'book-list' });
    this.bookList = list;
    const toggle = h('button', { class: 'book-filter on', onclick: () => { this.bookCraftable = !this.bookCraftable; toggle.classList.toggle('on', this.bookCraftable); toggle.textContent = this.bookCraftable ? '✔ Só o que posso fazer' : 'Todas as receitas'; this.renderBook(); } }, '✔ Só o que posso fazer');
    if (this.game.mode === 'creative') { this.bookCraftable = false; toggle.classList.remove('on'); toggle.textContent = 'Todas as receitas'; }
    return h('div', { class: 'book' + (this.showBook ? '' : ' hidden') }, h('div', { class: 'mc-title' }, '📖 Receitas'), toggle, list);
  }

  build() {
    const kind = this.kind;
    this.cursorEl = h('div', { class: 'cursor-item' });
    const panel = h('div', { class: `panel inventory stack-inv kind-${kind}` });
    const titles = { inventory: 'Mochila da Amelie', table: 'Bancada de trabalho', furnace: 'Fornalha', chest: 'Baú', creative: 'Itens do modo criativo' };
    const head = h('div', { class: 'inv-head' }, h('div', { class: 'mc-title' }, titles[kind]));
    const touch = this.app.settings.get('controls') === 'touch';
    if (touch) {
      const modes = [['move', '✋ Pegar'], ['split', '½ Metade'], ['quick', '⇅ Rápido']];
      const seg = h('div', { class: 'touch-modes' });
      const btns = modes.map(([m, label]) => h('button', { class: 'tm' + (this.touchMode === m ? ' on' : ''), onclick: () => { this.touchMode = m; btns.forEach((b, i) => b.classList.toggle('on', modes[i][0] === m)); } }, label));
      seg.append(...btns);
      head.append(seg);
    }
    if (kind === 'inventory' || kind === 'table') {
      head.append(h('button', { class: 'inv-book-btn', title: 'Livro de receitas', onclick: () => { this.showBook = !this.showBook; if (kind === 'inventory') this.ui.bookOpen = this.showBook; this.bookEl.classList.toggle('hidden', !this.showBook); this.renderBook(); } }, '📖'));
    }
    head.append(h('button', { class: 'inv-close', title: 'Fechar', onclick: () => this.app.closeInventory() }, '✕'));
    panel.append(head);
    const body = h('div', { class: 'inv-body' });
    panel.append(body);

    if (kind === 'creative') this.buildCreative(body);
    else {
      const top = h('div', { class: 'inv-top' });
      if (kind === 'inventory') {
        top.append(this.armorCol(), h('div', { class: 'amelie-card' }, h('div', { class: 'amelie-face' }), h('div', { class: 'armor-pts' })), this.craftArea());
      } else if (kind === 'table') top.append(this.craftArea());
      else if (kind === 'furnace') top.append(this.furnaceArea());
      else if (kind === 'chest') {
        const g = h('div', { class: 'inv-rows' });
        for (let i = 0; i < 27; i++) g.append(this.slotEl(this.arrRef(this.data.slots, i, 'chest')));
        top.append(h('div', {}, h('div', { class: 'inv-label' }, 'Baú'), g));
      }
      body.append(top);
      this.invRows(body);
    }
    const wrap = h('div', { class: 'inv-split' }, panel);
    if (kind === 'inventory' || kind === 'table') { this.bookEl = this.bookPanel(); wrap.prepend(this.bookEl); }
    const el = h('div', {
      class: 'screen inv-wrap',
      onpointerdown: (e) => {
        if (e.target === el || e.target === wrap) {
          if (this.cursor) this.dropCursor(e.button === 2);
          else this.app.closeInventory();
        }
      },
      oncontextmenu: (e) => e.preventDefault(),
    }, wrap, this.cursorEl);
    el.addEventListener('pointermove', (e) => this.moveCursorEl(e.clientX, e.clientY));
    this.el = el;
    this.ui.mount(el, 'inventory');
    this.refresh();
    this.renderBook();
  }

  furnaceArea() {
    const sl = this.data.slots;
    const inp = this.slotEl(this.arrRef(sl, 0, 'furnace'));
    const fuel = this.slotEl(this.arrRef(sl, 1, 'furnace', (s) => fuelOf(s.id) > 0));
    const out = this.slotEl({ get: () => sl[2], set: (s) => { sl[2] = s && s.n > 0 ? s : null; }, accepts: () => false, output: true, furnaceOut: true, area: 'furnace' }, 'big');
    this.flame = h('div', { class: 'flame' }, h('i'));
    this.arrow = h('div', { class: 'cook-arrow' }, h('i'));
    const tip = h('div', { class: 'furnace-tip' }, 'Em cima: o que vai assar/derreter (ex.: areia → vidro). Embaixo: combustível (carvão, madeira…).');
    return h('div', { class: 'furnace-area' },
      h('div', { class: 'furnace-col' }, inp, this.flame, fuel),
      this.arrow, out, tip);
  }

  buildCreative(body) {
    const tabs = h('div', { class: 'inv-tabs' });
    const grid = h('div', { class: 'inv-grid' });
    const search = h('input', { class: 'inv-search hidden', placeholder: 'Pesquisar itens…', value: this.ui.invSearch || '' });
    const bag = h('div', { class: 'bag hidden' });
    const allCats = [...CATEGORIES.map((c) => ({ id: c.id, name: c.name, iconId: BLOCKS.find((b) => b && b.key === c.icon).id })),
      ...ITEM_CATS.map((c) => ({ id: c.id, name: c.name, iconId: c.icon() }))];
    const renderTabs = () => {
      tabs.innerHTML = '';
      for (const c of allCats) {
        tabs.append(h('button', { class: 'inv-tab' + (this.creativeTab === c.id ? ' sel' : ''), title: c.name, onclick: () => { this.app.sound.click(); this.creativeTab = c.id; renderAll(); } },
          h('img', { src: blockIcon(c.iconId, 48), alt: c.name })));
      }
      tabs.append(h('button', { class: 'inv-tab' + (this.creativeTab === 'search' ? ' sel' : ''), title: 'Pesquisar', onclick: () => { this.app.sound.click(); this.creativeTab = 'search'; renderAll(); setTimeout(() => search.focus(), 30); } }, h('span', { class: 'srch' }, '🔍')));
      tabs.append(h('button', { class: 'inv-tab' + (this.creativeTab === 'bag' ? ' sel' : ''), title: 'Mochila (inventário e armadura)', onclick: () => { this.app.sound.click(); this.creativeTab = 'bag'; renderAll(); } }, h('span', { class: 'srch' }, '🎒')));
    };
    const nameEl = h('div', { class: 'inv-label' });
    const renderGrid = () => {
      this.slots = this.slots.filter((s) => !s.ref.palette);
      grid.innerHTML = '';
      let list;
      const tab = this.creativeTab;
      if (tab === 'search') {
        const q = (this.ui.invSearch || '').trim().toLowerCase();
        list = [...allItems().map((b) => ({ id: b.id, name: b.name, key: b.key })), ...ITEMS.filter(Boolean)]
          .filter((b) => !q || b.name.toLowerCase().includes(q) || b.key.includes(q)).map((b) => b.id);
      } else if (ITEM_CATS.some((c) => c.id === tab)) list = itemList(tab).map((it) => it.id);
      else list = itemsInCategory(tab).map((b) => b.id);
      for (const id of list) grid.append(this.slotEl({ palette: true, id, get: () => st(id), set: () => {}, accepts: () => false }));
      if (!list.length) grid.append(h('div', { style: { gridColumn: '1 / -1', padding: '12px', color: '#555' } }, 'Nada encontrado.'));
      this.refresh();
    };
    // Mochila: armadura + espaços 9–35
    const bagTop = h('div', { class: 'inv-top' }, this.armorCol(), h('div', { class: 'amelie-card' }, h('div', { class: 'amelie-face' }), h('div', { class: 'armor-pts' })), this.craftArea());
    const bagMain = h('div', { class: 'inv-rows' });
    for (let i = 9; i < 36; i++) bagMain.append(this.slotEl(this.invRef(i)));
    bag.append(bagTop, h('div', { class: 'inv-label' }, 'Inventário'), bagMain);
    const hot = h('div', { class: 'inv-rows hot' });
    for (let i = 0; i < 9; i++) hot.append(this.slotEl(this.invRef(i), 'hotslot'));
    const trash = this.slotEl({ trash: true, get: () => null, set: () => {}, accepts: () => true, hint: 'Lixeira: solte um item aqui para apagá-lo (Shift+clique esvazia o inventário)' }, 'trash');
    const renderAll = () => {
      this.ui.invTab = this.creativeTab;
      renderTabs();
      const isBag = this.creativeTab === 'bag';
      search.classList.toggle('hidden', this.creativeTab !== 'search');
      grid.classList.toggle('hidden', isBag);
      bag.classList.toggle('hidden', !isBag);
      const c = allCats.find((x) => x.id === this.creativeTab);
      nameEl.textContent = isBag ? 'Mochila e armadura' : this.creativeTab === 'search' ? 'Pesquisar' : c ? c.name : '';
      if (!isBag) renderGrid(); else this.refresh();
    };
    search.addEventListener('input', () => { this.ui.invSearch = search.value; renderGrid(); });
    body.append(tabs, nameEl, search, grid, bag, h('div', { class: 'hot-row' }, hot, trash),
      h('div', { class: 'inv-hint' }, this.app.settings.get('controls') === 'touch'
        ? 'Toque num item para pegar uma pilha e toque num espaço da barra para guardá-la. Segure para pegar só 1.'
        : 'Clique para pegar uma pilha, clique num espaço para guardar. Shift+clique manda direto para o inventário. Botão direito pega 1.'));
    renderAll();
  }

  // ------------------------------------------------------------
  moveCursorEl(x, y) {
    if (!this.cursorEl) return;
    this.cursorEl.style.left = x + 'px';
    this.cursorEl.style.top = y + 'px';
  }

  refresh() {
    for (const { el, ref } of this.slots) {
      if (ref.palette) { if (!el._key) fillSlot(el, st(ref.id)); continue; }
      fillSlot(el, ref.get());
    }
    fillSlot(this.cursorEl, this.cursor);
    this.cursorEl.classList.toggle('on', !!this.cursor);
    if (this.flame && this.data) {
      const d = this.data;
      this.flame.firstChild.style.height = (d.burnMax > 0 && d.burn > 0 ? Math.round(d.burn / d.burnMax * 100) : 0) + '%';
      this.arrow.firstChild.style.width = Math.round((d.cook || 0) / SMELT_TIME * 100) + '%';
    }
    const pts = this.el && this.el.querySelectorAll('.armor-pts');
    if (pts) pts.forEach((p) => { p.textContent = `🛡 ${this.inv.armorPoints(ITEMS)}`; });
    this.inv.changed();
    if (this.showBook) this.renderBookSoon();
  }
  renderBookSoon() {
    if (this.bookTimer) return;
    this.bookTimer = setTimeout(() => { this.bookTimer = null; this.renderBook(); }, 120);
  }

  // Chamado a cada ~0,2 s pelo jogo (fornalha andando, itens recolhidos)
  tick() {
    if (this.kind === 'furnace' || this.kind === 'chest' || this.kind === 'inventory' || this.kind === 'creative' || this.kind === 'table') {
      for (const { el, ref } of this.slots) if (!ref.palette && !ref.output) fillSlot(el, ref.get());
      for (const { el, ref } of this.slots) if (ref.output) fillSlot(el, ref.get());
      if (this.flame) {
        const d = this.data;
        this.flame.firstChild.style.height = (d.burnMax > 0 && d.burn > 0 ? Math.round(d.burn / d.burnMax * 100) : 0) + '%';
        this.arrow.firstChild.style.width = Math.round((d.cook || 0) / SMELT_TIME * 100) + '%';
      }
    }
  }

  // Ao fechar: devolve o item do cursor e o que ficou na grade
  close() {
    const back = (s) => { if (!s) return; const left = this.inv.add(s.id, s.n, s.d || 0); if (left) this.game.dropStack({ ...s, n: left }); };
    back(this.cursor); this.cursor = null;
    this.grid.forEach(back); this.grid.fill(null);
    clearTimeout(this.bookTimer);
    this.ui.hideTooltip();
    this.inv.changed();
  }

  // Teclas 1–9 com o mouse sobre um espaço: troca com a barra
  key(code) {
    const m = /^Digit([1-9])$/.exec(code);
    if (!m || !this.hovered) return false;
    const k = Number(m[1]) - 1;
    const ref = this.hovered;
    if (ref.palette) { this.inv.slots[k] = st(ref.id, maxStack(ref.id)); this.refresh(); return true; }
    if (ref.output || ref.trash) return false;
    const a = ref.get(), b = this.inv.slots[k];
    if (b && !ref.accepts(b)) return true;
    ref.set(b); this.inv.slots[k] = a;
    this.refresh();
    return true;
  }
  // Q sobre um espaço: solta o item no chão
  dropHovered(all) {
    const ref = this.hovered;
    if (!ref || ref.palette || ref.output || ref.trash) return false;
    const s = ref.get(); if (!s) return false;
    const n = all ? s.n : 1;
    this.game.dropStack({ ...s, n });
    s.n -= n; if (s.n <= 0) ref.set(null);
    this.refresh();
    return true;
  }
}
