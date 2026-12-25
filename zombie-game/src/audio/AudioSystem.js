// ============================================================
// NIGHTFALL — fully procedural audio (WebAudio, zero assets)
// ============================================================

export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.ambientBus = null;
    this.started = false;
    this.volume = 0.85;
    this._noiseBuf = null;
    this._groanTimer = 0;
    this._ambientNodes = [];
  }

  // Must be called from a user gesture.
  init() {
    if (this.started) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();

    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);

    // Simple space: dry + a short generated reverb.
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = 1;
    const conv = this.ctx.createConvolver();
    conv.buffer = this._impulse(1.4, 2.6);
    const wet = this.ctx.createGain();
    wet.gain.value = 0.22;
    this.sfxBus.connect(this.master);
    this.sfxBus.connect(conv);
    conv.connect(wet);
    wet.connect(this.master);

    this.ambientBus = this.ctx.createGain();
    this.ambientBus.gain.value = 0.5;
    this.ambientBus.connect(this.master);

    this._noiseBuf = this._whiteNoiseBuffer();
    this.started = true;
    this._startAmbience();
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  // ---------- helpers ----------
  _whiteNoiseBuffer() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  _impulse(seconds, decay) {
    const rate = this.ctx.sampleRate;
    const len = rate * seconds;
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return buf;
  }

  _noise({ dur = 0.2, gain = 0.5, type = 'lowpass', freq = 2000, q = 1, freqEnd = null, dest = null, when = 0, pan = 0 }) {
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const flt = this.ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.setValueAtTime(freq, t);
    flt.Q.value = q;
    if (freqEnd != null) flt.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = g;
    if (pan !== 0 && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p); node = p;
    }
    src.connect(flt); flt.connect(g);
    node.connect(dest || this.sfxBus);
    src.start(t); src.stop(t + dur + 0.05);
    return { t, g, flt };
  }

  _tone({ f0 = 220, f1 = null, dur = 0.15, gain = 0.3, type = 'sine', dest = null, when = 0 }) {
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 != null) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
    return { t, g, o };
  }

  // 3D positioned source helper: returns input node routed through a panner.
  _panner(x, y, z) {
    if (!this.ctx.createPanner) return this.sfxBus;
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 6;
    p.maxDistance = 90;
    p.rolloffFactor = 1.1;
    try {
      p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z;
    } catch {
      p.setPosition(x, y, z);
    }
    p.connect(this.sfxBus);
    return p;
  }

  // ---------- weapon sounds ----------
  shot(kind, pos = null) {
    if (!this.started) return;
    const dest = pos ? this._panner(pos.x, pos.y, pos.z) : this.sfxBus;
    switch (kind) {
      case 'pistol':
        this._noise({ dur: 0.16, gain: 0.5, type: 'bandpass', freq: 1600, freqEnd: 500, q: 0.9, dest });
        this._tone({ f0: 190, f1: 60, dur: 0.12, gain: 0.5, type: 'square', dest });
        break;
      case 'shotgun':
        this._noise({ dur: 0.42, gain: 0.85, type: 'lowpass', freq: 3400, freqEnd: 260, q: 0.7, dest });
        this._tone({ f0: 120, f1: 38, dur: 0.3, gain: 0.75, type: 'sawtooth', dest });
        this._noise({ dur: 0.09, gain: 0.5, type: 'highpass', freq: 3000, dest, when: 0.005 });
        break;
      case 'smg':
        this._noise({ dur: 0.09, gain: 0.36, type: 'bandpass', freq: 2200, freqEnd: 800, q: 1.1, dest });
        this._tone({ f0: 230, f1: 90, dur: 0.06, gain: 0.34, type: 'square', dest });
        break;
      case 'rifle':
        this._noise({ dur: 0.18, gain: 0.6, type: 'bandpass', freq: 1400, freqEnd: 420, q: 0.8, dest });
        this._tone({ f0: 165, f1: 52, dur: 0.15, gain: 0.55, type: 'sawtooth', dest });
        break;
      case 'melee':
        this._noise({ dur: 0.12, gain: 0.4, type: 'lowpass', freq: 900, freqEnd: 200, dest });
        break;
    }
  }

  dryFire() {
    if (!this.started) return;
    this._noise({ dur: 0.04, gain: 0.25, type: 'highpass', freq: 2500 });
    this._tone({ f0: 900, f1: 700, dur: 0.04, gain: 0.12, type: 'square' });
  }

  reload(stage) {
    if (!this.started) return;
    // stages: 'out' (mag release), 'in' (mag in), 'bolt'
    if (stage === 'out') this._noise({ dur: 0.08, gain: 0.3, type: 'bandpass', freq: 2600, q: 3 });
    if (stage === 'in') {
      this._noise({ dur: 0.07, gain: 0.34, type: 'bandpass', freq: 1800, q: 3 });
      this._tone({ f0: 320, f1: 180, dur: 0.05, gain: 0.2, type: 'square' });
    }
    if (stage === 'bolt') {
      this._noise({ dur: 0.05, gain: 0.3, type: 'bandpass', freq: 3200, q: 4 });
      this._noise({ dur: 0.07, gain: 0.3, type: 'bandpass', freq: 1500, q: 3, when: 0.09 });
    }
  }

  // ---------- impacts / feedback ----------
  hitFlesh(head = false) {
    if (!this.started) return;
    this._noise({ dur: head ? 0.14 : 0.1, gain: head ? 0.6 : 0.4, type: 'lowpass', freq: head ? 700 : 950, freqEnd: 180 });
    this._tone({ f0: head ? 90 : 130, f1: 45, dur: 0.1, gain: 0.3, type: 'triangle' });
  }

  hitWorld() {
    if (!this.started) return;
    this._noise({ dur: 0.07, gain: 0.28, type: 'bandpass', freq: 3400, q: 1.4 });
  }

  playerHurt() {
    if (!this.started) return;
    this._noise({ dur: 0.3, gain: 0.5, type: 'lowpass', freq: 600, freqEnd: 140 });
    this._tone({ f0: 70, f1: 40, dur: 0.35, gain: 0.5, type: 'sawtooth' });
  }

  footstep(sprint = false) {
    if (!this.started) return;
    this._noise({ dur: 0.07, gain: sprint ? 0.16 : 0.1, type: 'lowpass', freq: 500, freqEnd: 160 });
  }

  jumpLand() {
    if (!this.started) return;
    this._noise({ dur: 0.12, gain: 0.24, type: 'lowpass', freq: 420, freqEnd: 120 });
  }

  pickup() {
    if (!this.started) return;
    this._tone({ f0: 520, f1: 780, dur: 0.12, gain: 0.22, type: 'triangle' });
    this._tone({ f0: 780, f1: 1040, dur: 0.14, gain: 0.18, type: 'sine', when: 0.08 });
  }

  waveHorn() {
    if (!this.started) return;
    this._tone({ f0: 98, f1: 92, dur: 1.6, gain: 0.34, type: 'sawtooth' });
    this._tone({ f0: 147, f1: 140, dur: 1.6, gain: 0.2, type: 'sawtooth', when: 0.05 });
    this._noise({ dur: 1.4, gain: 0.1, type: 'lowpass', freq: 400, freqEnd: 200, when: 0.1 });
  }

  waveClear() {
    if (!this.started) return;
    [392, 494, 587].forEach((f, i) =>
      this._tone({ f0: f, dur: 0.3, gain: 0.2, type: 'triangle', when: i * 0.13 }));
  }

  gameOver() {
    if (!this.started) return;
    this._tone({ f0: 130, f1: 65, dur: 2.2, gain: 0.4, type: 'sawtooth' });
    this._tone({ f0: 138, f1: 69, dur: 2.2, gain: 0.3, type: 'sawtooth', when: 0.05 });
    this._noise({ dur: 2, gain: 0.16, type: 'lowpass', freq: 500, freqEnd: 90, when: 0.2 });
  }

  // ---------- zombies (positioned) ----------
  groan(pos, pitch = 1) {
    if (!this.started) return;
    const dest = this._panner(pos.x, pos.y, pos.z);
    const base = (78 + Math.random() * 36) * pitch;
    const dur = 0.7 + Math.random() * 0.8;
    const o = this._tone({ f0: base, f1: base * (0.72 + Math.random() * 0.2), dur, gain: 0.34, type: 'sawtooth', dest });
    // roughness: fast amplitude wobble
    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine'; lfo.frequency.value = 7 + Math.random() * 6;
    const lfoG = this.ctx.createGain(); lfoG.gain.value = 0.12;
    lfo.connect(lfoG); lfoG.connect(o.g.gain);
    lfo.start(o.t); lfo.stop(o.t + dur);
    // breathy noise layer
    this._noise({ dur: dur * 0.8, gain: 0.1, type: 'bandpass', freq: base * 4, q: 2, dest, when: 0.05 });
  }

  zombieBite(pos) {
    if (!this.started) return;
    const dest = this._panner(pos.x, pos.y, pos.z);
    this._noise({ dur: 0.16, gain: 0.5, type: 'lowpass', freq: 1100, freqEnd: 300, dest });
    this._tone({ f0: 140, f1: 60, dur: 0.16, gain: 0.4, type: 'square', dest });
  }

  zombieDie(pos) {
    if (!this.started) return;
    const dest = this._panner(pos.x, pos.y, pos.z);
    this._tone({ f0: 120, f1: 46, dur: 0.65, gain: 0.4, type: 'sawtooth', dest });
    this._noise({ dur: 0.5, gain: 0.3, type: 'lowpass', freq: 800, freqEnd: 160, dest, when: 0.05 });
  }

  scream(pos) {
    if (!this.started) return;
    const dest = this._panner(pos.x, pos.y, pos.z);
    this._tone({ f0: 1380, f1: 610, dur: 0.85, gain: 0.15, type: 'sawtooth', dest });
    this._tone({ f0: 2050, f1: 880, dur: 0.7, gain: 0.07, type: 'square', dest });
    this._noise({ dur: 0.8, gain: 0.09, type: 'bandpass', freq: 3200, q: 2, dest, when: 0.02 });
  }

  // ---------- ambient bed ----------
  _startAmbience() {
    // low wind bed
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    src.loop = true;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass'; flt.frequency.value = 320; flt.Q.value = 0.4;
    const g = this.ctx.createGain(); g.gain.value = 0.05;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoG = this.ctx.createGain(); lfoG.gain.value = 0.028;
    lfo.connect(lfoG); lfoG.connect(g.gain);
    src.connect(flt); flt.connect(g); g.connect(this.ambientBus);
    src.start(); lfo.start();
    this._ambientNodes.push(src, lfo);

    // distant drone
    const drone = this.ctx.createOscillator();
    drone.type = 'sine'; drone.frequency.value = 44;
    const dg = this.ctx.createGain(); dg.gain.value = 0.035;
    drone.connect(dg); dg.connect(this.ambientBus);
    drone.start();
    this._ambientNodes.push(drone);
  }

  // Random distant zombie groans for atmosphere.
  tickAmbient(dt, listenerPos) {
    if (!this.started) return;
    this._groanTimer -= dt;
    if (this._groanTimer <= 0) {
      this._groanTimer = 4 + Math.random() * 9;
      const a = Math.random() * Math.PI * 2;
      const d = 22 + Math.random() * 45;
      this.groan(
        { x: listenerPos.x + Math.cos(a) * d, y: 1.4, z: listenerPos.z + Math.sin(a) * d },
        0.8 + Math.random() * 0.5
      );
    }
  }

  setListener(pos, forward) {
    if (!this.started) return;
    const l = this.ctx.listener;
    try {
      l.positionX.value = pos.x; l.positionY.value = pos.y; l.positionZ.value = pos.z;
      l.forwardX.value = forward.x; l.forwardY.value = forward.y; l.forwardZ.value = forward.z;
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } catch {
      if (l.setPosition) l.setPosition(pos.x, pos.y, pos.z);
      if (l.setOrientation) l.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
    }
  }
}
