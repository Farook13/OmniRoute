// ============================================================
// Profile — persistent progression: XP/levels, skill points,
// scrap currency, weapon upgrades, missions. localStorage-
// backed with corruption-safe fallbacks (never throws).
// ============================================================
import { WEAPONS, ZOMBIE } from '../config.js';

const KEY = 'zombie-shinu-profile-v1';
export const UPGRADE_MAX = 5;
export const SKILL_MAX = 5;

const SPECIAL_TYPES = new Set(['toxic', 'exploder', 'screamer', 'armored', 'brute', 'boss']);
const FAST_TYPES = new Set(['runner', 'crawler']);

const MISSION_TEMPLATES = [
  { id: 'kills', label: (m) => `Eliminate ${m.need} infected`, base: 25, growth: 5, reward: 60 },
  { id: 'headshots', label: (m) => `Land ${m.need} headshots`, base: 8, growth: 2, reward: 70 },
  { id: 'fast', label: (m) => `Destroy ${m.need} runners & crawlers`, base: 10, growth: 3, reward: 80 },
  { id: 'specials', label: (m) => `Kill ${m.need} special infected`, base: 6, growth: 1, reward: 100 },
  { id: 'wave', label: (m) => `Reach wave ${m.need}`, base: 4, growth: 2, reward: 90 },
];

function defaults() {
  return {
    xp: 0, level: 1, skillPoints: 0, scrap: 0,
    skills: { combat: 0, survival: 0, scavenge: 0 },
    upgrades: {},
    ownedWeapons: [],
    stats: { kills: 0, headshots: 0, bestWave: 0, missionsDone: 0 },
    mission: null,
  };
}

export class Profile {
  constructor() {
    this.data = defaults();
    this.load();
    if (!this.data.mission) { this.newMission(); this.save(); }
  }

  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const d = defaults();
      this.data = {
        ...d, ...parsed,
        skills: { ...d.skills, ...(parsed.skills || {}) },
        stats: { ...d.stats, ...(parsed.stats || {}) },
        upgrades: parsed.upgrades || {},
      };
      if (this.data.mission && (!this.data.mission.id || typeof this.data.mission.need !== 'number')) this.data.mission = null;
    } catch (e) { /* corrupted save → fresh profile */ }
  }

  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* storage unavailable */ }
  }

  get xp() { return this.data.xp; }
  get level() { return this.data.level; }
  get skillPoints() { return this.data.skillPoints; }
  get scrap() { return this.data.scrap; }
  get skills() { return this.data.skills; }
  get stats() { return this.data.stats; }

  xpNext(level = this.data.level) { return Math.round(80 * Math.pow(level, 1.35)); }
  xpProgress() { return Math.min(1, this.data.xp / this.xpNext()); }

  addXP(n) {
    this.data.xp += n;
    let ups = 0;
    while (this.data.xp >= this.xpNext()) {
      this.data.xp -= this.xpNext();
      this.data.level++;
      this.data.skillPoints++;
      ups++;
    }
    return ups;
  }

  // ---- derived bonuses ----
  dmgMul() { return 1 + 0.05 * this.data.skills.combat; }
  scrapMul() { return 1 + 0.2 * this.data.skills.scavenge; }
  maxHealthBonus() { return 15 * this.data.skills.survival; }
  regenMul() { return 1 + 0.15 * this.data.skills.survival; }

  // ---- kills / rewards ----
  awardKill(type, headshot) {
    const def = ZOMBIE.types[type] || {};
    const xpGain = Math.round((def.xp || 10) * (headshot ? 1.5 : 1));
    const scrapGain = Math.max(1, Math.round((def.scrap || 3) * this.scrapMul()));
    this.data.scrap += scrapGain;
    this.data.stats.kills++;
    if (headshot) this.data.stats.headshots++;
    const levelUps = this.addXP(xpGain);
    this.save();
    return { xp: xpGain, scrap: scrapGain, levelUps };
  }

  // ---- weapon upgrades ----
  upg(key) {
    if (!this.data.upgrades[key]) this.data.upgrades[key] = { dmg: 0, mag: 0, rel: 0 };
    return this.data.upgrades[key];
  }

  upgradeCost(key, stat) {
    const lv = this.upg(key)[stat];
    if (lv >= UPGRADE_MAX) return null;
    const tier = (WEAPONS[key] && WEAPONS[key].tier) || 1;
    return Math.round((30 + lv * 35) * tier);
  }

  buyUpgrade(key, stat) {
    const cost = this.upgradeCost(key, stat);
    if (cost === null || this.data.scrap < cost) return false;
    this.data.scrap -= cost;
    this.upg(key)[stat]++;
    this.save();
    return true;
  }

  weaponPrice(key) { return (WEAPONS[key] && WEAPONS[key].price) || 0; }

  buySkill(track) {
    if (!this.data.skills.hasOwnProperty(track)) return false;
    if (this.data.skillPoints < 1 || this.data.skills[track] >= SKILL_MAX) return false;
    this.data.skillPoints--;
    this.data.skills[track]++;
    this.save();
    return true;
  }

  // ---- missions ----
  newMission() {
    const idx = this.data.stats.missionsDone % MISSION_TEMPLATES.length;
    const t = MISSION_TEMPLATES[idx];
    const cycle = Math.floor(this.data.stats.missionsDone / MISSION_TEMPLATES.length);
    this.data.mission = {
      id: t.id,
      need: t.base + cycle * t.growth + Math.floor(this.data.level / 3),
      have: 0,
      reward: t.reward + cycle * 20,
    };
  }

  missionLabel() {
    const m = this.data.mission;
    if (!m) return '';
    const t = MISSION_TEMPLATES.find(t => t.id === m.id);
    const label = t ? t.label(m) : 'Objective';
    return `${label} — ${Math.min(m.have, m.need)}/${m.need} (+${m.reward} scrap)`;
  }

  _missionAdvance() {
    const m = this.data.mission;
    if (!m || m.have < m.need) return 0;
    const reward = m.reward;
    this.data.scrap += reward;
    this.data.stats.missionsDone++;
    this.newMission();
    this.save();
    return reward;
  }

  missionEvent(kind, type, headshot) {
    const m = this.data.mission;
    if (!m) return 0;
    if (kind === 'kill') {
      if (m.id === 'kills') m.have++;
      else if (m.id === 'headshots' && headshot) m.have++;
      else if (m.id === 'fast' && FAST_TYPES.has(type)) m.have++;
      else if (m.id === 'specials' && SPECIAL_TYPES.has(type)) m.have++;
    }
    return this._missionAdvance();
  }

  missionWave(n) {
    const m = this.data.mission;
    if (!m || m.id !== 'wave') return 0;
    m.have = Math.max(m.have, n);
    return this._missionAdvance();
  }

  noteWave(n) {
    if (n > this.data.stats.bestWave) { this.data.stats.bestWave = n; this.save(); }
  }
}
