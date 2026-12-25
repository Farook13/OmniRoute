// ============================================================
// NIGHTFALL — world: night town, lighting, props, colliders
// ============================================================
import * as THREE from 'three';
import { WORLD } from '../config.js';
import { glowSprite, skyTexture, signTexture, hazardTexture, puddleAlphaTexture } from './textures.js';
import { createMaterials } from './materials.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class World {
  constructor(scene) {
    this.scene = scene;
    this.rng = mulberry32(1337);
    this.colliders = [];       // { min: Vector3, max: Vector3, tag }
    this.lights = [];          // flickering lights
    this.spawnPoints = [];     // outdoor spawn positions
    this._tex = {};
    this.aliveLamps = [];     // world positions of lit streetlamps
    this.fireEmitters = [];   // { x, y, z, kind } → fed to the particle system
    this.heroLamp = null;
    this.mats = null;
    this._build();
  }

  // ---------- public helpers ----------
  // Push a circle (x,z,radius) out of all world AABB colliders.
  resolveCircle(pos, radius, height = 1.7, skip = null) {
    for (const c of this.colliders) {
      if (c === skip) continue;
      // vertical overlap check (skip low obstacles the player can stand on? all are solid)
      const feet = pos.y, head = pos.y + height;
      if (head < c.min.y + 0.02 || feet > c.max.y - 0.02) continue;
      const cx = Math.max(c.min.x, Math.min(pos.x, c.max.x));
      const cz = Math.max(c.min.z, Math.min(pos.z, c.max.z));
      const dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          const push = (radius - d) / d;
          pos.x += dx * push;
          pos.z += dz * push;
        } else {
          // center inside: push along smallest penetration axis
          const pxL = pos.x - c.min.x + radius, pxR = c.max.x - pos.x + radius;
          const pzL = pos.z - c.min.z + radius, pzR = c.max.z - pos.z + radius;
          const m = Math.min(pxL, pxR, pzL, pzR);
          if (m === pxL) pos.x = c.min.x - radius;
          else if (m === pxR) pos.x = c.max.x + radius;
          else if (m === pzL) pos.z = c.min.z - radius;
          else pos.z = c.max.z + radius;
        }
      }
    }
    // world bounds
    const b = WORLD.size / 2 - 2;
    pos.x = Math.max(-b, Math.min(b, pos.x));
    pos.z = Math.max(-b, Math.min(b, pos.z));
    return pos;
  }

  // Line-of-sight between two ground points (blocked by colliders).
  hasLOS(from, to) {
    const dir = to.clone().sub(from);
    const dist = dir.length();
    if (dist < 0.01) return true;
    dir.divideScalar(dist);
    for (const c of this.colliders) {
      if (c.tag === 'fence' || c.tag === 'car' || c.tag === 'crate') continue;
      const t = rayAABB(from, dir, c.min, c.max, dist);
      if (t !== null) return false;
    }
    return true;
  }

  addCollider(minX, minY, minZ, maxX, maxY, maxZ, tag = 'world') {
    this.colliders.push({ min: V(minX, minY, minZ), max: V(maxX, maxY, maxZ), tag });
  }

  // ==========================================================
  // construction
  // ==========================================================
  _build() {
    const s = this.scene;
    const rng = this.rng;
    this.mats = createMaterials();

    // ---------- fog & background ----------
    s.background = new THREE.Color(0x070b12);
    s.fog = new THREE.FogExp2(0x0d1524, WORLD.fogDensity);

    // ---------- sky dome ----------
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(380, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false })
    );
    sky.userData.noCast = sky.userData.noReceive = true;
    s.add(sky);
    this.skyDome = sky;

    // stars
    const starGeo = new THREE.BufferGeometry();
    const starPos = [];
    for (let i = 0; i < 700; i++) {
      const th = rng() * Math.PI * 2;
      const ph = Math.acos(rng() * 0.85);   // upper hemisphere bias
      const r = 360;
      starPos.push(
        r * Math.sin(ph) * Math.cos(th),
        r * Math.cos(ph) * 0.6 + 40,
        r * Math.sin(ph) * Math.sin(th)
      );
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
      color: 0xcdd8ff, size: 1.4, sizeAttenuation: true, fog: false, transparent: true, opacity: 0.85,
    }));
    s.add(stars);
    this.stars = stars;

    // moon
    const moonTex = glowSprite('rgba(235,240,255,1)', 'rgba(180,200,255,0)');
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({
      map: moonTex, color: 0xdfe9ff, transparent: true, opacity: 0.85, fog: false, depthWrite: false,
    }));
    moon.scale.set(42, 42, 1);
    moon.position.set(-120, 118, 250);
    s.add(moon);
    // broad atmospheric halo around the moon
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowSprite('rgba(190,212,255,1)', 'rgba(140,172,255,0)'),
      color: 0x9db8ff, transparent: true, opacity: 0.32,
      fog: false, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    halo.scale.set(130, 130, 1);
    halo.position.copy(moon.position);
    halo.userData.noCast = halo.userData.noReceive = true;
    s.add(halo);
    this.moonHalo = halo;

    // ---------- lights ----------
    // cool moonlit base — dimmed so the warm practicals read as the hero light
    const hemi = new THREE.HemisphereLight(0x35507e, 0x0d1014, 0.75);
    s.add(hemi);
    this.hemi = hemi;

    const moonLight = new THREE.DirectionalLight(0xa9c2ea, 1.35);
    moonLight.position.set(-70, 90, -60);
    moonLight.castShadow = false;   // enabled by main.js when the GPU allows
    moonLight.shadow.mapSize.set(4096, 4096);
    Object.assign(moonLight.shadow.camera, { left: -72, right: 72, top: 72, bottom: -72, near: 10, far: 340 });
    moonLight.shadow.bias = -0.0004;
    moonLight.shadow.normalBias = 0.03;
    s.add(moonLight);
    this.moonLight = moonLight;
    // shadow box follows the player on a texel grid — full-res shadows
    // everywhere in town instead of only around the origin
    this._shadowFocus = new THREE.Object3D();
    s.add(this._shadowFocus);
    moonLight.target = this._shadowFocus;
    this.focusShadows(0, 0);

    // very low ambient fill so nothing is pure black
    s.add(new THREE.AmbientLight(0x18233a, 0.8));

    // ---------- ground ----------
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(WORLD.size, WORLD.size, 1, 1),
      this.mats.ground
    );
    ground.rotation.x = -Math.PI / 2;
    ground.userData.noCast = true;
    s.add(ground);

    // ---------- roads ----------
    this._buildRoads();

    // ---------- town ----------
    this._buildTown();

    // ---------- outskirts props ----------
    this._buildOutskirts();
    this._waterTower(58, -66);
    this._signpost(6.5, 11.5, -0.6);
    this._refinery(88, -50);

    // ---------- safe-zone campfire (spawn area) ----------
    this._buildCampfire(0, 0);

    // spawn ring points for zombies — keep clear of the refinery complex so
    // nothing spawns inside (or behind) its tanks and pipes
    const refineryZone = (x, z) => Math.hypot(x - 90, z + 44) < 30;
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const d = 46 + rng() * 44;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (!refineryZone(x, z)) this.spawnPoints.push(V(x, 0, z));
    }
    let guard = 0;
    while (this.spawnPoints.length < 40 && guard++ < 400) {
      const a = rng() * Math.PI * 2;
      const d = 46 + rng() * 44;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (!refineryZone(x, z)) this.spawnPoints.push(V(x, 0, z));
    }
  }

  _buildRoads() {
    const mat = this.mats.road;   // wet asphalt: roughnessMap puddles + grain normal
    // main cross roads
    const mk = (w, h, x, z, rot = 0) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = rot;
      m.position.set(x, 0.02, z);
      m.userData.noCast = true;
      this.scene.add(m);
    };
    mk(190, 12, 0, 6);            // east-west
    mk(12, 190, -10, 0);          // north-south
    mk(120, 9, 30, -46, 0.42);    // diagonal
  }

  _buildTown() {
    const rng = this.rng;
    const M = this.mats;
    const wallMat = M.wall;
    const brickMat = M.brick;
    const metalMat = M.metal;
    const facadeMats = M.facade;

    // ----- buildings around the crossroads -----
    const lots = [
      // [x, z, w, d, h, faceRot]
      [-34, -30, 16, 14, 11, 0], [-56, -26, 12, 16, 8, 0],
      [-30, -56, 14, 12, 14, 0], [26, -32, 18, 13, 9, 0],
      [52, -34, 12, 12, 16, 0], [30, -60, 15, 14, 7, 0],
      [64, -14, 12, 16, 10, Math.PI / 2], [34, 30, 17, 14, 12, Math.PI],
      [58, 34, 13, 12, 8, Math.PI], [30, 58, 14, 15, 15, Math.PI],
      [-32, 32, 16, 13, 9, Math.PI], [-58, 36, 12, 14, 13, Math.PI],
      [-34, 60, 15, 12, 7, Math.PI], [-64, -2, 11, 22, 12, Math.PI / 2],
      [-66, 62, 14, 12, 9, Math.PI], [66, 62, 15, 13, 11, Math.PI],
    ];

    for (let i = 0; i < lots.length; i++) {
      const [x, z, w, d, h, rot] = lots[i];
      if (i === 2) { this._ruinedTower(x, z, rot); continue; }   // landmark: boarded-up ruin
      this._building(x, z, w, d, h, rot, facadeMats[i % facadeMats.length]);
      if (i % 3 === 1) this._ivy(x, z, w, d, h, rot);           // alpha-mapped vine creep
    }

    // ----- perimeter warehouse (big landmark) -----
    const wh = new THREE.Mesh(new THREE.BoxGeometry(30, 12, 20), metalMat);
    wh.position.set(-4, 6, 86);
    this.scene.add(wh);
    const whRoof = new THREE.Mesh(new THREE.BoxGeometry(31, 0.6, 21), brickMat);
    whRoof.position.set(-4, 12.3, 86);
    this.scene.add(whRoof);
    this.addCollider(-19, 0, 76, 11, 12, 96, 'building');

    // billboard
    const bbPost = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 9, 8), metalMat);
    bbPost.position.set(16, 4.5, -12);
    this.scene.add(bbPost);
    const bbBoard = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x6b1f16, roughness: 0.85 }));
    bbBoard.position.set(16, 8.4, -12);
    bbBoard.rotation.y = 0.5;
    this.scene.add(bbBoard);
    this.addCollider(12, 0, -14, 20, 4, -10, 'fence');

    // ----- street lights (some dead, some alive) -----
    const lampPositions = [
      [8, -10, true], [-14, -18, false], [-16, 20, true], [14, 16, false],
      [44, 2, true], [-48, 8, false], [8, -44, true], [-8, 44, false],
      [36, -46, false], [-40, 48, true],
    ];
    for (const [x, z, alive] of lampPositions) this._streetlight(x, z, alive, metalMat);
    this._heroSpot();

    // street furniture (procedural modeling pass)
    this._trafficLight(-2.6, -0.8, Math.atan2(-10 - -2.6, 6 - -0.8));
    this._trafficLight(-17.4, 13.2, Math.atan2(-10 - -17.4, 6 - 13.2));
    this._hydrant(2.5, -4.5);
    this._hydrant(-22, 14.5);
    this._bench(5, -5, 0.55);
    this._bench(-2, 16.5, -0.5);
    this._tireStack(-6.5, -8.5);
    this._tireStack(21, 16);
    this._sandbags(0, 0, 10);
    this._telephoneRun();

    // ----- 20 MB edition: alpha-mapped nature + procedural modeling -----
    this._liveTrees();
    this._grassTufts(lots);
    this._bushesAndRubble();
    this._puddles();
    this._barricades();

    // ----- flickering fires / barrels -----
    const fireBarrels = [[18, 22], [-22, -14], [40, -10], [-44, -44], [10, 40]];
    for (const [x, z] of fireBarrels) this._fireBarrel(x, z, metalMat);   // registers emitters

    // ----- wrecked cars -----
    const carSpots = [
      [4, -24, 0.3, true], [-6, 30, -0.4], [30, 8, 1.2, true], [-30, 6, 0.1],
      [48, -22, 2.1], [-18, -48, 0.9, true], [24, 44, -1.1], [-50, 18, 1.7],
      [7, -60, 0.2], [-70, -18, 2.6],
    ];
    for (const [x, z, rot, drv] of carSpots) this._wreckedCar(x, z, rot, !!drv);

    // ----- watchtower landmark -----
    this._watchtower(20, 38);

    // ----- fences (low, walk-over-blocker) -----
    this._fenceRun(-76, -60, -76, 60);
    this._fenceRun(76, -60, 76, 60);

    // ----- crates & dumpsters (cover) -----
    const crateSpots = [
      [12, -30], [14, -31.4], [-20, 12], [-21.5, 13], [55, 18],
      [-52, -12], [38, 36], [-28, -40], [6, 56], [-60, 48], [64, 44], [-12, -66],
    ];
    for (const [x, z] of crateSpots) this._crate(x, z, rng);
    const dumpsters = [[-26, -18], [44, 26], [-6, -40], [56, -40]];
    for (const [x, z] of dumpsters) this._dumpster(x, z, metalMat);

    // ----- dead trees -----
    for (let i = 0; i < 26; i++) {
      const x = (rng() - 0.5) * 200;
      const z = (rng() - 0.5) * 200;
      if (Math.abs(x) < 76 && Math.abs(z) < 76 && Math.hypot(x, z) < 24) continue;
      this._deadTree(x, z, 0.8 + rng() * 0.7);
    }
  }

  _streetlight(x, z, alive, metalMat) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 7, 7), metalMat);
    pole.position.y = 3.5;
    g.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 0.14), metalMat);
    arm.position.set(0.7, 6.9, 0);
    g.add(arm);
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.24, 0.4),
      new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.7, metalness: 0.5 })
    );
    head.position.set(1.4, 6.8, 0);
    g.add(head);

    if (alive) {
      const bulb = new THREE.PointLight(0xffb46a, 14, 26, 1.8);
      bulb.position.set(1.4, 6.6, 0);
      g.add(bulb);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowSprite('rgba(255,190,120,1)', 'rgba(255,150,60,0)'),
        color: 0xffc98a, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      glow.scale.set(3.4, 3.4, 1);
      glow.position.set(1.4, 6.6, 0);
      g.add(glow);
      this.lights.push({ light: bulb, glow, base: 14, flicker: 0.16, t: Math.random() * 10 });
    }

    g.position.set(x, 0, z);
    g.rotation.y = Math.random() * Math.PI * 2;
    this.scene.add(g);
    // rotate light offset into world space: simpler to place light separately
    if (alive) {
      const wp = new THREE.Vector3(1.4, 6.6, 0).applyAxisAngle(V(0, 1, 0), g.rotation.y);
      const flick = this.lights[this.lights.length - 1];
      // move bulb/glow to world-coord children of scene instead (avoids group transform confusion)
      g.remove(flick.light, flick.glow);
      flick.light.position.set(x + wp.x, 6.6, z + wp.z);
      flick.glow.position.set(x + wp.x, 6.6, z + wp.z);
      this.scene.add(flick.light, flick.glow);
      this._lightPool(x + wp.x, z + wp.z, 7.5, 0xff9a4a, 0.38);
      this.aliveLamps.push({ x: x + wp.x, z: z + wp.z, light: flick.light });
    }
    this.addCollider(x - 0.25, 0, z - 0.25, x + 0.25, 7, z + 0.25, 'fence');
  }

  _fireBarrel(x, z, metalMat) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.0, 12), metalMat);
    barrel.position.set(x, 0.5, z);
    this.scene.add(barrel);
    this.addCollider(x - 0.42, 0, z - 0.42, x + 0.42, 1.0, z + 0.42, 'explosive');
    this._ensureExp().barrels.push({ x, z, dead: false });

    // fire glow
    const light = new THREE.PointLight(0xff7a2a, 9, 16, 1.9);
    light.position.set(x, 1.5, z);
    this.scene.add(light);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowSprite('rgba(255,140,50,1)', 'rgba(255,60,10,0)'),
      color: 0xff8a3a, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    glow.scale.set(2.4, 2.4, 1);
    glow.position.set(x, 1.3, z);
    this.scene.add(glow);
    this.lights.push({ light, glow, base: 9, flicker: 0.4, t: Math.random() * 10 });
    this._lightPool(x, z, 4.5, 0xff7a2a, 0.5);

    this.fireEmitters.push({ x, y: 1.05, z, kind: 'barrel' });
  }

  // watchtower landmark: timber legs, lit cabin, blinking beacon
  _watchtower(x, z) {
    const g = new THREE.Group();
    const woodM = this.mats.wood;
    const darkM = this.mats.darkMetal;
    for (const [lx, lz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.32, 9, 0.32), woodM);
      leg.position.set(lx * 0.82, 4.5, lz * 0.82);
      leg.rotation.z = -lx * 0.045;
      leg.rotation.x = lz * 0.045;
      g.add(leg);
    }
    for (const y of [2.2, 5.2]) {
      const off = y > 4 ? 0.5 : 0;
      const brN = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 0.14), woodM);
      brN.position.set(0, y, -1.32 + off); g.add(brN);
      const brS = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 0.14), woodM);
      brS.position.set(0, y, 1.32 - off); g.add(brS);
      const brW = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 3.4), woodM);
      brW.position.set(-1.32 + off, y, 0); g.add(brW);
      const brE = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 3.4), woodM);
      brE.position.set(1.32 - off, y, 0); g.add(brE);
    }
    const plat = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.25, 4.2), woodM);
    plat.position.y = 9.1; g.add(plat);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.4, 3.2), woodM);
    cabin.position.y = 10.4; g.add(cabin);
    const winMat = new THREE.MeshStandardMaterial({ color: 0xffc98a, emissive: 0xff9a3c, emissiveIntensity: 1.6, roughness: 0.4 });
    for (const [wx, wz, ry] of [[0, -1.61, 0], [0, 1.61, Math.PI], [-1.61, 0, -Math.PI / 2], [1.61, 0, Math.PI / 2]]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 0.06), winMat);
      win.position.set(wx, 10.7, wz); win.rotation.y = ry; g.add(win);
    }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.1, 1.3, 4), darkM);
    roof.position.y = 12.2; roof.rotation.y = Math.PI / 4; g.add(roof);
    for (const [rx, rz, len, rotY] of [[0, -2.0, 4.2, 0], [0, 2.0, 4.2, 0], [-2.0, 0, 4.2, Math.PI / 2], [2.0, 0, 4.2, Math.PI / 2]]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.08), darkM);
      rail.position.set(rx, 10.0, rz); rail.rotation.y = rotY; g.add(rail);
    }
    g.position.set(x, 0, z);
    g.rotation.y = 0.5;
    this.scene.add(g);
    this.addCollider(x - 1.9, 0, z - 1.9, x + 1.9, 9.4, z + 1.9, 'crate');
    const lamp = new THREE.PointLight(0xffb46a, 14, 26, 1.6);
    lamp.position.set(x, 10.6, z);
    this.scene.add(lamp);
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff2211, emissiveIntensity: 0.2 });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), beaconMat);
    beacon.position.set(x, 13.0, z);
    this.scene.add(beacon);
    this._towerBeaconMat = beaconMat;
  }

  _wreckedCar(x, z, rot, drivable = false) {
    const rng = this.rng;
    const g = new THREE.Group();
    // weathered SUV palette — muddy rust-browns from the reference
    const colors = [0x6e4a2c, 0x5f4530, 0x4e4a33, 0x6b3a2a, 0x57463a];
    const bodyMat = new THREE.MeshStandardMaterial({
      color: colors[(rng() * colors.length) | 0], roughness: 0.85, metalness: 0.35,
      envMapIntensity: 0.7,
    });
    const trim = new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.9, metalness: 0.4 });
    const glass = new THREE.MeshStandardMaterial({
      color: 0x0a0c10, roughness: 0.25, metalness: 0.85, envMapIntensity: 1.2,
    });

    // lower body / chassis
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.95, 2.0), bodyMat);
    body.position.y = 0.8;
    g.add(body);
    // hood (front, slightly lower)
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.42, 1.94), bodyMat);
    hood.position.set(1.6, 1.32, 0);
    g.add(hood);
    // tall cabin (SUV greenhouse)
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.95, 1.9), bodyMat);
    cabin.position.set(-0.45, 1.7, 0);
    g.add(cabin);
    // slanted windshield
    const ws = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.7, 1.82), glass);
    ws.position.set(1.05, 1.68, 0);
    ws.rotation.z = 0.55;
    g.add(ws);
    // alpha-mapped cracked-glass decal on the windshield (most wrecks)
    if (rng() < 0.7) {
      const n = new THREE.Vector3(Math.cos(0.55), Math.sin(0.55), 0);
      const crack = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.62), this.mats.crackedGlass);
      crack.position.copy(ws.position).addScaledVector(n, 0.4);
      crack.lookAt(crack.position.clone().add(n));
      crack.userData.noCast = true;
      g.add(crack);
    }
    // side windows
    const side = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.6, 1.94), glass);
    side.position.set(-0.5, 1.74, 0);
    g.add(side);
    // rear cargo window
    const rear = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 1.7), glass);
    rear.position.set(-1.93, 1.72, 0);
    g.add(rear);
    // roof rails
    for (const rz of [-0.7, 0.7]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.6, 6), trim);
      rail.rotation.z = Math.PI / 2;
      rail.position.set(-0.45, 2.26, rz);
      g.add(rail);
      for (const rx of [-1.5, 0.6]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.07), trim);
        leg.position.set(rx, 2.18, rz);
        g.add(leg);
      }
    }
    // grille + headlights + bumpers
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.4, 1.6), trim);
    grille.position.set(2.32, 1.1, 0);
    g.add(grille);
    const lightMat = new THREE.MeshStandardMaterial({
      color: 0xcfc8a8, roughness: 0.35, metalness: 0.4,
      emissive: 0x3a3828, emissiveIntensity: 0.6,
    });
    for (const hz of [-0.7, 0.7]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.42), lightMat);
      hl.position.set(2.3, 1.42, hz);
      g.add(hl);
    }
    for (const bx of [2.36, -2.36]) {
      const bump = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 2.04), trim);
      bump.position.set(bx, 0.62, 0);
      g.add(bump);
    }
    // rugged wheels
    const wheelGeo = new THREE.CylinderGeometry(0.47, 0.47, 0.34, 10);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x131417, roughness: 1 });
    const wheels = [];
    for (const [wx, wz] of [[1.5, 1.0], [1.5, -1.0], [-1.5, 1.0], [-1.5, -1.0]]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      wheels.push(w);
      w.rotation.x = Math.PI / 2;
      w.position.set(wx, 0.47, wz);
      g.add(w);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.36, 8), bodyMat);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(wx, 0.47, wz);
      g.add(hub);
    }

    g.position.set(x, 0, z);
    g.rotation.y = rot;
    if (!drivable && rng() < 0.3) g.rotation.z = 0.14; // crashed tilt (drivables stay upright)
    this.scene.add(g);
    this.addCollider(x - 2.5, 0, z - 1.4, x + 2.5, 2.1, z + 1.4, 'car');
    if (drivable) {
      (this.drivables ||= []).push({ group: g, wheels, heading: rot, collider: this.colliders[this.colliders.length - 1] });
    }
  }

  _fenceRun(x1, z1, x2, z2) {
    // chain-link fence: steel posts + alpha-mapped diamond-wire panels
    // (alphaMap cutout — you can see/shoot through the gaps, unlike the
    // old solid panels; the collider still blocks movement)
    const mat = this.mats.chainlink;
    const len = Math.hypot(x2 - x1, z2 - z1);
    const segs = Math.floor(len / 4);
    const rot = Math.atan2(x2 - x1, z2 - z1);
    const postGeo = new THREE.CylinderGeometry(0.055, 0.055, 2.5, 6);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const post = new THREE.Mesh(postGeo, this.mats.darkMetal);
      post.position.set(x1 + (x2 - x1) * t, 1.25, z1 + (z2 - z1) * t);
      this.scene.add(post);
    }
    for (let i = 0; i < segs; i++) {
      const t = (i + 0.5) / segs;
      const x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
      if (this.rng() < 0.12) continue; // gaps
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(len / segs, 2.2), mat);
      panel.position.set(x, 1.15, z);
      panel.rotation.y = rot + Math.PI / 2;
      panel.userData.noCast = true;   // cutout shadows would read solid
      this.scene.add(panel);
    }
    // approximate collider as thin box along the run
    const minX = Math.min(x1, x2) - 0.4, maxX = Math.max(x1, x2) + 0.4;
    const minZ = Math.min(z1, z2) - 0.4, maxZ = Math.max(z1, z2) + 0.4;
    this.addCollider(minX, 0, minZ, maxX, 2.2, maxZ, 'fence');
  }

  _crate(x, z, rng) {
    const size = 1.1 + rng() * 0.5;
    const mat = new THREE.MeshStandardMaterial({ color: 0x6b5233, roughness: 0.95 });
    const c = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), mat);
    c.position.set(x, size / 2, z);
    c.rotation.y = rng() * Math.PI;
    this.scene.add(c);
    this.addCollider(x - size / 2, 0, z - size / 2, x + size / 2, size, z + size / 2, 'crate');
  }

  _dumpster(x, z, mat) {
    const d = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.3, 1.4), mat);
    d.position.set(x, 0.65, z);
    d.rotation.y = this.rng() * 0.6;
    this.scene.add(d);
    this.addCollider(x - 1.3, 0, z - 0.9, x + 1.3, 1.3, z + 0.9, 'crate');
  }

  _deadTree(x, z, scale) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x24211c, roughness: 1 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * scale, 0.3 * scale, 5 * scale, 6), mat);
    trunk.position.y = 2.5 * scale;
    trunk.rotation.z = (this.rng() - 0.5) * 0.2;
    g.add(trunk);
    // sparse branches
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * scale, 0.1 * scale, (1.4 + this.rng()) * scale, 5), mat);
      const a = this.rng() * Math.PI * 2;
      b.position.set(Math.cos(a) * 0.6 * scale, (3.4 + this.rng() * 1.6) * scale, Math.sin(a) * 0.6 * scale);
      b.rotation.set((this.rng() - 0.5) * 1.4, 0, (this.rng() - 0.5) * 1.4);
      g.add(b);
    }
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.addCollider(x - 0.3, 0, z - 0.3, x + 0.3, 3.4, z + 0.3, 'fence');
  }

  _buildOutskirts() {
    // distant treeline silhouettes to hide the horizon edge
    const mat = new THREE.MeshStandardMaterial({ color: 0x0d1210, roughness: 1 });
    const rng = this.rng;
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2 + rng() * 0.05;
      const d = 104 + rng() * 6;
      const h = 8 + rng() * 9;
      const tx = Math.cos(a) * d, tz = Math.sin(a) * d;
      if (Math.hypot(tx - 88, tz + 50) < 24) continue;   // keep the refinery clear
      const cone = new THREE.Mesh(new THREE.ConeGeometry(3 + rng() * 2.5, h, 6), mat);
      cone.position.set(tx, h / 2, tz);
      this.scene.add(cone);
    }
    // hills beyond
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x0e141c, roughness: 1 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const hill = new THREE.Mesh(new THREE.SphereGeometry(46 + this.rng() * 30, 12, 8), hillMat);
      hill.position.set(Math.cos(a) * 180, -34, Math.sin(a) * 180);
      this.scene.add(hill);
    }
  }

  _buildCampfire(x, z) {
    // ring of stones + burning logs — the safe-zone anchor at spawn
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x4a4a48, roughness: 1 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), stoneMat);
      s.position.set(x + Math.cos(a) * 0.9, 0.14, z + Math.sin(a) * 0.9);
      s.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      this.scene.add(s);
    }
    const logMat = new THREE.MeshStandardMaterial({ color: 0x2b1d10, roughness: 1 });
    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.1, 6), logMat);
      log.position.set(x, 0.2, z);
      log.rotation.set(Math.PI / 2.4, (i / 4) * Math.PI * 2, 0);
      this.scene.add(log);
    }
    const fire = new THREE.PointLight(0xff8a30, 16, 24, 1.7);
    fire.position.set(x, 1.4, z);
    this.scene.add(fire);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowSprite('rgba(255,170,80,1)', 'rgba(255,80,20,0)'),
      color: 0xffa050, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    glow.scale.set(4, 4, 1);
    glow.position.set(x, 1.2, z);
    this.scene.add(glow);
    this.lights.push({ light: fire, glow, base: 16, flicker: 0.35, t: 0 });
    this._lightPool(x, z, 6.5, 0xff8a30, 0.46);

    this.fireEmitters.push({ x, y: 0.75, z, kind: 'campfire' });
  }

  // additive radial light-pool decal on the ground (fake bounce light)
  _lightPool(x, z, radius, color, opacity) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * 2, radius * 2),
      new THREE.MeshBasicMaterial({
        map: glowSprite('rgba(255,255,255,1)', 'rgba(255,255,255,0)'),
        color, transparent: true, opacity,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.045, z);
    m.renderOrder = 2;
    m.userData.noCast = m.userData.noReceive = true;
    this.scene.add(m);
  }

  // distant water-tower silhouette (landmark on the horizon)
  _waterTower(x, z) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x272d35, roughness: 0.85, metalness: 0.45 });
    for (const [lx, lz] of [[-2.1, -2.1], [2.1, -2.1], [-2.1, 2.1], [2.1, 2.1]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 14, 6), mat);
      leg.position.set(lx, 7, lz);
      g.add(leg);
    }
    for (const y of [4, 8.5, 12]) {
      for (const rot of [0, Math.PI / 2]) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.1, 0.1), mat);
        brace.position.y = y;
        brace.rotation.y = rot;
        g.add(brace);
      }
    }
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 5, 14), mat);
    tank.position.y = 16.4;
    g.add(tank);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.6, 1.7, 14), mat);
    roof.position.y = 19.8;
    g.add(roof);
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.addCollider(x - 3, 0, z - 3, x + 3, 14, z + 3, 'fence');
  }

  // wooden direction signpost (SAFE ZONE / FOREST / CITY)
  _signpost(x, z, rot) {
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x54402a, roughness: 0.95 });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.7, 7), wood);
    post.position.y = 1.35;
    g.add(post);
    const labels = ['SAFE ZONE \u2192', 'FOREST \u2192', 'CITY \u2192'];
    for (let i = 0; i < 3; i++) {
      const tex = signTexture(labels[i]);
      const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 0.42, 0.07),
        [wood, wood, wood, wood, face, face]
      );
      board.position.set(0.72, 2.32 - i * 0.52, 0);
      board.rotation.y = (i - 1) * 0.13;
      g.add(board);
    }
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    this.scene.add(g);
    this.addCollider(x - 0.2, 0, z - 0.2, x + 0.2, 2.7, z + 0.2, 'fence');
  }

  // boarded-up concrete ruin (reference: derelict tower with plywood windows,
  // external stair, rubble skirt)
  _ruinedTower(x, z, rot) {
    const g = new THREE.Group();
    const rng = this.rng;
    const M = this.mats;
    const concrete = M.wall.clone();
    concrete.color = new THREE.Color(0x9a9284);          // bleached concrete
    const dark = M.roof;
    const W = 12, D = 12, FH = 3.5, FLOORS = 4;

    for (let f = 0; f < FLOORS; f++) {
      const y0 = f * FH;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(W, FH, D), f === 0 ? M.brick : concrete);
      slab.position.y = y0 + FH / 2;
      g.add(slab);
      // strong horizontal cornice bands between floors (signature of the ref)
      const band = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, 0.35, D + 0.5), dark);
      band.position.y = y0 + FH;
      g.add(band);
      // boarded-up windows on the lower floors
      if (f < 3) {
        for (let wI = 0; wI < 3; wI++) {
          if (rng() < 0.55) continue;
          const side = (f + wI) % 4;
          const off = (wI - 1) * 3.2;
          const plank = new THREE.Mesh(
            new THREE.BoxGeometry(side % 2 === 0 ? 1.6 : 0.1, 0.9, side % 2 === 0 ? 0.1 : 1.6),
            new THREE.MeshStandardMaterial({ color: 0x6b5433, roughness: 1 })
          );
          const inset = 6.05;
          if (side === 0) plank.position.set(off, y0 + 1.9, inset);
          else if (side === 1) plank.position.set(inset, y0 + 1.9, off);
          else if (side === 2) plank.position.set(off, y0 + 1.9, -inset);
          else plank.position.set(-inset, y0 + 1.9, off);
          plank.rotation.z = (rng() - 0.5) * 0.5;
          g.add(plank);
        }
      }
    }

    // overhanging roof slab (dark, deep eaves like the reference)
    const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(W + 1.6, 0.55, D + 1.6), dark);
    roofSlab.position.y = FLOORS * FH + 0.6;
    g.add(roofSlab);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(W - 1.5, 0.9, D - 1.5), concrete);
    cap.position.y = FLOORS * FH + 1.3;
    g.add(cap);

    // external stair flight along the south face (climbs outside the wall)
    const stairMat = new THREE.MeshStandardMaterial({ color: 0x3c4148, roughness: 0.7, metalness: 0.6 });
    for (let i = 0; i < 8; i++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 1.5), stairMat);
      step.position.set(-W / 2 + 1.3 + i * 0.44, 0.28 + i * 0.4, D / 2 + 1.5);
      g.add(step);
    }
    const stringer = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.16, 0.1), stairMat);
    stringer.position.set(-W / 2 + 3.1, 1.9, D / 2 + 2.25);
    stringer.rotation.z = -0.74;
    g.add(stringer);
    const landing = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 1.7), stairMat);
    landing.position.set(-W / 2 + 5.6, 3.6, D / 2 + 0.95);
    g.add(landing);
    for (const [rx, ry, rz] of [
      [-W / 2 + 1.3, 1.1, D / 2 + 2.25],
      [-W / 2 + 4.9, 3.6, D / 2 + 2.25],
      [-W / 2 + 5.6, 4.1, D / 2 + 1.7],
    ]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.0, 0.07), stairMat);
      post.position.set(rx, ry, rz);
      g.add(post);
    }

    // rubble skirt: broken chunks + leaning planks
    const rubbleMat = this.mats.stone;
    for (let i = 0; i < 14; i++) {
      const a = rng() * Math.PI * 2;
      const r = 6.6 + rng() * 2.4;
      const chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.25 + rng() * 0.4, 0), rubbleMat);
      chunk.position.set(Math.cos(a) * r, 0.15, Math.sin(a) * r);
      chunk.rotation.set(rng() * 3, rng() * 3, 0);
      chunk.scale.y = 0.6;
      g.add(chunk);
    }
    for (let i = 0; i < 4; i++) {
      const plank = new THREE.Mesh(
        new THREE.BoxGeometry(0.35, 0.06, 2.2),
        new THREE.MeshStandardMaterial({ color: 0x6b5433, roughness: 1 })
      );
      plank.position.set((rng() - 0.5) * 12, 0.5, (rng() < 0.5 ? 1 : -1) * (6.4 + rng() * 1.5));
      plank.rotation.set((rng() - 0.5) * 0.8, rng() * 3, (rng() - 0.5) * 0.6);
      g.add(plank);
    }

    g.position.set(x, 0, z);
    g.rotation.y = rot;
    this.scene.add(g);
    this.addCollider(x - 6.4, 0, z - 6.4, x + 6.4, FLOORS * FH + 1, z + 6.4, 'building');
  }

  // refinery landmark on the east edge (reference: rusty tank farm +
  // smokestacks + pipe runs) — reads as a hazy silhouette through the fog
  _refinery(x, z) {
    const M = this.mats;
    const g = new THREE.Group();
    const pipeMat = M.metal;
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0x7a3c2c, roughness: 0.8, metalness: 0.5, envMapIntensity: 0.8,
    });

    // --- storage tanks (2) with dome tops and catwalk rings ---
    const tankAt = (tx, tz, r, h) => {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 18), pipeMat);
      t.position.set(tx, h / 2, tz);
      g.add(t);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), pipeMat);
      dome.position.set(tx, h, tz);
      dome.scale.y = 0.5;
      g.add(dome);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r + 0.15, 0.07, 5, 20), bandMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(tx, h * 0.75, tz);
      g.add(ring);
      // ladder
      for (const lx of [-0.2, 0.2]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, 0.06), bandMat);
        rail.position.set(tx + r + 0.1, h / 2, tz + lx);
        g.add(rail);
      }
      for (let i = 1; i < 7; i++) {
        const rung = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.44), bandMat);
        rung.position.set(tx + r + 0.1, (h / 7) * i, tz);
        g.add(rung);
      }
      this.addCollider(x + tx - r, 0, z + tz - r, x + tx + r, h + 2, z + tz + r, 'building');
    };
    tankAt(0, 0, 4.2, 9);
    tankAt(-2, 13, 3.4, 7.5);

    // --- twin smokestacks with banding ---
    const stackAt = (sx, sy, h) => {
      const s1 = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.7, h, 14), pipeMat);
      s1.position.set(sx, h / 2, sy);
      g.add(s1);
      for (let b = 0; b < 3; b++) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(1.36 + b * 0.08, 1.4 + b * 0.08, 1.6, 14), bandMat);
        band.position.set(sx, h - 2.5 - b * 4, sy);
        g.add(band);
      }
      const lip = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.14, 5, 16), bandMat);
      lip.rotation.x = Math.PI / 2;
      lip.position.set(sx, h, sy);
      g.add(lip);
      this.addCollider(x + sx - 1.6, 0, z + sy - 1.6, x + sx + 1.6, h, z + sy + 1.6, 'building');
    };
    stackAt(9, 4, 26);
    stackAt(13, -3, 21);

    // --- distillation column with platforms ---
    const col = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 18, 12), pipeMat);
    col.position.set(6, 9, 14);
    g.add(col);
    for (const py of [6, 11, 16]) {
      const pf = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.1, 5, 18), bandMat);
      pf.rotation.x = Math.PI / 2;
      pf.position.set(6, py, 14);
      g.add(pf);
    }
    this.addCollider(x + 6 - 1.4, 0, z + 14 - 1.4, x + 6 + 1.4, 18, z + 14 + 1.4, 'building');

    // --- pipe run connecting the farm ---
    const mkPipe = (px, pz, len, rotY, y) => {
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, len, 8), pipeMat);
      p1.rotation.z = Math.PI / 2;
      p1.rotation.y = rotY;
      p1.position.set(px, y, pz);
      g.add(p1);
      for (const e of [-len / 2, len / 2]) {
        const joint = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), bandMat);
        joint.position.set(
          px + Math.cos(rotY) * e, y, pz - Math.sin(rotY) * e
        );
        g.add(joint);
      }
    };
    mkPipe(3, 6.5, 14, 0.4, 3.2);
    mkPipe(6.5, 9, 9, Math.PI / 2 + 0.3, 5.5);
    // vertical feeder
    const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 6, 8), pipeMat);
    feed.position.set(2, 3, 8.5);
    g.add(feed);

    // --- process building ---
    const pb = new THREE.Mesh(new THREE.BoxGeometry(9, 6.5, 7), pipeMat);
    pb.position.set(10, 3.25, 14);
    g.add(pb);
    const pbRoof = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.4, 7.6), M.roof);
    pbRoof.position.set(10, 6.7, 14);
    g.add(pbRoof);
    for (let v = 0; v < 3; v++) {
      const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.4, 8), bandMat);
      vent.position.set(7.5 + v * 2.4, 7.5, 14);
      g.add(vent);
    }
    this.addCollider(x + 10 - 4.5, 0, z + 14 - 3.5, x + 10 + 4.5, 6.5, z + 14 + 3.5, 'building');

    g.position.set(x, 0, z);
    this.scene.add(g);
  }

  // snap the moon's shadow box onto the player (texel grid → no shimmer)
  focusShadows(x, z) {
    const texel = (2 * 72) / 2048;   // world units per shadow texel (±72 box, 2048 map)
    this._shadowFocus.position.set(
      Math.round(x / texel) * texel, 0, Math.round(z / texel) * texel
    );
  }

  // the crossroads lamp gets a real shadow-casting spotlight; main.js flips
  // castShadow on when the GPU can afford it (desktop, non-software GL)
  _heroSpot() {
    const lamp = this.aliveLamps[0];
    if (!lamp) return;
    lamp.light.intensity = 7;   // dimmer bulb — the spot does the heavy lifting
    const entry = this.lights.find((l) => l.light === lamp.light);
    if (entry) entry.base = 7;
    const spot = new THREE.SpotLight(0xffb46a, 16, 30, 1.0, 0.7, 1.6);
    spot.position.set(lamp.x, 6.6, lamp.z);
    const tgt = new THREE.Object3D();
    tgt.position.set(lamp.x, 0, lamp.z);
    this.scene.add(tgt);
    spot.target = tgt;
    spot.castShadow = false;    // enabled by main.js when useShadows
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.bias = -0.0006;
    spot.shadow.normalBias = 0.02;
    Object.assign(spot.shadow.camera, { near: 1, far: 26 });
    this.scene.add(spot);
    this.heroLamp = spot;
  }

  // one town building: mass + storefront + cornices + roof clutter + drainpipe
  _building(x, z, w, d, h, rot, mat) {
    const rng = this.rng;
    const g = new THREE.Group();
    const M = this.mats;

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    body.position.y = h / 2;
    g.add(body);

    // ground-floor storefront band (slightly proud of the facade)
    if (h >= 7) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 3.1, d + 0.12), M.wall);
      band.position.y = 1.55;
      g.add(band);
      const door = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 2.3, 0.12),
        new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.85 })
      );
      door.position.set((rng() - 0.5) * Math.max(1, w - 3), 1.15, d / 2 + 0.08);
      g.add(door);
      if (rng() < 0.7) {
        const awn = new THREE.Mesh(
          new THREE.BoxGeometry(Math.min(w * 0.6, 5), 0.1, 1.3),
          new THREE.MeshStandardMaterial({
            color: [0x6b2f24, 0x2f4a3a, 0x54402a][(rng() * 3) | 0],
            roughness: 0.9,
          })
        );
        awn.position.set((rng() - 0.5) * Math.max(1, w - 4), 3.0, d / 2 + 0.55);
        awn.rotation.x = 0.32;
        g.add(awn);
      }
    }

    // cornice strips every ~3 m — grazing moonlight catches these
    for (let y = 3.5; y < h - 1; y += 3.0) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, 0.16, d + 0.18), M.roof);
      strip.position.y = y;
      g.add(strip);
    }

    // roof slab + parapet ring
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 0.5, d + 0.7), M.roof);
    roof.position.y = h + 0.25;
    g.add(roof);
    const par = 0.9, pt = 0.28;
    for (const [px, pz, pw, pd] of [
      [0, (d + 0.5) / 2, w + 0.6, pt], [0, -(d + 0.5) / 2, w + 0.6, pt],
      [(w + 0.5) / 2, 0, pt, d + 0.6], [-(w + 0.5) / 2, 0, pt, d + 0.6],
    ]) {
      const pk = new THREE.Mesh(new THREE.BoxGeometry(pw, par, pd), M.brick);
      pk.position.set(px, h + 0.5 + par / 2, pz);
      g.add(pk);
    }

    // rooftop clutter: AC units, vents, antenna
    const clutter = 1 + ((rng() * 3) | 0);
    for (let i = 0; i < clutter; i++) {
      const cx = (rng() - 0.5) * Math.max(1, w - 2.4);
      const cz = (rng() - 0.5) * Math.max(1, d - 2.4);
      const pick = rng();
      if (pick < 0.45) {
        const ac = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.9), M.metal);
        ac.position.set(cx, h + 0.85, cz);
        g.add(ac);
      } else if (pick < 0.75) {
        const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.1, 7), M.metal);
        vent.position.set(cx, h + 1.05, cz);
        g.add(vent);
      } else {
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 3.2, 5), M.darkMetal);
        ant.position.set(cx, h + 2.1, cz);
        g.add(ant);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.05), M.darkMetal);
        bar.position.set(cx, h + 3.4, cz);
        g.add(bar);
      }
    }
    // occasional rooftop water tank (tall buildings)
    if (h >= 12 && rng() < 0.5) {
      const tankG = new THREE.Group();
      for (const [lx, lz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 5), M.darkMetal);
        leg.position.set(lx, 0.7, lz);
        tankG.add(leg);
      }
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.3, 10), M.metal);
      tank.position.y = 2.0;
      tankG.add(tank);
      tankG.position.set(
        (rng() - 0.5) * Math.max(1, w - 3), h + 0.5, (rng() - 0.5) * Math.max(1, d - 3)
      );
      g.add(tankG);
    }

    // drainpipe down one corner
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, h, 6), M.darkMetal);
    pipe.position.set(w / 2 - 0.2, h / 2, d / 2 + 0.14);
    g.add(pipe);

    g.position.set(x, 0, z);
    g.rotation.y = rot;
    this.scene.add(g);

    // collider (AABB of the rotated footprint)
    const ew = Math.abs(Math.cos(rot)) * w + Math.abs(Math.sin(rot)) * d;
    const ed = Math.abs(Math.sin(rot)) * w + Math.abs(Math.cos(rot)) * d;
    this.addCollider(x - ew / 2, 0, z - ed / 2, x + ew / 2, h, z + ed / 2, 'building');
  }

  // traffic light with a glowing stop lens
  _trafficLight(x, z, rot) {
    const g = new THREE.Group();
    const M = this.mats;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 5.4, 7), M.darkMetal);
    pole.position.y = 2.7;
    g.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.7), M.darkMetal);
    arm.position.set(0, 5.3, 0.75);
    g.add(arm);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.1, 0.36), M.darkMetal);
    box.position.set(0, 4.9, 1.6);
    g.add(box);
    const lensColors = [0x3a0f0f, 0x3a3210, 0x0f2a12];
    for (let i = 0; i < 3; i++) {
      const lit = i === 0;
      const lens = new THREE.Mesh(
        new THREE.CircleGeometry(0.11, 10),
        new THREE.MeshStandardMaterial({
          color: lensColors[i],
          emissive: lit ? 0xff2211 : 0x000000,
          emissiveIntensity: lit ? 2.2 : 0,
          roughness: 0.4,
        })
      );
      lens.position.set(0, 5.25 - i * 0.34, 1.79);
      g.add(lens);
    }
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    this.scene.add(g);
    this.addCollider(x - 0.2, 0, z - 0.2, x + 0.2, 5.4, z + 0.2, 'fence');
  }

  // fire hydrant
  _hydrant(x, z) {
    const red = new THREE.MeshStandardMaterial({
      color: 0x8a2b1e, roughness: 0.6, metalness: 0.4, envMapIntensity: 0.8,
    });
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.62, 8), red);
    body.position.y = 0.31;
    g.add(body);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), red);
    cap.position.y = 0.66;
    cap.scale.y = 0.7;
    g.add(cap);
    const nut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.34), red);
    nut.position.y = 0.44;
    g.add(nut);
    g.position.set(x, 0, z);
    g.rotation.y = this.rng() * 3;
    this.scene.add(g);
    this.addCollider(x - 0.2, 0, z - 0.2, x + 0.2, 0.7, z + 0.2, 'crate');
  }

  // park bench
  _bench(x, z, rot) {
    const M = this.mats;
    const g = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.1, 0.55), M.wood);
    seat.position.y = 0.5;
    g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.5, 0.08), M.wood);
    back.position.set(0, 0.85, -0.26);
    back.rotation.x = -0.12;
    g.add(back);
    for (const lx of [-0.85, 0.85]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.5), M.darkMetal);
      leg.position.set(lx, 0.25, 0);
      g.add(leg);
    }
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    this.scene.add(g);
    this.addCollider(x - 1.2, 0, z - 0.55, x + 1.2, 0.6, z + 0.55, 'crate');
  }

  // stacked tires
  _tireStack(x, z) {
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x131417, roughness: 0.95, envMapIntensity: 0.5,
    });
    const geo = new THREE.TorusGeometry(0.34, 0.13, 7, 12);
    for (let i = 0; i < 3; i++) {
      const t = new THREE.Mesh(geo, tireMat);
      t.rotation.x = Math.PI / 2;
      t.rotation.z = Math.random() * 3;
      t.position.set(
        x + (Math.random() - 0.5) * 0.1, 0.14 + i * 0.2, z + (Math.random() - 0.5) * 0.1
      );
      this.scene.add(t);
    }
    this.addCollider(x - 0.4, 0, z - 0.4, x + 0.4, 0.6, z + 0.4, 'crate');
  }

  // sandbag ring around the safe zone — gaps where the roads run through
  _sandbags(cx, cz, r) {
    const bagMat = new THREE.MeshStandardMaterial({
      color: 0x6a6252, roughness: 1, envMapIntensity: 0.35,
    });
    const geo = new THREE.DodecahedronGeometry(0.34, 0);
    const steps = 44;
    const colliders = [];
    const onRoad = (x, z) =>
      Math.abs(z - 6) < 7.5 || Math.abs(x + 10) < 7.5;   // east-west / north-south roads
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (onRoad(x, z)) continue;
      // bottom course, offset alternately in/out of the ring
      const off = i % 2 ? 0.32 : -0.12;
      const bag = new THREE.Mesh(geo, bagMat);
      bag.position.set(x + Math.cos(a) * off, 0.24, z + Math.sin(a) * off);
      bag.scale.set(1.25, 0.62, 0.95);
      bag.rotation.y = -a + Math.PI / 2 + (Math.random() - 0.5) * 0.3;
      bag.rotation.z = (Math.random() - 0.5) * 0.12;
      this.scene.add(bag);
      // staggered top course
      const a2 = ((i + 0.5) / steps) * Math.PI * 2;
      const x2 = cx + Math.cos(a2) * r;
      const z2 = cz + Math.sin(a2) * r;
      if (!onRoad(x2, z2)) {
        const top = new THREE.Mesh(geo, bagMat);
        top.position.set(x2, 0.58, z2);
        top.scale.set(1.2, 0.55, 0.9);
        top.rotation.y = -a2 + Math.PI / 2;
        this.scene.add(top);
      }
      colliders.push([x, z]);
    }
    for (const [x, z] of colliders) {
      this.addCollider(x - 0.34, 0, z - 0.34, x + 0.34, 0.7, z + 0.34, 'crate');
    }
  }

  // western power line: poles + sagging wires against the sky
  _telephoneRun() {
    const zs = [-46, -12, 22, 56];
    const x = -72;
    const M = this.mats;
    for (let i = 0; i < zs.length; i++) {
      const z = zs[i];
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 9, 7), M.wood);
      pole.position.set(x, 4.5, z);
      this.scene.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.12), M.wood);
      arm.position.set(x, 8.3, z);
      this.scene.add(arm);
      for (const off of [-1, 0, 1]) {
        const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.18, 6), M.darkMetal);
        ins.position.set(x + off * 0.9, 8.45, z);
        this.scene.add(ins);
      }
      this.addCollider(x - 0.2, 0, z - 0.2, x + 0.2, 9, z + 0.2, 'fence');
      if (i < zs.length - 1) {
        this._wire(x - 0.9, 8.4, z, x - 0.9, 8.4, zs[i + 1], -0.8);
        this._wire(x + 0.9, 8.4, z, x + 0.9, 8.4, zs[i + 1], -0.8);
      }
    }
  }

  // one sagging catenary wire between two points
  _wire(x1, y1, z1, x2, y2, z2, sag) {
    const pts = [];
    const N = 8;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      pts.push(new THREE.Vector3(
        x1 + (x2 - x1) * t,
        y1 + (y2 - y1) * t + sag * Math.sin(Math.PI * t),
        z1 + (z2 - z1) * t
      ));
    }
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0x07080a, fog: true })
    );
    this.scene.add(line);
  }

  // ==========================================================
  // 20 MB edition — procedural modeling + alpha-mapped nature
  // ==========================================================

  // vertex-displaced icosahedron (shared corners displaced consistently)
  _blobGeo(radius, seed, detail = 1) {
    const geo = new THREE.IcosahedronGeometry(radius, detail);
    const rng = mulberry32(seed);
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    const cache = {};
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const key = `${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`;
      if (!(key in cache)) cache[key] = 0.76 + rng() * 0.52;
      const m = cache[key];
      pos.setXYZ(i, v.x * m, v.y * m * 0.82, v.z * m);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // two crossed planes merged into one BufferGeometry (grass tufts)
  _crossedPlaneGeo(w, h) {
    const a = new THREE.PlaneGeometry(w, h);
    a.translate(0, h / 2, 0);
    const b = a.clone();
    b.rotateY(Math.PI / 2);
    const geos = [a, b];
    let vc = 0, ic = 0;
    for (const g of geos) { vc += g.attributes.position.count; ic += g.index.count; }
    const positions = new Float32Array(vc * 3);
    const normals = new Float32Array(vc * 3);
    const uvs = new Float32Array(vc * 2);
    const index = new Uint32Array(ic);
    let vo = 0, io = 0;
    for (const g of geos) {
      positions.set(g.attributes.position.array, vo * 3);
      normals.set(g.attributes.normal.array, vo * 3);
      uvs.set(g.attributes.uv.array, vo * 2);
      const src = g.index.array;
      for (let i = 0; i < src.length; i++) index[io + i] = src[i] + vo;
      vo += g.attributes.position.count;
      io += src.length;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    out.setIndex(new THREE.BufferAttribute(index, 1));
    return out;
  }

  // vine creep on a building's front (+z local) wall — alpha-mapped ivy
  _ivy(x, z, w, d, h, rot) {
    const pw = Math.min(7, w * 0.45), ph = Math.min(6.5, h * 0.6);
    const fwd = { x: Math.sin(rot), z: Math.cos(rot) };
    const right = { x: Math.cos(rot), z: -Math.sin(rot) };
    const along = -w * 0.18, out = d / 2 + 0.07;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), this.mats.ivy);
    m.position.set(
      x + fwd.x * out + right.x * along,
      ph / 2 + 0.1,
      z + fwd.z * out + right.z * along
    );
    m.rotation.y = rot;
    m.userData.noCast = true;
    this.scene.add(m);
  }

  // living tree: bent tapered trunk, recursive-look branches aimed by
  // quaternion, displaced-blob canopy + alpha-mapped leaf cards at tips
  _liveTree(x, z, s) {
    const rng = this.rng;
    if (!this._barkMat) this._barkMat = new THREE.MeshStandardMaterial({ color: 0x2e2419, roughness: 1 });
    const mat = this._barkMat;
    const g = new THREE.Group();

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15 * s, 0.36 * s, 3.4 * s, 7), mat);
    trunk.position.y = 1.7 * s;
    trunk.rotation.z = (rng() - 0.5) * 0.14;
    g.add(trunk);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * s, 0.17 * s, 2.3 * s, 6), mat);
    upper.position.set(0.16 * s, 4.3 * s, 0);
    upper.rotation.z = -0.16;
    g.add(upper);
    // root flares
    for (let i = 0; i < 3; i++) {
      const root = new THREE.Mesh(new THREE.ConeGeometry(0.16 * s, 0.8 * s, 5), mat);
      const a = (i / 3) * Math.PI * 2 + rng() * 0.6;
      root.position.set(Math.cos(a) * 0.32 * s, 0.22 * s, Math.sin(a) * 0.32 * s);
      root.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
      g.add(root);
    }
    // branches aimed outward/up from the crown base; tips feed the leaf cards
    this._canopyGeos ||= [this._blobGeo(1.5, 11), this._blobGeo(1.3, 23), this._blobGeo(1.7, 37)];
    const tips = [];
    const crown = new THREE.Vector3(0.2 * s, 5.1 * s, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rng() * 0.7;
      const len = (1.7 + rng() * 1.1) * s;
      const dir = new THREE.Vector3(Math.cos(a) * 0.85, 0.9 + rng() * 0.4, Math.sin(a) * 0.85).normalize();
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * s, 0.1 * s, len, 5), mat);
      br.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      br.position.copy(crown).addScaledVector(dir, len / 2 - 0.25 * s);
      g.add(br);
      tips.push(crown.clone().addScaledVector(dir, len));
    }
    // canopy blob (solid foliage mass)
    const blob = new THREE.Mesh(this._canopyGeos[(rng() * this._canopyGeos.length) | 0], this.mats.foliage);
    blob.scale.setScalar(s);
    blob.position.copy(crown).add(new THREE.Vector3(0, 0.9 * s, 0));
    g.add(blob);
    // alpha-mapped leaf cards around the canopy + at branch tips
    const cardGeo = new THREE.PlaneGeometry(3.4 * s, 2.4 * s);
    const cards = [...tips, crown.clone().add(new THREE.Vector3(0, 1.3 * s, 0))];
    for (const p of cards) {
      const card = new THREE.Mesh(cardGeo, this.mats.leaf);
      card.position.copy(p).add(new THREE.Vector3((rng() - 0.5) * s, (rng() - 0.5) * 0.6 * s, (rng() - 0.5) * s));
      card.rotation.set((rng() - 0.5) * 0.5, rng() * Math.PI, (rng() - 0.5) * 0.5);
      card.userData.noCast = true;
      g.add(card);
    }

    g.position.set(x, 0, z);
    g.rotation.y = rng() * Math.PI * 2;
    this.scene.add(g);
    this.addCollider(x - 0.32, 0, z - 0.32, x + 0.32, 4.5 * s, z + 0.32, 'fence');
  }

  _liveTrees() {
    const spots = [
      [-18, -24], [14, -18], [-20, 26], [20, 28], [-44, -30], [44, 44],
      [-58, -52], [48, -70], [12, 52], [-20, -64], [70, 20], [-66, -34],
    ];
    for (const [x, z] of spots) this._liveTree(x, z, 0.85 + this.rng() * 0.55);
  }

  // 1300 instanced crossed-plane grass tufts (alpha cutout), kept off
  // roads, buildings, the campfire centre and the refinery yard
  _grassTufts(lots) {
    const rng = this.rng;
    const transforms = [];
    let tries = 0;
    while (transforms.length < 1300 && tries++ < 9000) {
      const x = (rng() - 0.5) * 196, z = (rng() - 0.5) * 196;
      if (Math.abs(z - 6) < 7.5 || Math.abs(x + 10) < 7.5) continue;   // cross roads
      const dLine = Math.abs((x - 30) * -0.408 - (z + 46) * 0.913);    // diagonal road
      if (dLine < 5.5) continue;
      if (Math.hypot(x, z) < 3.5) continue;                            // campfire
      if (Math.hypot(x - 90, z + 44) < 27) continue;                   // refinery
      let inLot = false;
      for (const [lx, lz, w, d, , rot] of lots) {
        const along = rot === Math.PI / 2 ? d : w;
        const across = rot === Math.PI / 2 ? w : d;
        if (Math.abs(x - lx) < along / 2 + 1.2 && Math.abs(z - lz) < across / 2 + 1.2) { inLot = true; break; }
      }
      if (inLot) continue;
      transforms.push([x, z]);
    }
    const geo = this._crossedPlaneGeo(0.95, 0.55);
    const mesh = new THREE.InstancedMesh(geo, this.mats.grass, transforms.length);
    const dummy = new THREE.Object3D();
    transforms.forEach(([x, z], i) => {
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, rng() * Math.PI, 0);
      dummy.scale.setScalar(0.75 + rng() * 0.95);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.userData.noCast = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  // soft bushes (alpha-textured blobs) + concrete rubble piles
  _bushesAndRubble() {
    const rng = this.rng;
    this._canopyGeos ||= [this._blobGeo(1.5, 11), this._blobGeo(1.3, 23), this._blobGeo(1.7, 37)];
    const bushSpots = [
      [-26, -22], [24, -26], [-28, 24], [33, 22], [-50, -20], [60, -24],
      [14, 14], [-19, 16], [48, 40], [-44, 52], [70, -6], [-70, 16],
    ];
    for (const [x, z] of bushSpots) {
      const s = 0.7 + rng() * 0.8;
      const bush = new THREE.Mesh(this._canopyGeos[(rng() * 3) | 0], this.mats.foliage);
      bush.scale.set(s, s * 0.62, s);
      bush.position.set(x, 0.55 * s, z);
      bush.rotation.y = rng() * Math.PI * 2;
      this.scene.add(bush);
      const card = new THREE.Mesh(new THREE.PlaneGeometry(2.2 * s, 1.4 * s), this.mats.leaf);
      card.position.set(x, 0.85 * s, z);
      card.rotation.y = rng() * Math.PI;
      card.userData.noCast = true;
      this.scene.add(card);
    }
    // rubble: jittered concrete chunks + tilted slabs
    const rubbleSpots = [[-30, -44], [38, -18], [-2, 26], [52, 18]];
    for (const [x, z] of rubbleSpots) {
      const g = new THREE.Group();
      for (let i = 0; i < 7; i++) {
        const chunk = new THREE.Mesh(this._blobGeo(0.45 + rng() * 0.55, 100 + i * 7 + ((x * 13 + z * 7) & 31), 0), this.mats.stone);
        chunk.position.set((rng() - 0.5) * 2.6, 0.28 + rng() * 0.5, (rng() - 0.5) * 2.6);
        chunk.scale.y = 0.55;
        chunk.rotation.set(rng() * 3, rng() * 3, rng() * 3);
        g.add(chunk);
      }
      for (let i = 0; i < 2; i++) {
        const slab = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.16, 1.1), this.mats.wall);
        slab.position.set((rng() - 0.5) * 2, 0.75 + rng() * 0.4, (rng() - 0.5) * 2);
        slab.rotation.set((rng() - 0.5) * 0.9, rng() * Math.PI, (rng() - 0.5) * 0.9);
        g.add(slab);
      }
      g.position.set(x, 0, z);
      this.scene.add(g);
      this.addCollider(x - 1.5, 0, z - 1.5, x + 1.5, 1.2, z + 1.5, 'crate');
    }
  }

  // moonlit puddles: alphaMap blob planes with a near-mirror finish
  _puddles() {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x11161d, transparent: true, opacity: 0.85,
      alphaMap: puddleAlphaTexture(61),
      roughness: 0.06, metalness: 0.15, envMapIntensity: 1.7,
      depthWrite: false,
    });
    const spots = [
      [14, 3.5, 5], [-24, 8.5, 5.5], [24, 9, 4], [-32, 3, 4.5],
      [-7.5, -22, 4.5], [-12.5, 24, 5], [-13, -38, 4], [4, -3.5, 3],
    ];
    for (const [x, z, r] of spots) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 1.5), mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = this.rng() * Math.PI;
      m.position.set(x, 0.045, z);
      m.renderOrder = 1;
      m.userData.noCast = true;
      this.scene.add(m);
    }
  }

  // concrete road barriers with hazard-stripe faces (axis-aligned so
  // their AABB colliders stay honest)
  _barrier(x, z, rotY) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.85, 0.55), this.mats.stone);
    body.position.y = 0.42;
    g.add(body);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.22, 0.32), this.mats.stone);
    top.position.y = 0.95;
    g.add(top);
    if (!this._hazardMat) {
      this._hazardMat = new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.8, envMapIntensity: 0.4 });
    }
    for (const side of [1, -1]) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(2.25, 0.42), this._hazardMat);
      stripe.position.set(0, 0.48, side * 0.285);
      if (side < 0) stripe.rotation.y = Math.PI;
      g.add(stripe);
    }
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    this.scene.add(g);
    if (rotY === 0) this.addCollider(x - 1.25, 0, z - 0.35, x + 1.25, 1.05, z + 0.35, 'crate');
    else this.addCollider(x - 0.35, 0, z - 1.25, x + 0.35, 1.05, z + 1.25, 'crate');
  }

  _barricades() {
    this._barrier(0, -13.5, 0);
    this._barrier(0, 14.5, 0);
    this._barrier(20, 1, 0);
    this._barrier(20, 11, 0);
    this._barrier(-13, -20, Math.PI / 2);
    this._barrier(70, -44, 0);
  }


  // ---------- explosive barrels: chain reactions, flash, scorch ----------
  _ensureExp() {
    if (!this._exp) this._exp = { barrels: [], pending: [], flashes: [], scorches: [] };
    return this._exp;
  }

  explodeAt(x, y, z, force = false) {
    const E = this._ensureExp();
    // the barrel at the blast point (if any) is spent; re-shooting a
    // spent barrel is a no-op unless this is a chain-reaction call
    let spent = false;
    for (const b of E.barrels) {
      if (Math.hypot(b.x - x, b.z - z) < 1.3) {
        if (b.dead) spent = true;
        b.dead = true;
      }
    }
    if (spent && !force) return null;
    // flash light + expanding glow sprite
    const light = new THREE.PointLight(0xffa040, 60, 26, 1.8);
    light.position.set(x, y + 0.7, z);
    this.scene.add(light);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowSprite('rgba(255,190,110,1)', 'rgba(255,90,20,0)'),
      color: 0xffb060, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    glow.scale.set(2.5, 2.5, 1);
    glow.position.set(x, y + 0.7, z);
    this.scene.add(glow);
    E.flashes.push({ light, glow, t: 0 });
    // scorch mark (fades over ~45s)
    const scorch = new THREE.Mesh(
      new THREE.CircleGeometry(2.6, 20),
      new THREE.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: 0.55, depthWrite: false })
    );
    scorch.rotation.x = -Math.PI / 2;
    scorch.rotation.z = this.rng() * Math.PI;
    scorch.position.set(x, 0.05, z);
    scorch.renderOrder = 1;
    scorch.userData.noCast = true;
    this.scene.add(scorch);
    E.scorches.push({ mesh: scorch, t: 0 });
    if (E.scorches.length > 24) {
      const old = E.scorches.shift();
      this.scene.remove(old.mesh); old.mesh.material.dispose();
    }
    // chain reactions to nearby barrels
    for (const b of E.barrels) {
      if (!b.dead && Math.hypot(b.x - x, b.z - z) < 5) {
        b.dead = true;
        E.pending.push({ x: b.x, y: 1, z: b.z, t: 0.22 + this.rng() * 0.25 });
      }
    }
    if (this.onExplode) this.onExplode(x, y, z);
    return { radius: 6.5, damage: 130 };
  }

  _updateExplosions(dt) {
    const E = this._exp;
    if (!E) return;
    for (let i = E.pending.length - 1; i >= 0; i--) {
      const p = E.pending[i];
      p.t -= dt;
      if (p.t <= 0) { E.pending.splice(i, 1); this.explodeAt(p.x, p.y, p.z, true); }
    }
    for (let i = E.flashes.length - 1; i >= 0; i--) {
      const f = E.flashes[i];
      f.t += dt;
      const k = f.t / 0.45;
      if (k >= 1) {
        this.scene.remove(f.light, f.glow);
        if (f.glow.material) f.glow.material.dispose();
        E.flashes.splice(i, 1);
      } else {
        f.light.intensity = 60 * (1 - k);
        const sc = 2.5 + k * 8;
        f.glow.scale.set(sc, sc, 1);
        f.glow.material.opacity = 0.85 * (1 - k);
      }
    }
    for (let i = E.scorches.length - 1; i >= 0; i--) {
      const sc = E.scorches[i];
      sc.t += dt;
      sc.mesh.material.opacity = Math.max(0.3, 0.55 - sc.t * 0.006);
      if (sc.t > 45) { this.scene.remove(sc.mesh); sc.mesh.material.dispose(); E.scorches.splice(i, 1); }
    }
  }

  // per-frame: flicker lights, animate embers
  update(dt, time) {
    this._updateExplosions(dt);
    if (this._towerBeaconMat) this._towerBeaconMat.emissiveIntensity = (Math.sin(time * 2.2) > 0.4) ? 2.4 : 0.15;
    for (const l of this.lights) {
      if (l.light) {
        const n =
          Math.sin(time * 11 + l.t) * 0.5 +
          Math.sin(time * 27 + l.t * 2.3) * 0.3 +
          Math.sin(time * 3.1 + l.t) * 0.2;
        l.light.intensity = l.base * (1 - l.flicker * 0.5 + n * l.flicker * 0.5);
        if (l.glow) l.glow.material.opacity = 0.55 + n * 0.18;
      }
    }
  }
}

// ray vs AABB slab test — returns entry t or null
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
  return tmin;
}
