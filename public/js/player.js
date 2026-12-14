// =============================================================
//  Física: corpo com colisão por caixas (blocos inteiros, meio-blocos,
//  escadas, portas), subir degraus, escada de mão, água.
//  A jogadora (Amelie) e as criaturas usam o mesmo corpo físico.
// =============================================================
import { HEIGHT, BLOCKS } from './blocks.js';

const EPS = 1e-4;
const GRAVITY = 32;
const JUMP_V = 8.7;
const STEP = 0.6;  // altura que se sobe sem pular (meio-bloco, degrau)

export class Body {
  constructor(world, halfWidth, height) {
    this.world = world;
    this.hw = halfWidth;
    this.height = height;
    this.pos = { x: 0.5, y: 80, z: 0.5 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.onGround = false;
    this.horizontalHit = false;
    this.inWater = false;
    this.onLadder = false;
    this.edgeGuard = false; // agachado: não cai das bordas
  }

  // Percorre as caixas sólidas que tocam a caixa dada
  forBoxes(x0, y0, z0, x1, y1, z1, fn) {
    const cx0 = Math.floor(x0), cx1 = Math.floor(x1);
    const cy0 = Math.floor(y0), cy1 = Math.floor(y1);
    const cz0 = Math.floor(z0), cz1 = Math.floor(z1);
    for (let y = cy0; y <= cy1; y++) for (let z = cz0; z <= cz1; z++) for (let x = cx0; x <= cx1; x++) {
      const boxes = this.world.collisionAt(x, y, z);
      if (!boxes) continue;
      for (const b of boxes) {
        const bx0 = x + b[0], by0 = y + b[1], bz0 = z + b[2], bx1 = x + b[3], by1 = y + b[4], bz1 = z + b[5];
        if (bx1 > x0 && bx0 < x1 && by1 > y0 && by0 < y1 && bz1 > z0 && bz0 < z1) {
          if (fn(bx0, by0, bz0, bx1, by1, bz1) === true) return true;
        }
      }
    }
    return false;
  }

  overlaps(px, py, pz, h = this.height) {
    const w = this.hw - EPS;
    return this.forBoxes(px - w, py + EPS, pz - w, px + w, py + h - EPS, pz + w, () => true);
  }

  hasSupport(px, py, pz) {
    const w = this.hw - EPS;
    return this.forBoxes(px - w, py - 0.06, pz - w, px + w, py - EPS, pz + w, () => true);
  }

  // Move num eixo e resolve colisões. Retorna true se bateu.
  moveAxis(axis, d) {
    if (d === 0) return false;
    const p = this.pos, h = this.height, w = this.hw;
    let nx = p.x, ny = p.y, nz = p.z;
    if (axis === 0) nx += d; else if (axis === 1) ny += d; else nz += d;
    let hit = false;
    // caixa atual (blocos em que já estamos "dentro" são ignorados para não prender)
    const ox0 = p.x - w + EPS, ox1 = p.x + w - EPS, oy0 = p.y + EPS, oy1 = p.y + h - EPS, oz0 = p.z - w + EPS, oz1 = p.z + w - EPS;
    this.forBoxes(nx - w + EPS, ny + EPS, nz - w + EPS, nx + w - EPS, ny + h - EPS, nz + w - EPS, (bx0, by0, bz0, bx1, by1, bz1) => {
      if (bx1 > ox0 && bx0 < ox1 && by1 > oy0 && by0 < oy1 && bz1 > oz0 && bz0 < oz1) return;
      hit = true;
      if (axis === 0) nx = d > 0 ? Math.min(nx, bx0 - w - EPS) : Math.max(nx, bx1 + w + EPS);
      else if (axis === 1) ny = d > 0 ? Math.min(ny, by0 - h - EPS) : Math.max(ny, by1 + EPS);
      else nz = d > 0 ? Math.min(nz, bz0 - w - EPS) : Math.max(nz, bz1 + w + EPS);
    });
    if (!hit && axis !== 1 && this.edgeGuard && this.onGround && !this.flying) {
      if (!this.hasSupport(nx, ny, nz)) return true;
    }
    p.x = nx; p.y = ny; p.z = nz;
    return hit;
  }

  // Passo horizontal com subida automática de degraus
  moveHorizontal(dx, dz, canStep) {
    const p = this.pos;
    const sx = p.x, sy = p.y, sz = p.z;
    const hx = this.moveAxis(0, dx);
    const hz = this.moveAxis(2, dz);
    if (!(hx || hz) || !canStep) return { hx, hz };
    const ax = p.x, ay = p.y, az = p.z;
    const distA = Math.hypot(ax - sx, az - sz);
    p.x = sx; p.y = sy; p.z = sz;
    if (this.overlaps(sx, sy + STEP, sz)) { p.x = ax; p.y = ay; p.z = az; return { hx, hz }; }
    p.y = sy + STEP;
    const hx2 = this.moveAxis(0, dx);
    const hz2 = this.moveAxis(2, dz);
    this.moveAxis(1, -STEP - 0.01);
    const distB = Math.hypot(p.x - sx, p.z - sz);
    if (distB > distA + 1e-3) return { hx: hx2, hz: hz2, stepped: true };
    p.x = ax; p.y = ay; p.z = az;
    return { hx, hz };
  }

  // Água e escadas de mão em volta do corpo
  sense() {
    const w = this.world, p = this.pos;
    const fx = Math.floor(p.x), fz = Math.floor(p.z);
    const feet = w.getBlock(fx, Math.floor(p.y + 0.3), fz);
    const body = w.getBlock(fx, Math.floor(p.y + Math.min(1, this.height * 0.55)), fz);
    this.inWater = feet === 11 || body === 11 || feet === 41 || body === 41;
    let ladder = false;
    const r = this.hw + 0.05;
    for (let y = Math.floor(p.y); y <= Math.floor(p.y + this.height - 0.1) && !ladder; y++) {
      for (const [ox, oz] of [[-r, -r], [r, -r], [-r, r], [r, r], [0, 0]]) {
        const id = w.getBlock(Math.floor(p.x + ox), y, Math.floor(p.z + oz));
        if (id > 0 && BLOCKS[id].climb) { ladder = true; break; }
      }
    }
    this.onLadder = ladder;
  }
}

export class Player extends Body {
  constructor(world) {
    super(world, 0.3, 1.8);
    this.name = 'Amelie';
    this.yaw = 0;
    this.pitch = 0;
    this.flying = false;
    this.sneaking = false;
    this.sprinting = false;
    this.eyeInWater = 0;
    this.eye = 1.62;
    this.bobPhase = 0;
    this.bobAmount = 0;
    this.autoJump = false;
    this.distWalked = 0;
    this.fovBoost = 0;
  }

  get eyePos() {
    return { x: this.pos.x, y: this.pos.y + this.eye, z: this.pos.z };
  }

  setState(s) {
    Object.assign(this.pos, s.pos);
    this.yaw = s.yaw ?? 0; this.pitch = s.pitch ?? 0;
    this.flying = !!s.flying;
    this.vel.x = this.vel.y = this.vel.z = 0;
  }
  getState() {
    return { pos: { ...this.pos }, yaw: this.yaw, pitch: this.pitch, flying: this.flying };
  }

  update(dt, input) {
    const w = this.world;
    // Não simula se o chunk onde a jogadora está ainda não carregou
    if (!w.isChunkLoadedAt(this.pos.x, this.pos.z)) return;
    this.sense();

    const mv = input.getMove();
    this.sneaking = input.sneakHeld() && !this.flying;
    this.edgeGuard = this.sneaking && !this.onLadder;
    if (mv.forward <= 0) this.sprinting = false;
    else if (input.sprintHeld()) this.sprinting = true;
    if (this.sneaking) this.sprinting = false;

    // Altura e olhos
    const wantH = this.sneaking ? 1.5 : 1.8;
    if (wantH > this.height && this.overlaps(this.pos.x, this.pos.y, this.pos.z, wantH)) { /* teto baixo: continua agachada */ }
    else this.height = wantH;
    const targetEye = this.height < 1.8 ? 1.27 : 1.62;
    this.eye += (targetEye - this.eye) * Math.min(1, dt * 14);

    let speed;
    if (this.flying) speed = this.sprinting ? 21.6 : 10.9;
    else if (this.inWater) speed = this.sprinting ? 3.0 : 2.2;
    else if (this.sneaking) speed = 1.31;
    else speed = this.sprinting ? 5.61 : 4.317;

    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    let wx = -sy * mv.forward + cy * mv.strafe;
    let wz = -cy * mv.forward - sy * mv.strafe;
    const len = Math.hypot(wx, wz);
    if (len > 1) { wx /= len; wz /= len; }
    const tx = wx * speed, tz = wz * speed;
    const accel = this.flying ? 9 : this.onGround ? 16 : this.inWater ? 6 : 3.2;
    const k = 1 - Math.exp(-accel * dt);
    this.vel.x += (tx - this.vel.x) * k;
    this.vel.z += (tz - this.vel.z) * k;

    // Vertical
    if (this.flying) {
      const vy = ((input.jumpHeld() ? 1 : 0) - (input.descendHeld() ? 1 : 0)) * 8;
      this.vel.y += (vy - this.vel.y) * (1 - Math.exp(-10 * dt));
    } else if (this.onLadder) {
      // escada de mão: sobe empurrando contra ela ou pulando; desce devagar
      if (input.jumpHeld() || (this.horizontalHit && len > 0.1)) this.vel.y = 3.2;
      else if (this.sneaking) this.vel.y = 0;
      else this.vel.y = Math.max(this.vel.y - GRAVITY * dt, -2.4);
    } else if (this.inWater) {
      this.vel.y -= 9 * dt;
      this.vel.y *= Math.exp(-2.5 * dt);
      if (input.jumpHeld()) this.vel.y = Math.min(this.vel.y + 30 * dt, 3.4);
      if (this.vel.y < -4) this.vel.y = -4;
    } else {
      this.vel.y -= GRAVITY * dt;
      if (this.vel.y < -60) this.vel.y = -60;
      if (input.jumpHeld() && this.onGround) { this.vel.y = JUMP_V; this.onGround = false; }
    }

    // Movimento com sub-passos (evita atravessar blocos)
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(this.vel.x), Math.abs(this.vel.y), Math.abs(this.vel.z)) * dt / 0.3));
    const sdt = dt / steps;
    this.horizontalHit = false;
    let groundHit = false;
    const ox = this.pos.x, oz = this.pos.z;
    for (let s = 0; s < steps; s++) {
      if (this.moveAxis(1, this.vel.y * sdt)) {
        if (this.vel.y < 0) groundHit = true;
        this.vel.y = 0;
      }
      const canStep = (this.onGround || groundHit) && !this.flying;
      const r = this.moveHorizontal(this.vel.x * sdt, this.vel.z * sdt, canStep);
      if (r.hx) { this.vel.x = 0; this.horizontalHit = true; }
      if (r.hz) { this.vel.z = 0; this.horizontalHit = true; }
    }
    this.onGround = groundHit || (!this.flying && this.vel.y <= 0 && this.hasSupport(this.pos.x, this.pos.y, this.pos.z));
    if (groundHit && this.flying) this.flying = false; // pousar encerra o voo

    // Pulo automático (controles de toque)
    if (this.autoJump && this.onGround && this.horizontalHit && !this.flying && len > 0.3) {
      const fx = this.pos.x + wx * 0.6, fz = this.pos.z + wz * 0.6;
      if (this.overlaps(fx, this.pos.y + 0.01, fz, 0.9) && !this.overlaps(fx, this.pos.y + 1.05, fz, 1.8) &&
        !this.overlaps(this.pos.x, this.pos.y + 1.05, this.pos.z, 1.8)) {
        this.vel.y = JUMP_V; this.onGround = false;
      }
    }

    // Balanço da câmera
    const moved = Math.hypot(this.pos.x - ox, this.pos.z - oz);
    if (this.onGround && !this.flying) {
      this.bobPhase += moved * 2.2;
      this.distWalked += moved;
      this.bobAmount += (Math.min(1, moved / dt / 4.3) - this.bobAmount) * Math.min(1, dt * 10);
    } else {
      this.bobAmount += (0 - this.bobAmount) * Math.min(1, dt * 6);
      if (this.onLadder) this.distWalked += Math.abs(this.vel.y) * dt;
    }
    const boost = this.sprinting && len > 0.1 ? (this.flying ? 0.15 : 0.12) : 0;
    this.fovBoost += (boost - this.fovBoost) * Math.min(1, dt * 8);

    // Olhos dentro de água/lava
    const eyeB = w.getBlock(Math.floor(this.pos.x), Math.floor(this.pos.y + this.eye), Math.floor(this.pos.z));
    this.eyeInWater = eyeB === 11 || eyeB === 41 ? eyeB : 0;

    // Caiu para fora do mundo: volta para cima
    if (this.pos.y < -24 && this.mode !== 'survival') {
      this.pos.y = HEIGHT + 4; this.vel.y = 0; this.flying = true;
    }
    if (this.pos.y < -64) { this.pos.y = -64; this.vel.y = 0; }
  }
}
