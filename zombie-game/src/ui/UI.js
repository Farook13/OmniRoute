// ============================================================
// NIGHTFALL — HUD & menu bindings
// ============================================================

import { ACHIEVEMENTS, SKILL_MAX, UPGRADE_MAX } from '../systems/Profile.js';
import { WEAPONS } from '../config.js';

const $ = (id) => document.getElementById(id);

// weapon silhouettes for the HUD panel (muzzle-left, like the reference mockup)
const WEAPON_SVG = {
  pistol: '<svg viewBox="0 0 120 40" fill="currentColor" aria-hidden="true"><path d="M10 6h6v4h-6zM8 10h70v7H68l8 5-2 5-9-2 3 13H56l-3-13H44l-7-7H8z"/></svg>',
  shotgun: '<svg viewBox="0 0 120 40" fill="currentColor" aria-hidden="true"><path d="M4 13h84v5H72l24 5-5 6-23-5-2 6h-9l1-9H34l-8-2H4zM28 21h15v5H28z"/></svg>',
  smg: '<svg viewBox="0 0 120 40" fill="currentColor" aria-hidden="true"><path d="M4 15h8v5H4zM14 12h54v8h-8l6 5-10 2 2 11H48l-4-11H34l-6-7H14zM68 14h14v5H68z"/></svg>',
  rifle: '<svg viewBox="0 0 120 40" fill="currentColor" aria-hidden="true"><path d="M36 7h24v5H36zM6 12h70v6H66l8 6-12 2 2 12H53l-3-12H36l-8-7H6z"/></svg>',
  revolver: '<svg viewBox="0 0 120 40" fill="currentColor" aria-hidden="true"><path d="M6 10h58v6h-8l7 4a8 8 0 0 1-12 6l2 12H43l-3-13H28l-9-8H6z"/></svg>',
  sniper: '<svg viewBox="0 0 120 40" fill="currentColor" aria-hidden="true"><path d="M30 8h28v5H30zM2 15h86v4H76l24 5-6 5-24-5-2 6h-9l2-9H26l-10-2H2z"/></svg>',
  lmg: '<svg viewBox="0 0 120 40" fill="currentColor" aria-hidden="true"><path d="M8 10h64v8h-8l16 5-8 6-16-5 8 12H50l-5-11H34l-8-7H8z"/><circle cx="47" cy="27" r="7"/></svg>',
};

export class UI {
  constructor() {
    this.el = {
      hud: $('hud'),
      score: $('score'),
      kills: $('kills'),
      combo: $('combo'),
      comboBox: $('combo-box'),
      objective: $('objective'),
      zombieCount: $('zombie-count'),
      healthFill: $('health-fill'),
      healthNum: $('health-num'),
      staminaFill: $('stamina-fill'),
      ammoMag: $('ammo-mag'),
      ammoReserve: $('ammo-reserve'),
      weaponName: $('weapon-name'),
      weaponSlots: $('weapon-slots'),
      crosshair: $('crosshair'),
      hitmarker: $('hitmarker'),
      waveBanner: $('wave-banner'),
      waveNumber: $('wave-number'),
      waveSub: $('wave-sub'),
      killfeed: $('killfeed'),
      prompt: $('prompt'),
      damageFlash: $('damage-flash'),
      menu: $('menu'),
      pause: $('pause'),
      gameover: $('gameover'),
      victory: $('victory'),
      vicTitle: $('vic-title'), vicSub: $('vic-sub'), vicReward: $('vic-reward'),
      vicKills: $('vic-kills'), vicScore: $('vic-score'), vicNext: $('vic-next'),
      vicNextBtn: $('btn-vic-next'),
      notice: $('notice'), noticeTitle: $('notice-title'), noticeText: $('notice-text'),
      campaignStatus: $('campaign-status'),
      achievements: $('achievements'), achList: $('ach-list'),
      dailyLabel: $('daily-label'),
      weaponIcon: $('weapon-icon'),
      staminaNum: $('stamina-num'),
      inventory: $('inventory'), invBody: $('inv-body'),
      controls: $('controls'),
      settings: $('settings'),
      workshop: $('workshop'),
      xpFill: $('xp-fill'),
      profileLevel: $('profile-level'),
      scrap: $('scrap'),
      mission: $('mission'),
      minimap: $('minimap'),
      boot: $('boot'),
      bootFill: $('boot-fill'),
      bootText: $('boot-text'),
      // gameover stats
      goTime: $('go-time'), goWave: $('go-wave'), goKills: $('go-kills'),
      goAcc: $('go-acc'), goHs: $('go-hs'), goScore: $('go-score'),
      goCause: $('go-cause'),
    };
    this._hmTimer = null;
    this._bannerTimer = null;
    this._flashTimer = null;
  }

  boot(pct, text) {
    this.el.bootFill.style.width = `${Math.round(pct * 100)}%`;
    if (text) this.el.bootText.textContent = text;
  }
  hideBoot() { this.el.boot.classList.add('hidden'); }

  showHUD() { this.el.hud.classList.remove('hidden'); }
  hideHUD() { this.el.hud.classList.add('hidden'); }

  // ---------- static menus ----------
  showMenu() { this.el.menu.classList.remove('hidden'); }
  hideMenu() { this.el.menu.classList.add('hidden'); }
  showPause() { this.el.pause.classList.remove('hidden'); }
  hidePause() { this.el.pause.classList.add('hidden'); }
  showControls() { this.el.controls.classList.remove('hidden'); }
  hideControls() { this.el.controls.classList.add('hidden'); }
  showSettings() { this.el.settings.classList.remove('hidden'); }
  hideSettings() { this.el.settings.classList.add('hidden'); }
  showWorkshop() { this.el.workshop.classList.remove('hidden'); }
  hideWorkshop() { this.el.workshop.classList.add('hidden'); }

  setProfile(profile) {
    if (!profile) return;
    if (this.el.xpFill) this.el.xpFill.style.width = `${Math.round(profile.xpProgress() * 100)}%`;
    if (this.el.profileLevel) this.el.profileLevel.textContent = profile.level;
    if (this.el.scrap) this.el.scrap.textContent = profile.scrap.toLocaleString();
  }

  setMission(text) {
    if (!this.el.mission) return;
    this.el.mission.textContent = text || '';
    this.el.mission.classList.toggle('hidden', !text);
  }

  // north-up tactical minimap: player arrow, horde dots, explosive barrels
  drawMinimap(player, zombies, barrels) {
    const cv = this.el.minimap;
    if (!cv || !player) return;
    const ctx = cv.getContext('2d');
    const W = cv.width, cx = W / 2, cy = W / 2;
    const RANGE = 95;
    const scale = (W / 2) / RANGE;
    ctx.clearRect(0, 0, W, W);
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, W / 2 - 1, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(8,12,16,0.78)';
    ctx.fillRect(0, 0, W, W);
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    for (const r of [0.33, 0.66, 0.99]) {
      ctx.beginPath(); ctx.arc(cx, cy, (W / 2 - 1) * r, 0, Math.PI * 2); ctx.stroke();
    }
    const plot = (x, z) => [cx + (x - player.pos.x) * scale, cy + (z - player.pos.z) * scale];
    if (barrels) for (const b of barrels) {
      if (b.dead) continue;
      const [x, y] = plot(b.x, b.z);
      if (x < 0 || y < 0 || x > W || y > W) continue;
      ctx.fillStyle = '#ff9a3c'; ctx.fillRect(x - 2, y - 2, 4, 4);
    }
    if (zombies) for (const z of zombies) {
      if (!z.alive) continue;
      const [x, y] = plot(z.pos.x, z.pos.z);
      if (x < 0 || y < 0 || x > W || y > W) continue;
      const boss = z.type === 'boss';
      ctx.fillStyle = boss ? '#ff2a4a' : (z.aggro ? '#e5453c' : '#8a4a42');
      ctx.beginPath(); ctx.arc(x, y, boss ? 5 : 2.6, 0, Math.PI * 2); ctx.fill();
    }
    const dx = -Math.sin(player.yaw), dz = -Math.cos(player.yaw);
    ctx.translate(cx, cy);
    ctx.rotate(Math.atan2(dx, -dz));
    ctx.fillStyle = '#ffd24a';
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(4.5, 5); ctx.lineTo(-4.5, 5); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,150,80,0.35)';
    ctx.beginPath(); ctx.arc(cx, cy, W / 2 - 1, 0, Math.PI * 2); ctx.stroke();
  }
  showGameOver() { this.el.gameover.classList.remove('hidden'); }
  hideGameOver() { this.el.gameover.classList.add('hidden'); }
  showVictory(o) {
    this.el.vicTitle.textContent = o.title;
    this.el.vicSub.textContent = o.sub;
    this.el.vicReward.textContent = `+${o.reward} SCRAP`;
    this.el.vicKills.textContent = o.kills;
    this.el.vicScore.textContent = o.score;
    this.el.vicNext.textContent = o.next || '—';
    this.el.vicNextBtn.style.display = o.hasNext ? '' : 'none';
    this.el.victory.classList.remove('hidden');
  }
  hideVictory() { this.el.victory.classList.add('hidden'); }
  showNotice(title, text) {
    this.el.noticeTitle.textContent = title;
    this.el.noticeText.textContent = text;
    this.el.notice.classList.remove('hidden');
  }
  hideNotice() { this.el.notice.classList.add('hidden'); }
  setCampaignStatus(txt) { if (this.el.campaignStatus) this.el.campaignStatus.textContent = txt ? `· ${txt}` : ''; }
  showAchievements(profile) {
    this.el.achList.innerHTML = ACHIEVEMENTS.map(def => {
      const got = !!profile.data.achievements[def.id];
      return `<div class="ach-row ${got ? 'got' : 'locked'}"><span class="ach-icon">${got ? '🏆' : '🔒'}</span><span class="ach-name">${def.name}</span><span class="ach-desc">${def.desc}</span></div>`;
    }).join('');
    this.el.achievements.classList.remove('hidden');
  }
  hideAchievements() { this.el.achievements.classList.add('hidden'); }
  setDailyLabel(txt) { if (this.el.dailyLabel) this.el.dailyLabel.textContent = txt; }

  setWeaponIcon(key) {
    if (!this.el.weaponIcon) return;
    this.el.weaponIcon.innerHTML = WEAPON_SVG[key] || WEAPON_SVG.pistol;
  }

  showInventory(profile) {
    const p = profile.data;
    const owned = new Set(['pistol', 'smg', ...p.ownedWeapons]);
    const order = ['pistol', 'shotgun', 'smg', 'rifle', 'revolver', 'sniper', 'lmg'];
    const pips = (n) => '●'.repeat(n) + '○'.repeat(UPGRADE_MAX - n);
    const wRows = order.map(k => {
      const u = profile.upg(k);
      const locked = !owned.has(k);
      return `<div class="inv-row ${locked ? 'locked' : ''}"><span class="inv-name">${WEAPONS[k].name}</span><span class="inv-state">${locked ? `🔒 ${profile.weaponPrice(k)} scrap — buy in SHOP` : `DMG ${pips(u.dmg)} · MAG ${pips(u.mag)} · REL ${pips(u.rel)}`}</span></div>`;
    }).join('');
    const skRow = (label, v) => `<div class="inv-row"><span class="inv-name">${label}</span><span class="inv-state">${'●'.repeat(v)}${'○'.repeat(SKILL_MAX - v)}</span></div>`;
    this.el.invBody.innerHTML = `
      <div class="inv-head">LEVEL ${p.level} · ${p.scrap} SCRAP · ${p.skillPoints} SKILL PT${p.skillPoints === 1 ? '' : 'S'} AVAILABLE</div>
      <div class="inv-sub">WEAPONS</div>${wRows}
      <div class="inv-sub">SKILLS</div>
      ${skRow('COMBAT', p.skills.combat)}${skRow('SURVIVAL', p.skills.survival)}${skRow('SCAVENGE', p.skills.scavenge)}
      <div class="inv-sub">COMBAT RECORD</div>
      <div class="inv-stats">
        <span>KILLS <b>${p.stats.kills}</b></span><span>HEADSHOTS <b>${p.stats.headshots}</b></span>
        <span>BEST WAVE <b>${p.stats.bestWave}</b></span><span>BOSSES <b>${p.stats.bossKills || 0}</b></span>
        <span>MISSIONS <b>${p.stats.missionsDone}</b></span><span>CAMPAIGN <b>${profile.campaignStatus() || '—'}</b></span>
      </div>`;
    this.el.inventory.classList.remove('hidden');
  }
  hideInventory() { this.el.inventory.classList.add('hidden'); }

  // ---------- HUD updates ----------
  setHealth(hp, max = 100) {
    const k = Math.max(0, hp / max);
    this.el.healthFill.style.width = `${k * 100}%`;
    this.el.healthFill.classList.toggle('low', k < 0.3);
    this.el.healthNum.textContent = `${Math.ceil(hp)} / ${Math.ceil(max)}`;
  }

  setStamina(v, max = 100) {
    this.el.staminaFill.style.width = `${Math.max(0, v / max) * 100}%`;
    if (this.el.staminaNum) this.el.staminaNum.textContent = `${Math.ceil(Math.max(0, v))} / ${Math.ceil(max)}`;
  }

  setAmmo(mag, reserve, weaponName) {
    this.el.ammoMag.textContent = mag;
    this.el.ammoMag.classList.toggle('empty', mag === 0);
    this.el.ammoReserve.textContent = reserve;
    this.el.weaponName.textContent = weaponName;
  }

  setScore(score) { this.el.score.textContent = score.toLocaleString(); }
  setKills(n) { this.el.kills.textContent = n; }

  setCombo(combo) {
    if (combo >= 2) {
      this.el.comboBox.classList.remove('hidden');
      this.el.combo.textContent = `x${combo}`;
    } else {
      this.el.comboBox.classList.add('hidden');
    }
  }

  setObjective(text) { this.el.objective.textContent = text; }
  setZombieCount(n, total) {
    this.el.zombieCount.textContent = n > 0 ? `${n} HOSTILE${n > 1 ? 'S' : ''} REMAINING` : '';
  }

  setWeaponSlots(keys, current) {
    const names = { pistol: 'M9', shotgun: '870', smg: 'MP5', rifle: 'AK', revolver: 'PYTHON', sniper: 'AWP', lmg: 'M249' };
    const order = ['pistol', 'shotgun', 'smg', 'rifle', 'revolver', 'sniper', 'lmg'];
    this.el.weaponSlots.innerHTML = order.map((k, i) => {
      const has = keys.includes(k);
      const active = k === current;
      return `<span class="wslot ${active ? 'active' : ''}" style="${has ? '' : 'opacity:0.32'}">
        <span class="ws-key">${i + 1}</span>${names[k]}</span>`;
    }).join('');
  }

  setADS(on) { this.el.crosshair.classList.toggle('ads', on); }

  hitmarker(headshot = false) {
    const hm = this.el.hitmarker;
    hm.classList.remove('show', 'hs');
    void hm.offsetWidth;   // restart animation
    if (headshot) hm.classList.add('hs');
    hm.classList.add('show');
  }

  waveBanner(n, sub) {
    const b = this.el.waveBanner;
    this.el.waveNumber.textContent = n;
    this.el.waveSub.textContent = sub;
    b.classList.remove('hidden');
    b.style.animation = 'none';
    void b.offsetWidth;
    b.style.animation = '';
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => b.classList.add('hidden'), 2600);
  }

  killfeed(text, headshot = false) {
    const div = document.createElement('div');
    div.className = 'kf-entry' + (headshot ? ' hs' : '');
    div.textContent = text;
    this.el.killfeed.prepend(div);
    while (this.el.killfeed.children.length > 5) {
      this.el.killfeed.lastChild.remove();
    }
    setTimeout(() => div.classList.add('fade'), 2600);
    setTimeout(() => div.remove(), 3400);
  }

  prompt(html) {
    if (html === null) {
      this.el.prompt.classList.add('hidden');
      return;
    }
    this.el.prompt.innerHTML = html;
    this.el.prompt.classList.remove('hidden');
  }

  damageFlash() {
    const f = this.el.damageFlash;
    f.classList.add('on');
    clearTimeout(this._flashTimer);
    this._flashTimer = setTimeout(() => f.classList.remove('on'), 90);
  }

  gameOver(stats) {
    this.el.goTime.textContent = stats.time;
    this.el.goWave.textContent = stats.wave;
    this.el.goKills.textContent = stats.kills;
    this.el.goAcc.textContent = `${stats.accuracy}%`;
    this.el.goHs.textContent = stats.headshots;
    this.el.goScore.textContent = stats.score.toLocaleString();
    this.el.goCause.textContent = stats.cause || 'overrun by the horde';
    this.showGameOver();
  }

  clearFeed() { this.el.killfeed.innerHTML = ''; }
}
