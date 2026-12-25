// ============================================================
// NIGHTFALL — central tuning config
// ============================================================

export const WORLD = {
  size: 220,          // ground plane extent (meters)
  fogDensity: 0.0115,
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
    sound: 'pistol', kick: 0.055, price: 0, tier: 1,
  },
  shotgun: {
    name: '870 SHOTGUN', slot: 2, auto: false,
    damage: 17, hsMul: 1.6, rpm: 68,
    mag: 6, reserve: 30, reload: 2.6,
    spread: 4.4, adsSpread: 3.4, recoil: 3.4, pellets: 8,
    range: 34, falloffStart: 8, falloffEnd: 34,
    sound: 'shotgun', kick: 0.22, price: 60, tier: 1.3,
  },
  smg: {
    name: 'MP5 SMG', slot: 3, auto: true,
    damage: 21, hsMul: 2.0, rpm: 780,
    mag: 30, reserve: 150, reload: 1.9,
    spread: 2.1, adsSpread: 0.9, recoil: 0.8, pellets: 1,
    range: 55, falloffStart: 18, falloffEnd: 55,
    sound: 'smg', kick: 0.04, price: 0, tier: 1.2,
  },
  rifle: {
    name: 'AK-74 RIFLE', slot: 4, auto: true,
    damage: 40, hsMul: 2.6, rpm: 600,
    mag: 30, reserve: 120, reload: 2.3,
    spread: 1.5, adsSpread: 0.3, recoil: 1.6, pellets: 1,
    range: 120, falloffStart: 40, falloffEnd: 120,
    sound: 'rifle', kick: 0.09, price: 160, tier: 1.6,
  },
  revolver: {
    name: 'COLT PYTHON', slot: 5, auto: false,
    damage: 88, hsMul: 2.2, rpm: 140,
    mag: 6, reserve: 36, reload: 2.2,
    spread: 1.1, adsSpread: 0.25, recoil: 2.2, pellets: 1,
    range: 80, falloffStart: 30, falloffEnd: 80,
    sound: 'pistol', kick: 0.14, price: 90, tier: 1.5,
  },
  sniper: {
    name: 'AWP SNIPER', slot: 6, auto: false,
    damage: 240, hsMul: 3.0, rpm: 42,
    mag: 5, reserve: 25, reload: 3.0,
    spread: 0.25, adsSpread: 0.02, recoil: 3.2, pellets: 1,
    range: 260, falloffStart: 80, falloffEnd: 260,
    sound: 'rifle', kick: 0.26, adsFov: 20, price: 260, tier: 2.2,
  },
  lmg: {
    name: 'M249 LMG', slot: 7, auto: true,
    damage: 27, hsMul: 1.9, rpm: 720,
    mag: 100, reserve: 300, reload: 4.2,
    spread: 2.6, adsSpread: 1.1, recoil: 1.3, pellets: 1,
    range: 110, falloffStart: 35, falloffEnd: 110,
    sound: 'smg', kick: 0.07, price: 340, tier: 2.6,
  },
};

export const ZOMBIE = {
  types: {
    walker: {
      hp: 100, speed: 1.75, damage: 12, attackRange: 1.6,
      attackWindup: 0.55, attackCooldown: 1.25, score: 100,
      scale: 1.0, turnRate: 3.2, aggroRange: 42, xp: 12, scrap: 3,
    },
    runner: {
      hp: 70, speed: 5.4, damage: 9, attackRange: 1.5,
      attackWindup: 0.4, attackCooldown: 1.0, score: 150,
      scale: 0.92, turnRate: 5.0, aggroRange: 60, xp: 18, scrap: 4,
    },
    brute: {
      hp: 380, speed: 2.3, damage: 26, attackRange: 2.2,
      attackWindup: 0.8, attackCooldown: 1.6, score: 400,
      scale: 1.34, turnRate: 2.0, aggroRange: 50, xp: 45, scrap: 14,
    },
    crawler: {
      hp: 60, speed: 4.6, damage: 7, attackRange: 1.4,
      attackWindup: 0.3, attackCooldown: 0.9, score: 175,
      scale: 0.82, turnRate: 6.0, aggroRange: 40, xp: 16, scrap: 4,
    },
    toxic: {
      hp: 140, speed: 2.0, damage: 10, attackRange: 1.7,
      attackWindup: 0.55, attackCooldown: 1.3, score: 225,
      scale: 1.02, turnRate: 3.0, aggroRange: 46, ranged: true, xp: 24, scrap: 7,
    },
    exploder: {
      hp: 95, speed: 2.7, damage: 14, attackRange: 1.8,
      attackWindup: 0.5, attackCooldown: 1.2, score: 200,
      scale: 1.1, turnRate: 4.0, aggroRange: 44, exploder: true, xp: 22, scrap: 6,
    },
    screamer: {
      hp: 115, speed: 2.3, damage: 8, attackRange: 1.8,
      attackWindup: 0.6, attackCooldown: 1.4, score: 250,
      scale: 0.98, turnRate: 3.4, aggroRange: 50, screamer: true, xp: 26, scrap: 8,
    },
    armored: {
      hp: 230, speed: 2.0, damage: 16, attackRange: 1.9,
      attackWindup: 0.65, attackCooldown: 1.4, score: 300,
      scale: 1.08, turnRate: 2.4, aggroRange: 46, armor: 0.72, xp: 32, scrap: 10,
    },
    boss: {
      hp: 2600, speed: 2.7, damage: 42, attackRange: 2.6,
      attackWindup: 0.9, attackCooldown: 1.8, score: 2500,
      scale: 1.55, turnRate: 1.9, aggroRange: 70, boss: true, xp: 400, scrap: 140,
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
