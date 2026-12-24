// ============================================================
// NIGHTFALL — VFX: particles, tracers, decals, muzzle flash
// ============================================================
import * as THREE from 'three';
import { bloodDecal, bulletHole, glowSprite } from '../world/textures.js';

const MAX_PARTICLES = 900;

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this._initParticles();
    this._initTracers();
    this._initDecals();
    this._initMuzzle();
  }

  // ---------------- particles (single draw call) ----------------
  _initParticles() {
    const geo = new THREE.BufferGeometry();
    this.pPos = new Float32Array(MAX_PARTICLES * 3);
    this.pCol = new Float32Array(MAX_PARTICLES * 3);
    this.pSize = new Float32Array(MAX_PARTICLES);
    this.pVel = new Float32Array(MAX_PARTICLES * 3);
    this.pLife = new Float32Array(MAX_PARTICLES);
    this.pMaxLife = new Float32Array(MAX_PARTICLES);
    this.pGravity = new Float32Array(MAX_PARTICLES);
    this.pCount = 0;

    geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.pSize, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES), 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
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

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this.pGeo = geo;
    this.pAlpha = geo.attributes.aAlpha.array;

    // pre-place all particles far away / dead
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.pPos[i * 3 + 1] = -999;
      this.pLife[i] = 0;
    }
  }

  _emit(x, y, z, vx, vy, vz, r, g, b, size, life, gravity) {
    if (this.pCount >= MAX_PARTICLES) return;
    const i = this.pCount++;
    this.pPos[i * 3] = x; this.pPos[i * 3 + 1] = y; this.pPos[i * 3 + 2] = z;
    this.pVel[i * 3] = vx; this.pVel[i * 3 + 1] = vy; this.pVel[i * 3 + 2] = vz;
    this.pCol[i * 3] = r; this.pCol[i * 3 + 1] = g; this.pCol[i * 3 + 2] = b;
    this.pSize[i] = size;
    this.pLife[i] = life;
    this.pMaxLife[i] = life;
    this.pGravity[i] = gravity;
    this.pAlpha[i] = 1;
  }

  spawnBlood(pos, dir, count = 12) {
    for (let i = 0; i < count; i++) {
      const spread = 2.4;
      const vx = dir.x * (2 + Math.random() * 3) + (Math.random() - 0.5) * spread;
      const vy = dir.y * 2 + Math.random() * 2.6 + 0.6;
      const vz = dir.z * (2 + Math.random() * 3) + (Math.random() - 0.5) * spread;
      const dark = 0.5 + Math.random() * 0.5;
      this._emit(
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
    // occasional ground pool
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
      this._emit(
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
      this._emit(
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

  updateParticles(dt) {
    let n = this.pCount;
    for (let i = 0; i < n; i++) {
      this.pLife[i] -= dt;
      if (this.pLife[i] <= 0) {
        // swap-remove with last
        n--;
        if (i !== n) {
          for (let k = 0; k < 3; k++) {
            this.pPos[i * 3 + k] = this.pPos[n * 3 + k];
            this.pVel[i * 3 + k] = this.pVel[n * 3 + k];
            this.pCol[i * 3 + k] = this.pCol[n * 3 + k];
          }
          this.pSize[i] = this.pSize[n];
          this.pLife[i] = this.pLife[n];
          this.pMaxLife[i] = this.pMaxLife[n];
          this.pGravity[i] = this.pGravity[n];
          i--;
        }
        continue;
      }
      this.pVel[i * 3 + 1] -= this.pGravity[i] * dt;
      this.pPos[i * 3] += this.pVel[i * 3] * dt;
      this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt;
      this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
      // ground splat
      if (this.pPos[i * 3 + 1] < 0.03 && this.pVel[i * 3 + 1] < 0) {
        this.pLife[i] = Math.min(this.pLife[i], 0.15);
      }
      this.pAlpha[i] = Math.min(1, this.pLife[i] / (this.pMaxLife[i] * 0.4));
    }
    this.pCount = n;
    this.pGeo.attributes.position.needsUpdate = true;
    this.pGeo.attributes.color.needsUpdate = true;
    this.pGeo.attributes.aSize.needsUpdate = true;
    this.pGeo.attributes.aAlpha.needsUpdate = true;
    this.pGeo.setDrawRange(0, n);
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

  update(dt) {
    this.updateParticles(dt);
    this.updateTracers(dt);
    this.updateMuzzle(dt);
  }

  clear() {
    this.pCount = 0;
    this.pGeo.setDrawRange(0, 0);
    for (const t of this.tracers) t.mesh.visible = false;
    for (const d of this.decals) d.visible = false;
  }
}
