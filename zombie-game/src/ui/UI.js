// ============================================================
// NIGHTFALL — HUD & menu bindings
// ============================================================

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
      controls: $('controls'),
      settings: $('settings'),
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
  showGameOver() { this.el.gameover.classList.remove('hidden'); }
  hideGameOver() { this.el.gameover.classList.add('hidden'); }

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
    const names = { pistol: 'M9', shotgun: '870', smg: 'MP5', rifle: 'AK' };
    const order = ['pistol', 'shotgun', 'smg', 'rifle'];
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
