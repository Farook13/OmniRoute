// ============================================================
// NIGHTFALL — weapons: viewmodels, firing, reload, melee
// ============================================================
import * as THREE from 'three';
import { WEAPONS, PLAYER } from '../config.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// -----------------------------------------------------------
// procedural viewmodels
// -----------------------------------------------------------
function metal(color, rough = 0.45, metal = 0.75) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, envMapIntensity: 0.35 });
  // self-illumination: viewmodels must stay readable at night
  m.emissive = new THREE.Color(color).multiplyScalar(0.5);
  m.emissiveIntensity = 0.3;
  return m;
}
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

// stylized gloved hand gripping the weapon (palm + curled fingers + thumb)
function gloveHand() {
  const g = new THREE.Group();
  const glove = new THREE.MeshStandardMaterial({ color: 0x2e2a25, roughness: 0.95, metalness: 0.0, emissive: 0x141210, emissiveIntensity: 0.25 });
  const palm = box(0.075, 0.115, 0.085, glove, 0, -0.015, 0.012);
  palm.rotation.x = 0.18;
  g.add(palm);
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0145, 0.08, 8), glove);
    f.rotation.x = Math.PI / 2.3;
    f.position.set(-0.023 + i * 0.023, 0.042, -0.018);
    g.add(f);
  }
  const thumb = box(0.03, 0.075, 0.034, glove, -0.047, 0.005, -0.005);
  thumb.rotation.z = 0.35;
  thumb.rotation.x = 0.25;
  g.add(thumb);
  return g;
}

function buildViewModel(key) {
  const g = new THREE.Group();
  const dark = metal(0x1c1e22, 0.5, 0.8);
  const steel = metal(0x26282c, 0.35, 0.9);
  const wood = new THREE.MeshStandardMaterial({
    color: 0x4a3020, roughness: 0.9, emissive: 0x35220f, emissiveIntensity: 0.5,
  });
  const polymer = metal(0x23262a, 0.7, 0.2);

  if (key === 'pistol') {
    g.add(box(0.07, 0.075, 0.3, steel, 0, 0.03, -0.1));            // slide
    g.add(box(0.06, 0.05, 0.06, dark, 0, 0.03, -0.26));            // muzzle
    const grip = box(0.065, 0.17, 0.09, polymer, 0, -0.08, 0.02);
    grip.rotation.x = -0.22;
    g.add(grip);
    const ph1 = gloveHand(); ph1.position.set(0, -0.075, 0.03); ph1.rotation.x = -0.22; g.add(ph1);
    g.add(box(0.05, 0.04, 0.14, dark, 0, -0.02, 0.0));             // frame
    g.add(box(0.012, 0.03, 0.02, steel, 0, 0.075, -0.22));         // front sight
    g.add(box(0.05, 0.02, 0.02, steel, 0, 0.072, 0.02));           // rear sight
    g.userData.muzzle = V(0, 0.03, -0.3);
  } else if (key === 'shotgun') {
    g.add(box(0.07, 0.07, 0.72, steel, 0, 0.03, -0.2));            // barrel
    g.add(box(0.06, 0.055, 0.6, dark, 0, -0.03, -0.16));           // tube mag
    g.add(box(0.075, 0.1, 0.2, wood, 0, -0.02, 0.16));             // stock
    g.add(box(0.07, 0.06, 0.16, wood, 0, -0.04, -0.05));           // pump
    const phF = gloveHand(); phF.position.set(0, -0.085, -0.05); phF.rotation.x = Math.PI * 0.92; g.add(phF);
    g.add(box(0.014, 0.035, 0.02, steel, 0, 0.075, -0.52));        // bead sight
    g.add(box(0.05, 0.09, 0.06, dark, 0, -0.08, 0.05));            // trigger area
    const ph2 = gloveHand(); ph2.position.set(0, -0.085, 0.055); g.add(ph2);
    g.userData.muzzle = V(0, 0.03, -0.57);
  } else if (key === 'smg') {
    g.add(box(0.07, 0.09, 0.4, polymer, 0, 0.02, -0.08));          // body
    g.add(box(0.045, 0.045, 0.2, steel, 0, 0.03, -0.3));           // barrel shroud
    const mag = box(0.05, 0.16, 0.07, dark, 0, -0.11, 0.0);
    mag.rotation.x = 0.1;
    g.add(mag);
    g.add(box(0.06, 0.05, 0.14, polymer, 0, 0.0, 0.16));           // stock
    g.add(box(0.05, 0.035, 0.07, dark, 0, -0.04, 0.06));           // grip
    const ph3 = gloveHand(); ph3.position.set(0, -0.055, 0.065); g.add(ph3);
    g.add(box(0.012, 0.03, 0.02, steel, 0, 0.075, -0.36));         // sight
    g.add(box(0.06, 0.02, 0.02, steel, 0, 0.07, -0.02));           // rear sight
    g.userData.muzzle = V(0, 0.03, -0.41);
  } else if (key === 'revolver') {
    g.add(box(0.055, 0.06, 0.34, steel, 0, 0.035, -0.14));
    g.add(box(0.04, 0.04, 0.2, dark, 0, 0.02, -0.32));
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.07, 12), steel);
    cyl.rotation.z = Math.PI / 2; cyl.position.set(0, 0.0, -0.16); g.add(cyl);
    const grip = box(0.06, 0.16, 0.085, wood, 0, -0.09, -0.02); grip.rotation.x = 0.35; g.add(grip);
    const ph4 = gloveHand(); ph4.position.set(0, -0.085, -0.012); ph4.rotation.x = 0.35; g.add(ph4);
    g.add(box(0.012, 0.03, 0.02, steel, 0, 0.07, -0.4));
    g.userData.muzzle = V(0, 0.02, -0.44);
  } else if (key === 'sniper') {
    g.add(box(0.06, 0.075, 0.5, polymer, 0, 0.02, -0.12));
    g.add(box(0.05, 0.06, 0.34, dark, 0, 0.01, 0.16));
    g.add(box(0.028, 0.028, 0.52, steel, 0, 0.035, -0.58));
    g.add(box(0.04, 0.04, 0.08, dark, 0, 0.035, -0.86));
    const smag = box(0.045, 0.11, 0.08, dark, 0, -0.08, -0.18); smag.rotation.x = 0.08; g.add(smag);
    g.add(box(0.05, 0.035, 0.07, dark, 0, -0.045, 0.05));
    const ph5 = gloveHand(); ph5.position.set(0, -0.055, 0.055); g.add(ph5);
    g.add(box(0.04, 0.025, 0.16, dark, 0, 0.08, -0.14));
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.24, 12), dark);
    scope.rotation.x = Math.PI / 2; scope.position.set(0, 0.115, -0.16); g.add(scope);
    const lensMat = new THREE.MeshStandardMaterial({ color: 0x2a4a6a, roughness: 0.12, metalness: 0.9, emissive: 0x1a3048, emissiveIntensity: 1.4 });
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 12), lensMat);
    lens.rotation.x = Math.PI / 2; lens.position.set(0, 0.115, -0.285); g.add(lens);
    const b1 = box(0.014, 0.16, 0.014, dark, -0.045, -0.07, -0.62); b1.rotation.z = 0.35; g.add(b1);
    const b2 = box(0.014, 0.16, 0.014, dark, 0.045, -0.07, -0.62); b2.rotation.z = -0.35; g.add(b2);
    g.userData.muzzle = V(0, 0.035, -0.92);
  } else if (key === 'lmg') {
    g.add(box(0.085, 0.1, 0.52, polymer, 0, 0.02, -0.12));
    g.add(box(0.09, 0.03, 0.3, dark, 0, 0.08, -0.2));
    g.add(box(0.07, 0.07, 0.3, dark, 0, 0.015, -0.5));
    g.add(box(0.035, 0.035, 0.2, steel, 0, 0.03, -0.72));
    g.add(box(0.012, 0.05, 0.02, steel, 0, 0.085, -0.78));
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.075, 16), dark);
    drum.rotation.z = Math.PI / 2; drum.position.set(0, -0.09, -0.18); g.add(drum);
    const grip = box(0.055, 0.12, 0.07, polymer, 0, -0.09, 0.08); grip.rotation.x = 0.3; g.add(grip);
    const ph6 = gloveHand(); ph6.position.set(0, -0.085, 0.085); ph6.rotation.x = 0.3; g.add(ph6);
    g.add(box(0.065, 0.08, 0.16, polymer, 0, 0.01, 0.2));
    g.add(box(0.05, 0.02, 0.22, dark, 0, 0.105, -0.1));
    g.userData.muzzle = V(0, 0.03, -0.84);
  } else { // rifle — modern tan carbine (SCAR-style reference)
    const tan = metal(0x8f7a5a, 0.6, 0.35);        // FDE receiver + handguard
    const black = metal(0x17181b, 0.55, 0.6);
    const glass = new THREE.MeshStandardMaterial({
      color: 0x27405a, roughness: 0.15, metalness: 0.9,
      emissive: 0x1a2c40, emissiveIntensity: 0.9,
    });
    // receiver + top rail
    g.add(box(0.07, 0.1, 0.44, tan, 0, 0.02, -0.1));
    g.add(box(0.072, 0.018, 0.4, black, 0, 0.075, -0.1));
    // handguard with side vents
    g.add(box(0.062, 0.07, 0.3, tan, 0, 0.03, -0.4));
    for (let i = 0; i < 3; i++) {
      g.add(box(0.066, 0.02, 0.05, black, 0, 0.015, -0.33 - i * 0.085));
      g.add(box(0.066, 0.02, 0.05, black, 0, 0.05, -0.33 - i * 0.085));
    }
    // barrel + muzzle brake
    g.add(box(0.03, 0.03, 0.18, black, 0, 0.035, -0.62));
    g.add(box(0.042, 0.042, 0.05, steel, 0, 0.035, -0.72));
    // optic: scope body + blued lens, on a riser
    g.add(box(0.05, 0.02, 0.12, black, 0, 0.09, -0.16));           // mount
    g.add(box(0.045, 0.05, 0.17, black, 0, 0.12, -0.18));          // tube
    g.add(box(0.03, 0.03, 0.02, glass, 0, 0.12, -0.27));           // objective lens
    g.add(box(0.03, 0.03, 0.02, glass, 0, 0.12, -0.09));           // ocular
    // charging handle / ejection port
    g.add(box(0.076, 0.028, 0.06, black, 0, 0.055, -0.03));
    // curved magazine (two segments)
    const magA = box(0.05, 0.13, 0.09, black, 0, -0.1, -0.05);
    magA.rotation.x = -0.22;
    const magB = box(0.05, 0.09, 0.09, black, 0, -0.19, -0.08);
    magB.rotation.x = -0.5;
    g.add(magA, magB);
    // pistol grip
    const grip = box(0.05, 0.12, 0.07, black, 0, -0.07, 0.1);
    grip.rotation.x = 0.25;
    g.add(grip);
    const ph7 = gloveHand(); ph7.position.set(0, -0.065, 0.108); ph7.rotation.x = 0.25; g.add(ph7);
    const ph8 = gloveHand(); ph8.position.set(0, -0.038, -0.38); ph8.rotation.x = Math.PI * 0.92; g.add(ph8);
    // folding stock + buttpad
    g.add(box(0.06, 0.08, 0.16, tan, 0, 0.02, 0.2));
    g.add(box(0.055, 0.1, 0.045, black, 0, 0.0, 0.29));
    // flip-up front sight
    g.add(box(0.012, 0.035, 0.02, black, 0, 0.09, -0.53));
    g.userData.muzzle = V(0, 0.035, -0.76);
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
    this.unlocked = new Set(['pistol', 'smg']);   // profile purchases added by restoreOwned()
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
    this.profile = null;        // set by main: upgrades + skill multipliers
    this.driving = false;       // set by Vehicles: no firing from the driver's seat
    this.onAmmoChanged = null;

    for (const key of Object.keys(WEAPONS)) {
      this.state[key] = { mag: this.effMag(key), reserve: WEAPONS[key].reserve };
    }

    // viewmodel root attached to camera
    this.vmRoot = new THREE.Group();
    this.vmRoot.position.set(0.21, -0.21, -0.4);
    camera.add(this.vmRoot);

    // dedicated fill light so the gun stays readable at night
    this.vmLight = new THREE.PointLight(0xfff1de, 0.7, 3, 1.2);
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
    if (this.world && !this.world.onExplode) {
      this.world.onExplode = (x, y, z) => this._applyExplosion(x, y, z);
    }
  }
  // barrel explosions: radial damage + knockback for zombies & player
  // (triggered by World.explodeAt via world.onExplode, incl. chain reactions)
  _applyExplosion(x, y, z) {
    const R = 6.5, DMG = 130;
    const center = new THREE.Vector3(x, y, z);
    if (this.zombies && this.zombies.zombies) {
      for (const zb of [...this.zombies.zombies]) {
        if (!zb.alive) continue;
        const d = zb.pos.distanceTo(center);
        if (d > R + 1) continue;
        const fall = 1 - Math.max(0, (d - 1) / R);
        const dir = zb.pos.clone().sub(center);
        dir.y = Math.max(0.25, dir.y * 0.2 + 0.4);
        dir.normalize();
        const res = zb.takeDamage(DMG * fall, 'body', dir, this.fx, this.audio);
        this.stats.hits++;
        if (res.killed) {
          this.stats.kills++;
          if (this.fx && this.fx.spawnDebris) {
            this.fx.spawnDebris(zb.pos.clone().add(new THREE.Vector3(0, 1, 0)), dir, 14, { power: 1.3, size: 0.1, life: 1.3 });
          }
        }
        if (this.onHit) this.onHit(zb, false, res.killed, 'body');
      }
    }
    if (this.player && this.player.alive) {
      const pd = this.player.pos.clone().add(new THREE.Vector3(0, 1, 0)).distanceTo(center);
      if (pd < R) {
        const fall = 1 - Math.max(0, (pd - 1.5) / R);
        this.player.takeDamage(55 * fall, { type: 'explosion' });
      }
    }
  }


  reset() {
    for (const key of Object.keys(WEAPONS)) {
      this.state[key] = { mag: this.effMag(key), reserve: WEAPONS[key].reserve };
    }
    this.unlocked = new Set(['pistol', 'smg']);
    this.restoreOwned();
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

  // ---- upgrade-aware stats (Profile) ----
  restoreOwned() {
    if (this.profile) for (const k of (this.profile.data.ownedWeapons || [])) this.unlocked.add(k);
  }
  upgLv(key, stat) { return this.profile ? this.profile.upg(key)[stat] : 0; }
  effMag(key) { return Math.round(WEAPONS[key].mag * (1 + 0.22 * this.upgLv(key, 'mag'))); }
  effDamageMul(key) { return (1 + 0.12 * this.upgLv(key, 'dmg')) * (this.profile ? this.profile.dmgMul() : 1); }
  effReload(key) { return WEAPONS[key].reload * (1 - 0.09 * this.upgLv(key, 'rel')); }

  unlock(key) {
    if (!WEAPONS[key] || this.unlocked.has(key)) return false;
    this.unlocked.add(key);
    const st = this.state[key];
    st.reserve = WEAPONS[key].reserve;
    st.mag = this.effMag(key);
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
    if (this.player) this.player.adsFovTarget = WEAPONS[key].adsFov || PLAYER.adsFov;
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
    if (!this.driving) this.tryFire();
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
    // ejected shell casing — tiny physics debris with gravity + bounce
    if (this.fx && this.fx.spawnCasing) {
      const right = new THREE.Vector3(Math.cos(this.player.yaw), 0, -Math.sin(this.player.yaw));
      const eject = right.clone(); eject.y = 0.85;
      const casingPos = this._origin.clone().addScaledVector(right, 0.22).addScaledVector(this._dir, 0.4);
      casingPos.y -= 0.12;
      this.fx.spawnCasing(casingPos, eject.normalize());
    }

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
        let dmg = w.damage * this.effDamageMul(this.current);
        if (dist > w.falloffStart) {
          const k = Math.min(1, (dist - w.falloffStart) / (w.falloffEnd - w.falloffStart));
          dmg *= 1 - k * 0.55;
        }
        if (part === 'head') dmg *= w.hsMul;

        const res = hitZombie.takeDamage(dmg, part, dir, this.fx, this.audio);
        this.stats.hits++;
        if (res.killed) {
          this.stats.kills++;
          if (res.headshot) this.stats.headshots++;
          if (this.fx && this.fx.spawnDebris) {
            this.fx.spawnDebris(hitPoint, dir, 12, { power: 1.1, size: 0.09, life: 1.2 });
          }
        }
        if (this.audio) this.audio.hitFlesh(part === 'head');
        if (this.onHit) this.onHit(hitZombie, part === 'head', res.killed, part);
      } else if (worldHit) {
        if (worldHit.tag === 'explosive' && this.world.explodeAt) {
          // shoot a fire barrel → explosion (damage via world.onExplode)
          this.world.explodeAt(hitPoint.x, 0.6, hitPoint.z);
          if (this.fx && this.fx.spawnExplosion) this.fx.spawnExplosion(hitPoint);
          if (this.audio) {
            if (this.audio.explosion) this.audio.explosion();
            else this.audio.shot('shotgun');
          }
          continue;
        }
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
          tag: 'ground',
        };
      }
    }
    // colliders
    for (const c of this.world.colliders) {
      const t = rayAABB(origin, dir, c.min, c.max, best ? best.t : maxDist);
      if (t !== null && t > 0.01 && (!best || t < best.t)) {
        const point = origin.clone().addScaledVector(dir, t);
        best = { t, point, normal: aabbNormal(c, point), tag: c.tag };
      }
    }
    return best;
  }

  // -------------------------------------------------------
  // reload / melee
  // -------------------------------------------------------
  startReload() {
    if (this.driving) return;
    const w = this.def;
    const ammo = this.ammo;
    if (this.reloading || ammo.mag >= this.effMag(this.current) || ammo.reserve <= 0) return;
    this.reloading = true;
    this.reloadTotal = this.effReload(this.current);
    this.reloadT = this.effReload(this.current);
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
        const need = this.effMag(this.current) - ammo.mag;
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
