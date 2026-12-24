// ============================================================
// NIGHTFALL — weapons: viewmodels, firing, reload, melee
// ============================================================
import * as THREE from 'three';
import { WEAPONS } from '../config.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// -----------------------------------------------------------
// procedural viewmodels
// -----------------------------------------------------------
function metal(color, rough = 0.45, metal = 0.75) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  // self-illumination: viewmodels must stay readable at night
  m.emissive = new THREE.Color(color).multiplyScalar(0.9);
  m.emissiveIntensity = 1.4;
  return m;
}
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

function buildViewModel(key) {
  const g = new THREE.Group();
  const dark = metal(0x1c1e22, 0.5, 0.8);
  const steel = metal(0x33363b, 0.35, 0.9);
  const wood = new THREE.MeshStandardMaterial({
    color: 0x4a3020, roughness: 0.9, emissive: 0x35220f, emissiveIntensity: 1.4,
  });
  const polymer = metal(0x23262a, 0.7, 0.2);

  if (key === 'pistol') {
    g.add(box(0.07, 0.075, 0.3, steel, 0, 0.03, -0.1));            // slide
    g.add(box(0.06, 0.05, 0.06, dark, 0, 0.03, -0.26));            // muzzle
    const grip = box(0.065, 0.17, 0.09, polymer, 0, -0.08, 0.02);
    grip.rotation.x = -0.22;
    g.add(grip);
    g.add(box(0.05, 0.04, 0.14, dark, 0, -0.02, 0.0));             // frame
    g.add(box(0.012, 0.03, 0.02, steel, 0, 0.075, -0.22));         // front sight
    g.add(box(0.05, 0.02, 0.02, steel, 0, 0.072, 0.02));           // rear sight
    g.userData.muzzle = V(0, 0.03, -0.3);
  } else if (key === 'shotgun') {
    g.add(box(0.07, 0.07, 0.72, steel, 0, 0.03, -0.2));            // barrel
    g.add(box(0.06, 0.055, 0.6, dark, 0, -0.03, -0.16));           // tube mag
    g.add(box(0.075, 0.1, 0.2, wood, 0, -0.02, 0.16));             // stock
    g.add(box(0.07, 0.06, 0.16, wood, 0, -0.04, -0.05));           // pump
    g.add(box(0.014, 0.035, 0.02, steel, 0, 0.075, -0.52));        // bead sight
    g.add(box(0.05, 0.09, 0.06, dark, 0, -0.08, 0.05));            // trigger area
    g.userData.muzzle = V(0, 0.03, -0.57);
  } else if (key === 'smg') {
    g.add(box(0.07, 0.09, 0.4, polymer, 0, 0.02, -0.08));          // body
    g.add(box(0.045, 0.045, 0.2, steel, 0, 0.03, -0.3));           // barrel shroud
    const mag = box(0.05, 0.16, 0.07, dark, 0, -0.11, 0.0);
    mag.rotation.x = 0.1;
    g.add(mag);
    g.add(box(0.06, 0.05, 0.14, polymer, 0, 0.0, 0.16));           // stock
    g.add(box(0.05, 0.035, 0.07, dark, 0, -0.04, 0.06));           // grip
    g.add(box(0.012, 0.03, 0.02, steel, 0, 0.075, -0.36));         // sight
    g.add(box(0.06, 0.02, 0.02, steel, 0, 0.07, -0.02));           // rear sight
    g.userData.muzzle = V(0, 0.03, -0.41);
  } else { // rifle
    g.add(box(0.07, 0.095, 0.5, dark, 0, 0.02, -0.1));             // receiver
    g.add(box(0.05, 0.05, 0.34, steel, 0, 0.03, -0.4));            // barrel
    const mag = box(0.055, 0.17, 0.1, new THREE.MeshStandardMaterial({
      color: 0x6b4a22, roughness: 0.7, metalness: 0.5, emissive: 0x402a10, emissiveIntensity: 1.4,
    }), 0, -0.1, -0.04);
    mag.rotation.x = -0.35;
    g.add(mag);
    g.add(box(0.07, 0.1, 0.2, wood, 0, -0.01, 0.2));               // stock
    g.add(box(0.06, 0.06, 0.14, wood, 0, -0.02, -0.16));           // handguard
    g.add(box(0.014, 0.04, 0.02, steel, 0, 0.08, -0.55));          // front sight
    g.add(box(0.07, 0.025, 0.03, steel, 0, 0.075, -0.05));         // rear sight
    g.add(box(0.05, 0.06, 0.1, dark, 0, -0.05, 0.1));              // grip
    g.userData.muzzle = V(0, 0.03, -0.58);
  }
  return g;
}

// -----------------------------------------------------------
// weapon system
// -----------------------------------------------------------
export class WeaponSystem {
  constructor({ camera, scene, world, zombies, player, audio, fx }) {
    this.camera = camera;
    this.scene = scene;
    this.world = world;
    this.zombies = zombies;
    this.player = player;
    this.audio = audio;
    this.fx = fx;

    this.state = {};   // key -> { mag, reserve }
    this.unlocked = new Set(['pistol', 'smg']);
    this.current = 'pistol';
    this.cooldown = 0;
    this.reloading = false;
    this.reloadT = 0;
    this.reloadTotal = 0;
    this.triggerHeld = false;
    this.triggerReady = true;   // semi-auto reset
    this.meleeT = 0;
    this.stats = { shots: 0, hits: 0, kills: 0, headshots: 0 };

    this.onHit = null;          // (zombie, headshot, killed) => score events
    this.onAmmoChanged = null;

    for (const key of Object.keys(WEAPONS)) {
      this.state[key] = { mag: WEAPONS[key].mag, reserve: WEAPONS[key].reserve };
    }

    // viewmodel root attached to camera
    this.vmRoot = new THREE.Group();
    this.vmRoot.position.set(0.21, -0.21, -0.4);
    camera.add(this.vmRoot);

    // dedicated fill light so the gun stays readable at night
    this.vmLight = new THREE.PointLight(0xfff1de, 5, 3, 1.2);
    this.vmLight.position.set(0.14, 0.1, -0.12);
    camera.add(this.vmLight);
    this.models = {};
    for (const key of Object.keys(WEAPONS)) {
      const m = buildViewModel(key);
      m.visible = key === this.current;
      m.rotation.y = 0.06;
      this.vmRoot.add(m);
      this.models[key] = m;
    }

    // ADS / sway state
    this.adsK = 0;
    this.swayX = 0; this.swayY = 0;
    this.kick = 0;
    this.bobT = 0;

    // raycaster for zombie hitboxes
    this.ray = new THREE.Raycaster();
    this.ray.far = 250;

    // reusable vectors
    this._dir = new THREE.Vector3();
    this._origin = new THREE.Vector3();
    this._muzzleWorld = new THREE.Vector3();
  }

  reset() {
    for (const key of Object.keys(WEAPONS)) {
      this.state[key] = { mag: WEAPONS[key].mag, reserve: WEAPONS[key].reserve };
    }
    this.unlocked = new Set(['pistol', 'smg']);
    this.current = 'pistol';
    this.cooldown = 0;
    this.reloading = false;
    this.triggerHeld = false;
    this.stats = { shots: 0, hits: 0, kills: 0, headshots: 0 };
    this._refreshVisibility();
    if (this.onAmmoChanged) this.onAmmoChanged();
  }

  get def() { return WEAPONS[this.current]; }
  get ammo() { return this.state[this.current]; }

  unlock(key) {
    if (!WEAPONS[key] || this.unlocked.has(key)) return false;
    this.unlocked.add(key);
    const st = this.state[key];
    st.reserve = WEAPONS[key].reserve;
    st.mag = WEAPONS[key].mag;
    this.switchTo(key);
    if (this.onAmmoChanged) this.onAmmoChanged();
    return true;
  }

  grantAmmo(frac = 0.5) {
    let any = false;
    for (const key of this.unlocked) {
      const w = WEAPONS[key];
      const add = Math.ceil(w.reserve * frac);
      if (this.state[key].reserve < w.reserve) {
        this.state[key].reserve = Math.min(w.reserve, this.state[key].reserve + add);
        any = true;
      }
    }
    if (any && this.onAmmoChanged) this.onAmmoChanged();
    return any;
  }

  switchTo(key) {
    if (!this.unlocked.has(key) || key === this.current) return;
    this.current = key;
    this.reloading = false;
    this.cooldown = 0.25;
    this.triggerReady = false;
    this.kick = 0.5;
    this._refreshVisibility();
    if (this.audio) this.audio.reload('bolt');
    if (this.onAmmoChanged) this.onAmmoChanged();
  }

  cycle(dir) {
    const list = [...this.unlocked];
    const i = list.indexOf(this.current);
    this.switchTo(list[(i + dir + list.length) % list.length]);
  }

  slot(n) {
    const key = Object.keys(WEAPONS).find(k => WEAPONS[k].slot === n);
    if (key) this.switchTo(key);
  }

  _refreshVisibility() {
    for (const key of Object.keys(this.models)) {
      this.models[key].visible = key === this.current;
    }
  }

  // -------------------------------------------------------
  // firing
  // -------------------------------------------------------
  pressTrigger() {
    this.triggerHeld = true;
    this.tryFire();
  }
  releaseTrigger() {
    this.triggerHeld = false;
    this.triggerReady = true;
  }

  tryFire() {
    if (this.reloading || this.cooldown > 0 || !this.player.alive) return;
    const w = this.def;
    if (!w.auto && !this.triggerReady) return;

    const ammo = this.ammo;
    if (ammo.mag <= 0) {
      if (this.audio) this.audio.dryFire();
      this.cooldown = 0.35;
      this.triggerReady = false;
      // auto reload if reserve available
      if (ammo.reserve > 0) this.startReload();
      return;
    }

    ammo.mag--;
    this.stats.shots++;
    this.cooldown = 60 / w.rpm;
    this.triggerReady = false;

    this._shootRay(w);
    this.kick = 1;

    // camera recoil
    const kickP = w.kick * (0.7 + Math.random() * 0.5);
    this.player.addRecoil(kickP, (Math.random() - 0.5) * w.kick * 0.7);
    this.player.trauma = Math.min(1, this.player.trauma + w.kick * 0.5);

    if (this.audio) this.audio.shot(w.sound);
    this.zombies.noiseEvent(this.player.pos, w.sound === 'shotgun' ? 70 : 55);

    // muzzle flash at viewmodel tip
    const muzzle = this.models[this.current].userData.muzzle.clone();
    this.models[this.current].localToWorld(muzzle);
    this.fx.muzzleFlash(muzzle, w.sound === 'shotgun' ? 1.6 : 1);

    if (this.onAmmoChanged) this.onAmmoChanged();
  }

  _shootRay(w) {
    const shots = w.pellets;
    const spreadRad = ((this.player.ads ? w.adsSpread : w.spread) * Math.PI) / 180;

    // base ray from camera
    this.camera.getWorldPosition(this._origin);
    this.camera.getWorldDirection(this._dir);

    const muzzle = this.models[this.current].userData.muzzle.clone();
    this.models[this.current].localToWorld(muzzle);

    for (let p = 0; p < shots; p++) {
      const dir = this._dir.clone();
      if (spreadRad > 0) {
        // random cone around dir
        const ax = new THREE.Vector3(0, 1, 0);
        if (Math.abs(dir.dot(ax)) > 0.99) ax.set(1, 0, 0);
        const right = new THREE.Vector3().crossVectors(dir, ax).normalize();
        const up = new THREE.Vector3().crossVectors(right, dir).normalize();
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * spreadRad;
        dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
      }

      // --- 1) zombies ---
      this.ray.set(this._origin, dir);
      const zHits = this.ray.intersectObjects(this.zombies.hitboxes, false);

      // --- 2) world (colliders + ground) ---
      const worldHit = this._rayWorld(this._origin, dir, 250);

      let hitPoint = null, hitZombie = null, part = null, dist = Infinity;
      if (zHits.length && (!worldHit || zHits[0].distance < worldHit.t)) {
        const h = zHits[0];
        hitZombie = h.object.userData.zombie;
        part = h.object.userData.part;
        hitPoint = h.point;
        dist = h.distance;
      } else if (worldHit) {
        hitPoint = worldHit.point;
        dist = worldHit.t;
      } else {
        hitPoint = this._origin.clone().addScaledVector(dir, 120);
        dist = 120;
      }

      // tracer
      if (p === 0 || shots <= 2) this.fx.spawnTracer(muzzle, hitPoint);
      else if (p % 3 === 0) this.fx.spawnTracer(muzzle, hitPoint);

      if (hitZombie && hitZombie.alive) {
        // damage with falloff
        let dmg = w.damage;
        if (dist > w.falloffStart) {
          const k = Math.min(1, (dist - w.falloffStart) / (w.falloffEnd - w.falloffStart));
          dmg *= 1 - k * 0.55;
        }
        if (part === 'head') dmg *= w.hsMul;

        const res = hitZombie.takeDamage(dmg, part, dir, this.fx, this.audio);
        this.stats.hits++;
        if (res.killed) { this.stats.kills++; if (res.headshot) this.stats.headshots++; }
        if (this.audio) this.audio.hitFlesh(part === 'head');
        if (this.onHit) this.onHit(hitZombie, part === 'head', res.killed, part);
      } else if (worldHit) {
        // wall impact
        this.fx.spawnSparks(hitPoint, worldHit.normal, w.pellets > 1 ? 3 : 6);
        this.fx.spawnDust(hitPoint, 4);
        this.fx.addDecal(hitPoint, worldHit.normal, 'hole');
        if (this.audio) this.audio.hitWorld();
      }
    }
  }

  // custom ray vs world AABBs + ground plane
  _rayWorld(origin, dir, maxDist) {
    let best = null;
    // ground
    if (dir.y < -1e-6) {
      const t = -origin.y / dir.y;
      if (t > 0 && t < maxDist) {
        best = {
          t,
          point: origin.clone().addScaledVector(dir, t),
          normal: new THREE.Vector3(0, 1, 0),
        };
      }
    }
    // colliders
    for (const c of this.world.colliders) {
      const t = rayAABB(origin, dir, c.min, c.max, best ? best.t : maxDist);
      if (t !== null && t > 0.01 && (!best || t < best.t)) {
        const point = origin.clone().addScaledVector(dir, t);
        best = { t, point, normal: aabbNormal(c, point) };
      }
    }
    return best;
  }

  // -------------------------------------------------------
  // reload / melee
  // -------------------------------------------------------
  startReload() {
    const w = this.def;
    const ammo = this.ammo;
    if (this.reloading || ammo.mag >= w.mag || ammo.reserve <= 0) return;
    this.reloading = true;
    this.reloadTotal = w.reload;
    this.reloadT = w.reload;
    if (this.audio) this.audio.reload('out');
    this._reloadStage = 0;
    if (this.onAmmoChanged) this.onAmmoChanged();
  }

  melee() {
    if (this.meleeT > 0 || !this.player.alive) return;
    this.meleeT = 0.55;
    this.kick = 0.8;
    if (this.audio) this.audio.shot('melee');
    const origin = this.player.eyePos;
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    const z = this.zombies.raycastMelee(origin, dir, 2.3);
    if (z) {
      const res = z.takeDamage(65, 'body', dir, this.fx, this.audio);
      this.stats.hits++;
      if (res.killed) this.stats.kills++;
      if (this.audio) this.audio.hitFlesh(false);
      if (this.onHit) this.onHit(z, false, res.killed, 'body');
    }
  }

  // -------------------------------------------------------
  // per-frame
  // -------------------------------------------------------
  update(dt, time) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.meleeT = Math.max(0, this.meleeT - dt);

    // auto fire
    if (this.triggerHeld && this.def.auto) this.tryFire();

    // reload progress
    if (this.reloading) {
      this.reloadT -= dt;
      const progress = 1 - this.reloadT / this.reloadTotal;
      if (progress > 0.5 && this._reloadStage === 0) {
        this._reloadStage = 1;
        if (this.audio) this.audio.reload('in');
      }
      if (progress > 0.85 && this._reloadStage === 1) {
        this._reloadStage = 2;
        if (this.audio) this.audio.reload('bolt');
      }
      if (this.reloadT <= 0) {
        const w = this.def;
        const ammo = this.ammo;
        const need = w.mag - ammo.mag;
        const take = Math.min(need, ammo.reserve);
        ammo.mag += take;
        ammo.reserve -= take;
        this.reloading = false;
        if (this.onAmmoChanged) this.onAmmoChanged();
      }
    }

    // ---------- viewmodel animation ----------
    const w = this.def;
    const adsTarget = this.player.ads ? 1 : 0;
    this.adsK += (adsTarget - this.adsK) * Math.min(1, dt * 12);

    this.kick = Math.max(0, this.kick - dt * 7);
    const reloadDip = this.reloading ? Math.min(1, (1 - this.reloadT / this.reloadTotal) * 2, (this.reloadT / this.reloadTotal) * 2 + 0.2) : 0;

    // weapon sway from mouse — use small idle sway + bob
    const speed = Math.hypot(this.player.vel.x, this.player.vel.z);
    this.bobT += dt * speed * 1.4;
    const bobX = Math.cos(this.bobT) * 0.012 * Math.min(1, speed / 5) * (1 - this.adsK);
    const bobY = Math.abs(Math.sin(this.bobT)) * 0.01 * Math.min(1, speed / 5) * (1 - this.adsK);

    // hip position → ADS position
    const hipPos = V(0.21, -0.21, -0.4);
    const adsPos = V(0, -0.15, -0.33);
    const base = hipPos.clone().lerp(adsPos, this.adsK);

    // melee swing offset
    const swing = this.meleeT > 0 ? Math.sin((1 - this.meleeT / 0.55) * Math.PI) : 0;

    this.vmRoot.position.set(
      base.x + bobX + swing * 0.1,
      base.y + bobY - this.kick * 0.01 - reloadDip * 0.14 + swing * 0.05,
      base.z + this.kick * 0.05 - swing * 0.18
    );
    this.vmRoot.rotation.set(
      -this.kick * 0.12 + reloadDip * 0.5 + swing * 0.9,
      0.06 * (1 - this.adsK) + swing * 0.5,
      reloadDip * 0.3 * (this.reloading ? 1 : 0)
    );

    // subtle idle breathing
    this.vmRoot.position.y += Math.sin(time * 1.6) * 0.003;
  }
}

// -----------------------------------------------------------
function rayAABB(origin, dir, min, max, maxDist) {
  let tmin = 0, tmax = maxDist;
  for (const ax of ['x', 'y', 'z']) {
    const o = origin[ax], d = dir[ax];
    if (Math.abs(d) < 1e-9) {
      if (o < min[ax] || o > max[ax]) return null;
    } else {
      let t1 = (min[ax] - o) / d;
      let t2 = (max[ax] - o) / d;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmin > 0.01 ? tmin : null;
}

function aabbNormal(box, point) {
  const eps = 0.06;
  const n = new THREE.Vector3();
  if (Math.abs(point.x - box.min.x) < eps) n.x = -1;
  else if (Math.abs(point.x - box.max.x) < eps) n.x = 1;
  else if (Math.abs(point.y - box.min.y) < eps) n.y = -1;
  else if (Math.abs(point.y - box.max.y) < eps) n.y = 1;
  else if (Math.abs(point.z - box.min.z) < eps) n.z = -1;
  else if (Math.abs(point.z - box.max.z) < eps) n.z = 1;
  else n.y = 1;
  return n;
}
