// =============================================================
//  Opções do jogo (guardadas no localStorage)
// =============================================================
import { isTouchDevice } from './input.js';

const KEY = 'amelies-world-settings-v1';
const touch = isTouchDevice();
const lowEnd = touch || (navigator.hardwareConcurrency || 4) <= 4;

export const DEFAULTS = {
  renderDistance: touch ? 4 : 7,
  fov: 70,
  brightness: 0.5,
  sensitivity: 1,
  touchSensitivity: 1,
  invertY: false,
  volume: 0.8,
  music: 0.5,
  fancyLeaves: !lowEnd,
  clouds: true,
  viewBobbing: true,
  autosave: true,
  dayCycle: true,
  showFps: false,
  controls: touch ? 'touch' : 'keyboard',
  aimMode: 'touch',          // 'touch' (toque onde quer) | 'crosshair' (mira central)
  autoJump: touch,
  resolution: touch ? 1.5 : 2,   // limite de pixel ratio
  guiScale: 0,               // 0 = automático
  mobs: true,                // criaturas
  tntExplodes: true,         // TNT destrói blocos
  weather: 'auto',           // auto | clear | rain | thunder
  quality: 'auto',           // auto | low | medium | high (definido na 1ª vez)
  autoPerf: true,            // baixa a qualidade sozinho se ficar lento
  difficulty: 'normal',      // peaceful | easy | normal | hard (sobrevivência)
  keepInventory: false,      // manter os itens ao morrer
};

export class Settings {
  constructor() {
    this.values = { ...DEFAULTS };
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
      Object.assign(this.values, saved);
    } catch (e) { /* ignora */ }
    this.listeners = [];
  }
  get(k) { return this.values[k]; }
  set(k, v) {
    this.values[k] = v;
    this.save();
    for (const fn of this.listeners) fn(k, v);
  }
  onChange(fn) { this.listeners.push(fn); }
  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.values)); } catch (e) { /* ignora */ }
  }
  reset() {
    const controls = this.values.controls;
    this.values = { ...DEFAULTS, controls };
    this.save();
    for (const k of Object.keys(this.values)) for (const fn of this.listeners) fn(k, this.values[k]);
  }
}
