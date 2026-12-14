// =============================================================
//  Entrada: teclado + mouse (com Pointer Lock) e controles de toque
// =============================================================

// Celular/tablet? (notebooks com tela touch continuam no modo teclado e mouse)
export const isTouchDevice = () => {
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(ua)) return true;
  if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return true; // iPadOS
  return matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
};

export class Input {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.keys = new Set();
    this.lookDX = 0; this.lookDY = 0;
    this.enabled = false;           // jogo ativo (sem menus abertos)
    this.touch = { x: 0, y: 0, active: false };
    this.joy = { x: 0, y: 0, id: null, sprint: false, lastTap: 0 };
    this.touchJump = false; this.touchDown = false; this.touchSneak = false;
    this.lastJumpPress = 0;
    this.lastWPress = 0; this.sprintLatch = false;
    this.mouseButtons = [false, false, false];
    this.cb = {};                   // callbacks definidos pelo jogo
    this.touchAim = null;           // posição do dedo para mirar (modo toque)
    this.ignoreUnlock = false;
    this.bindKeyboard();
    this.bindMouse();
    this.bindTouch();
  }

  on(name, fn) { this.cb[name] = fn; }
  emit(name, ...a) { this.cb[name] && this.cb[name](...a); }

  // ---------------- Teclado ----------------
  bindKeyboard() {
    const typing = (e) => {
      const t = e.target;
      return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    };
    window.addEventListener('keydown', (e) => {
      if (typing(e)) return;
      const c = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'Tab', 'F1', 'F3', 'F5'].includes(c)) e.preventDefault();
      if (e.repeat) { this.keys.add(c); return; }
      this.keys.add(c);
      const now = performance.now();
      if (c === 'Space' && this.enabled) {
        if (now - this.lastJumpPress < 300) { this.emit('toggleFly'); this.lastJumpPress = 0; }
        else this.lastJumpPress = now;
      }
      if (c === 'KeyW' && this.enabled) {
        if (now - this.lastWPress < 300) this.sprintLatch = true;
        this.lastWPress = now;
      }
      this.emit('key', c, e);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyW') this.sprintLatch = false;
    });
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseButtons = [false, false, false]; this.emit('releaseAll'); });
  }

  // ---------------- Mouse ----------------
  bindMouse() {
    const c = this.canvas;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('mousedown', (e) => {
      if (this.isTouchMode()) return;
      if (!this.locked()) {
        if (this.enabled) this.lock();
        return;
      }
      e.preventDefault();
      this.mouseButtons[e.button] = true;
      if (e.button === 0) this.emit('breakStart');
      else if (e.button === 2) this.emit('placeStart');
      else if (e.button === 1) this.emit('pick');
    });
    window.addEventListener('mouseup', (e) => {
      this.mouseButtons[e.button] = false;
      if (e.button === 0) this.emit('breakEnd');
      else if (e.button === 2) this.emit('placeEnd');
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.locked() || !this.enabled) return;
      const s = 0.0022 * (this.settings.get('sensitivity') || 1);
      this.lookDX += e.movementX * s;
      this.lookDY += e.movementY * s * (this.settings.get('invertY') ? -1 : 1);
    });
    window.addEventListener('wheel', (e) => {
      if (!this.enabled || this.isTouchMode()) return;
      this.emit('scroll', Math.sign(e.deltaY));
    }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      if (!this.locked()) {
        this.mouseButtons = [false, false, false];
        this.emit('releaseAll');
        if (this.ignoreUnlock) { this.ignoreUnlock = false; return; }
        if (this.enabled) this.emit('unlocked');
      }
    });
  }

  locked() { return document.pointerLockElement === this.canvas; }
  lock() {
    if (this.isTouchMode()) return;
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: false });
      if (p && p.catch) p.catch(() => { try { this.canvas.requestPointerLock(); } catch (e) { /* sem suporte */ } });
    } catch (e) { /* sem suporte */ }
  }
  unlock() {
    if (this.locked()) { this.ignoreUnlock = true; document.exitPointerLock(); }
  }

  isTouchMode() { return this.settings.get('controls') === 'touch'; }

  // ---------------- Toque ----------------
  bindTouch() {
    const ui = document.getElementById('touch-ui');
    if (!ui) return;
    const look = document.getElementById('touch-look');
    const joy = document.getElementById('joy');
    const knob = document.getElementById('joy-knob');
    const HOLD_MS = 300, MOVE_TOL = 12;
    const fingers = new Map();

    // Área de olhar/ação
    look.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      try { look.setPointerCapture(e.pointerId); } catch (_) { /* sem captura */ }
      const f = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), state: 'pending', timer: null, repeat: null };
      f.timer = setTimeout(() => {
        if (f.state === 'pending') {
          f.state = 'breaking';
          this.touchAim = { x: f.x, y: f.y };
          this.emit('touchBreakStart', f.x, f.y);
        }
      }, HOLD_MS);
      fingers.set(e.pointerId, f);
      this.touchAim = { x: f.x, y: f.y, preview: true };
    });
    look.addEventListener('pointermove', (e) => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      const dx = e.clientX - f.x, dy = e.clientY - f.y;
      f.x = e.clientX; f.y = e.clientY;
      if (f.state === 'pending' && Math.hypot(f.x - f.sx, f.y - f.sy) > MOVE_TOL) {
        f.state = 'look';
        clearTimeout(f.timer);
        this.touchAim = null;
      }
      if (f.state === 'look' || f.state === 'breaking') {
        const s = 0.0055 * (this.settings.get('touchSensitivity') || 1);
        this.lookDX += dx * s;
        this.lookDY += dy * s * (this.settings.get('invertY') ? -1 : 1);
      }
      if (f.state === 'breaking') { this.touchAim = { x: f.x, y: f.y }; this.emit('touchBreakMove', f.x, f.y); }
    });
    const end = (e) => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      clearTimeout(f.timer);
      if (f.state === 'pending' && performance.now() - f.t < HOLD_MS + 50) this.emit('touchTap', f.x, f.y);
      if (f.state === 'breaking') this.emit('touchBreakEnd');
      fingers.delete(e.pointerId);
      if (!fingers.size) this.touchAim = null;
    };
    look.addEventListener('pointerup', end);
    look.addEventListener('pointercancel', end);

    // Joystick
    const joyMove = (e) => {
      const r = joy.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const max = r.width * 0.38;
      let dx = e.clientX - cx, dy = e.clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > max) { dx = dx / d * max; dy = dy / d * max; }
      this.joy.x = dx / max; this.joy.y = dy / max;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    joy.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      try { joy.setPointerCapture(e.pointerId); } catch (_) { /* sem captura */ }
      const now = performance.now();
      this.joy.sprint = now - this.joy.lastTap < 350;
      this.joy.lastTap = now;
      this.joy.id = e.pointerId;
      joy.classList.toggle('sprint', this.joy.sprint);
      joyMove(e);
    });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId === this.joy.id) joyMove(e); });
    const joyEnd = (e) => {
      if (e.pointerId !== this.joy.id) return;
      this.joy.id = null; this.joy.x = this.joy.y = 0; this.joy.sprint = false;
      knob.style.transform = '';
      joy.classList.remove('sprint');
    };
    joy.addEventListener('pointerup', joyEnd);
    joy.addEventListener('pointercancel', joyEnd);

    // Botões
    const hold = (id, onDown, onUp) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { el.setPointerCapture(e.pointerId); } catch (_) { /* sem captura */ } el.classList.add('pressed'); onDown && onDown(); });
      const up = (e) => { el.classList.remove('pressed'); onUp && onUp(); };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    };
    hold('btn-jump', () => {
      this.touchJump = true;
      const now = performance.now();
      if (now - this.lastJumpPress < 300) { this.emit('toggleFly'); this.lastJumpPress = 0; } else this.lastJumpPress = now;
    }, () => { this.touchJump = false; });
    hold('btn-up', () => { this.touchJump = true; }, () => { this.touchJump = false; });
    hold('btn-down', () => { this.touchDown = true; }, () => { this.touchDown = false; });
    hold('btn-sneak', () => { this.touchSneak = !this.touchSneak; document.getElementById('btn-sneak').classList.toggle('on', this.touchSneak); });
    hold('btn-fly', () => this.emit('toggleFly'));
    hold('btn-inv', () => this.emit('inventory'));
    hold('btn-drop', () => this.emit('dropItem'));
    hold('btn-pause', () => this.emit('pause'));
    hold('btn-view', () => this.emit('cycleView'));
    hold('btn-place', () => this.emit('centerPlaceStart'), () => this.emit('centerPlaceEnd'));
    hold('btn-break', () => this.emit('centerBreakStart'), () => this.emit('centerBreakEnd'));
  }

  // ---------------- Consultas pelo jogador ----------------
  getMove() {
    let f = 0, s = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) f += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) f -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) s += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) s -= 1;
    if (this.joy.id !== null) { f = -this.joy.y; s = this.joy.x; }
    if (!this.enabled) { f = 0; s = 0; }
    return { forward: f, strafe: s };
  }
  jumpHeld() { return this.enabled && (this.keys.has('Space') || this.touchJump); }
  sneakHeld() { return this.enabled && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSneak); }
  descendHeld() { return this.enabled && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchDown); }
  sprintHeld() { return this.enabled && (this.keys.has('ControlLeft') || this.sprintLatch || this.joy.sprint); }

  consumeLook() {
    const r = [this.lookDX, this.lookDY];
    this.lookDX = 0; this.lookDY = 0;
    return r;
  }

  resetTouchState() {
    this.touchJump = false; this.touchDown = false;
    this.joy.x = this.joy.y = 0; this.joy.id = null;
    const knob = document.getElementById('joy-knob');
    if (knob) knob.style.transform = '';
  }
}
