// =============================================================
//  Desempenho: detecta o aparelho na primeira vez, aplica uma
//  qualidade adequada e reduz sozinho se o jogo ficar lento.
//  Pensado para celulares e PCs antigos (pouca memória e sem
//  placa de vídeo dedicada).
// =============================================================
import { isTouchDevice } from './input.js';

export const PRESETS = {
  low: { renderDistance: 3, resolution: 0.75, fancyLeaves: false, clouds: false, maxMobs: 6, rain: 'low', particles: 120, inflight: 1 },
  medium: { renderDistance: 5, resolution: 1, fancyLeaves: false, clouds: true, maxMobs: 10, rain: 'medium', particles: 220, inflight: 2 },
  high: { renderDistance: 8, resolution: 2, fancyLeaves: true, clouds: true, maxMobs: 16, rain: 'high', particles: 320, inflight: 4 },
};

// Lê o nome da placa de vídeo (quando o navegador permite)
export function gpuInfo(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return String(r || '');
  } catch (e) { return ''; }
}

export function detectQuality(gl) {
  const gpu = gpuInfo(gl).toLowerCase();
  const touch = isTouchDevice();
  const mem = navigator.deviceMemory || 0;          // só Chrome/Edge informam
  const cores = navigator.hardwareConcurrency || 2;
  const ua = navigator.userAgent || '';
  // renderização por software = sem placa de vídeo utilizável
  if (/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/.test(gpu)) return { level: 'low', reason: 'sem aceleração gráfica' };
  if (/intel.*(hd graphics [2-5]\d{2}|gma|hd graphics$)|mali-[34]|mali-t|adreno \(tm\) [3-5]\d{2}|powervr sgx/.test(gpu)) return { level: 'low', reason: 'placa de vídeo antiga' };
  if ((mem && mem <= 2) || cores <= 2) return { level: 'low', reason: 'pouca memória/processador' };
  if (touch) {
    // iPhones de 2021+ (A15 ou melhor) aguentam "Equilibrada"; Android depende da memória
    if (/iphone|ipad|macintosh/i.test(ua)) return { level: 'medium', reason: 'iPhone/iPad' };
    if (mem && mem <= 4) return { level: 'low', reason: 'celular com pouca memória' };
    return { level: 'medium', reason: 'celular' };
  }
  if ((mem && mem <= 4) || cores <= 4 || /intel/.test(gpu)) return { level: 'medium', reason: 'computador comum' };
  return { level: 'high', reason: 'computador com bom desempenho' };
}

export function applyPreset(settings, level) {
  const p = PRESETS[level] || PRESETS.medium;
  const touch = isTouchDevice();
  settings.set('renderDistance', touch && level === 'high' ? 6 : p.renderDistance);
  settings.set('resolution', touch && level === 'high' ? 1.5 : p.resolution);
  settings.set('fancyLeaves', p.fancyLeaves);
  settings.set('clouds', p.clouds);
}

// Mede os quadros por segundo e, se ficar lento, reduz a qualidade aos poucos
export class AutoPerf {
  constructor(app) {
    this.app = app;
    this.frames = 0; this.time = 0;
    this.bad = 0;
    this.grace = 12;      // segundos de espera após entrar no mundo
    this.notified = false;
  }
  reset() { this.frames = 0; this.time = 0; this.bad = 0; this.grace = 12; }
  frame(dt) {
    const s = this.app.settings;
    if (!s.get('autoPerf') || this.app.game.state !== 'playing' || document.hidden) return;
    if (this.grace > 0) { this.grace -= dt; return; }
    this.frames++; this.time += dt;
    if (this.time < 5) return;
    const fps = this.frames / this.time;
    this.frames = 0; this.time = 0;
    if (fps >= 24) { this.bad = 0; return; }
    if (++this.bad < 2) return;
    this.bad = 0;
    // reduz uma coisa por vez, da que menos aparece para a que mais aparece
    const res = s.get('resolution');
    const dpr = window.devicePixelRatio || 1;
    const eff = Math.min(dpr, res);
    const STEPS = [3, 2, 1.5, 1, 0.75, 0.5];
    const lower = STEPS.find((v) => v < eff - 0.01);
    if (eff > 1 && lower) s.set('resolution', lower);
    else if (s.get('fancyLeaves')) s.set('fancyLeaves', false);
    else if (s.get('renderDistance') > 3) s.set('renderDistance', s.get('renderDistance') - 1);
    else if (s.get('clouds')) s.set('clouds', false);
    else if (eff > 0.5 && lower) s.set('resolution', lower);
    else return;
    if (!this.notified) {
      this.notified = true;
      this.app.ui.toast('⚙ Qualidade ajustada automaticamente para o jogo ficar mais leve', 4000);
    }
    this.grace = 6;
  }
}
