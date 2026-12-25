// ============================================================
// NIGHTFALL — live environment
// Keeps the night alive: drifting clouds, star twinkle, moon
// breathing, wind gusts that lean the rain, slow fog pulses and
// occasional lightning (screen flash + exposure/hemisphere spike).
// ============================================================
import * as THREE from 'three';
import { WORLD } from '../config.js';

// exposure/hemisphere keyframes for one strike [t seconds, value 0..1]
const STRIKE_KF = [[0, 0.95], [0.06, 0.12], [0.13, 0.62], [0.22, 0.05], [0.34, 0]];

function kfValue(t) {
  if (t <= STRIKE_KF[0][0]) return STRIKE_KF[0][1];
  for (let i = 1; i < STRIKE_KF.length; i++) {
    if (t < STRIKE_KF[i][0]) {
      const [t0, v0] = STRIKE_KF[i - 1];
      const [t1, v1] = STRIKE_KF[i];
      return v0 + (v1 - v0) * ((t - t0) / (t1 - t0));
    }
  }
  return 0;
}

export class Environment {
  constructor(world, renderer) {
    this.world = world;
    this.renderer = renderer;
    this.wind = new THREE.Vector3(2.4, 0, 1.1);
    this.gust = 0.5;
    this.fogBase = WORLD.fogDensity;
    this.baseExposure = renderer.toneMappingExposure;
    this.baseHemi = world.hemi ? world.hemi.intensity : 0.75;

    // auto-strikes are disabled under ?nolock (deterministic test runs)
    this.autoStrike = !new URLSearchParams(location.search).has('nolock');
    this.nextStrike = 12 + Math.random() * 20;
    this.striking = false;
    this.strikeT = 0;

    // full-screen flash (created once, sits above grain/vignette)
    let el = document.getElementById('lightning-flash');
    if (!el) {
      el = document.createElement('div');
      el.id = 'lightning-flash';
      Object.assign(el.style, {
        position: 'fixed', inset: '0', background: '#dfe9ff',
        opacity: '0', pointerEvents: 'none', zIndex: '7',
        mixBlendMode: 'screen',
      });
      document.body.appendChild(el);
    }
    this.flashEl = el;
  }

  // manual trigger (debug hook / screenshots)
  strike() {
    this.striking = true;
    this.strikeT = 0;
  }

  update(dt, time) {
    const w = this.world;

    // ---- wind gusts (0..1): layered sines so squalls roll through ----
    this.gust = 0.5 + 0.5 * Math.sin(time * 0.11 + 1.7) * Math.sin(time * 0.043);
    this.wind.set(2.4 + this.gust * 2.8, 0, 1.1 + this.gust * 1.5);

    // ---- drifting sky + slow parallax star rotation ----
    if (w.skyDome) w.skyDome.rotation.y += dt * 0.006 * (1 + this.gust * 0.6);
    if (w.stars) {
      w.stars.rotation.y += dt * 0.0035;
      const t = time;
      w.stars.material.opacity =
        0.55 + 0.3 * (0.5 + 0.5 * Math.sin(t * 1.7)) * (0.6 + 0.4 * Math.sin(t * 3.3 + 2));
    }

    // ---- moon halo breathing ----
    if (w.moonHalo) w.moonHalo.material.opacity = 0.28 + 0.08 * Math.sin(time * 0.35);

    // ---- slow fog pulse (the mist "breathes") ----
    if (w.scene.fog) w.scene.fog.density = this.fogBase * (1 + 0.05 * Math.sin(time * 0.09));

    // ---- lightning scheduler ----
    if (this.autoStrike && !this.striking) {
      this.nextStrike -= dt;
      if (this.nextStrike <= 0) {
        this.strike();
        this.nextStrike = 16 + Math.random() * 26;
      }
    }

    if (this.striking) {
      this.strikeT += dt;
      const v = kfValue(this.strikeT);
      this.flashEl.style.opacity = v.toFixed(3);
      this.renderer.toneMappingExposure = this.baseExposure + v * 1.1;
      if (w.hemi) w.hemi.intensity = this.baseHemi + v * 2.6;
      if (this.strikeT >= STRIKE_KF[STRIKE_KF.length - 1][0]) {
        this.striking = false;
        this.flashEl.style.opacity = '0';
        this.renderer.toneMappingExposure = this.baseExposure;
        if (w.hemi) w.hemi.intensity = this.baseHemi;
      }
    }
  }
}
