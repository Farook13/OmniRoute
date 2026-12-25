// ============================================================
// NIGHTFALL — wave director: spawning & progression
// ============================================================
import * as THREE from 'three';
import { WAVES, ZOMBIE, SCORE } from '../config.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class WaveDirector {
  constructor(zombies, world, audio) {
    this.zombies = zombies;
    this.world = world;
    this.audio = audio;

    this.wave = 0;
    this.state = 'idle';        // idle | prep | active | cleared
    this.timer = 0;
    this.toSpawn = 0;
    this.spawnTimer = 0;
    this.spawnInterval = 1.6;
    this.combo = 0;
    this.comboT = 0;
    this.score = 0;

    this.onWaveStart = null;
    this.onWaveCleared = null;
    this.onSpawn = null;
    this.onWeaponUnlock = null;
    this.objectiveText = 'Survive the night.';
    this.campaign = null;             // { name, waves, boss } during a campaign run
    this.onCampaignComplete = null;   // (stageDef) => void

    this._clearedRewards = new Set();
    this._bossWaves = new Set();
  }

  reset() {
    this.wave = 0;
    this.state = 'idle';
    this.timer = 0;
    this.toSpawn = 0;
    this.combo = 0;
    this.comboT = 0;
    this.score = 0;
    this._clearedRewards = new Set();
    this._bossWaves = new Set();
    this.campaign = null;
    this.objectiveText = 'Survive the night.';
  }

  startFirstWave() {
    this.state = 'prep';
    this.timer = 3.5;   // short initial delay before wave 1
    this.objectiveText = 'They are coming…';
  }

  // called when a zombie dies
  onKill(headshot, pos) {
    const base = headshot ? 100 : 50;
    // combo
    if (this.comboT > 0) this.combo = Math.min(12, this.combo + 1);
    else this.combo = 1;
    this.comboT = 3.0;
    const mult = 1 + Math.min(4, (this.combo - 1) * 0.25);
    const gained = Math.round(base * mult * (headshot ? 2 : 1));
    this.score += gained;
    return gained;
  }

  addScore(n) { this.score += n; }

  update(dt) {
    // combo decay
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.combo = 0;
    }

    if (this.state === 'prep') {
      this.timer -= dt;
      if (this.timer <= 0) this._startWave();
    } else if (this.state === 'active') {
      // live remaining count in the objective line
      const remaining = this.zombies.aliveCount() + this.toSpawn;
      this.objectiveText = this.campaign ? `${this.campaign.name} — ${remaining} remaining` : `Eliminate the horde — ${remaining} remaining`;
      // spawn drip-feed
      if (this.toSpawn > 0) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0 && this.zombies.zombies.length < ZOMBIE.maxActive) {
          this.spawnTimer = this.spawnInterval;
          this._spawnOne();
        }
      } else if (this.zombies.aliveCount() === 0) {
        this._waveCleared();
      }
    }
  }

  _startWave() {
    this.wave++;
    this.state = 'active';
    const n = Math.min(WAVES.countCap, WAVES.baseCount + (this.wave - 1) * WAVES.countGrowth);
    this.toSpawn = n;
    this.spawnTimer = 0.5;
    this.spawnInterval = Math.max(0.55, 1.7 - this.wave * 0.06);
    this.objectiveText = this.campaign ? `${this.campaign.name} — ${n} remaining` : `Eliminate the horde — ${n} remaining`;
    if (this.audio) this.audio.waveHorn();
    if (this.onWaveStart) this.onWaveStart(this.wave, n);
  }

  _spawnOne() {
    // composition
    const w = this.wave;
    let type = 'walker';
    const countType = (t) => this.zombies.zombies.filter(z => z.type === t && z.alive).length;
    // campaign boss stage: guaranteed boss on wave 1
    if (this.campaign && this.campaign.boss && w === 1 && !this._bossWaves.has('campaign')) {
      type = 'boss';
      this._bossWaves.add('campaign');
    }
    // boss every 5th wave (one per boss wave)
    if (type === 'walker' && w >= 5 && w % 5 === 0 && !this._bossWaves.has(w) && countType('boss') === 0) {
      type = 'boss';
      this._bossWaves.add(w);
    }
    // special infected: [minWave, type, chance, maxAlive]
    if (type === 'walker') {
      const specials = [
        [3, 'crawler', 0.16, 3], [4, 'toxic', 0.10, 2], [5, 'exploder', 0.10, 2],
        [6, 'screamer', 0.06, 1], [7, 'armored', 0.10, 3],
      ];
      for (const [minW, t, p, cap] of specials) {
        if (w >= minW && countType(t) < cap && Math.random() < p) { type = t; break; }
      }
    }
    if (type === 'walker') {
      const bruteN = WAVES.bruteCount(w);
      const r = Math.random();
      if (bruteN > 0 && countType('brute') < bruteN && Math.random() < 0.18) {
        type = 'brute';
      } else if (w >= WAVES.runnerFromWave && r < WAVES.runnerRatio(w)) {
        type = 'runner';
      }
    }

    // pick a spawn point far from player
    const p = this.playerPos || V(0, 0, 0);
    let best = null, bestScore = -1;
    for (const sp of this.world.spawnPoints) {
      const d = sp.distanceTo(p);
      if (d < ZOMBIE.spawnMinDist) continue;
      const score = d + Math.random() * 40;
      if (score > bestScore) { bestScore = score; best = sp; }
    }
    if (!best) best = this.world.spawnPoints[(Math.random() * this.world.spawnPoints.length) | 0];

    const jitter = V((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6);
    const pos = best.clone().add(jitter);
    this.world.resolveCircle(pos, 0.5, 1.6);

    const z = this.zombies.spawn(type, pos, this.wave);
    if (z && this.onSpawn) this.onSpawn(z);
    this.toSpawn--;

    // dust puff at spawn
    if (z && this.onSpawnDust) this.onSpawnDust(pos);
  }

  _waveCleared() {
    this.state = 'cleared';
    this.timer = WAVES.prepTime;
    this.score += SCORE.waveClear;
    this.objectiveText = `Wave ${this.wave} cleared — resupply!`;
    if (this.audio) this.audio.waveClear();

    // rewards
    const rewards = [];
    if (this.wave === 1 && !this._clearedRewards.has('shotgun')) {
      this._clearedRewards.add('shotgun');
      rewards.push('870 SHOTGUN UNLOCKED');
      if (this.onWeaponUnlock) this.onWeaponUnlock('shotgun');
    }
    if (this.wave === 3 && !this._clearedRewards.has('rifle')) {
      this._clearedRewards.add('rifle');
      rewards.push('AK-74 RIFLE UNLOCKED');
      if (this.onWeaponUnlock) this.onWeaponUnlock('rifle');
    }
    if (this.onWaveCleared) this.onWaveCleared(this.wave, rewards);

    // campaign: final wave cleared -> stage complete
    if (this.campaign && this.wave >= this.campaign.waves) {
      this.state = 'done';
      const def = this.campaign;
      this.campaign = null;
      if (this.onCampaignComplete) this.onCampaignComplete(def);
      return;
    }

    // brief lull then next prep
    this.state = 'prep';
  }

  // called each frame while in prep
  tickPrep() {
    if (this.state === 'prep') {
      this.objectiveText = this.wave === 0
        ? 'They are coming…'
        : `Next wave in ${Math.ceil(this.timer)}s — resupply`;
    }
  }
}
