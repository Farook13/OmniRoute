// ============================================================
// NIGHTFALL — world: night town, lighting, props, colliders
// ============================================================
import * as THREE from 'three';
import { WORLD } from '../config.js';
import {
  groundTexture, roadTexture, wallTexture, brickTexture, metalTexture,
  facadeTexture, glowSprite, skyTexture, roadRoughnessTexture, signTexture,
} from './textures.js';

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
    this._build();
  }

  // ---------- public helpers ----------
  // Push a circle (x,z,radius) out of all world AABB colliders.
  resolveCircle(pos, radius, height = 1.7) {
    for (const c of this.colliders) {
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

    // moon
    const moonTex = glowSprite('rgba(235,240,255,1)', 'rgba(180,200,255,0)');
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({
      map: moonTex, color: 0xdfe9ff, transparent: true, opacity: 0.95, fog: false, depthWrite: false,
    }));
    moon.scale.set(36, 36, 1);
    moon.position.set(-160, 130, -230);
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

    // ---------- lights ----------
    // cool moonlit base — dimmed so the warm practicals read as the hero light
    const hemi = new THREE.HemisphereLight(0x35507e, 0x0d1014, 0.75);
    s.add(hemi);

    const moonLight = new THREE.DirectionalLight(0xa9c2ea, 1.35);
    moonLight.position.set(-70, 90, -60);
    moonLight.castShadow = false;   // enabled by main.js when the GPU allows
    moonLight.shadow.mapSize.set(2048, 2048);
    Object.assign(moonLight.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 10, far: 280 });
    moonLight.shadow.bias = -0.0004;
    moonLight.shadow.normalBias = 0.03;
    s.add(moonLight);
    this.moonLight = moonLight;

    // very low ambient fill so nothing is pure black
    s.add(new THREE.AmbientLight(0x18233a, 0.8));

    // ---------- ground ----------
    const groundTex = groundTexture(7);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(WORLD.size, WORLD.size, 1, 1),
      new THREE.MeshStandardMaterial({
        map: groundTex, roughness: 1, metalness: 0, color: 0x9aa08e,
        envMapIntensity: 0.35,
      })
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

    // ---------- safe-zone campfire (spawn area) ----------
    this._buildCampfire(0, 0);

    // spawn ring points for zombies
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const d = 46 + rng() * 44;
      this.spawnPoints.push(V(Math.cos(a) * d, 0, Math.sin(a) * d));
    }
  }

  _buildRoads() {
    const tex = roadTexture(21);
    const wet = roadRoughnessTexture(21);   // dark patches = puddles (shiny)
    const mat = new THREE.MeshStandardMaterial({
      map: tex, roughnessMap: wet, roughness: 1.0, metalness: 0.06,
      color: 0x8a8f94, envMapIntensity: 1.1,
    });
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
    const wallTex = wallTexture(5);
    const brickTex = brickTexture(11);
    const metalTex = metalTexture(31);
    const facadeTexA = facadeTexture(3, 0.14);
    const facadeTexB = facadeTexture(9, 0.1);
    const facadeTexC = facadeTexture(17, 0.2);

    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.92, metalness: 0.02 });
    const brickMat = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.95 });
    const metalMat = new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.6, metalness: 0.65 });
    const facadeMats = [facadeTexA, facadeTexB, facadeTexC].map(t =>
      new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, metalness: 0.03 }));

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
      const mat = facadeMats[i % facadeMats.length];
      const building = new THREE.Group();

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      body.position.y = h / 2;
      building.add(body);

      // roof slab
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.7, 0.5, d + 0.7),
        new THREE.MeshStandardMaterial({ color: 0x1c1f22, roughness: 0.95 })
      );
      roof.position.y = h + 0.25;
      building.add(roof);

      // parapet bits for silhouette
      if (i % 3 === 0) {
        const par = new THREE.Mesh(new THREE.BoxGeometry(w * 0.4, 1.4, d * 0.35), brickMat);
        par.position.set(w * 0.2, h + 0.95, -d * 0.2);
        building.add(par);
      }

      building.position.set(x, 0, z);
      building.rotation.y = rot;
      this.scene.add(building);

      // collider in world space (AABB of rotated box — approximate with rotated extents)
      const ew = Math.abs(Math.cos(rot)) * w + Math.abs(Math.sin(rot)) * d;
      const ed = Math.abs(Math.sin(rot)) * w + Math.abs(Math.cos(rot)) * d;
      this.addCollider(x - ew / 2, 0, z - ed / 2, x + ew / 2, h, z + ed / 2, 'building');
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

    // ----- flickering fires / barrels -----
    const fireBarrels = [[18, 22], [-22, -14], [40, -10], [-44, -44], [10, 40]];
    for (const [x, z] of fireBarrels) this._fireBarrel(x, z, metalMat);

    // ----- wrecked cars -----
    const carSpots = [
      [4, -24, 0.3], [-6, 30, -0.4], [30, 8, 1.2], [-30, 6, 0.1],
      [48, -22, 2.1], [-18, -48, 0.9], [24, 44, -1.1], [-50, 18, 1.7],
      [7, -60, 0.2], [-70, -18, 2.6],
    ];
    for (const [x, z, rot] of carSpots) this._wreckedCar(x, z, rot);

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
    }
    this.addCollider(x - 0.25, 0, z - 0.25, x + 0.25, 7, z + 0.25, 'fence');
  }

  _fireBarrel(x, z, metalMat) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.0, 12), metalMat);
    barrel.position.set(x, 0.5, z);
    this.scene.add(barrel);
    this.addCollider(x - 0.42, 0, z - 0.42, x + 0.42, 1.0, z + 0.42, 'crate');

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

    // ember particles (cheap points)
    const emberGeo = new THREE.BufferGeometry();
    const ep = [];
    for (let i = 0; i < 14; i++) ep.push((Math.random() - 0.5) * 0.5, Math.random() * 1.4, (Math.random() - 0.5) * 0.5);
    emberGeo.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3));
    const embers = new THREE.Points(emberGeo, new THREE.PointsMaterial({
      color: 0xff9a40, size: 0.09, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    embers.position.set(x, 1.0, z);
    this.scene.add(embers);
    this.lights.push({ embers, t: Math.random() * 10 });
  }

  _wreckedCar(x, z, rot) {
    const rng = this.rng;
    const g = new THREE.Group();
    const colors = [0x4a2020, 0x1f2a38, 0x2c2c2c, 0x33301f, 0x1e3328];
    const bodyMat = new THREE.MeshStandardMaterial({
      color: colors[(rng() * colors.length) | 0], roughness: 0.55, metalness: 0.6,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.9, 1.9), bodyMat);
    body.position.y = 0.75;
    g.add(body);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.8, 1.75), bodyMat);
    cabin.position.set(-0.2, 1.5, 0);
    g.add(cabin);
    // dark windows
    const glass = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.55, 1.78),
      new THREE.MeshStandardMaterial({ color: 0x0a0c10, roughness: 0.3, metalness: 0.8 }));
    glass.position.set(-0.2, 1.55, 0);
    g.add(glass);
    // wheels
    const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 1 });
    for (const [wx, wz] of [[1.4, 0.95], [1.4, -0.95], [-1.4, 0.95], [-1.4, -0.95]]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(wx, 0.42, wz);
      g.add(w);
    }
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    if (rng() < 0.3) g.rotation.z = 0.14; // crashed tilt
    this.scene.add(g);
    this.addCollider(x - 2.4, 0, z - 1.3, x + 2.4, 1.9, z + 1.3, 'car');
  }

  _fenceRun(x1, z1, x2, z2) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x3c4147, roughness: 0.8, metalness: 0.5, wireframe: false });
    const len = Math.hypot(x2 - x1, z2 - z1);
    const segs = Math.floor(len / 4);
    const rot = Math.atan2(x2 - x1, z2 - z1);
    for (let i = 0; i < segs; i++) {
      const t = (i + 0.5) / segs;
      const x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
      if (this.rng() < 0.12) continue; // gaps
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.2, 3.6), mat);
      panel.position.set(x, 1.1, z);
      panel.rotation.y = rot;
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
      const cone = new THREE.Mesh(new THREE.ConeGeometry(3 + rng() * 2.5, h, 6), mat);
      cone.position.set(Math.cos(a) * d, h / 2, Math.sin(a) * d);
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

    const emberGeo = new THREE.BufferGeometry();
    const ep = [];
    for (let i = 0; i < 20; i++) ep.push((Math.random() - 0.5) * 0.7, Math.random() * 1.8, (Math.random() - 0.5) * 0.7);
    emberGeo.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3));
    const embers = new THREE.Points(emberGeo, new THREE.PointsMaterial({
      color: 0xffa050, size: 0.1, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    embers.position.set(x, 0.6, z);
    this.scene.add(embers);
    this.lights.push({ embers, t: 0 });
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

  // per-frame: flicker lights, animate embers
  update(dt, time) {
    for (const l of this.lights) {
      if (l.light) {
        const n =
          Math.sin(time * 11 + l.t) * 0.5 +
          Math.sin(time * 27 + l.t * 2.3) * 0.3 +
          Math.sin(time * 3.1 + l.t) * 0.2;
        l.light.intensity = l.base * (1 - l.flicker * 0.5 + n * l.flicker * 0.5);
        if (l.glow) l.glow.material.opacity = 0.55 + n * 0.18;
      } else if (l.embers) {
        l.t += dt;
        const pos = l.embers.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          let y = pos.getY(i) + dt * (0.7 + (i % 5) * 0.22);
          if (y > 2.2) y = 0;
          pos.setY(i, y);
          pos.setX(i, pos.getX(i) + Math.sin(l.t * 3 + i) * dt * 0.12);
        }
        pos.needsUpdate = true;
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
