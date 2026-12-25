// ============================================================
// NIGHTFALL — touch controls (mobile): floating joystick,
// thumb-look, and action buttons. Talks to the same player
// callbacks the keyboard/mouse path uses.
// ============================================================

const LOOK_SENS = 0.0026;
const JOY_RADIUS = 58;      // px
const DEADZONE = 0.14;      // normalized units
const SPRINT_STICK = 0.92;  // full deflection = sprint

export class TouchControls {
  constructor({ canvas, player, onPause, getWeaponSlot }) {
    this.canvas = canvas;
    this.player = player;
    this.onPause = onPause;
    this.getWeaponSlot = getWeaponSlot;
    this.active = false;

    this.moveId = null;
    this.lookId = null;
    this.moveOx = 0; this.moveOy = 0;
    this.lookX = 0; this.lookY = 0;
    this.sensMul = 1;   // set from Settings

    this.el = {
      joy: document.getElementById('t-joy'),
      knob: document.getElementById('t-joy-knob'),
      ads: document.getElementById('t-ads'),
      crouch: document.getElementById('t-crouch'),
    };

    this._bindCanvas();
    this._bindButtons();
  }

  activate() {
    if (this.active) return;
    this.active = true;
    this.player.touchMode = true;
    document.body.classList.add('touch-mode');
  }

  // ----------------------------------------------------------
  // canvas: left half = movement joystick, right half = look
  // ----------------------------------------------------------
  _bindCanvas() {
    const c = this.canvas;

    this._onStart = (e) => {
      if (!this.active || !this.player.inputEnabled) return;
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.clientX < window.innerWidth * 0.45 && this.moveId === null) {
          this.moveId = t.identifier;
          this.moveOx = t.clientX;
          this.moveOy = t.clientY;
          this.el.joy.style.left = `${t.clientX}px`;
          this.el.joy.style.top = `${t.clientY}px`;
          this.el.joy.classList.remove('hidden');
          this._setKnob(0, 0);
        } else if (this.lookId === null) {
          this.lookId = t.identifier;
          this.lookX = t.clientX;
          this.lookY = t.clientY;
        }
      }
    };

    this._onMove = (e) => {
      if (!this.active || !this.player.inputEnabled) return;
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === this.moveId) {
          let dx = t.clientX - this.moveOx;
          let dy = t.clientY - this.moveOy;
          const len = Math.hypot(dx, dy);
          if (len > JOY_RADIUS) { dx = (dx / len) * JOY_RADIUS; dy = (dy / len) * JOY_RADIUS; }
          this._setKnob(dx, dy);
          const nx = dx / JOY_RADIUS;
          const ny = -dy / JOY_RADIUS;   // up = forward
          const mag = Math.hypot(nx, ny);
          if (mag < DEADZONE) {
            this.player.touchMove.x = 0;
            this.player.touchMove.y = 0;
            this.player.touchSprint = false;
          } else {
            this.player.touchMove.x = nx;
            this.player.touchMove.y = ny;
            this.player.touchSprint = mag >= SPRINT_STICK;
          }
        } else if (t.identifier === this.lookId) {
          const dx = t.clientX - this.lookX;
          const dy = t.clientY - this.lookY;
          this.lookX = t.clientX;
          this.lookY = t.clientY;
          const p = this.player;
          p.yaw -= dx * LOOK_SENS * (this.sensMul || 1);
          p.pitch -= dy * LOOK_SENS * (this.sensMul || 1) * (p.invertY ? -1 : 1);
          p.pitch = Math.max(-1.5, Math.min(1.5, p.pitch));
        }
      }
    };

    this._onEnd = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.moveId) {
          this.moveId = null;
          this.player.touchMove.x = 0;
          this.player.touchMove.y = 0;
          this.player.touchSprint = false;
          this.el.joy.classList.add('hidden');
        } else if (t.identifier === this.lookId) {
          this.lookId = null;
        }
      }
    };

    c.addEventListener('touchstart', this._onStart, { passive: false });
    c.addEventListener('touchmove', this._onMove, { passive: false });
    c.addEventListener('touchend', this._onEnd, { passive: false });
    c.addEventListener('touchcancel', this._onEnd, { passive: false });
  }

  _setKnob(dx, dy) {
    this.el.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  }

  // ----------------------------------------------------------
  // buttons → the same callbacks keyboard/mouse use
  // ----------------------------------------------------------
  _btn(idOrEl, down, up) {
    const el = typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
    if (!el) return null;
    const start = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!this.player.inputEnabled || !this.player.alive) return;
      el.classList.add('pressed');
      if (down) down();
    };
    const end = (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.classList.remove('pressed');
      if (up) up();
    };
    el.addEventListener('touchstart', start, { passive: false });
    el.addEventListener('touchend', end, { passive: false });
    el.addEventListener('touchcancel', end, { passive: false });
    // desktop click fallback (hybrid devices)
    el.addEventListener('click', (e) => { e.preventDefault(); });
    return el;
  }

  _bindButtons() {
    const p = this.player;

    this._btn('t-fire',
      () => p.onFirePressed && p.onFirePressed(),
      () => p.onFireReleased && p.onFireReleased());

    this._btn('t-jump', () => p.tryJump());

    this._btn('t-reload', () => p.onReload && p.onReload());

    this._btn('t-melee', () => p.onMelee && p.onMelee());
    this._btn('t-vehicle', () => p.onVehicleToggle && p.onVehicleToggle());
    this._btn('t-sprint', () => { p.touchSprint = true; }, () => { p.touchSprint = false; });

    this._btn('t-ads', () => {
      p.ads = !p.ads;
      this.el.ads.classList.toggle('on', p.ads);
    });

    this._btn('t-crouch', () => {
      p.crouch = !p.crouch;
      this.el.crouch.classList.toggle('on', p.crouch);
    });

    this._btn('t-pause', () => this.onPause && this.onPause());

    document.querySelectorAll('#t-weapons .t-wslot').forEach((el) => {
      this._btn(el, () => {
        p.onWeaponSlot && p.onWeaponSlot(Number(el.dataset.slot));
        this.syncWeapons();
      });
    });
  }

  // highlight the pill of the currently equipped weapon
  syncWeapons() {
    const slot = this.getWeaponSlot ? this.getWeaponSlot() : 1;
    document.querySelectorAll('#t-weapons .t-wslot').forEach((x) => {
      x.classList.toggle('on', Number(x.dataset.slot) === slot);
    });
  }

  // reset pressed states when leaving play (pause/death)
  reset() {
    if (this.moveId !== null) {
      this.moveId = null;
      this.player.touchMove.x = 0;
      this.player.touchMove.y = 0;
      this.player.touchSprint = false;
      this.el.joy.classList.add('hidden');
    }
    this.lookId = null;
    this.player.ads = false;
    this.player.crouch = false;
    this.el.ads.classList.remove('on');
    this.el.crouch.classList.remove('on');
    document.querySelectorAll('.t-btn, .t-wslot').forEach(x => x.classList.remove('pressed', 'on'));
  }
}
