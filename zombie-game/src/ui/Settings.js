// ============================================================
// Settings — graphics / controls / physics / audio
// Live-applies to renderer, world, player, touch and audio;
// persisted to localStorage. Guarded everywhere so headless
// test stubs (no localStorage / DOM) fall back to defaults.
// ============================================================

const KEY = 'zombie-shinu-settings-v1';

export const DEFAULT_SETTINGS = {
  quality: 'ultra',
  pixelRatio: 2,
  shadows: true,
  shadowSize: 4096,
  anisotropy: 16,
  exposure: 1.4,
  fogDensity: 0.0115,
  mouseSens: 1,
  touchSens: 1,
  invertY: false,
  fov: 74,
  volume: 0.85,
  gravity: 1,
};

const PRESETS = {
  ultra: { pixelRatio: 2, shadows: true, shadowSize: 4096, anisotropy: 16, exposure: 1.4, fogDensity: 0.0115 },
  high: { pixelRatio: 1.75, shadows: true, shadowSize: 2048, anisotropy: 8, exposure: 1.35, fogDensity: 0.0125 },
  medium: { pixelRatio: 1.25, shadows: true, shadowSize: 2048, anisotropy: 4, exposure: 1.3, fogDensity: 0.014 },
  low: { pixelRatio: 1, shadows: false, shadowSize: 1024, anisotropy: 2, exposure: 1.25, fogDensity: 0.016 },
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch (e) {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage unavailable */ }
}

function eachMaterial(root, fn) {
  const seen = new Set();
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!seen.has(m)) { seen.add(m); fn(m); }
    }
  });
}

let _shadowEnabled = null;

export function applySettings(ctx, s) {
  if (!ctx || !ctx.renderer) return;
  const { renderer, camera, scene, world, player, audio } = ctx;
  const env = typeof ctx.env === 'function' ? ctx.env() : ctx.env;
  const touch = ctx.touch;

  // --- resolution / pixel ratio ---
  try {
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    renderer.setPixelRatio(Math.min(dpr, s.pixelRatio));
    if (typeof window !== 'undefined') renderer.setSize(window.innerWidth, window.innerHeight);
  } catch (e) { /* headless stub */ }

  // --- exposure / fog ---
  renderer.toneMappingExposure = s.exposure;
  if (env) env.baseExposure = s.exposure;
  if (scene && scene.fog) scene.fog.density = s.fogDensity;
  if (env) env.fogBase = s.fogDensity;

  // --- shadows ---
  const wantShadows = !!s.shadows && !!ctx.gpuShadows;
  if (world && world.moonLight) {
    const ml = world.moonLight;
    ml.castShadow = wantShadows;
    if (ml.shadow.mapSize.x !== s.shadowSize) {
      ml.shadow.mapSize.set(s.shadowSize, s.shadowSize);
      if (ml.shadow.map) { ml.shadow.map.dispose(); ml.shadow.map = null; }
    }
  }
  if (renderer.shadowMap && renderer.shadowMap.enabled !== wantShadows) {
    renderer.shadowMap.enabled = wantShadows;
    if (scene) eachMaterial(scene, (m) => { m.needsUpdate = true; });
  }
  _shadowEnabled = wantShadows;

  // --- texture anisotropy (all maps currently in the scene) ---
  if (scene) {
    const texSeen = new Set();
    eachMaterial(scene, (m) => {
      for (const key of ['map', 'normalMap', 'roughnessMap', 'alphaMap', 'bumpMap', 'emissiveMap']) {
        const t = m[key];
        if (t && !texSeen.has(t)) {
          texSeen.add(t);
          t.anisotropy = s.anisotropy;
          t.needsUpdate = true;
        }
      }
    });
  }

  // --- camera FOV ---
  if (camera) {
    camera.fov = s.fov;
    camera.updateProjectionMatrix();
  }
  if (player) player.baseFov = s.fov;

  // --- controls / physics ---
  if (player) {
    player.sensMul = s.mouseSens;
    player.invertY = !!s.invertY;
    player.gravityMul = s.gravity;
  }
  if (touch) touch.sensMul = s.touchSens;

  // --- audio ---
  if (audio && typeof audio.setVolume === 'function') audio.setVolume(s.volume);
}

const RANGES = [
  ['set-exposure', 'exposure', (v) => v.toFixed(2)],
  ['set-fog', 'fogDensity', (v) => v.toFixed(4)],
  ['set-mouse', 'mouseSens', (v) => v.toFixed(2) + 'x'],
  ['set-touch', 'touchSens', (v) => v.toFixed(2) + 'x'],
  ['set-fov', 'fov', (v) => Math.round(v) + '°'],
  ['set-gravity', 'gravity', (v) => v.toFixed(2) + 'x'],
  ['set-volume', 'volume', (v) => Math.round(v * 100) + '%'],
];

const SELECTS = [
  ['set-pixelratio', 'pixelRatio', parseFloat],
  ['set-shadows', 'shadows', (v) => v === 'on'],
  ['set-shadowres', 'shadowSize', (v) => parseInt(v, 10)],
  ['set-aniso', 'anisotropy', (v) => parseInt(v, 10)],
];

export function initSettings(ctx) {
  const settingsEl = document.getElementById('settings');
  const current = loadSettings();
  const byId = (id) => document.getElementById(id);

  function refreshInputs() {
    for (const [id, key, fmt] of RANGES) {
      const el = byId(id);
      if (el) el.value = current[key];
      const lab = byId(id + '-val');
      if (lab) lab.textContent = fmt(current[key]);
    }
    for (const [id, key] of SELECTS) {
      const el = byId(id);
      if (el) el.value = key === 'shadows' ? (current[key] ? 'on' : 'off') : String(current[key]);
    }
    const q = byId('set-quality');
    if (q) q.value = current.quality;
    const inv = byId('set-invert');
    if (inv) inv.checked = !!current.invertY;
  }

  function commit(manual = true) {
    if (manual && current.quality !== 'custom') {
      current.quality = 'custom';
      const q = byId('set-quality');
      if (q) q.value = 'custom';
    }
    applySettings(ctx, current);
    saveSettings(current);
  }

  // quality preset
  const qualityEl = byId('set-quality');
  if (qualityEl) {
    qualityEl.addEventListener('change', () => {
      const preset = PRESETS[qualityEl.value];
      current.quality = qualityEl.value;
      if (preset) Object.assign(current, preset);
      refreshInputs();
      applySettings(ctx, current);
      saveSettings(current);
    });
  }

  for (const [id, key, fmt] of RANGES) {
    const el = byId(id);
    if (!el) continue;
    el.addEventListener('input', () => {
      current[key] = parseFloat(el.value);
      const lab = byId(id + '-val');
      if (lab) lab.textContent = fmt(current[key]);
      commit();
    });
  }
  for (const [id, key, parse] of SELECTS) {
    const el = byId(id);
    if (!el) continue;
    el.addEventListener('change', () => {
      current[key] = parse(el.value);
      commit();
    });
  }
  const invEl = byId('set-invert');
  if (invEl) {
    invEl.addEventListener('change', () => {
      current.invertY = !!invEl.checked;
      commit();
    });
  }

  const resetEl = byId('btn-settings-reset');
  if (resetEl) {
    resetEl.addEventListener('click', () => {
      Object.assign(current, { ...DEFAULT_SETTINGS });
      refreshInputs();
      applySettings(ctx, current);
      saveSettings(current);
    });
  }
  const closeEl = byId('btn-settings-close');
  if (closeEl) {
    closeEl.addEventListener('click', () => { if (ctx.ui) ctx.ui.hideSettings(); });
  }
  const open = () => {
    refreshInputs();
    if (ctx.ui) ctx.ui.showSettings();
  };
  for (const id of ['btn-settings', 'btn-pause-settings']) {
    const b = byId(id);
    if (b) b.addEventListener('click', open);
  }

  // ESC closes settings first (capture phase, before the game's own
  // ESC-to-resume handler sees it)
  if (settingsEl) {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !settingsEl.classList.contains('hidden')) {
        e.preventDefault();
        e.stopPropagation();
        if (ctx.ui) ctx.ui.hideSettings();
      }
    }, true);
  }

  refreshInputs();
  applySettings(ctx, current);
  return { settings: current, refresh: refreshInputs, apply: () => applySettings(ctx, current) };
}
