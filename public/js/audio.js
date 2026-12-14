// =============================================================
//  Áudio sintetizado (Web Audio): sons de blocos, passos, cliques
//  e uma música ambiente generativa e calma. Nenhum arquivo de som.
// =============================================================

export class Sound {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.musicTimer = null;
    this.musicOn = false;
  }

  // Precisa ser chamado dentro de um gesto do usuário (toque/clique)
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.sfx = this.ctx.createGain();
      this.sfx.connect(this.master);
      this.musicGain = this.ctx.createGain();
      this.musicGain.connect(this.master);
      // eco suave para a música
      this.delay = this.ctx.createDelay(2);
      this.delay.delayTime.value = 0.42;
      this.fb = this.ctx.createGain(); this.fb.gain.value = 0.38;
      this.wet = this.ctx.createGain(); this.wet.gain.value = 0.35;
      this.delay.connect(this.fb); this.fb.connect(this.delay);
      this.delay.connect(this.wet); this.wet.connect(this.musicGain);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.applyVolume();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  applyVolume() {
    if (!this.ctx) return;
    this.sfx.gain.value = this.settings.get('volume');
    this.musicGain.gain.value = this.settings.get('music') * 0.55;
  }

  // ---------- Blocos ----------
  noiseHit({ type = 'bandpass', freq = 1000, q = 1, dur = 0.12, gain = 0.4, rate = 1, delay = 0 }) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noise; src.playbackRate.value = rate;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.sfx);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
  }
  tone({ freq = 440, dur = 0.1, gain = 0.2, type = 'sine', delay = 0, slide = 1 }) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.sfx);
    o.start(t); o.stop(t + dur + 0.05);
  }

  block(material, action = 'place') {
    if (!this.ensure()) return;
    const big = action === 'break' ? 1.4 : action === 'step' ? 0.35 : 1;
    const v = 0.9 + Math.random() * 0.2;
    switch (material) {
      case 'wood':
        this.noiseHit({ freq: 650 * v, q: 2.5, dur: 0.11 * big, gain: 0.5 * big });
        this.tone({ freq: 190 * v, dur: 0.09 * big, gain: 0.25 * big, type: 'triangle', slide: 0.7 });
        break;
      case 'grass':
        for (let i = 0; i < 3; i++) this.noiseHit({ type: 'highpass', freq: 2200 * v, q: 0.7, dur: 0.06 * big, gain: 0.25 * big, delay: i * 0.025 });
        break;
      case 'gravel': case 'sand': case 'snow': {
        const f = material === 'snow' ? 2600 : material === 'sand' ? 1700 : 1100;
        for (let i = 0; i < 4; i++) this.noiseHit({ type: 'lowpass', freq: f * v, q: 0.6, dur: 0.05 * big, gain: 0.35 * big, delay: i * 0.022 });
        break;
      }
      case 'glass':
        if (action === 'break') {
          this.noiseHit({ type: 'highpass', freq: 3500, q: 0.5, dur: 0.35, gain: 0.35 });
          for (let i = 0; i < 4; i++) this.tone({ freq: 2200 + Math.random() * 2600, dur: 0.15, gain: 0.06, delay: i * 0.04 });
        } else this.noiseHit({ freq: 2200 * v, q: 1.5, dur: 0.08 * big, gain: 0.4 * big });
        break;
      case 'wool':
        this.noiseHit({ type: 'lowpass', freq: 520 * v, q: 0.5, dur: 0.12 * big, gain: 0.5 * big });
        break;
      case 'metal':
        this.noiseHit({ freq: 2400 * v, q: 3, dur: 0.1 * big, gain: 0.35 * big });
        this.tone({ freq: 880 * v, dur: 0.25 * big, gain: 0.07 * big, type: 'triangle' });
        this.tone({ freq: 1320 * v, dur: 0.2 * big, gain: 0.05 * big });
        break;
      case 'water':
        this.noiseHit({ type: 'lowpass', freq: 700 * v, q: 1, dur: 0.25 * big, gain: 0.35 * big });
        break;
      default: // pedra
        this.noiseHit({ freq: 1500 * v, q: 0.9, dur: 0.1 * big, gain: 0.5 * big });
        this.tone({ freq: 110 * v, dur: 0.07 * big, gain: 0.3 * big, type: 'sine', slide: 0.6 });
    }
  }

  click() {
    if (!this.ensure()) return;
    this.tone({ freq: 1700, dur: 0.025, gain: 0.12, type: 'square', slide: 0.5 });
    this.noiseHit({ type: 'highpass', freq: 4000, dur: 0.02, gain: 0.12 });
  }
  pop() {
    if (!this.ensure()) return;
    this.tone({ freq: 600, dur: 0.06, gain: 0.12, type: 'sine', slide: 1.8 });
  }
  splash() {
    if (!this.ensure()) return;
    this.noiseHit({ type: 'lowpass', freq: 1200, q: 0.8, dur: 0.4, gain: 0.35 });
  }


  // ---------- Sobrevivência ----------
  hurt() {
    if (!this.ensure()) return;
    this.tone({ freq: 420, dur: 0.18, gain: 0.25, type: 'triangle', slide: 0.55 });
    this.noiseHit({ type: 'lowpass', freq: 900, dur: 0.12, gain: 0.25 });
  }
  eat() {
    if (!this.ensure()) return;
    for (let i = 0; i < 2; i++) this.noiseHit({ type: 'bandpass', freq: 900 + Math.random() * 600, q: 2, dur: 0.06, gain: 0.3, delay: i * 0.05 });
  }
  burp() {
    if (!this.ensure()) return;
    this.tone({ freq: 160, dur: 0.25, gain: 0.18, type: 'sawtooth', slide: 0.8 });
  }
  bow() {
    if (!this.ensure()) return;
    this.noiseHit({ type: 'highpass', freq: 1800, dur: 0.15, gain: 0.25 });
    this.tone({ freq: 520, dur: 0.08, gain: 0.08, type: 'triangle', slide: 0.6 });
  }

  // ---------- Novos sons ----------
  door(open, iron) {
    if (!this.ensure()) return;
    if (iron) { this.noiseHit({ freq: 900, q: 2, dur: 0.25, gain: 0.35 }); this.tone({ freq: 160, dur: 0.3, gain: 0.15, type: 'triangle', slide: open ? 1.3 : 0.7 }); }
    else { this.noiseHit({ freq: 500, q: 3, dur: 0.18, gain: 0.4 }); this.tone({ freq: open ? 320 : 220, dur: 0.22, gain: 0.08, type: 'sawtooth', slide: open ? 1.4 : 0.7 }); }
  }
  fuse() {
    if (!this.ensure()) return;
    this.noiseHit({ type: 'highpass', freq: 3000, q: 0.5, dur: 1.2, gain: 0.18 });
  }
  explosion() {
    if (!this.ensure()) return;
    this.noiseHit({ type: 'lowpass', freq: 600, q: 0.7, dur: 1.4, gain: 0.9, rate: 0.5 });
    this.tone({ freq: 70, dur: 1.0, gain: 0.5, type: 'sine', slide: 0.4 });
  }
  thunder() {
    if (!this.ensure()) return;
    this.noiseHit({ type: 'lowpass', freq: 260, q: 0.6, dur: 3.2, gain: 0.7, rate: 0.35 });
    this.noiseHit({ type: 'lowpass', freq: 900, q: 0.6, dur: 0.6, gain: 0.25, rate: 0.6 });
  }
  // Sons das criaturas (sintetizados): idle, hurt, death
  mob(type, kind, vol = 1) {
    if (!this.ensure() || vol <= 0.02) return;
    const v = vol * (kind === 'hurt' ? 1.2 : 0.9);
    const c = this.ctx, t = c.currentTime;
    const voice = (f0, f1, dur, type = 'sawtooth', g = 0.12, lp = 900, vib = 0) => {
      const o = c.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp;
      const gn = c.createGain();
      gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(g * v, t + 0.03); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      if (vib) { const l = c.createOscillator(); l.frequency.value = vib; const lg = c.createGain(); lg.gain.value = f0 * 0.08; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur); }
      o.connect(fl); fl.connect(gn); gn.connect(this.sfx); o.start(t); o.stop(t + dur + 0.05);
    };
    const r = 0.9 + Math.random() * 0.2;
    if (type === 'pig') voice(200 * r, 140 * r, kind === 'hurt' ? 0.25 : 0.35, 'sawtooth', 0.14, 700, 28);
    else if (type === 'cow') voice(150 * r, 105 * r, kind === 'hurt' ? 0.4 : 0.9, 'sawtooth', 0.16, 600, 5);
    else if (type === 'sheep') voice(330 * r, 300 * r, kind === 'hurt' ? 0.3 : 0.6, 'sawtooth', 0.11, 1400, 22);
    else if (type === 'zombie') voice(120 * r, 85 * r, kind === 'hurt' ? 0.35 : 0.9, 'sawtooth', 0.15, 500, 7);
    else if (type === 'skeleton') { for (let i = 0; i < 4; i++) this.noiseHit({ type: 'bandpass', freq: 2200 + Math.random() * 800, q: 6, dur: 0.04, gain: 0.18 * v, delay: i * 0.06 }); }
    else if (type === 'spider') this.noiseHit({ type: 'highpass', freq: 2500, dur: kind === 'hurt' ? 0.2 : 0.45, gain: 0.12 * v });
    else if (type === 'bomber') this.noiseHit({ type: 'bandpass', freq: 600, q: 1, dur: 0.25, gain: 0.08 * v });
    else { for (let i = 0; i < (kind === 'hurt' ? 1 : 3); i++) { const tt = i * 0.09; this.tone({ freq: 1100 * r, dur: 0.05, gain: 0.08 * v, type: 'square', delay: tt, slide: 0.7 }); } }
    if (kind === 'death') this.noiseHit({ type: 'highpass', freq: 1500, dur: 0.3, gain: 0.15 * v });
  }
  // Chuva contínua (ruído filtrado), nível 0..1
  setRain(level) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (!this.rainSrc && level > 0.01) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise; src.loop = true;
      const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1600; f.Q.value = 0.4;
      const g = this.ctx.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(this.sfx); src.start();
      this.rainSrc = src; this.rainGain = g;
    }
    if (this.rainGain) this.rainGain.gain.setTargetAtTime(level * 0.22, this.ctx.currentTime, 0.3);
  }

  // ---------- Música ambiente generativa ----------
  startMusic(initialDelay = 4) {
    if (this.musicOn) return;
    this.musicOn = true;
    this.scheduleNextPiece(initialDelay);
  }
  stopMusic() {
    this.musicOn = false;
    clearTimeout(this.musicTimer);
  }
  scheduleNextPiece(sec) {
    clearTimeout(this.musicTimer);
    this.musicTimer = setTimeout(() => {
      if (!this.musicOn) return;
      if (this.ctx && this.settings.get('music') > 0 && this.ctx.state === 'running') this.playPiece();
      this.scheduleNextPiece(90 + Math.random() * 120);
    }, sec * 1000);
  }
  pianoNote(midi, t, vel = 0.2, len = 3) {
    const c = this.ctx;
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.015);
    g.gain.exponentialRampToValueAtTime(vel * 0.35, t + 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    const o1 = c.createOscillator(); o1.type = 'sine'; o1.frequency.value = f;
    const o2 = c.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f * 2.001;
    const g2 = c.createGain(); g2.gain.value = 0.18;
    o1.connect(g); o2.connect(g2); g2.connect(g);
    g.connect(lp); lp.connect(this.musicGain); lp.connect(this.delay);
    o1.start(t); o2.start(t); o1.stop(t + len + 0.1); o2.stop(t + len + 0.1);
  }
  playPiece() {
    const c = this.ctx;
    // escalas suaves (dó maior / lá menor pentatônica com acordes)
    const keys = [[60, 62, 64, 67, 69, 72, 74, 76], [57, 60, 62, 64, 67, 69, 72], [55, 59, 62, 64, 67, 71, 74]];
    const scale = keys[Math.floor(Math.random() * keys.length)];
    const chords = [[48, 55, 64], [45, 52, 60], [41, 48, 57], [43, 50, 59]];
    let t = c.currentTime + 0.5;
    const bars = 10 + Math.floor(Math.random() * 8);
    for (let b = 0; b < bars; b++) {
      const ch = chords[(b + Math.floor(Math.random() * 2)) % chords.length];
      ch.forEach((n, i) => this.pianoNote(n, t + i * 0.08, 0.07, 5));
      const notes = 2 + Math.floor(Math.random() * 4);
      let tt = t;
      for (let k = 0; k < notes; k++) {
        tt += 0.5 + Math.random() * 1.1;
        this.pianoNote(scale[Math.floor(Math.random() * scale.length)], tt, 0.09 + Math.random() * 0.05, 3.5);
      }
      t += 4 + Math.random() * 1.5;
    }
  }
}
