// ============================================================
// NIGHTFALL — VFX: dual-pool particles, tracers, decals, muzzle flash
// Two single-draw-call pools share one sim:
//   · normal  — blood, dust, smoke (alpha-blended)
//   · additive — sparks, embers, rain splashes, glow bits
// A rate-based emitter list feeds campfire/barrel fire every frame.
// ============================================================
import * as THREE from 'three';
import { bloodDecal, bulletHole, glowSprite } from '../world/textures.js';

const POOL = {
  normal: { max: 900, blending: THREE.NormalBlending },
  additive: { max: 500, blending: THREE.AdditiveBlending },
};

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.pools = {
      normal: this._makePool(POOL.normal),
      additive: this._makePool(POOL.additive),
    };
    this._initTracers();
    this._initDecals();
    this._initMuzzle();
    this.emitters = [];
    this._emitT = 0;
  }

  // ---------------- particle pools (one draw call each) ----------------
  _makePool(cfg) {
    const max = cfg.max;
    const geo = new THREE.BufferGeometry();
    const pool = {
      max,
      pos: new Float32Array(max * 3),
      col: new Float32Array(max * 3),
      size: new Float32Array(max),
      vel: new Float32Array(max * 3),
      life: new Float32Array(max),
      maxLife: new Float32Array(max),
      grav: new Float32Array(max),
      alpha0: new Float32Array(max),
      count: 0,
    };
    geo.setAttribute('position', new THREE.BufferAttribute(pool.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(pool.col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(pool.size, 1));
    const alpha = new Float32Array(max);
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    pool.alpha = alpha;

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: cfg.blending,
      vertexShader: /* glsl */`
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = color;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (240.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 d = gl_PointCoord - vec2(0.5);
          float r = length(d);
          if (r > 0.5) discard;
          float a = vAlpha * smoothstep(0.5, 0.15, r);
          gl_FragColor = vec4(vColor, a);
        }`,
      vertexColors: true,
    });

    pool.points = new THREE.Points(geo, mat);
    pool.points.frustumCulled = false;
    pool.geo = geo;
    this.scene.add(pool.points);

    for (let i = 0; i < max; i++) pool.pos[i * 3 + 1] = -999;
    return pool;
  }

  _emit(pool, x, y, z, vx, vy, vz, r, g, b, size, life, gravity, alpha0 = 1) {
    if (pool.count >= pool.max) return;
    const i = pool.count++;
    pool.pos[i * 3] = x; pool.pos[i * 3 + 1] = y; pool.pos[i * 3 + 2] = z;
    pool.vel[i * 3] = vx; pool.vel[i * 3 + 1] = vy; pool.vel[i * 3 + 2] = vz;
    pool.col[i * 3] = r; pool.col[i * 3 + 1] = g; pool.col[i * 3 + 2] = b;
    pool.size[i] = size;
    pool.life[i] = life;
    pool.maxLife[i] = life;
    pool.grav[i] = gravity;
    pool.alpha0[i] = alpha0;
    pool.alpha[i] = alpha0;
  }

  _updatePool(pool, dt) {
    let n = pool.count;
    for (let i = 0; i < n; i++) {
      pool.life[i] -= dt;
      if (pool.life[i] <= 0) {
        n--;
        if (i !== n) {
          for (let k = 0; k < 3; k++) {
            pool.pos[i * 3 + k] = pool.pos[n * 3 + k];
            pool.vel[i * 3 + k] = pool.vel[n * 3 + k];
            pool.col[i * 3 + k] = pool.col[n * 3 + k];
          }
          pool.size[i] = pool.size[n];
          pool.life[i] = pool.life[n];
          pool.maxLife[i] = pool.maxLife[n];
          pool.grav[i] = pool.grav[n];
          pool.alpha0[i] = pool.alpha0[n];
          i--;
        }
        continue;
      }
      pool.vel[i * 3 + 1] -= pool.grav[i] * dt;
      pool.pos[i * 3] += pool.vel[i * 3] * dt;
      pool.pos[i * 3 + 1] += pool.vel[i * 3 + 1] * dt;
      pool.pos[i * 3 + 2] += pool.vel[i * 3 + 2] * dt;
      if (pool.pos[i * 3 + 1] < 0.03 && pool.vel[i * 3 + 1] < 0) {
        pool.life[i] = Math.min(pool.life[i], 0.15);
      }
      pool.alpha[i] = pool.alpha0[i] * Math.min(1, pool.life[i] / (pool.maxLife[i] * 0.4));
    }
    pool.count = n;
    pool.geo.attributes.position.needsUpdate = true;
    pool.geo.attributes.color.needsUpdate = true;
    pool.geo.attributes.aSize.needsUpdate = true;
    pool.geo.attributes.aAlpha.needsUpdate = true;
    pool.geo.setDrawRange(0, n);
  }

  // ---------------- ambient fire emitters ----------------
  // list: [{ x, y, z, kind: 'campfire' | 'barrel' }]
  setEmitters(list) {
    this.emitters = list || [];
  }

  _runEmitters(dt) {
    if (!this.emitters.length) return;
    this._emitT += dt;
    // fixed step keeps spawn rates stable across frame rates
    const step = 1 / 20;
    while (this._emitT >= step) {
      this._emitT -= step;
      for (const e of this.emitters) {
        const fire = e.kind === 'campfire';
        const emberChance = fire ? 0.8 : 0.35;
        if (Math.random() < emberChance) {
          const r = fire ? 0.35 : 0.22;
          this.spawnEmber(
            e.x + (Math.random() - 0.5) * r,
            e.y,
            e.z + (Math.random() - 0.5) * r,
            fire ? 1.5 : 1.0
          );
        }
        if (Math.random() < (fire ? 0.18 : 0.07)) {
          this.spawnSmoke(
            e.x + (Math.random() - 0.5) * 0.3,
            e.y + 0.3,
            e.z + (Math.random() - 0.5) * 0.3
          );
        }
      }
    }
  }

  // ---------------- spawn recipes ----------------
  spawnBlood(pos, dir, count = 12) {
    for (let i = 0; i < count; i++) {
      const spread = 2.4;
      const vx = dir.x * (2 + Math.random() * 3) + (Math.random() - 0.5) * spread;
      const vy = dir.y * 2 + Math.random() * 2.6 + 0.6;
      const vz = dir.z * (2 + Math.random() * 3) + (Math.random() - 0.5) * spread;
      const dark = 0.5 + Math.random() * 0.5;
      this._emit(this.pools.normal,
        pos.x + (Math.random() - 0.5) * 0.3,
        pos.y + (Math.random() - 0.5) * 0.3,
        pos.z + (Math.random() - 0.5) * 0.3,
        vx, vy, vz,
        0.5 * dark, 0.03, 0.03,
        0.07 + Math.random() * 0.09,
        0.5 + Math.random() * 0.5,
        9
      );
    }
    if (Math.random() < 0.5) {
      this.addDecal(
        new THREE.Vector3(pos.x + (Math.random() - 0.5) * 1.2, 0.02, pos.z + (Math.random() - 0.5) * 1.2),
        new THREE.Vector3(0, 1, 0),
        'blood'
      );
    }
  }

  spawnSparks(pos, normal, count = 6) {
    for (let i = 0; i < count; i++) {
      this._emit(this.pools.additive,
        pos.x, pos.y, pos.z,
        normal.x * 2 + (Math.random() - 0.5) * 3,
        normal.y * 2 + Math.random() * 2.5,
        normal.z * 2 + (Math.random() - 0.5) * 3,
        1.0, 0.75, 0.3,
        0.05 + Math.random() * 0.04,
        0.25 + Math.random() * 0.3,
        7
      );
    }
  }

  spawnDust(pos, count = 8, color = [0.35, 0.34, 0.32]) {
    for (let i = 0; i < count; i++) {
      this._emit(this.pools.normal,
        pos.x + (Math.random() - 0.5) * 0.6,
        pos.y + Math.random() * 0.5,
        pos.z + (Math.random() - 0.5) * 0.6,
        (Math.random() - 0.5) * 1.4,
        Math.random() * 1.2,
        (Math.random() - 0.5) * 1.4,
        color[0], color[1], color[2],
        0.16 + Math.random() * 0.2,
        0.6 + Math.random() * 0.7,
        0.4
      );
    }
  }

  // rising heat shimmer + smoke from fires
  spawnSmoke(x, y, z) {
    this._emit(this.pools.normal,
      x, y, z,
      (Math.random() - 0.5) * 0.35,
      0.55 + Math.random() * 0.5,
      (Math.random() - 0.5) * 0.35,
      0.22 + Math.random() * 0.08,
      0.22 + Math.random() * 0.08,
      0.24 + Math.random() * 0.08,
      0.5 + Math.random() * 0.45,
      1.5 + Math.random() * 0.9,
      -0.35,               // buoyant — smoke climbs
      0.34
    );
  }

  // glowing ember drifting up out of a fire
  spawnEmber(x, y, z, power = 1) {
    this._emit(this.pools.additive,
      x, y, z,
      (Math.random() - 0.5) * 0.7,
      (0.8 + Math.random() * 1.1) * power,
      (Math.random() - 0.5) * 0.7,
      1.0, 0.55 + Math.random() * 0.3, 0.15,
      0.045 + Math.random() * 0.05,
      0.8 + Math.random() * 1.1,
      -0.55,               // embers ride the heat
      0.95
    );
  }

  // tiny blue-white sparkle where a raindrop hits the ground
  spawnSplash(x, z) {
    this._emit(this.pools.additive,
      x, 0.05, z,
      (Math.random() - 0.5) * 0.5,
      0.5 + Math.random() * 0.6,
      (Math.random() - 0.5) * 0.5,
      0.55, 0.65, 0.85,
      0.05,
      0.22 + Math.random() * 0.12,
      5
    );
  }

  updateParticles(dt) {
    this._updatePool(this.pools.normal, dt);
    this._updatePool(this.pools.additive, dt);
    this._runEmitters(dt);
  }

  // ---------------- tracers ----------------
  _initTracers() {
    this.tracers = [];
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd89a, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const geo = new THREE.BoxGeometry(0.03, 0.03, 1);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(geo, mat.clone());
      m.visible = false;
      m.frustumCulled = false;
      this.scene.add(m);
      this.tracers.push({ mesh: m, life: 0 });
    }
    this.tracerIdx = 0;
  }

  spawnTracer(from, to) {
    const t = this.tracers[this.tracerIdx];
    this.tracerIdx = (this.tracerIdx + 1) % this.tracers.length;
    const dist = from.distanceTo(to);
    if (dist < 0.5) return;
    t.mesh.position.copy(from).lerp(to, 0.5);
    t.mesh.lookAt(to);
    t.mesh.scale.set(1, 1, dist);
    t.mesh.visible = true;
    t.mesh.material.opacity = 0.85;
    t.life = 0.07;
    t.total = 0.07;
  }

  updateTracers(dt) {
    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        t.mesh.material.opacity = Math.max(0, t.life / t.total) * 0.85;
        if (t.life <= 0) t.mesh.visible = false;
      }
    }
  }

  // ---------------- decals ----------------
  _initDecals() {
    this.decals = [];
    this.decalIdx = 0;
    const holeTex = bulletHole();
    const bloodTex = bloodDecal(3);
    this.holeMat = new THREE.MeshBasicMaterial({
      map: holeTex, transparent: true, depthWrite: false, opacity: 0.95,
      polygonOffset: true, polygonOffsetFactor: -4,
    });
    this.bloodMat = new THREE.MeshBasicMaterial({
      map: bloodTex, transparent: true, depthWrite: false, opacity: 0.9,
      polygonOffset: true, polygonOffsetFactor: -4,
    });
    const geo = new THREE.PlaneGeometry(0.28, 0.28);
    for (let i = 0; i < 90; i++) {
      const m = new THREE.Mesh(geo, this.holeMat);
      m.visible = false;
      m.renderOrder = 2;
      this.scene.add(m);
      this.decals.push(m);
    }
  }

  addDecal(pos, normal, type = 'hole') {
    const d = this.decals[this.decalIdx];
    this.decalIdx = (this.decalIdx + 1) % this.decals.length;
    d.material = type === 'blood' ? this.bloodMat : this.holeMat;
    d.position.copy(pos).addScaledVector(normal, 0.02);
    const lookTarget = pos.clone().add(normal);
    d.lookAt(lookTarget);
    if (type === 'blood') {
      const s = 0.9 + Math.random() * 1.6;
      d.scale.set(s, s, 1);
      d.rotation.z = Math.random() * Math.PI * 2;
    } else {
      const s = 0.7 + Math.random() * 0.7;
      d.scale.set(s, s, 1);
    }
    d.visible = true;
  }

  // ---------------- muzzle flash ----------------
  _initMuzzle() {
    this.flashSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowSprite('rgba(255,225,160,1)', 'rgba(255,140,40,0)'),
      color: 0xffd8a0, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.flashSprite.scale.set(0.5, 0.5, 1);
    this.scene.add(this.flashSprite);

    this.flashLight = new THREE.PointLight(0xffc070, 0, 14, 2);
    this.scene.add(this.flashLight);
    this.flashT = 0;
  }

  muzzleFlash(pos, strength = 1) {
    this.flashSprite.position.copy(pos);
    this.flashSprite.material.opacity = 1;
    const s = 0.45 * strength + Math.random() * 0.15;
    this.flashSprite.scale.set(s, s, 1);
    this.flashSprite.material.rotation = Math.random() * Math.PI * 2;
    this.flashLight.position.copy(pos);
    this.flashLight.intensity = 9 * strength;
    this.flashT = 0.055;
    // gun-smoke puff drifting out of the barrel
    this.spawnSmoke(pos.x, pos.y + 0.05, pos.z);
  }

  updateMuzzle(dt) {
    if (this.flashT > 0) {
      this.flashT -= dt;
      const k = Math.max(0, this.flashT / 0.055);
      this.flashSprite.material.opacity = k;
      this.flashLight.intensity = 9 * k;
      if (this.flashT <= 0) {
        this.flashSprite.material.opacity = 0;
        this.flashLight.intensity = 0;
      }
    }
  }


  // ---------- physics debris: chunks + ejected shell casings ----------
  // pooled tetrahedra with velocity, gravity, ground bounce and spin
  spawnDebris(pos, dir, count = 14, opts = {}) {
    if (!this._debris) {
      this._debris = [];
      this._debrisGeo = new THREE.TetrahedronGeometry(1);
      this._debrisMats = [0x8a7a63, 0x5a4a38, 0x9a8a70, 0xb08d3f]
        .map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1 }));
      for (let i = 0; i < 160; i++) {
        const m = new THREE.Mesh(this._debrisGeo, this._debrisMats[0]);
        m.visible = false;
        m.castShadow = false;
        m.receiveShadow = true;
        this.scene.add(m);
        this._debris.push({
          mesh: m, active: false, baseScale: 0.09,
          vel: new THREE.Vector3(), axis: new THREE.Vector3(1, 0, 0),
          spin: 0, life: 0, maxLife: 1, gravity: 9.8,
        });
      }
      this._debrisIdx = 0;
    }
    const power = opts.power ?? 1;
    const size = opts.size ?? 0.09;
    const life = opts.life ?? 1.1;
    const gravity = opts.gravity ?? 9.8;
    for (let n = 0; n < count; n++) {
      const d = this._debris[this._debrisIdx];
      this._debrisIdx = (this._debrisIdx + 1) % this._debris.length;
      d.mesh.material = opts.brass ? this._debrisMats[3] : this._debrisMats[(Math.random() * 3) | 0];
      const s = size * (0.6 + Math.random() * 0.9);
      d.baseScale = s;
      d.mesh.scale.setScalar(s);
      d.mesh.position.copy(pos);
      d.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      d.mesh.visible = true;
      d.vel.set(Math.random() - 0.5, Math.random() * 0.8 + 0.4, Math.random() - 0.5)
        .multiplyScalar(3.4 * power);
      if (dir) d.vel.addScaledVector(dir, 2.2 * power * (0.5 + Math.random()));
      d.vel.y += (2 + Math.random() * 3) * power;
      d.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      d.spin = 4 + Math.random() * 10;
      d.life = d.maxLife = life * (0.7 + Math.random() * 0.7);
      d.gravity = gravity;
      d.active = true;
    }
  }

  _updateDebris(dt) {
    if (!this._debris) return;
    for (const d of this._debris) {
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0) { d.active = false; d.mesh.visible = false; continue; }
      d.vel.y -= d.gravity * dt;
      const p = d.mesh.position;
      p.addScaledVector(d.vel, dt);
      const r = d.baseScale * 0.7;
      if (p.y < r) {
        p.y = r;
        d.vel.y *= -0.38;
        if (Math.abs(d.vel.y) < 0.4) d.vel.y = 0;
        d.vel.x *= 0.65; d.vel.z *= 0.65;
        d.spin *= 0.55;
      }
      d.mesh.rotateOnWorldAxis(d.axis, d.spin * dt);
      const fadeT = d.maxLife * 0.25;
      if (d.life < fadeT) d.mesh.scale.setScalar(Math.max(0.001, d.baseScale * (d.life / fadeT)));
    }
  }

  spawnExplosion(pos) {
    this.spawnSparks(pos, new THREE.Vector3(0, 1, 0), 42);
    this.spawnDust(pos, 24, [0.32, 0.24, 0.17]);
    this.spawnSmoke(pos.x, pos.y + 0.5, pos.z);
    this.spawnSmoke(pos.x + (Math.random() - 0.5) * 1.4, pos.y + 0.9, pos.z + (Math.random() - 0.5) * 1.4);
    const pool = this.pools.additive;
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 4;
      this._emit(pool, pos.x, pos.y + 0.3, pos.z,
        Math.cos(a) * sp, 2 + Math.random() * 4.5, Math.sin(a) * sp,
        1.0, 0.55 + Math.random() * 0.25, 0.12,
        0.5 + Math.random() * 0.7, 0.35 + Math.random() * 0.4, -3, 1);
    }
    this.spawnDebris(pos, null, 26, { power: 2.1, size: 0.13, life: 1.7 });
  }

  spawnCasing(pos, ejectDir) {
    this.spawnDebris(pos, ejectDir, 1, { power: 0.5, size: 0.032, life: 1.4, brass: true });
  }

  update(dt) {
    this.updateParticles(dt);
    this.updateTracers(dt);
    this.updateMuzzle(dt);
    this._updateDebris(dt);
  }

  clear() {
    for (const p of Object.values(this.pools)) {
      p.count = 0;
      p.geo.setDrawRange(0, 0);
    }
    for (const t of this.tracers) t.mesh.visible = false;
    for (const d of this.decals) d.visible = false;
    if (this._debris) for (const d of this._debris) { d.active = false; d.mesh.visible = false; }
  }
}
