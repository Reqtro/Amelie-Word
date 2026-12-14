// =============================================================
//  Amelie's World — ponto de entrada. Liga todos os módulos.
// =============================================================
import { Renderer } from './render.js';
import { World } from './world.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { Sound } from './audio.js';
import { Settings } from './settings.js';
import { Storage } from './storage.js';
import { Game, seedFrom } from './game.js';
import * as PWA from './pwa.js';
import { detectQuality, applyPreset, AutoPerf, PRESETS } from './perf.js';

class App {
  constructor() {
    this.storage = Storage;
    this.settings = new Settings();
    this.sound = new Sound(this.settings);
    this.canvas = document.getElementById('game');
    this.renderer = new Renderer(this.canvas);
    // Primeira vez: escolhe a qualidade conforme o aparelho
    if (this.settings.get('quality') === 'auto') {
      const det = detectQuality(this.renderer.gl.getContext());
      this.settings.values.quality = det.level;
      applyPreset(this.settings, det.level);
      this.detectedQuality = det;
    }
    this.renderer.pixelRatioCap = this.settings.get('resolution');
    this.renderer.settings.clouds = this.settings.get('clouds');
    this.renderer.camera.fov = this.settings.get('fov');
    this.renderer.setBrightness(this.settings.get('brightness'));
    this.renderer.resize();
    this.world = new World(this.renderer);
    this.applyQualityLimits();
    this.input = new Input(this.canvas, this.settings);
    this.ui = new UI(this);
    this.game = new Game(this);
    this.autoPerf = new AutoPerf(this);
    this.applyQualityLimits();
    this.hud = document.getElementById('hud');
    this.touchUi = document.getElementById('touch-ui');
    this.waterOverlay = document.getElementById('water-overlay');
    this.fpsEl = document.getElementById('fps');
    this.flyEl = document.getElementById('fly-indicator');
    this.clickHint = null;
  }

  // Limites que dependem da qualidade (criaturas, chuva, partículas, carregamento)
  applyQualityLimits() {
    const p = PRESETS[this.settings.get('quality')] || PRESETS.medium;
    if (this.world) this.world.maxInflight = Math.min(p.inflight, this.settings.get('controls') === 'touch' ? 2 : 4);
    if (this.game) {
      this.game.mobs.max = p.maxMobs;
      this.game.weather.setQuality(p.rain);
      this.renderer.maxParticles = p.particles;
    }
  }

  async boot() {
    this.ui.setup();
    this.applyBodyClasses();
    this.settings.onChange((k, v) => this.onSetting(k, v));
    window.addEventListener('resize', () => this.renderer.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.renderer.resize(), 300));

    // Áudio só pode começar depois de um toque/clique
    const evs = ['pointerdown', 'touchend', 'click', 'keydown'];
    const unlock = () => {
      const ctx = this.sound.ensure();
      if (ctx && ctx.state === 'running') {
        this.sound.startMusic(6);
        evs.forEach((e) => window.removeEventListener(e, unlock, true));
      }
    };
    evs.forEach((e) => window.addEventListener(e, unlock, true));

    // Botão "voltar" do Android/navegador: pausa em vez de sair do jogo
    window.addEventListener('popstate', () => {
      const st = this.game.state;
      if (!['playing', 'inventory', 'paused', 'dead'].includes(st)) return; // no menu: deixa sair
      if (st === 'playing') this.pause();
      else if (st === 'inventory') this.closeInventory();
      else if (st === 'paused' && this.ui.current !== 'pause') this.ui.pause();
      history.pushState({ amelie: 'game' }, '');
    });

    // Se o navegador perder o contexto gráfico (raro, em celulares)
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (this.game.meta && this.settings.get('autosave')) this.game.save(false);
      fail('O navegador interrompeu os gráficos do jogo.<br>Seu progresso foi salvo (se o salvamento automático estiver ligado).<br><br><button class="mc-btn" onclick="location.reload()">Recarregar</button>');
    });

    // Ao minimizar/trocar de app: pausa e salva
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        if (this.game.state === 'playing') this.pause();
        if (this.game.meta && this.settings.get('autosave') && ['playing', 'paused', 'inventory'].includes(this.game.state)) this.game.save(false);
      }
    });
    window.addEventListener('beforeunload', (e) => {
      if (this.game.meta && ['playing', 'paused', 'inventory'].includes(this.game.state)) {
        if (this.settings.get('autosave')) { this.game.save(false); return; }
        if (this.world.hasUnsaved()) { e.preventDefault(); e.returnValue = ''; }
      }
    });

    PWA.initPWA();
    PWA.onUpdateReady((apply) => {
      this.ui.toast('Nova versão do Amelie\'s World disponível!', 0, {
        label: 'Atualizar',
        fn: async () => { if (this.game.meta) await this.game.save(false); apply(); },
      });
    });

    // Atalhos visíveis no PC (mochila e menu)
    const kh = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); };
    kh('kh-inv', () => this.openInventory());
    kh('kh-pause', () => this.pause());

    // Lembrete para clicar e capturar o mouse
    setInterval(() => this.updateClickHint(), 400);

    await this.ui.title();
    this.game.startPanorama().catch((e) => console.error(e));
    if (this.detectedQuality) {
      const names = { low: 'Rápida', medium: 'Equilibrada', high: 'Bonita' };
      this.ui.toast(`⚙ Qualidade ajustada para este aparelho: ${names[this.detectedQuality.level]} (${this.detectedQuality.reason}). Dá para mudar em Opções.`, 6000);
    }
    this.ui.askOnStart();
  }

  // ------------------------------------------------------------
  goFullscreenOnMobile() {
    if (this.settings.get('controls') !== 'touch' || PWA.platform.ios || PWA.isStandalone()) return;
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen({ navigationUI: 'hide' }).then(() => {
        if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
      }).catch(() => {});
    }
  }
  toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    setTimeout(() => this.ui.current === 'pause' && this.ui.pause(), 300);
  }

  async startNewWorld({ name, seed, type, mode = 'survival' }) {
    this.goFullscreenOnMobile();
    this.sound.ensure();
    const meta = {
      id: 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name, seed: seedFrom(seed), type, mode,
      createdAt: Date.now(), lastPlayed: Date.now(), version: 1, savedOnce: false,
    };
    await this.storage.putWorld(meta).catch((e) => console.warn(e));
    await this.game.startWorld(meta, []);
    this.guardBack();
    this.showTutorial();
  }

  async loadWorld(id) {
    this.goFullscreenOnMobile();
    this.sound.ensure();
    const meta = await this.storage.getWorld(id);
    if (!meta) { this.ui.toast('Mundo não encontrado'); this.ui.title(); return; }
    this.ui.loading('Lendo o mundo salvo…');
    const saved = await this.storage.loadChunks(id);
    await this.game.startWorld(meta, saved);
    this.guardBack();
    this.ui.toast(`Bem-vindo de volta a “${meta.name}”!`);
  }

  guardBack() {
    if (!history.state || history.state.amelie !== 'game') history.pushState({ amelie: 'game' }, '');
  }

  showTutorial() {
    try {
      if (localStorage.getItem('amelies-world-tutorial')) return;
      localStorage.setItem('amelies-world-tutorial', '1');
    } catch (e) { /* modo privado */ }
    const touch = this.settings.get('controls') === 'touch';
    const tips = touch
      ? ['Arraste na tela para olhar • use o joystick para andar', 'Toque num bloco para COLOCAR • toque e segure para QUEBRAR', 'Botão MOCHILA (topo) abre o inventário e as receitas 📖', 'Sobrevivência: segure numa árvore para pegar madeira!']
      : ['Clique na tela para controlar a câmera • WASD para andar', 'Botão esquerdo QUEBRA (segure) • botão direito COLOCA/USA', 'Aperte E para abrir a mochila e as receitas 📖 • Esc abre o menu', 'Sobrevivência: segure o botão esquerdo numa árvore para pegar madeira!'];
    tips.forEach((t, i) => setTimeout(() => this.ui.toast(t, 5200), 800 + i * 5600));
  }

  pause() {
    if (this.game.state !== 'playing') return;
    this.game.state = 'paused';
    this.input.enabled = false;
    this.input.unlock();
    this.input.resetTouchState();
    this.game.breaking = this.game.placing = false;
    this.refreshHud();
    this.ui.pause();
  }
  resume() {
    this.ui.clear();
    this.game.state = 'playing';
    this.input.enabled = true;
    this.input.lock();
    this.game.last = performance.now();
    this.refreshHud();
  }
  openInventory(kind = null, data = null) {
    if (this.game.state !== 'playing') return;
    this.game.state = 'inventory';
    this.input.enabled = false;
    this.input.unlock();
    this.input.resetTouchState();
    this.game.breaking = this.game.placing = false;
    this.game.mining = null; this.game.cracks.hide();
    this.refreshHud();
    this.ui.inventory(kind, data);
    if (kind === 'chest' || kind === 'furnace') this.sound.door(true);
  }
  // bancada, fornalha e baú (nos dois modos)
  openContainer(kind, data = null) { this.openInventory(kind, data); }
  closeInventory() {
    if (this.game.state !== 'inventory') return;
    this.ui.closeInvScreen();
    this.ui.clear();
    this.game.state = 'playing';
    this.input.enabled = true;
    this.input.lock();
    this.refreshHud();
  }
  saveGame(toast) { return this.game.save(toast); }

  // ---------- sobrevivência ----------
  showDeath(msg) {
    const g = this.game;
    if (g.state === 'inventory') { this.ui.closeInvScreen(); }
    g.state = 'dead';
    g.breaking = g.placing = false; g.eating = null; g.mining = null; g.cracks.hide();
    this.input.enabled = false;
    this.input.unlock();
    this.input.resetTouchState();
    this.refreshHud();
    this.ui.death(msg);
  }
  respawn() {
    const g = this.game;
    g.stats.respawn();
    this.ui.clear();
    g.state = 'playing';
    this.input.enabled = true;
    this.input.lock();
    g.last = performance.now();
    this.refreshHud();
    this.updateStatsHud();
  }
  updateStatsHud() {
    const g = this.game;
    this.ui.updateStats(g);
    const hurt = g.stats.hurtFlash > 0;
    if (this._hurt !== hurt) { this._hurt = hurt; document.body.classList.toggle('hurt', hurt); }
    if (this.ui.invScreen && g.state === 'inventory') this.ui.invScreen.tick();
  }
  sleepFade(done) {
    const g = this.game;
    const veil = document.createElement('div');
    veil.className = 'sleep-veil';
    veil.textContent = 'Zzz…';
    document.body.append(veil);
    g.state = 'paused';
    this.input.enabled = false;
    this.refreshHud();
    requestAnimationFrame(() => veil.classList.add('on'));
    setTimeout(() => {
      done();
      veil.classList.remove('on');
      setTimeout(() => veil.remove(), 900);
      g.state = 'playing';
      this.input.enabled = true;
      g.last = performance.now();
      this.refreshHud();
    }, 1800);
  }

  async exitToTitle() {
    const g = this.game;
    const choice = await this.ui.dialog({
      title: 'Salvar o progresso?',
      text: 'Deseja salvar seu progresso antes de sair para o menu?',
      buttons: [
        { label: '💾 Salvar e sair', value: 'save', cls: 'primary' },
        { label: 'Sair sem salvar', value: 'nosave', cls: 'danger' },
        { label: 'Cancelar', value: 'cancel' },
      ],
    });
    if (choice === 'cancel' || !choice) return;
    if (g.state === 'dead') { g.stats.respawn(); g.state = 'paused'; }
    if (choice === 'save') {
      const ok = await g.save(true);
      if (!ok) return;
    } else if (g.meta && !g.meta.savedOnce) {
      await this.storage.deleteWorld(g.meta.id).catch(() => {});
    }
    // o mundo atual vira o fundo do menu
    const p = g.player;
    g.panoramaPos = { x: p.pos.x, y: p.pos.y + p.eye + 1, z: p.pos.z };
    g.panoramaYaw = p.yaw;
    g.meta = null;
    g.state = 'menu';
    g.weather.mesh.visible = false;
    g.weather.raining = false; g.weather.rain = 0;
    this.sound.setRain(0);
    g.redstone.reset();
    for (const m of [...g.mobs.list]) if (m.T.hostile) g.mobs.remove(m);
    g.drops.clear(); g.cracks.hide(); g.mining = null; g.eating = null;
    this.input.enabled = false;
    this.input.unlock();
    this.refreshHud();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    this.ui.title();
  }

  // ------------------------------------------------------------
  applyBodyClasses() {
    const b = document.body.classList;
    b.toggle('touch-mode', this.settings.get('controls') === 'touch');
    b.toggle('aim-crosshair', this.settings.get('aimMode') === 'crosshair');
  }

  refreshHud() {
    const st = this.game.state;
    const inGame = st === 'playing' || st === 'paused' || st === 'inventory' || st === 'dead';
    this.hud.classList.toggle('hidden', st !== 'playing' || this.game.hudHidden);
    document.body.classList.toggle('playing', st === 'playing');
    const touch = this.settings.get('controls') === 'touch';
    this.touchUi.classList.toggle('hidden', !(st === 'playing' && touch));
    this.fpsEl.classList.toggle('hidden', !this.settings.get('showFps'));
    this.setFlyingClass(this.game.player.flying);
    if (inGame) { this.ui.updateHotbar(this.game.inv, this.game.selected); this.ui.updateStats(this.game); }
    document.body.classList.toggle('survival', this.game.mode === 'survival');
    if (!inGame) this.setWaterOverlay(0);
  }
  setFlyingClass(f) {
    if (this._fly === f) return;
    this._fly = f;
    document.body.classList.toggle('flying', f);
    this.flyEl.classList.toggle('hidden', !f);
  }
  setWaterOverlay(id) {
    if (this._water === id) return;
    this._water = id;
    this.waterOverlay.style.display = id ? 'block' : 'none';
    this.waterOverlay.classList.toggle('lava', id === 41);
  }
  updateFps(fps) { if (this.settings.get('showFps')) this.fpsEl.textContent = fps + ' quadros/s'; }

  updateClickHint() {
    const need = this.game.state === 'playing' && this.settings.get('controls') !== 'touch' && !this.input.locked();
    if (need && !this.clickHint) {
      this.clickHint = this.ui.toast('🖱 Clique na tela para controlar a câmera', 0);
    } else if (!need && this.clickHint) { this.clickHint.remove(); this.clickHint = null; }
  }

  onSetting(k, v) {
    switch (k) {
      case 'renderDistance': this.world.setRadius(v); break;
      case 'fov': this.renderer.camera.fov = v; this.renderer.camera.updateProjectionMatrix(); break;
      case 'brightness': this.renderer.setBrightness(v); break;
      case 'resolution': this.renderer.pixelRatioCap = v; this.renderer.resize(); break;
      case 'fancyLeaves': this.world.setFancyLeaves(v); break;
      case 'clouds': this.renderer.settings.clouds = v; break;
      case 'controls':
        this.applyBodyClasses();
        this.applyQualityLimits();
        this.game.player.autoJump = v === 'touch' && this.settings.get('autoJump');
        this.refreshHud();
        break;
      case 'aimMode': this.applyBodyClasses(); break;
      case 'autoJump': this.game.player.autoJump = v && this.settings.get('controls') === 'touch'; break;
      case 'volume': case 'music': this.sound.applyVolume(); break;
      case 'guiScale': this.ui.updateScale(); break;
      case 'showFps': this.refreshHud(); break;
      case 'quality':
        applyPreset(this.settings, v);
        this.applyQualityLimits();
        if (this.ui.current === 'options') this.ui.options(this.game.state === 'paused' ? 'pause' : 'title');
        break;
      case 'mobs': if (!v) this.game.mobs.clearNatural(); break;
    }
  }
}

function fail(msg) {
  const el = document.getElementById('boot-error');
  el.innerHTML = msg;
  el.classList.remove('hidden');
}

(async () => {
  try {
    const test = document.createElement('canvas');
    if (!test.getContext('webgl2')) {
      fail('Seu navegador não suporta WebGL 2, necessário para o Amelie\'s World.<br>Atualize o navegador (Chrome, Edge, Safari 15+ ou Firefox).');
      return;
    }
    const app = new App();
    window.amelie = app; // útil para depuração/testes
    await app.boot();
  } catch (e) {
    console.error(e);
    fail('Ocorreu um erro ao iniciar o jogo. Recarregue a página; se continuar, atualize o navegador.<br><small>Detalhe técnico: ' + String(e && e.message || e) + '</small>');
  }
})();
