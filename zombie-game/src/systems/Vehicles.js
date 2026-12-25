// ============================================================
// Vehicles — drivable SUVs. World flags a few parked wrecks as
// drivable; this system claims them (their colliders follow the
// car), handles enter/exit, arcade driving, fuel + hull, and
// scrap repairs. While driving, player.pos tracks the car so
// zombies/minimap/objectives keep working; zombie hits are
// redirected from the player to the hull.
// ============================================================
import * as THREE from 'three';

const ENTER_RANGE = 3.8;
const MAX_SPEED = 26;        // m/s forward (~94 km/h)
const MAX_REVERSE = -8;
const ACCEL = 13;
const BRAKE = 24;
const WHEELBASE = 2.9;
const REPAIR_COST = 15;      // scrap
const REPAIR_AMOUNT = 45;
const REFUEL_AMOUNT = 60;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Vehicles {
  constructor({ world, player, camera, audio }) {
    this.world = world;
    this.player = player;
    this.camera = camera;
    this.audio = audio;
    this.profile = null;         // set by main (scrap repairs)
    this.weapons = null;         // set by main via setWeapons()
    this.cars = [];
    this.driving = null;         // active car record
    this.speed = 0;
    this.steer = 0;
    this.keys = {};
    this.touchAxes = null;       // () => ({x right, y forward}) touch joystick
    this._wheelSpin = 0;
    this._camPos = new THREE.Vector3();
    this._engine = null;

    window.addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
      if (e.code === 'KeyR' && this.driving) this.repair();
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
  }

  setWeapons(w) { this.weapons = w; }

  claimDrivables(list) {
    for (const spec of list || []) {
      const car = {
        group: spec.group,
        wheels: spec.wheels || [],
        collider: spec.collider || null,
        heading: spec.heading,
        fuel: 100,
        hull: 100,
        home: { x: spec.group.position.x, z: spec.group.position.z, heading: spec.heading },
      };
      this.cars.push(car);
      this._updateCollider(car);
    }
  }

  reset() {
    if (this.driving) this.exit();
    this.speed = 0;
    this.steer = 0;
    for (const car of this.cars) {
      car.group.position.set(car.home.x, 0, car.home.z);
      car.heading = car.home.heading;
      car.group.rotation.y = car.heading;
      car.fuel = 100;
      car.hull = 100;
      this._updateCollider(car);
    }
  }

  // ---- enter / exit ----
  nearest(pos) {
    let best = null, bd = ENTER_RANGE;
    for (const car of this.cars) {
      const d = Math.hypot(car.group.position.x - pos.x, car.group.position.z - pos.z);
      if (d < bd) { bd = d; best = car; }
    }
    return best;
  }

  nearbyText(pos) {
    const car = this.nearest(pos);
    if (!car || car.hull <= 0) return null;
    return `PRESS <b>E</b> TO DRIVE · FUEL ${Math.ceil(car.fuel)}% · HULL ${Math.ceil(car.hull)}%`;
  }

  toggle() {
    if (this.driving) this.exit();
    else this.enter();
  }

  enter() {
    const car = this.nearest(this.player.pos);
    if (!car || car.hull <= 0) return;
    this.driving = car;
    this.speed = 0;
    this.steer = 0;
    const p = this.player;
    p.inVehicle = true;
    p.inputEnabled = false;
    p.pos.copy(car.group.position);
    p.pos.y = 0;
    if (this.weapons) this.weapons.driving = true;
    const f = this._forward(car.heading);
    this._camPos.copy(car.group.position).addScaledVector(f, -8.5);
    this._camPos.y = 3.1;
    this._startEngine();
  }

  exit() {
    const car = this.driving;
    if (!car) return;
    const p = this.player;
    const f = this._forward(car.heading);
    const left = new THREE.Vector3(f.z, 0, -f.x);   // driver's side
    p.pos.copy(car.group.position).addScaledVector(left, 2.3);
    p.pos.y = 0;
    p.yaw = Math.atan2(-left.x, -left.z);
    p.pitch = 0;
    if (p.vel) p.vel.set(0, 0, 0);
    p.inVehicle = false;
    p.inputEnabled = true;
    this.driving = null;
    this.speed = 0;
    this.steer = 0;
    if (this.weapons) this.weapons.driving = false;
    this._stopEngine();
    this.world.resolveCircle(p.pos, 0.45, 1.7);
  }

  // ---- damage / repair ----
  damageCar(amount) {           // zombie hits redirected from player
    if (!this.driving) return;
    this._hurtHull(amount);
  }

  _hurtHull(amount) {
    const car = this.driving;
    if (!car) return;
    car.hull = Math.max(0, car.hull - amount);
    if (car.hull <= 0 && this.driving) this.exit();   // wrecked: forced eject
  }

  repair() {
    const car = this.driving;
    if (!car || !this.profile) return;
    if (car.fuel < 20 && this.profile.scrap >= REPAIR_COST) {
      this.profile.data.scrap -= REPAIR_COST;
      this.profile.save();
      car.fuel = Math.min(100, car.fuel + REFUEL_AMOUNT);
    } else if (car.hull < 100 && this.profile.scrap >= REPAIR_COST) {
      this.profile.data.scrap -= REPAIR_COST;
      this.profile.save();
      car.hull = Math.min(100, car.hull + REPAIR_AMOUNT);
    }
  }

  statusText() {
    const car = this.driving;
    if (!car) return null;
    const act = car.fuel < 20 ? 'REFUEL' : 'REPAIR';
    return `<b>[E]</b> EXIT · <b>[R]</b> ${act} (15 scrap) · FUEL ${Math.ceil(car.fuel)}% · HULL ${Math.ceil(car.hull)}%`;
  }

  // ---- driving ----
  _forward(h) { return new THREE.Vector3(Math.cos(h), 0, -Math.sin(h)); }

  _updateCollider(car) {
    const col = car.collider;
    if (!col) return;
    const p = car.group.position;
    const cos = Math.abs(Math.cos(car.heading));
    const sin = Math.abs(Math.sin(car.heading));
    const hx = 2.5 * cos + 1.4 * sin;
    const hz = 2.5 * sin + 1.4 * cos;
    col.min.set(p.x - hx, 0, p.z - hz);
    col.max.set(p.x + hx, 2.1, p.z + hz);
  }

  update(dt) {
    const car = this.driving;
    if (!car) return;
    const k = this.keys;
    let throttle = 0, steerIn = 0;   // steerIn > 0 = left
    if (k['KeyW'] || k['ArrowUp']) throttle += 1;
    if (k['KeyS'] || k['ArrowDown']) throttle -= 1;
    if (k['KeyA'] || k['ArrowLeft']) steerIn += 1;
    if (k['KeyD'] || k['ArrowRight']) steerIn -= 1;
    if (this.touchAxes) {
      const t = this.touchAxes();
      throttle += t.y;               // joystick up = forward
      steerIn += -t.x;               // joystick left = steer left
    }
    throttle = clamp(throttle, -1, 1);
    steerIn = clamp(steerIn, -1, 1);

    // steering (smoothed)
    this.steer += (steerIn * 0.55 - this.steer) * Math.min(1, dt * 7);

    // longitudinal
    if (car.fuel > 0) {
      if (throttle > 0) this.speed = Math.min(MAX_SPEED, this.speed + ACCEL * throttle * dt);
      else if (throttle < 0) {
        if (this.speed > 0.5) this.speed = Math.max(0, this.speed - BRAKE * dt);
        else this.speed = Math.max(MAX_REVERSE, this.speed - ACCEL * 0.6 * dt);
      }
    }
    if (throttle === 0) this.speed -= this.speed * Math.min(1, 0.55 * dt) + Math.sign(this.speed) * Math.min(Math.abs(this.speed), 3 * dt);
    else this.speed *= Math.exp(-0.06 * dt);
    if (Math.abs(this.speed) < 0.04 && throttle === 0) this.speed = 0;

    // bicycle-model yaw
    if (Math.abs(this.speed) > 0.05) {
      car.heading += (this.speed / WHEELBASE) * Math.tan(this.steer) * dt;
    }

    // integrate + collide (own collider excluded)
    const f = this._forward(car.heading);
    const pos = car.group.position;
    pos.addScaledVector(f, this.speed * dt);
    const px = pos.x, pz = pos.z;
    this.world.resolveCircle(pos, 1.55, 2.1, car.collider);
    const pushed = Math.hypot(pos.x - px, pos.z - pz);
    if (pushed > 0.02) {
      const impact = Math.abs(this.speed);
      if (impact > 7) this._hurtHull((impact - 6) * 1.7);
      this.speed *= 0.25;
    }

    if (!this.driving) return;   // wrecked on impact -> already ejected

    // fuel burn
    if (throttle !== 0 && car.fuel > 0) {
      car.fuel = Math.max(0, car.fuel - dt * (0.45 + Math.abs(this.speed) * 0.028));
    }

    // pose + wheels
    car.group.rotation.y = car.heading;
    this._wheelSpin += (this.speed * dt) / 0.47;
    for (const w of car.wheels) w.rotation.y = this._wheelSpin;
    this._updateCollider(car);

    // player rides along (zombies/minimap target the car)
    this.player.pos.set(pos.x, 0, pos.z);

    // chase camera
    const desired = pos.clone().addScaledVector(f, -(8.5 + Math.abs(this.speed) * 0.07));
    desired.y = 3.1 + Math.abs(this.speed) * 0.015;
    this._camPos.lerp(desired, 1 - Math.exp(-4.5 * dt));
    this.camera.position.copy(this._camPos);
    const look = pos.clone().addScaledVector(f, 3.5);
    look.y = 1.4;
    this.camera.lookAt(look);
    const fovT = 62 + Math.min(14, Math.abs(this.speed) * 0.5);
    if (Math.abs(this.camera.fov - fovT) > 0.05) {
      this.camera.fov = fovT;
      this.camera.updateProjectionMatrix();
    }

    this._engineUpdate(car, throttle);
  }

  // ---- engine hum (procedural, on the shared audio ctx) ----
  _startEngine() {
    try {
      const ctx = this.audio && this.audio.ctx;
      if (!ctx || this._engine) return;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 55;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 380;
      const gain = ctx.createGain();
      gain.gain.value = 0.04;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.audio.sfxBus || ctx.destination);
      osc.start();
      this._engine = { osc, gain, filter };
    } catch (e) { /* silent engine */ }
  }

  _engineUpdate(car, throttle) {
    if (!this._engine) return;
    const freq = car.fuel > 0 ? 55 + Math.abs(this.speed) * 3.4 + Math.abs(throttle) * 14 : 30;
    this._engine.osc.frequency.value = freq;
    this._engine.filter.frequency.value = 320 + Math.abs(this.speed) * 22;
  }

  _stopEngine() {
    if (!this._engine) return;
    try { this._engine.osc.stop(); this._engine.gain.disconnect(); } catch (e) { /* already stopped */ }
    this._engine = null;
  }
}
