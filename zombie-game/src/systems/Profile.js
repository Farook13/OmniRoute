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

export const ACHIEVEMENTS = [
  { id: 'first_blood', name: 'First Blood', desc: 'Eliminate your first infected', test: (p) => p.data.stats.kills >= 1 },
  { id: 'slaughter_100', name: 'Centurion', desc: 'Eliminate 100 infected', test: (p) => p.data.stats.kills >= 100 },
  { id: 'slaughter_500', name: 'Exterminator', desc: 'Eliminate 500 infected', test: (p) => p.data.stats.kills >= 500 },
  { id: 'headhunter', name: 'Headhunter', desc: 'Land 25 headshots', test: (p) => p.data.stats.headshots >= 25 },
  { id: 'deadeye', name: 'Deadeye', desc: 'Land 100 headshots', test: (p) => p.data.stats.headshots >= 100 },
  { id: 'survivor_5', name: 'Wave Rider', desc: 'Reach wave 5', test: (p) => p.data.stats.bestWave >= 5 },
  { id: 'survivor_10', name: 'Night Veteran', desc: 'Reach wave 10', test: (p) => p.data.stats.bestWave >= 10 },
  { id: 'boss_slayer', name: 'Boss Slayer', desc: 'Destroy a boss-class infected', test: (p) => (p.data.stats.bossKills || 0) >= 1 },
  { id: 'campaign_hero', name: 'City Saviour', desc: 'Complete the campaign', test: (p) => p.data.campaignDone },
  { id: 'gun_nut', name: 'Gun Nut', desc: 'Own 5 weapons', test: (p) => p.data.ownedWeapons.length + 2 >= 5 },
  { id: 'specialist', name: 'Specialist', desc: 'Max out any skill track', test: (p) => Object.values(p.data.skills).some(v => v >= SKILL_MAX) },
  { id: 'rich', name: 'Scrap Baron', desc: 'Hoard 1,000 scrap', test: (p) => p.data.scrap >= 1000 },
];

export const CAMPAIGN_STAGES = [
  { name: 'FIRST CONTACT', desc: 'Survive 2 waves', waves: 2, boss: false, reward: 150 },
  { name: 'HOLD THE LINE', desc: 'Survive 3 waves', waves: 3, boss: false, reward: 250 },
  { name: 'APEX PREDATOR', desc: 'Destroy the boss', waves: 1, boss: true, reward: 500 },
  { name: 'ENDLESS NIGHT', desc: 'Survive 5 waves', waves: 5, boss: false, reward: 800 },
];

function defaults() {
  return {
    xp: 0, level: 1, skillPoints: 0, scrap: 0,
    skills: { combat: 0, survival: 0, scavenge: 0 },
    upgrades: {},
    ownedWeapons: [],
    stats: { kills: 0, headshots: 0, bestWave: 0, missionsDone: 0, bossKills: 0 },
    achievements: {},
    lastDaily: '',
    campaignStage: 0, campaignDone: false,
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
      if (!this.data.achievements || typeof this.data.achievements !== 'object') this.data.achievements = {};
      this.data.campaignStage = Math.max(0, Math.min(CAMPAIGN_STAGES.length, this.data.campaignStage | 0));
      this.data.campaignDone = !!this.data.campaignDone || this.data.campaignStage >= CAMPAIGN_STAGES.length;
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
    if (type === 'boss') this.data.stats.bossKills = (this.data.stats.bossKills || 0) + 1;
    const levelUps = this.addXP(xpGain);
    this.save();
    this.checkAchievements();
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
    this.checkAchievements();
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
    if (n > this.data.stats.bestWave) { this.data.stats.bestWave = n; this.save(); this.checkAchievements(); }
  }

  // ---- campaign progression ----
  campaignStageDef() {
    if (this.data.campaignDone) return null;
    return CAMPAIGN_STAGES[this.data.campaignStage] || null;
  }

  completeCampaignStage() {
    const def = CAMPAIGN_STAGES[this.data.campaignStage];
    if (!def) return null;
    this.data.scrap += def.reward;
    this.data.campaignStage++;
    if (this.data.campaignStage >= CAMPAIGN_STAGES.length) this.data.campaignDone = true;
    this.save();
    this.checkAchievements();
    return def;
  }

  // ---- achievements & daily reward ----
  checkAchievements() {
    let changed = false;
    for (const def of ACHIEVEMENTS) {
      if (this.data.achievements[def.id]) continue;
      let ok = false;
      try { ok = !!def.test(this); } catch (e) { ok = false; }
      if (ok) {
        this.data.achievements[def.id] = Date.now();
        changed = true;
        if (this.onAchievement) this.onAchievement(def);
      }
    }
    if (changed) this.save();
  }

  todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  }

  dailyAmount() { return 75 + this.data.level * 10; }

  dailyAvailable() { return this.data.lastDaily !== this.todayStr(); }

  claimDaily() {
    if (!this.dailyAvailable()) return 0;
    const amt = this.dailyAmount();
    this.data.scrap += amt;
    this.data.lastDaily = this.todayStr();
    this.save();
    this.checkAchievements();
    return amt;
  }

  campaignStatus() {
    if (this.data.campaignDone) return 'CAMPAIGN COMPLETE';
    const def = CAMPAIGN_STAGES[this.data.campaignStage];
    return def ? `STAGE ${this.data.campaignStage + 1}/${CAMPAIGN_STAGES.length} — ${def.name}` : '';
  }
}
