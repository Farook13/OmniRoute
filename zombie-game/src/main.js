// ============================================================
// NIGHTFALL — main bootstrap & game loop
// ============================================================
import * as THREE from 'three';
import { PLAYER, SCORE, WEAPONS } from './config.js';
import { World } from './world/World.js';
import { AudioSystem } from './audio/AudioSystem.js';
import { Effects } from './fx/Effects.js';
import { Player } from './player/Player.js';
import { WeaponSystem } from './player/Weapons.js';
import { ZombieManager } from './entities/Zombie.js';
import { WaveDirector } from './systems/WaveDirector.js';
import { Pickups } from './systems/Pickups.js';
import { UI } from './ui/UI.js';
import { initSettings } from './ui/Settings.js';
import { Profile, UPGRADE_MAX, SKILL_MAX, CAMPAIGN_STAGES } from './systems/Profile.js';
import { Vehicles } from './systems/Vehicles.js';
import { TouchControls } from './input/TouchControls.js';
import { Rain } from './fx/Weather.js';
import { Environment } from './fx/Environment.js';
import { skyTexture } from './world/textures.js';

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
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isCoarsePointer ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.4;

// software renderers (headless SwiftShader/llvmpipe) can't afford shadows
// or dense weather — the E2E tests run on one
let isSoftwareGL = false;
try {
  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const rs = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
  isSoftwareGL = /swiftshader|software|llvmpipe|basic render/i.test(rs);
} catch (e) { /* ignore */ }
const useShadows = !isCoarsePointer && !isSoftwareGL;
renderer.shadowMap.enabled = useShadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(PLAYER.fov, window.innerWidth / window.innerHeight, 0.08, 500);
scene.add(camera); // required so the viewmodel (camera child) renders

const ui = new UI();
const audio = new AudioSystem();
const profile = new Profile();
let mode = 'survival';   // survival | campaign | explore
let frameNo = 0;

// -----------------------------------------------------------
// staged boot so the loading bar can breathe
// -----------------------------------------------------------
const stages = [];
let stageIdx = 0;

// system references (assigned during boot)
let _world, _fx, _player, _weapons, _zombies, _waves, _pickups, _vehicles;
let _rain, _flashlight, _env;
const lowEndFX = isCoarsePointer || isSoftwareGL;

stages.push(() => ui.boot(0.1, 'GENERATING TERRAIN…'));
stages.push(() => {
  _world = new World(scene);
  _world.moonLight.castShadow = useShadows;
  if (useShadows && _world.heroLamp) _world.heroLamp.castShadow = true;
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
  _vehicles = new Vehicles({ world: _world, player: _player, camera, audio });
  _vehicles.profile = profile;
  _vehicles.claimDrivables(_world.drivables || []);
  _vehicles.touchAxes = () => _player.touchMove;
  ui.boot(0.9, 'THE DEAD ARE WAKING…');
});
stages.push(() => {
  wireCallbacks();
  setupTouch();
  finalizeVisuals();
  initSettings({ renderer, camera, scene, world: _world, player: _player, audio, touch, env: () => _env, gpuShadows: useShadows, ui });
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
// visual pass: shadow flags, image-based lighting, flashlight, rain
// -----------------------------------------------------------
function isCameraChild(o) {
  let p = o;
  while (p) { if (p === camera) return true; p = p.parent; }
  return false;
}

function finalizeVisuals() {
  // everything built during boot may cast/receive — except sky, ground,
  // road planes, light pools, and the first-person viewmodel
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const additive = o.material && o.material.transparent &&
      o.material.blending === THREE.AdditiveBlending;
    const transparent = o.material && o.material.transparent;
    o.castShadow = !o.userData.noCast && !isCameraChild(o) && !additive && !transparent;
    o.receiveShadow = !o.userData.noReceive && !transparent;
  });

  // image-based lighting from a tiny procedural night scene — gives wet
  // asphalt, metal and glass something real to reflect (moon + warm pools)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const domeMat = new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide });
  domeMat.color.setRGB(1.9, 2.0, 2.4);   // brighten reflections (values > 1 allowed)
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(40, 16, 12), domeMat));
  const warm = new THREE.MeshBasicMaterial({ color: 0xff9a4a });
  warm.color.setRGB(2.4, 1.4, 0.6);      // warm lamp reflections read on wet ground
  for (const [x, y, z, sz] of [[8, 1.5, -6, 4], [-7, 1.2, 5, 3], [2, 1, 9, 3]]) {
    const q = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz), warm);
    q.position.set(x, y, z);
    q.lookAt(0, 1, 0);
    envScene.add(q);
  }
  const moonMat = new THREE.MeshBasicMaterial({ color: 0xcfe0ff });
  moonMat.color.setRGB(3.0, 3.2, 3.6);
  const moonQ = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), moonMat);
  moonQ.position.set(-20, 25, -30);
  moonQ.lookAt(0, 0, 0);
  envScene.add(moonQ);
  scene.environment = pmrem.fromScene(envScene, 0.05).texture;
  pmrem.dispose();

  // player flashlight — warm spot slung slightly off-axis like the reference
  _flashlight = new THREE.SpotLight(0xffe9c4, 340, 60, 0.46, 0.5, 1.5);
  _flashlight.position.set(0.3, -0.22, 0.1);
  const flTarget = new THREE.Object3D();
  flTarget.position.set(0, -0.08, -1);
  camera.add(_flashlight, flTarget);
  _flashlight.target = flTarget;

  // rain follows the camera everywhere
  _rain = new Rain(scene, lowEndFX);

  // fires breathe through the shared particle system
  _fx.setEmitters(_world.fireEmitters);

  // live environment: cloud drift, star twinkle, gusts, lightning
  _env = new Environment(_world, renderer);
}

// -----------------------------------------------------------
// game session bookkeeping
// -----------------------------------------------------------
let elapsed = 0;
let menuAngle = 0;
let deadTimer = 0;
let splashAcc = 0;

function resetSession() {
  elapsed = 0;
  deadTimer = 0;
  player().reset();
  weapons().reset();
  zombies().clear();
  pickups().clear();
  fx().clear();
  waves().reset();
  if (_vehicles) _vehicles.reset();
  ui.clearFeed();
  ui.setHealth(player().maxHealth, player().maxHealth);
  ui.setStamina(PLAYER.staminaMax);
  ui.setScore(0);
  ui.setKills(0);
  ui.setCombo(0);
  syncWeaponUI();
}


function applySkills() {
  if (!_player) return;
  _player.maxHealth = PLAYER.maxHealth + profile.maxHealthBonus();
  _player.regenRateMul = profile.regenMul();
  if (_player.health > _player.maxHealth) _player.health = _player.maxHealth;
}

function renderWorkshop() {
  document.getElementById('ws-scrap').textContent = profile.scrap.toLocaleString();
  document.getElementById('ws-points').textContent = profile.skillPoints;
  let html = '';
  for (const key of Object.keys(WEAPONS)) {
    const wd = WEAPONS[key];
    const owned = _weapons.unlocked.has(key);
    html += `<div class="ws-row"><span class="ws-name">${wd.name}</span>`;
    if (!owned) {
      const price = profile.weaponPrice(key);
      html += `<span class="ws-lv">LOCKED</span><button class="ws-btn" data-act="buy" data-key="${key}" ${profile.scrap < price ? 'disabled' : ''}>BUY ◆${price}</button>`;
    } else {
      const u = profile.upg(key);
      for (const [stat, label] of [['dmg', 'DMG'], ['mag', 'MAG'], ['rel', 'RELOAD']]) {
        const cost = profile.upgradeCost(key, stat);
        html += `<span class="ws-lv">${label} ${u[stat]}/${UPGRADE_MAX}</span>` +
          (cost === null
            ? `<button class="ws-btn" disabled>MAX</button>`
            : `<button class="ws-btn" data-act="upg" data-key="${key}" data-stat="${stat}" ${profile.scrap < cost ? 'disabled' : ''}>◆${cost}</button>`);
      }
    }
    html += '</div>';
  }
  document.getElementById('ws-list').innerHTML = html;
  const tracks = [
    ['combat', 'COMBAT', '+5% weapon damage / level'],
    ['survival', 'SURVIVAL', '+15 max health, faster regen / level'],
    ['scavenge', 'SCAVENGE', '+20% scrap from kills / level'],
  ];
  let sh = '';
  for (const [track, label, desc] of tracks) {
    const lv = profile.skills[track];
    sh += `<div class="ws-row"><span class="ws-name">${label}</span><span class="ws-lv">LV ${lv}/${SKILL_MAX} · ${desc}</span>` +
      (lv >= SKILL_MAX ? `<button class="ws-btn" disabled>MAX</button>` :
        `<button class="ws-btn" data-act="skill" data-key="${track}" ${profile.skillPoints < 1 ? 'disabled' : ''}>UPGRADE (1 PT)</button>`) + '</div>';
  }
  document.getElementById('ws-skills').innerHTML = sh;
}

function workshopAction(act, key, stat) {
  if (act === 'buy') {
    const price = profile.weaponPrice(key);
    if (profile.scrap < price) return;
    profile.data.scrap -= price;
    if (!profile.data.ownedWeapons.includes(key)) profile.data.ownedWeapons.push(key);
    profile.save();
    _weapons.unlock(key);
    syncWeaponUI();
  } else if (act === 'upg') {
    if (!profile.buyUpgrade(key, stat)) return;
    if (stat === 'mag') {
      const st = _weapons.state[key];
      if (st) st.mag = Math.min(_weapons.effMag(key), st.mag + Math.round(WEAPONS[key].mag * 0.22));
    }
    syncWeaponUI();
  } else if (act === 'skill') {
    if (!profile.buySkill(key)) return;
    applySkills();
    ui.setHealth(_player.health, _player.maxHealth);
  }
  renderWorkshop();
  ui.setProfile(profile);
}

function syncWeaponUI() {
  const w = weapons();
  ui.setAmmo(w.ammo.mag, w.ammo.reserve, w.def.name);
  ui.setWeaponIcon(w.current);
  ui.setWeaponSlots([...w.unlocked], w.current);
  syncTouchUI();
}

// -----------------------------------------------------------
// callbacks wiring
// -----------------------------------------------------------
function wireCallbacks() {
  const p = player();
  const w = weapons();
  w.profile = profile;
  w.restoreOwned();
  applySkills();
  ui.setProfile(profile);
  ui.setMission(profile.missionLabel());
  ui.setCampaignStatus(profile.campaignStatus());
  refreshDailyLabel();
  profile.onAchievement = (def) => { ui.killfeed(`🏆 ${def.name}`); audio.pickup(); };
  profile.checkAchievements();

  // campaign stage complete -> reward, victory screen
  waves().onCampaignComplete = (def) => {
    const done = profile.completeCampaignStage();
    const next = profile.campaignStageDef();
    state = 'victory';
    player().inputEnabled = false;
    if (touch) touch.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    audio.resume();
    ui.showVictory({
      title: profile.data.campaignDone ? 'CAMPAIGN COMPLETE' : 'STAGE COMPLETE',
      sub: `${def.name} — cleared`,
      reward: done ? done.reward : def.reward,
      kills: weapons().stats.kills,
      score: waves().score,
      next: next ? next.name : 'CAMPAIGN COMPLETE',
      hasNext: !!next,
    });
    ui.setCampaignStatus(profile.campaignStatus());
  };

  // ---- input actions → weapon system ----
  p.onFirePressed = () => w.pressTrigger();
  p.onFireReleased = () => w.releaseTrigger();
  p.onReload = () => w.startReload();
  p.onWeaponSlot = (n) => w.slot(n);
  p.onWeaponCycle = (dir) => w.cycle(dir);
  p.onMelee = () => w.melee();
  p.onVehicleToggle = () => { if (_vehicles) _vehicles.toggle(); };
  p.onVehicleHit = (dmg) => { if (_vehicles) _vehicles.damageCar(dmg); };
  if (_vehicles) _vehicles.setWeapons(w);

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
      const award = profile.awardKill(zombie.type, headshot);
      const missionReward = profile.missionEvent('kill', zombie.type, headshot);
      if (missionReward > 0) {
        ui.killfeed(`MISSION COMPLETE +${missionReward} SCRAP`, false);
        audio.pickup();
      }
      if (award.levelUps > 0) {
        ui.killfeed(`LEVEL ${profile.level} — SKILL POINT EARNED`, true);
        audio.waveClear();
        p.heal(40);
      }
      ui.setProfile(profile);
      ui.setMission(profile.missionLabel());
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
    profile.noteWave(n);
    const mw = profile.missionWave(n);
    if (mw > 0) { ui.killfeed(`MISSION COMPLETE +${mw} SCRAP`, false); audio.pickup(); }
    ui.setMission(profile.missionLabel());
    ui.setProfile(profile);
  };

  waves().onWaveCleared = (n, rewards) => {
    profile.noteWave(n);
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

function deploy(m) {
  if (typeof m === 'string') mode = m;
  audio.init();
  audio.resume();
  resetSession();
  ui.hideMenu();
  ui.hideGameOver();
  ui.hideVictory();
  ui.hideNotice();
  ui.hidePause();
  ui.showHUD();
  state = 'playing';
  player().inputEnabled = true;
  if (touch) touch.reset();
  if (mode === 'explore') {
    waves().campaign = null;
    setupExplore();
  } else {
    if (mode === 'campaign') {
      const def = profile.campaignStageDef();
      waves().campaign = def ? { name: def.name, waves: def.waves, boss: def.boss } : null;
      if (!def) mode = 'survival';
    } else waves().campaign = null;
    waves().startFirstWave();
  }
  ui.setObjective(waves().objectiveText);
  lockPointer();
  if (player().touchMode) goFullscreen();
}

function refreshDailyLabel() {
  ui.setDailyLabel(profile.dailyAvailable() ? `· +${profile.dailyAmount()} SCRAP` : '· CLAIMED');
}

function setupExplore() {
  // free-roam scavenge: ambient infected + supply caches, no wave director
  const types = ['walker', 'walker', 'runner', 'walker', 'crawler', 'brute'];
  const pts = [..._world.spawnPoints].sort(() => Math.random() - 0.5);
  for (let i = 0; i < Math.min(10, pts.length); i++) {
    const z = _zombies.spawn(types[i % types.length], pts[i], 1);
    if (z) z.aggro = false;
  }
  for (let i = 0; i < 8; i++) {
    const p = pts[(i * 3 + 1) % pts.length];
    if (p) _pickups.drop(p.clone());
  }
  waves().objectiveText = 'EXPLORE — scavenge the city · kills bank scrap & XP';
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
  ui.hideVictory();
  ui.hideHUD();
  ui.setCampaignStatus(profile.campaignStatus());
  refreshDailyLabel();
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

document.getElementById('btn-play').addEventListener('click', () => deploy('survival'));
document.getElementById('btn-campaign').addEventListener('click', () => {
  if (!profile.campaignStageDef()) {
    ui.showNotice('CAMPAIGN COMPLETE', 'All campaign stages cleared. The endless horde awaits in SURVIVAL (DEPLOY) — your earned scrap, upgrades and skills carry over.');
    return;
  }
  deploy('campaign');
});
document.getElementById('btn-explore').addEventListener('click', () => deploy('explore'));
document.getElementById('btn-multiplayer').addEventListener('click', () => ui.showNotice(
  'MULTIPLAYER — UNFINISHED',
  'Co-op multiplayer is not implemented in this build — no fake lobbies here. Campaign, Survival and Explore are fully playable; multiplayer arrives in a future update.'));
document.getElementById('btn-notice-close').addEventListener('click', () => ui.hideNotice());
document.getElementById('btn-vic-next').addEventListener('click', () => deploy('campaign'));
document.getElementById('btn-vic-menu').addEventListener('click', quitToMenu);
// HUD action buttons (SHOP/INV/SET pause the sim first; panels stack above pause)
const hudAct = (fn) => { if (state === 'playing') pauseGame(); fn(); };
const openShop = () => hudAct(() => { renderWorkshop(); ui.showWorkshop(); });
document.getElementById('btn-shop').addEventListener('click', openShop);
document.getElementById('btn-scrap-plus').addEventListener('click', openShop);
document.getElementById('btn-inventory').addEventListener('click', () => hudAct(() => ui.showInventory(profile)));
document.getElementById('btn-inv-close').addEventListener('click', () => ui.hideInventory());
document.getElementById('btn-hud-settings').addEventListener('click', () => hudAct(() => ui.showSettings()));
document.getElementById('btn-hud-pause').addEventListener('click', () => pauseGame());
document.getElementById('btn-achievements').addEventListener('click', () => ui.showAchievements(profile));
document.getElementById('btn-ach-close').addEventListener('click', () => ui.hideAchievements());
document.getElementById('btn-daily').addEventListener('click', () => {
  const amt = profile.claimDaily();
  if (amt > 0) { ui.killfeed(`🎁 DAILY REWARD +${amt} SCRAP`); audio.pickup(); }
  else ui.showNotice('DAILY REWARD', 'Already claimed today — come back tomorrow for more scrap.');
  refreshDailyLabel();
  ui.setProfile(profile);
});
document.getElementById('btn-resume').addEventListener('click', resumeGame);
document.getElementById('btn-restart').addEventListener('click', deploy);
document.getElementById('btn-retry').addEventListener('click', deploy);
document.getElementById('btn-quit').addEventListener('click', quitToMenu);
document.getElementById('btn-go-menu').addEventListener('click', quitToMenu);
document.getElementById('btn-how').addEventListener('click', () => ui.showControls());
document.getElementById('btn-controls-close').addEventListener('click', () => ui.hideControls());
document.getElementById('btn-workshop').addEventListener('click', () => { renderWorkshop(); ui.showWorkshop(); });
document.getElementById('btn-workshop-close').addEventListener('click', () => ui.hideWorkshop());
document.getElementById('workshop').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b || b.disabled) return;
  workshopAction(b.dataset.act, b.dataset.key, b.dataset.stat);
});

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
    if (_env) _env.update(dt, time);
    world().update(dt, time);
    if (_rain) _rain.update(dt, camera, _env && _env.wind);
    updateMenuCamera(dt, time);
    audio.tickAmbient(dt, camera.position);
    renderer.render(scene, camera);
    return;
  }

  if (state === 'playing') {
    elapsed += dt;

    // ---- simulate ----
    if (_vehicles && _vehicles.driving) _vehicles.update(dt);
    else p.update(dt);
    w.update(dt, time);
    w.vmRoot.visible = !(_vehicles && _vehicles.driving);
    z.update(dt, p, time);
    wav.playerPos = p.pos;
    wav.update(dt);
    wav.tickPrep();
    pk.update(dt, p, time);
    if (_env) _env.update(dt, time);
    _world.focusShadows(p.pos.x, p.pos.z);
    world().update(dt, time);
    if (_rain) {
      _rain.update(dt, camera, _env && _env.wind);
      // gusts modulate streak visibility
      _rain.mat.opacity = _rain.baseOpacity * (0.78 + 0.44 * (_env ? _env.gust : 0.5));
      // raindrop sparkles where streaks hit the ground
      if (!lowEndFX) {
        splashAcc += dt;
        while (splashAcc >= 0.07) {
          splashAcc -= 0.07;
          const a = Math.random() * Math.PI * 2;
          const r = 2 + Math.random() * 10;
          fx().spawnSplash(p.pos.x + Math.cos(a) * r, p.pos.z + Math.sin(a) * r);
        }
      }
    }
    fx().update(dt);

    // ---- audio listener ----
    const eye = (_vehicles && _vehicles.driving) ? camera.position : p.eyePos;
    const fwd = camera.getWorldDirection(new THREE.Vector3());
    audio.setListener(eye, fwd);
    audio.tickAmbient(dt, eye);

    // ---- HUD ----
    ui.setHealth(p.health, p.maxHealth);
    ui.setStamina(p.stamina, PLAYER.staminaMax);
    ui.setScore(wav.score);
    ui.setCombo(wav.combo);
    ui.setObjective(wav.objectiveText);
    ui.setZombieCount(z.aliveCount() + wav.toSpawn);
    ui.setADS(p.ads);
    if ((frameNo++ & 7) === 0) {
      ui.drawMinimap(_player, _zombies.zombies, _world._exp ? _world._exp.barrels : null);
      ui.setProfile(profile);
    }
    syncWeaponUICheap();

    // context prompt: driving > near vehicle > reload
    const vehNear = (_vehicles && !_vehicles.driving) ? _vehicles.nearbyText(p.pos) : null;
    if (_vehicles && _vehicles.driving) {
      ui.prompt(_vehicles.statusText());
    } else if (vehNear) {
      ui.prompt(vehNear);
    } else if (!w.reloading && w.ammo.mag === 0 && w.ammo.reserve > 0) {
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
    if (_env) _env.update(dt, time);
    _world.focusShadows(p.pos.x, p.pos.z);
    world().update(dt, time);
    if (_rain) _rain.update(dt, camera, _env && _env.wind);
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
  get env() { return _env; },
  get world() { return _world; },
  get pickups() { return _pickups; },
  get profile() { return profile; },
  get vehicles() { return _vehicles; },
};

frame();
