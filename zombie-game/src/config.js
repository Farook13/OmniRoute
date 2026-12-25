// ============================================================
// NIGHTFALL — central tuning config
// ============================================================

export const WORLD = {
  size: 220,          // ground plane extent (meters)
  fogDensity: 0.0135,
  playerHeight: 1.72,
  playerRadius: 0.38,
  eyeHeight: 1.62,
};

export const PLAYER = {
  walkSpeed: 5.0,
  sprintSpeed: 8.2,
  crouchSpeed: 2.4,
  adsSpeedMul: 0.55,
  jumpVelocity: 7.4,
  gravity: 22,
  accel: 14,             // ground acceleration
  airAccel: 3.2,
  maxHealth: 100,
  regenDelay: 7,         // seconds without damage before regen
  regenRate: 6,          // hp per second
  staminaMax: 100,
  staminaDrain: 24,      // per second sprinting
  staminaRegen: 17,      // per second
  staminaSprintMin: 12,  // below this can't start sprint
  fov: 74,
  adsFov: 52,
};

// Weapon definitions. damage = per bullet; hsMul = headshot multiplier.
export const WEAPONS = {
  pistol: {
    name: 'M9 PISTOL', slot: 1, auto: false,
    damage: 34, hsMul: 2.4, rpm: 380,
    mag: 12, reserve: 72, reload: 1.45,
    spread: 0.9, adsSpread: 0.35, recoil: 1.0, pellets: 1,
    range: 70, falloffStart: 25, falloffEnd: 70,
    sound: 'pistol', kick: 0.055,
  },
  shotgun: {
    name: '870 SHOTGUN', slot: 2, auto: false,
    damage: 17, hsMul: 1.6, rpm: 68,
    mag: 6, reserve: 30, reload: 2.6,
    spread: 4.4, adsSpread: 3.4, recoil: 3.4, pellets: 8,
    range: 34, falloffStart: 8, falloffEnd: 34,
    sound: 'shotgun', kick: 0.22,
  },
  smg: {
    name: 'MP5 SMG', slot: 3, auto: true,
    damage: 21, hsMul: 2.0, rpm: 780,
    mag: 30, reserve: 150, reload: 1.9,
    spread: 2.1, adsSpread: 0.9, recoil: 0.8, pellets: 1,
    range: 55, falloffStart: 18, falloffEnd: 55,
    sound: 'smg', kick: 0.04,
  },
  rifle: {
    name: 'AK-74 RIFLE', slot: 4, auto: true,
    damage: 40, hsMul: 2.6, rpm: 600,
    mag: 30, reserve: 120, reload: 2.3,
    spread: 1.5, adsSpread: 0.3, recoil: 1.6, pellets: 1,
    range: 120, falloffStart: 40, falloffEnd: 120,
    sound: 'rifle', kick: 0.09,
  },
};

export const ZOMBIE = {
  types: {
    walker: {
      hp: 100, speed: 1.75, damage: 12, attackRange: 1.6,
      attackWindup: 0.55, attackCooldown: 1.25, score: 100,
      scale: 1.0, turnRate: 3.2, aggroRange: 42,
    },
    runner: {
      hp: 70, speed: 5.4, damage: 9, attackRange: 1.5,
      attackWindup: 0.4, attackCooldown: 1.0, score: 150,
      scale: 0.92, turnRate: 5.0, aggroRange: 60,
    },
    brute: {
      hp: 380, speed: 2.3, damage: 26, attackRange: 2.2,
      attackWindup: 0.8, attackCooldown: 1.6, score: 400,
      scale: 1.34, turnRate: 2.0, aggroRange: 50,
    },
  },
  separation: 1.15,       // zombie crowding radius
  spawnMinDist: 34,       // min distance from player when spawning
  maxActive: 56,
  corpseTime: 9,
};

// Wave difficulty curve
export const WAVES = {
  baseCount: 6,           // zombies in wave 1
  countGrowth: 3,         // extra zombies per wave
  countCap: 40,
  prepTime: 10,           // seconds between waves
  runnerFromWave: 3,
  bruteFromWave: 5,
  runnerRatio: n => Math.min(0.42, 0.08 + n * 0.035),
  bruteCount: n => (n < 5 ? 0 : Math.floor((n - 3) / 2)),
  hpScale: n => 1 + n * 0.06,
  dmgScale: n => 1 + n * 0.03,
};

export const SCORE = {
  headshotMult: 2,
  comboWindow: 3.0,       // seconds between kills to keep combo
  comboStep: 0.25,        // added multiplier per kill
  comboMax: 5,
  waveClear: 250,
};

export const DIFFICULTY = {
  easy:   { dmgTaken: 0.55, spawnRate: 0.8, label: 'ROOKIE' },
  normal: { dmgTaken: 1.0,  spawnRate: 1.0, label: 'SURVIVOR' },
  hard:   { dmgTaken: 1.6,  spawnRate: 1.35, label: 'NIGHTMARE' },
};

export const LAYERS = {
  player: 0, zombie: 1, world: 2,
};
