// =============================================================
//  Clima: tempo limpo, chuva e tempestade (com relâmpagos).
//  Em lugares frios cai neve em vez de chuva. A chuva para
//  embaixo de telhados (usa a altura do bloco mais alto da coluna).
// =============================================================
import * as THREE from '../lib/three.min.js';
import { HEIGHT, BLOCKS } from './blocks.js';

const MODES = ['auto', 'clear', 'rain', 'thunder'];
export const WEATHER_NAMES = { auto: 'Automático', clear: 'Sempre limpo', rain: 'Chuva', thunder: 'Tempestade' };

export class Weather {
  constructor(game) {
    this.game = game;
    this.world = game.world;
    this.raining = false;
    this.thunder = false;
    this.rain = 0;          // intensidade suave 0..1
    this.timer = 600 + Math.random() * 600;
    this.boltTimer = 10;
    this.flash = 0;
    this.snow = false;
    this.colTop = new Map();
    this.buildMesh(600);
  }

  buildMesh(n) {
    if (this.mesh) { this.game.renderer.scene.remove(this.mesh); this.mesh.geometry.dispose(); }
    this.n = n;
    this.drops = [];
    for (let i = 0; i < n; i++) this.drops.push({ ox: 0, oz: 0, y: -999, s: 0, ph: Math.random() * 6 });
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 4 * 3);
    this.alpha = new Float32Array(n * 4);
    const idx = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color(0.62, 0.7, 0.85) } },
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor, vA); }',
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.game.renderer.scene.add(this.mesh);
  }

  setQuality(level) {
    const n = level === 'low' ? 180 : level === 'medium' ? 380 : 650;
    if (n !== this.n) this.buildMesh(n);
  }

  get mode() { return this.game.settings.get('weather'); }

  load(state) {
    this.raining = !!(state && state.raining);
    this.thunder = !!(state && state.thunder);
    this.timer = (state && state.timer) || 600 + Math.random() * 600;
    this.rain = this.raining ? 1 : 0;
  }
  save() { return { raining: this.raining, thunder: this.thunder, timer: Math.floor(this.timer) }; }

  // Altura (y) do primeiro bloco que segura a chuva na coluna
  topAt(x, z, fromY = HEIGHT - 1) {
    const k = x + ',' + z;
    const c = this.colTop.get(k);
    const now = performance.now();
    if (c && now - c.t < 4000) return c.y;
    let y = Math.min(HEIGHT - 1, Math.floor(fromY));
    for (; y > 0; y--) {
      const id = this.world.getBlock(x, y, z);
      if (id < 0) { y = -999; break; }
      if (id > 0 && BLOCKS[id].render !== 3 && BLOCKS[id].render !== 8) break; // plantas e pó não seguram
    }
    this.colTop.set(k, { y, t: now });
    if (this.colTop.size > 4000) this.colTop.clear();
    return y;
  }
  forget(x, z) { this.colTop.delete(x + ',' + z); }

  update(dt, camPos) {
    const mode = this.mode;
    if (mode === 'clear') { this.raining = false; this.thunder = false; }
    else if (mode === 'rain') { this.raining = true; this.thunder = false; }
    else if (mode === 'thunder') { this.raining = true; this.thunder = true; }
    else {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.raining = !this.raining;
        this.thunder = this.raining && Math.random() < 0.3;
        this.timer = this.raining ? 150 + Math.random() * 300 : 500 + Math.random() * 900;
      }
    }
    const target = this.raining ? 1 : 0;
    this.rain += (target - this.rain) * Math.min(1, dt * 0.35);
    if (Math.abs(this.rain - target) < 0.002) this.rain = target;

    // neve em lugares frios ou muito altos
    const gi = this.game.genInfo;
    let cold = camPos.y > 105;
    if (gi && gi.type !== 'flat') cold = cold || gi.climate(Math.floor(camPos.x), Math.floor(camPos.z))[0] < -0.45;
    this.snow = cold;

    // relâmpagos
    if (this.thunder && this.rain > 0.6) {
      this.boltTimer -= dt;
      if (this.boltTimer <= 0) {
        this.boltTimer = 8 + Math.random() * 22;
        this.flash = 1;
        const delay = 0.3 + Math.random() * 2.2;
        setTimeout(() => this.game.sound.thunder(), delay * 1000);
      }
    }
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 3);

    // som da chuva (mais baixo debaixo de um teto)
    const covered = this.topAt(Math.floor(camPos.x), Math.floor(camPos.z), camPos.y + 24) > camPos.y + 1;
    this.game.sound.setRain(this.snow ? 0 : this.rain * (covered ? 0.35 : 1));

    this.updateDrops(dt, camPos);
  }

  updateDrops(dt, cam) {
    const visible = this.rain > 0.02;
    this.mesh.visible = visible;
    if (!visible) return;
    const r = this.game.renderer;
    const right = new THREE.Vector3();
    r.camera.matrixWorld.extractBasis(right, new THREE.Vector3(), new THREE.Vector3());
    right.y = 0; right.normalize();
    const snow = this.snow;
    const active = Math.floor(this.n * this.rain);
    const R = 15;
    const len = snow ? 0.09 : 0.65, wid = snow ? 0.09 : 0.03;
    this.mat.uniforms.uColor.value.setRGB(snow ? 0.95 : 0.6, snow ? 0.95 : 0.68, snow ? 0.98 : 0.85).multiplyScalar(0.45 + 0.55 * (r.dayFactor ?? 1));
    for (let i = 0; i < this.n; i++) {
      const d = this.drops[i];
      const o = i * 12;
      if (i >= active) { this.alpha.fill(0, i * 4, i * 4 + 4); continue; }
      d.y -= (snow ? 2.2 : 15 + d.s * 6) * dt;
      let x = cam.x + d.ox, z = cam.z + d.oz;
      const ground = this.topAt(Math.floor(x), Math.floor(z), cam.y + 24) + 1;
      if (d.y < ground || d.y < cam.y - 14 || d.y > cam.y + 20 || Math.abs(d.ox) > R + 2) {
        const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * R;
        d.ox = Math.cos(a) * rr; d.oz = Math.sin(a) * rr;
        d.s = Math.random();
        x = cam.x + d.ox; z = cam.z + d.oz;
        const g2 = this.topAt(Math.floor(x), Math.floor(z), cam.y + 24) + 1;
        d.y = Math.max(g2, cam.y - 6) + 4 + Math.random() * 14;
      }
      if (snow) { x += Math.sin(d.y * 1.3 + d.ph) * 0.3; z += Math.cos(d.y * 1.1 + d.ph) * 0.3; }
      const hx = right.x * wid, hz = right.z * wid;
      this.pos[o] = x - hx; this.pos[o + 1] = d.y; this.pos[o + 2] = z - hz;
      this.pos[o + 3] = x + hx; this.pos[o + 4] = d.y; this.pos[o + 5] = z + hz;
      this.pos[o + 6] = x + hx; this.pos[o + 7] = d.y + len; this.pos[o + 8] = z + hz;
      this.pos[o + 9] = x - hx; this.pos[o + 10] = d.y + len; this.pos[o + 11] = z - hz;
      const a = snow ? 0.9 : 0.45;
      this.alpha.fill(a, i * 4, i * 4 + 4);
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.alpha.needsUpdate = true;
  }

  static nextMode(m) { return MODES[(MODES.indexOf(m) + 1) % MODES.length]; }
}
