// ============================================================
// NIGHTFALL — first-person player controller
// ============================================================
import * as THREE from 'three';
import { PLAYER, WORLD, DIFFICULTY } from '../config.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Player {
  constructor(camera, world, audio) {
    this.camera = camera;
    this.world = world;
    this.audio = audio;

    this.pos = V(2, 0, 6);          // feet position
    this.vel = V(0, 0, 0);
    this.yaw = Math.PI;             // face the town
    this.pitch = 0;

    this.alive = true;
    this.health = this.maxHealth || PLAYER.maxHealth;
    this.stamina = PLAYER.staminaMax;
    this.lastDamageTime = -99;

    this.grounded = true;
    // settings-driven feel (set by ui/Settings.js)
    this.sensMul = 1;
    this.invertY = false;
    this.gravityMul = 1;
    this._coyoteT = 0;
    this._jumpBufferT = 0;
    this._lastGroundT = -9;
    this.crouch = false;
    this.sprinting = false;
    this.ads = false;
    this.bobPhase = 0;
    this.bobAmount = 0;
    this.stepTimer = 0;

    // camera feel
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.shake = 0;
    this.trauma = 0;
    this.fovCurrent = PLAYER.fov;
    this.maxHealth = PLAYER.maxHealth;   // skill-scaled (Profile survival)
    this.regenRateMul = 1;
    this.baseFov = PLAYER.fov;           // settings-driven hip FOV
    this.adsFovTarget = PLAYER.adsFov;   // per-weapon ADS zoom
    this._screamT = 0;                   // screamer disorientation timer
    this.landImpact = 0;
    this.hurtTilt = 0;

    this.keys = new Set();
    this.difficulty = 'normal';
    this.inputEnabled = false;   // gate: only while actively playing
    this.freeLook = false;       // true if pointer lock is unavailable (fallback)
    this.touchMode = false;      // mobile controls active
    this.touchMove = { x: 0, y: 0 };   // joystick vector (x right, y forward)
    this.touchSprint = false;    // full stick deflection

    this.onFirePressed = null;      // set by weapons
    this.onFireHeld = null;
    this.onFireReleased = null;
    this.onReload = null;
    this.onWeaponSlot = null;
    this.onWeaponCycle = null;
    this.onMelee = null;
    this.onVehicleToggle = null;  // set by main → Vehicles.toggle (KeyE)
    this.onVehicleHit = null;     // (dmg) => hull damage while driving
    this.inVehicle = false;

    this._bindInput();
  }

  reset() {
    this.pos.set(2, 0, 6);
    this.vel.set(0, 0, 0);
    this.yaw = Math.PI;
    this.pitch = 0;
    this.alive = true;
    this.health = this.maxHealth || PLAYER.maxHealth;
    this.stamina = PLAYER.staminaMax;
    this.lastDamageTime = -99;
    this.recoilPitch = this.recoilYaw = 0;
    this.trauma = 0;
    this.hurtTilt = 0;
    this.freeLook = false;
    this.touchMove.x = 0;
    this.touchMove.y = 0;
    this.touchSprint = false;
    this.keys.clear();
    this._jumpBufferT = 0;
    this._coyoteT = 0;
    this._lastGroundT = -9;
  }

  get eyePos() {
    const h = (this.crouch ? 1.12 : WORLD.eyeHeight);
    return V(this.pos.x, this.pos.y + h, this.pos.z);
  }

  get difficultyDef() { return DIFFICULTY[this.difficulty]; }

  // ----------------------------------------------------------
  // input
  // ----------------------------------------------------------
  _bindInput() {
    this._onKeyDown = (e) => {
      if (e.repeat) return;
      const k = e.code;
      this.keys.add(k);
      if (k === 'KeyR' && this.onReload) this.onReload();
      if (k === 'KeyF' && this.onMelee) this.onMelee();
      if (k === 'KeyE' && this.onVehicleToggle) this.onVehicleToggle();
      if (/^Digit[1-7]$/.test(k) && this.onWeaponSlot) {
        this.onWeaponSlot(Number(k.slice(5)));
      }
      if (k === 'ControlLeft' || k === 'KeyC') this.crouch = true;
      if (k === 'Space') this.tryJump();
      // prevent page scroll on space
      if (k === 'Space') e.preventDefault();
    };
    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
      if (e.code === 'ControlLeft' || e.code === 'KeyC') this.crouch = false;
    };
    this._onMouseMove = (e) => {
      const locked = !!document.pointerLockElement;
      if (!this.inputEnabled) return;
      if (!locked && !this.freeLook) return;
      const sens = 0.0021 * (this.sensMul || 1) * (this._screamT > 0 ? 0.5 : 1);
      const adsMul = this.ads ? 0.62 : 1;
      this.yaw -= e.movementX * sens * adsMul;
      this.pitch -= e.movementY * sens * adsMul * (this.invertY ? -1 : 1);
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch));
    };
    this._onMouseDown = (e) => {
      if (!this.inputEnabled || !this.alive) return;
      if (e.button === 0 && this.onFirePressed) this.onFirePressed();
      if (e.button === 2) this.ads = true;
    };
    this._onMouseUp = (e) => {
      if (e.button === 0 && this.onFireReleased) this.onFireReleased();
      if (e.button === 2) this.ads = false;
    };
    this._onWheel = (e) => {
      if (!this.inputEnabled) return;
      if (this.onWeaponCycle) this.onWeaponCycle(Math.sign(e.deltaY));
    };
    this._onContext = (e) => e.preventDefault();

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('wheel', this._onWheel, { passive: true });
    window.addEventListener('contextmenu', this._onContext);
  }

  tryJump() {
    // buffered jump — executed in update() when grounded (or in the
    // coyote window just after leaving the ground)
    if (this.alive) this._jumpBufferT = 0.15;
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('contextmenu', this._onContext);
  }

  // ----------------------------------------------------------
  // damage / healing
  // ----------------------------------------------------------
  takeDamage(amount, source) {
    if (!this.alive) return;
    if (this.inVehicle && this.onVehicleHit) { this.onVehicleHit(amount); return; }
    const scaled = amount * this.difficultyDef.dmgTaken;
    this.health -= scaled;
    this.lastDamageTime = performance.now() / 1000;
    this.trauma = Math.min(1, this.trauma + 0.45);
    this.hurtTilt = (Math.random() - 0.5) * 0.09;
    if (this.audio) this.audio.playerHurt();
    if (this.onDamaged) this.onDamaged(scaled, source);
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
      if (this.onDeath) this.onDeath(source);
    }
  }

  heal(amount) {
    this.health = Math.min(this.maxHealth || PLAYER.maxHealth, this.health + amount);
  }

  // ----------------------------------------------------------
  // per-frame
  // ----------------------------------------------------------
  update(dt) {
    if (!this.alive) {
      // death cam: slow tilt
      this._updateCamera(dt, true);
      return;
    }

    const now = performance.now() / 1000;
    this._jumpBufferT = Math.max(0, (this._jumpBufferT || 0) - Math.min(dt, 0.05));
    if (this._screamT > 0) this._screamT = Math.max(0, this._screamT - dt);
    if (this.grounded) this._lastGroundT = now;

    // ---------- wish direction ----------
    // must match the camera's local -Z forward: (-sin yaw, 0, -cos yaw)
    const forward = V(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = V(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = V(0, 0, 0);
    if (this.keys.has('KeyW')) wish.add(forward);
    if (this.keys.has('KeyS')) wish.sub(forward);
    if (this.keys.has('KeyD')) wish.add(right);
    if (this.keys.has('KeyA')) wish.sub(right);
    // touch joystick (already normalized, screen-relative)
    if (this.touchMode && (this.touchMove.x !== 0 || this.touchMove.y !== 0)) {
      wish.addScaledVector(forward, this.touchMove.y);
      wish.addScaledVector(right, this.touchMove.x);
    }
    const hasInput = wish.lengthSq() > 0;
    if (hasInput) wish.normalize();

    // ---------- sprint & stamina ----------
    const wantSprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ||
      (this.touchMode && this.touchSprint);
    this.sprinting = wantSprint && hasInput && !this.crouch && !this.ads &&
      this.stamina > PLAYER.staminaSprintMin && this.grounded;
    if (this.sprinting) {
      this.stamina = Math.max(0, this.stamina - PLAYER.staminaDrain * dt);
    } else {
      this.stamina = Math.min(PLAYER.staminaMax, this.stamina + PLAYER.staminaRegen * dt);
    }

    // ---------- speed ----------
    let speed = PLAYER.walkSpeed;
    if (this.crouch) speed = PLAYER.crouchSpeed;
    else if (this.sprinting) speed = PLAYER.sprintSpeed;
    if (this.ads) speed *= PLAYER.adsSpeedMul;

    // ---------- horizontal accel ----------
    const accel = this.grounded ? PLAYER.accel : PLAYER.airAccel;
    const targetVX = wish.x * speed;
    const targetVZ = wish.z * speed;
    this.vel.x += (targetVX - this.vel.x) * Math.min(1, accel * dt);
    this.vel.z += (targetVZ - this.vel.z) * Math.min(1, accel * dt);

    // ---------- jump (buffered + coyote) ----------
    const coyote = now - (this._lastGroundT ?? -9) < 0.12;
    if (this._jumpBufferT > 0 && (this.grounded || coyote)) {
      this.vel.y = PLAYER.jumpVelocity;
      this.grounded = false;
      this._jumpBufferT = 0;
      this._lastGroundT = -9;
    }

    // ---------- gravity ----------
    this.vel.y -= PLAYER.gravity * (this.gravityMul || 1) * dt;

    // integrate in <=8ms substeps so sprinting into walls/props can
    // never tunnel, with collision resolution after every substep
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const sdt = dt / steps;
    const radius = WORLD.playerRadius + (this.crouch ? 0.04 : 0);
    for (let sLine = 0; sLine < steps; sLine++) {
      this.pos.x += this.vel.x * sdt;
      this.pos.y += this.vel.y * sdt;
      this.pos.z += this.vel.z * sdt;

      // ground
      if (this.pos.y <= 0) {
        if (!this.grounded && this.vel.y < -6) {
          this.landImpact = Math.min(1, -this.vel.y / 16);
          if (this.audio) this.audio.jumpLand();
          this.trauma = Math.min(1, this.trauma + this.landImpact * 0.35);
        }
        this.pos.y = 0;
        this.vel.y = 0;
        this.grounded = true;
      }

      // collisions with world
      this.world.resolveCircle(this.pos, radius, this.crouch ? 1.2 : WORLD.playerHeight);
    }

    // ---------- footsteps ----------
    const planarSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && planarSpeed > 0.6) {
      this.stepTimer -= dt * planarSpeed;
      if (this.stepTimer <= 0) {
        this.stepTimer = this.sprinting ? 2.1 : 2.7;
        if (this.audio) this.audio.footstep(this.sprinting);
      }
      this.bobPhase += dt * planarSpeed * 1.6;
      this.bobAmount = Math.min(1, this.bobAmount + dt * 6);
    } else {
      this.bobAmount = Math.max(0, this.bobAmount - dt * 6);
    }

    // ---------- health regen ----------
    if (now - this.lastDamageTime > PLAYER.regenDelay && this.health < (this.maxHealth || PLAYER.maxHealth)) {
      this.health = Math.min(this.maxHealth || PLAYER.maxHealth, this.health + PLAYER.regenRate * (this.regenRateMul || 1) * dt);
    }

    // ---------- decay camera effects ----------
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    this.hurtTilt *= Math.pow(0.02, dt);
    this.landImpact = Math.max(0, this.landImpact - dt * 3);

    this._updateCamera(dt, false);
  }

  _updateCamera(dt, dead) {
    const cam = this.camera;

    // recoil recovery
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, Math.min(1, dt * 9));
    this.recoilYaw = THREE.MathUtils.lerp(this.recoilYaw, 0, Math.min(1, dt * 9));

    // head bob
    const bobY = Math.sin(this.bobPhase * 2) * 0.045 * this.bobAmount;
    const bobX = Math.cos(this.bobPhase) * 0.03 * this.bobAmount;
    const breathe = Math.sin(performance.now() / 1000 * 1.7) * 0.012;

    // shake (trauma^2)
    const t = this.trauma * this.trauma;
    const shakeX = (Math.sin(performance.now() / 1000 * 61) * 0.5 + Math.sin(performance.now() / 1000 * 23)) * t * 0.06;
    const shakeY = (Math.cos(performance.now() / 1000 * 47) * 0.5 + Math.sin(performance.now() / 1000 * 31)) * t * 0.06;

    const eyeH = this.crouch ? 1.12 : WORLD.eyeHeight;
    const crouchLerp = dead ? 0.4 : Math.min(1, dt * 10);
    this._curEyeH = this._curEyeH === undefined ? eyeH : THREE.MathUtils.lerp(this._curEyeH, eyeH, crouchLerp);

    cam.position.set(
      this.pos.x + bobX * Math.cos(this.yaw) + shakeX,
      this.pos.y + this._curEyeH + bobY + breathe - (dead ? 0.7 : 0) + shakeY,
      this.pos.z - bobX * Math.sin(this.yaw) + shakeY * 0.5
    );

    if (dead) {
      cam.rotation.order = 'YXZ';
      cam.rotation.y = this.yaw + this.recoilYaw;
      cam.rotation.x = THREE.MathUtils.lerp(cam.rotation.x, 1.15, Math.min(1, dt * 2.2));
      cam.rotation.z = THREE.MathUtils.lerp(cam.rotation.z, 0.5, Math.min(1, dt * 1.4));
      return;
    }

    cam.rotation.order = 'YXZ';
    cam.rotation.y = this.yaw + this.recoilYaw + shakeX * 0.4;
    cam.rotation.x = this.pitch + this.recoilPitch + shakeY * 0.4 + this.hurtTilt * 0.4;
    cam.rotation.z = this.hurtTilt + Math.cos(this.bobPhase) * 0.006 * this.bobAmount;

    // FOV: sprint & ADS
    const targetFov = this.ads ? (this.adsFovTarget || PLAYER.adsFov) : (this.sprinting ? (this.baseFov || PLAYER.fov) + 6 : (this.baseFov || PLAYER.fov));
    this.fovCurrent = THREE.MathUtils.lerp(this.fovCurrent, targetFov, Math.min(1, dt * 10));
    if (Math.abs(cam.fov - this.fovCurrent) > 0.01) {
      cam.fov = this.fovCurrent;
      cam.updateProjectionMatrix();
    }
  }

  addRecoil(pitch, yaw) {
    this.recoilPitch += pitch;
    this.recoilYaw += yaw;
  }
}
