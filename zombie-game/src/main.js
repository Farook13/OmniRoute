// ============================================================
// NIGHTFALL — main bootstrap & game loop
// ============================================================
import * as THREE from 'three';
import { PLAYER, SCORE } from './config.js';
import { World } from './world/World.js';
import { AudioSystem } from './audio/AudioSystem.js';
import { Effects } from './fx/Effects.js';
import { Player } from './player/Player.js';
import { WeaponSystem } from './player/Weapons.js';
import { ZombieManager } from './entities/Zombie.js';
import { WaveDirector } from './systems/WaveDirector.js';
import { Pickups } from './systems/Pickups.js';
import { UI } from './ui/UI.js';
import { TouchControls } from './input/TouchControls.js';

// -----------------------------------------------------------
// renderer / scene / camera
// -----------------------------------------------------------
const canvas = document.getElementById('game-canvas');
const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: !isCoarsePointer,      // save fill-rate on mobile GPUs
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isCoarsePointer ? 1.25 : 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.24;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(PLAYER.fov, window.innerWidth / window.innerHeight, 0.08, 500);
scene.add(camera); // required so the viewmodel (camera child) renders

const ui = new UI();
const audio = new AudioSystem();

// -----------------------------------------------------------
// staged boot so the loading bar can breathe
// -----------------------------------------------------------
const stages = [];
let stageIdx = 0;

// system references (assigned during boot)
let _world, _fx, _player, _weapons, _zombies, _waves, _pickups;

stages.push(() => ui.boot(0.1, 'GENERATING TERRAIN…'));
stages.push(() => {
  _world = new World(scene);
  ui.boot(0.45, 'BUILDING THE TOWN…');
});
stages.push(() => {
  _fx = new Effects(scene);
  ui.boot(0.6, 'LOADING EFFECTS…');
});
stages.push(() => {
  _player = new Player(camera, _world, audio);
  _weapons = new WeaponSystem({
    camera, scene, world: _world, zombies: null,
    player: _player, audio, fx: _fx,
  });
  ui.boot(0.75, 'READYING WEAPONS…');
});
stages.push(() => {
  _zombies = new ZombieManager(scene, _world, audio, _fx);
  _weapons.zombies = _zombies;
  _waves = new WaveDirector(_zombies, _world, audio);
  _pickups = new Pickups(scene, _world);
  ui.boot(0.9, 'THE DEAD ARE WAKING…');
});
stages.push(() => {
  wireCallbacks();
  setupTouch();
  ui.boot(1.0, 'PRESS DEPLOY');
  ui.hideBoot();
  state = 'menu';
  ui.showMenu();
});

let state = 'boot';   // boot | menu | playing | paused | dead

// -----------------------------------------------------------
// references (assigned during boot)
// -----------------------------------------------------------
const world = () => _world;
const fx = () => _fx;
const player = () => _player;
const weapons = () => _weapons;
const zombies = () => _zombies;
const waves = () => _waves;
const pickups = () => _pickups;

// -----------------------------------------------------------
// game session bookkeeping
// -----------------------------------------------------------
let elapsed = 0;
let menuAngle = 0;
let deadTimer = 0;

function resetSession() {
  elapsed = 0;
  deadTimer = 0;
  player().reset();
  weapons().reset();
  zombies().clear();
  pickups().clear();
  fx().clear();
  waves().reset();
  ui.clearFeed();
  ui.setHealth(PLAYER.maxHealth);
  ui.setStamina(PLAYER.staminaMax);
  ui.setScore(0);
  ui.setKills(0);
  ui.setCombo(0);
  syncWeaponUI();
}

function syncWeaponUI() {
  const w = weapons();
  ui.setAmmo(w.ammo.mag, w.ammo.reserve, w.def.name);
  ui.setWeaponSlots([...w.unlocked], w.current);
  syncTouchUI();
}

// -----------------------------------------------------------
// callbacks wiring
// -----------------------------------------------------------
function wireCallbacks() {
  const p = player();
  const w = weapons();

  // ---- input actions → weapon system ----
  p.onFirePressed = () => w.pressTrigger();
  p.onFireReleased = () => w.releaseTrigger();
  p.onReload = () => w.startReload();
  p.onWeaponSlot = (n) => w.slot(n);
  p.onWeaponCycle = (dir) => w.cycle(dir);
  p.onMelee = () => w.melee();

  p.onDamaged = () => {
    ui.damageFlash();
  };

  p.onDeath = () => {
    state = 'dead';
    deadTimer = 0;
    p.inputEnabled = false;
    if (touch) touch.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    audio.gameOver();
    ui.prompt(null);
  };

  w.onAmmoChanged = syncWeaponUI;

  w.onHit = (zombie, headshot, killed, part) => {
    ui.hitmarker(headshot);
    if (killed) {
      const gained = waves().onKill(headshot, zombie.pos);
      ui.setScore(waves().score);
      ui.setKills(w.stats.kills);
      ui.killfeed(
        `${zombie.type.toUpperCase()} ${headshot ? 'HEADSHOT' : part === 'legs' ? 'LEG HIT' : 'ELIMINATED'}  +${gained}`,
        headshot
      );
      pickups().drop(zombie.pos.clone());
    }
  };

  waves().onWaveStart = (n) => {
    ui.waveBanner(n, n === 1 ? 'They are coming' : 'Hold the line');
    ui.setScore(waves().score);
  };

  waves().onWaveCleared = (n, rewards) => {
    ui.killfeed(`WAVE ${n} CLEARED  +${SCORE.waveClear}`, false);
    ui.setScore(waves().score);
    for (const r of rewards) ui.killfeed(r, false);
    w.grantAmmo(0.6);
    p.heal(25);
  };

  waves().onWeaponUnlock = (key) => {
    w.unlock(key);
    syncWeaponUI();
    audio.pickup();
  };

  waves().onSpawnDust = (pos) => {
    fx().spawnDust(pos.clone().setY(0.4), 12, [0.3, 0.28, 0.26]);
  };

  pickups().onCollect = (type, label) => {
    if (type === 'health') {
      if (p.health >= PLAYER.maxHealth) return false;
      p.heal(30);
      ui.setHealth(p.health);
    } else {
      if (!w.grantAmmo(0.4)) return false;
    }
    audio.pickup();
    ui.killfeed(label, false);
    return true;
  };
}

// -----------------------------------------------------------
// touch controls (mobile)
// -----------------------------------------------------------
let touch = null;

function setupTouch() {
  if (!isCoarsePointer) return;
  touch = new TouchControls({
    canvas,
    player: player(),
    onPause: () => pauseGame(),
    getWeaponSlot: () => weapons().def.slot,
  });
  touch.activate();
}

function syncTouchUI() {
  if (touch) touch.syncWeapons();
}

// -----------------------------------------------------------
// pointer lock & menu flow
// -----------------------------------------------------------
// ?nolock=1 → skip pointer lock and use free-look aiming instead
// (useful for embedded previews / automated tests that block pointer lock)
const noLockMode = new URLSearchParams(location.search).has('nolock');

function lockPointer() {
  if (noLockMode) {
    player().freeLook = true;
    return;
  }
  if (player().touchMode) return;   // touch uses its own look controls
  try {
    const p = canvas.requestPointerLock();
    if (p && typeof p.catch === 'function') p.catch(() => { /* handled by pointerlockerror */ });
  } catch { /* handled by pointerlockerror */ }
}

function deploy() {
  audio.init();
  audio.resume();
  resetSession();
  ui.hideMenu();
  ui.hideGameOver();
  ui.hidePause();
  ui.showHUD();
  state = 'playing';
  player().inputEnabled = true;
  if (touch) touch.reset();
  waves().startFirstWave();
  ui.setObjective(waves().objectiveText);
  lockPointer();
  if (player().touchMode) goFullscreen();
}

// best-effort immersive fullscreen on phones (silently ignored where unsupported)
function goFullscreen() {
  try {
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req) { const r = req.call(el); if (r && r.catch) r.catch(() => {}); }
    const orient = screen.orientation && screen.orientation.lock;
    if (orient) { const o = orient.call(screen.orientation, 'landscape'); if (o && o.catch) o.catch(() => {}); }
  } catch { /* not supported */ }
}

function resumeGame() {
  if (state !== 'paused') return;
  ui.hidePause();
  state = 'playing';
  player().inputEnabled = true;
  audio.resume();
  lockPointer();
}

let lastPauseAt = 0;

function pauseGame() {
  if (state !== 'playing' || !player().alive) return;
  state = 'paused';
  lastPauseAt = Date.now();
  player().inputEnabled = false;
  if (touch) touch.reset();
  if (document.pointerLockElement) document.exitPointerLock();
  ui.showPause();
  audio.suspend();
}

function quitToMenu() {
  state = 'menu';
  player().inputEnabled = false;
  if (document.pointerLockElement) document.exitPointerLock();
  ui.hidePause();
  ui.hideGameOver();
  ui.hideHUD();
  ui.showMenu();
  audio.resume();
}

function requestResumeLock() {
  player().inputEnabled = true;
  lockPointer();
}

// pointer lock can be denied (embedded preview frames, permissions) —
// fall back to free-look mouse aiming so the game stays playable.
document.addEventListener('pointerlockerror', () => {
  if (state === 'playing' && player()) {
    player().freeLook = true;
    ui.killfeed('POINTER LOCK BLOCKED — FREE-LOOK AIM ENABLED');
  }
});

document.getElementById('btn-play').addEventListener('click', deploy);
document.getElementById('btn-resume').addEventListener('click', resumeGame);
document.getElementById('btn-restart').addEventListener('click', deploy);
document.getElementById('btn-retry').addEventListener('click', deploy);
document.getElementById('btn-quit').addEventListener('click', quitToMenu);
document.getElementById('btn-go-menu').addEventListener('click', quitToMenu);
document.getElementById('btn-how').addEventListener('click', () => ui.showControls());
document.getElementById('btn-controls-close').addEventListener('click', () => ui.hideControls());

// difficulty selector
document.querySelectorAll('.btn-diff').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.btn-diff').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    if (player()) player().difficulty = btn.dataset.diff;
  });
});

// pointer lock lost → pause (unless dead / in menu)
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && state === 'playing' && player().alive) {
    pauseGame();
  }
});

// ESC while paused → resume (key press is a user gesture)
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape') return;
  if (state === 'playing') {
    pauseGame();
  } else if (state === 'paused' && Date.now() - lastPauseAt > 400) {
    // settled pause → ESC resumes (key press counts as an engagement gesture)
    setTimeout(requestResumeLock, 60);
  }
});

// click canvas while paused → resume
canvas.addEventListener('click', () => {
  if (state === 'paused') requestResumeLock();
});

// block context menu (right click = ADS)
window.addEventListener('contextmenu', (e) => e.preventDefault());

// resize
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// -----------------------------------------------------------
// menu camera orbit
// -----------------------------------------------------------
function updateMenuCamera(dt, time) {
  menuAngle += dt * 0.06;
  const r = 26;
  camera.position.set(
    Math.cos(menuAngle) * r,
    8.5 + Math.sin(time * 0.3) * 1.2,
    Math.sin(menuAngle) * r
  );
  camera.lookAt(0, 2.5, 0);
  camera.fov = 62;
  camera.updateProjectionMatrix();
}

// -----------------------------------------------------------
// main loop
// -----------------------------------------------------------
const clock = new THREE.Clock();
let time = 0;

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  time += dt;

  // boot stages: one per frame
  if (state === 'boot') {
    if (stageIdx < stages.length) {
      stages[stageIdx++]();
    }
    renderer.render(scene, camera);
    return;
  }

  const p = player();
  const w = weapons();
  const z = zombies();
  const wav = waves();
  const pk = pickups();

  if (state === 'menu') {
    world().update(dt, time);
    updateMenuCamera(dt, time);
    audio.tickAmbient(dt, camera.position);
    renderer.render(scene, camera);
    return;
  }

  if (state === 'playing') {
    elapsed += dt;

    // ---- simulate ----
    p.update(dt);
    w.update(dt, time);
    z.update(dt, p, time);
    wav.playerPos = p.pos;
    wav.update(dt);
    wav.tickPrep();
    pk.update(dt, p, time);
    world().update(dt, time);
    fx().update(dt);

    // ---- audio listener ----
    const eye = p.eyePos;
    const fwd = camera.getWorldDirection(new THREE.Vector3());
    audio.setListener(eye, fwd);
    audio.tickAmbient(dt, eye);

    // ---- HUD ----
    ui.setHealth(p.health);
    ui.setStamina(p.stamina);
    ui.setScore(wav.score);
    ui.setCombo(wav.combo);
    ui.setObjective(wav.objectiveText);
    ui.setZombieCount(z.aliveCount() + wav.toSpawn);
    ui.setADS(p.ads);
    syncWeaponUICheap();

    // reload prompt
    if (!w.reloading && w.ammo.mag === 0 && w.ammo.reserve > 0) {
      ui.prompt('PRESS <b>R</b> TO RELOAD');
    } else if (w.reloading) {
      ui.prompt('RELOADING…');
    } else {
      ui.prompt(null);
    }

    // wave spawn dust on prep end handled by director

    renderer.render(scene, camera);
    return;
  }

  if (state === 'paused') {
    renderer.render(scene, camera);
    return;
  }

  if (state === 'dead') {
    deadTimer += dt;
    p.update(dt);          // death cam continues
    z.update(dt, p, time);
    world().update(dt, time);
    fx().update(dt);
    renderer.render(scene, camera);

    if (deadTimer > 1.4 && ui.el.gameover.classList.contains('hidden')) {
      const acc = w.stats.shots > 0 ? Math.round((w.stats.hits / w.stats.shots) * 100) : 0;
      const m = Math.floor(elapsed / 60), s = Math.floor(elapsed % 60);
      ui.gameOver({
        time: `${m}:${String(s).padStart(2, '0')}`,
        wave: wav.wave,
        kills: w.stats.kills,
        accuracy: acc,
        headshots: w.stats.headshots,
        score: wav.score,
        cause: 'overrun by the horde',
      });
    }
    return;
  }

  renderer.render(scene, camera);
}

// cheap per-frame weapon UI (avoids rebuilding slots DOM every frame)
let slotSyncT = 0;
function syncWeaponUICheap() {
  slotSyncT -= 1;
  if (slotSyncT <= 0) {
    slotSyncT = 20;
    syncWeaponUI();
  } else {
    const w = weapons();
    ui.el.ammoMag.textContent = w.ammo.mag;
    ui.el.ammoReserve.textContent = w.ammo.reserve;
  }
}

// debug hook (console / automated tests)
window.__nightfall = {
  camera,
  renderer,
  get fx() { return _fx; },
  get state() { return state; },
  get player() { return _player; },
  get weapons() { return _weapons; },
  get waves() { return _waves; },
  get zombies() { return _zombies; },
};

frame();
