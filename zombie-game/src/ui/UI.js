// ============================================================
// NIGHTFALL — HUD & menu bindings
// ============================================================

import { ACHIEVEMENTS } from '../systems/Profile.js';

const $ = (id) => document.getElementById(id);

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

  // ---------- HUD updates ----------
  setHealth(hp, max = 100) {
    const k = Math.max(0, hp / max);
    this.el.healthFill.style.width = `${k * 100}%`;
    this.el.healthFill.classList.toggle('low', k < 0.3);
    this.el.healthNum.textContent = Math.ceil(hp);
  }

  setStamina(v, max = 100) {
    this.el.staminaFill.style.width = `${Math.max(0, v / max) * 100}%`;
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
