// ============================================================
// NIGHTFALL — zombies: procedural models, animation, AI, manager
// ============================================================
import * as THREE from 'three';
import { ZOMBIE, WAVES } from '../config.js';
import { blobShadow } from '../world/textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- shared geometry / textures ----------
const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(0.5, 10, 8),
  shadow: new THREE.PlaneGeometry(1.6, 1.6),
};
const shadowTex = blobShadow();

const SKIN_TONES = [0x7d8f6a, 0x8a9a78, 0x6f7f66, 0x84907a, 0x77876d, 0x8d9376];
const SHIRT_COLORS = [0x3a3f46, 0x4a3a34, 0x33413a, 0x45403a, 0x2f3540, 0x50423a, 0x3d3d33];
const PANT_COLORS = [0x2a2d33, 0x33302b, 0x26302c, 0x302b33];
const EYE_COLORS = [0xffd24a, 0xff8a3a, 0xff4a3a, 0xd8ff5a];

let rngState = 42;
function rnd() {
  rngState = (rngState * 1664525 + 1013904223) >>> 0;
  return rngState / 4294967296;
}

// ============================================================
// Model factory
// ============================================================
function buildZombieModel(type) {
  const def = ZOMBIE.types[type];
  const s = def.scale;
  const group = new THREE.Group();

  let skin = SKIN_TONES[(rnd() * SKIN_TONES.length) | 0];
  let shirt = SHIRT_COLORS[(rnd() * SHIRT_COLORS.length) | 0];
  let pants = PANT_COLORS[(rnd() * PANT_COLORS.length) | 0];
  let eye = EYE_COLORS[(rnd() * EYE_COLORS.length) | 0];
  // class-defining colours
  if (type === 'toxic') { skin = 0x86b45e; shirt = 0x3d5a2e; eye = 0x9dff57; }
  else if (type === 'exploder') { shirt = 0x7a4a22; eye = 0xff5a2a; }
  else if (type === 'boss') { shirt = 0x4a1616; eye = 0xff2222; }
  else if (type === 'armored') { shirt = 0x5d646c; eye = 0xcfe8ff; }
  else if (type === 'screamer') { skin = 0xb8a88e; eye = 0xffe9a3; }

  const matSkin = new THREE.MeshStandardMaterial({
    color: skin, roughness: 0.92, metalness: 0,
    emissive: new THREE.Color(skin).multiplyScalar(0.16),
  });
  const matShirt = new THREE.MeshStandardMaterial({
    color: shirt, roughness: type === 'armored' ? 0.45 : 1, metalness: type === 'armored' ? 0.85 : 0,
    emissive: new THREE.Color(shirt).multiplyScalar(0.3),
  });
  const matPants = new THREE.MeshStandardMaterial({
    color: pants, roughness: 1,
    emissive: new THREE.Color(pants).multiplyScalar(0.3),
  });
  const matEye = new THREE.MeshStandardMaterial({
    color: 0x111111, emissive: eye, emissiveIntensity: 5, roughness: 0.4,
  });

  const WIDE = { brute: 1.35, runner: 0.86, boss: 1.5, armored: 1.14, exploder: 1.1, toxic: 1.06, crawler: 0.92, screamer: 0.95 };
  const LEAN = { runner: 0.34, crawler: 1.05, boss: 0.1, brute: 0.2 };
  const wide = WIDE[type] || 1;
  const lean = LEAN[type] ?? 0.16;

  // torso
  const torso = new THREE.Mesh(G.box, matShirt);
  torso.scale.set(0.52 * wide, 0.62, 0.3 * wide);
  torso.position.y = 1.18;
  group.add(torso);

  // hips
  const hips = new THREE.Mesh(G.box, matPants);
  hips.scale.set(0.44 * wide, 0.24, 0.28 * wide);
  hips.position.y = 0.82;
  group.add(hips);

  // head (slightly forward-tilted, classic shamble)
  const headPivot = new THREE.Group();
  headPivot.position.y = 1.52;
  const head = new THREE.Mesh(G.box, matSkin);
  head.scale.set(0.3, 0.34, 0.3);
  head.position.y = 0.16;
  headPivot.add(head);
  // jaw
  const jaw = new THREE.Mesh(G.box, matSkin);
  jaw.scale.set(0.24, 0.1, 0.26);
  jaw.position.set(0, 0.02, 0.03);
  headPivot.add(jaw);
  // glowing eyes
  for (const ex of [-0.075, 0.075]) {
    const e = new THREE.Mesh(G.box, matEye);
    e.scale.set(0.062, 0.045, 0.035);
    e.position.set(ex, 0.2, 0.154);
    headPivot.add(e);
  }
  // matted hair strip
  if (rnd() < 0.6) {
    const hair = new THREE.Mesh(G.box, new THREE.MeshStandardMaterial({ color: 0x17140f, roughness: 1 }));
    hair.scale.set(0.31, 0.1, 0.31);
    hair.position.y = 0.31;
    headPivot.add(hair);
  }
  headPivot.rotation.x = lean * 0.5;
  group.add(headPivot);

  // class signature props: exploder belly, armored/boss helmet
  let matBelly = null;
  if (type === 'exploder') {
    matBelly = new THREE.MeshStandardMaterial({
      color: 0xc46a26, roughness: 0.55, emissive: 0xff6a1a, emissiveIntensity: 0.55,
    });
    const belly = new THREE.Mesh(G.sphere, matBelly);
    belly.scale.set(0.52, 0.5, 0.34);
    belly.position.set(0, 1.1, 0.14);
    group.add(belly);
  }
  if (type === 'armored' || type === 'boss') {
    const helmMat = new THREE.MeshStandardMaterial({
      color: type === 'boss' ? 0x3a2226 : 0x767e88, roughness: 0.4, metalness: 0.9,
    });
    const helm = new THREE.Mesh(G.box, helmMat);
    helm.scale.set(0.37, 0.17, 0.37);
    helm.position.y = 0.35;
    headPivot.add(helm);
    const crest = new THREE.Mesh(G.box, helmMat);
    crest.scale.set(0.08, 0.12, 0.3);
    crest.position.y = 0.46;
    headPivot.add(crest);
  }

  // arms — pivot at shoulder so we can swing/reach
  const mkArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.34 * wide * side, 1.4, 0);
    const upper = new THREE.Mesh(G.box, matShirt);
    upper.scale.set(0.15, 0.4, 0.15);
    upper.position.y = -0.18;
    pivot.add(upper);
    const lowerPivot = new THREE.Group();
    lowerPivot.position.y = -0.38;
    const lower = new THREE.Mesh(G.box, matSkin);
    lower.scale.set(0.13, 0.4, 0.13);
    lower.position.y = -0.18;
    lowerPivot.add(lower);
    // hand
    const hand = new THREE.Mesh(G.box, matSkin);
    hand.scale.set(0.13, 0.12, 0.16);
    hand.position.y = -0.4;
    lowerPivot.add(hand);
    pivot.add(lowerPivot);
    // torn sleeve
    if (rnd() < 0.5) {
      const tear = new THREE.Mesh(G.box, matShirt);
      tear.scale.set(0.16, 0.1, 0.16);
      tear.position.y = -0.36;
      tear.rotation.z = (rnd() - 0.5) * 0.6;
      pivot.add(tear);
    }
    group.add(pivot);
    return { pivot, lowerPivot };
  };
  const armL = mkArm(-1);
  const armR = mkArm(1);

  // legs — pivot at hip
  const mkLeg = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.14 * wide * side, 0.72, 0);
    const thigh = new THREE.Mesh(G.box, matPants);
    thigh.scale.set(0.18, 0.4, 0.19);
    thigh.position.y = -0.19;
    pivot.add(thigh);
    const shinPivot = new THREE.Group();
    shinPivot.position.y = -0.38;
    const shin = new THREE.Mesh(G.box, matPants);
    shin.scale.set(0.15, 0.36, 0.16);
    shin.position.y = -0.17;
    shinPivot.add(shin);
    const foot = new THREE.Mesh(G.box, new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 1 }));
    foot.scale.set(0.16, 0.09, 0.28);
    foot.position.set(0, -0.36, 0.05);
    shinPivot.add(foot);
    pivot.add(shinPivot);
    group.add(pivot);
    return { pivot, shinPivot };
  };
  const legL = mkLeg(-1);
  const legR = mkLeg(1);

  // chest wound (some zombies)
  if (rnd() < 0.45) {
    const wound = new THREE.Mesh(G.box, new THREE.MeshStandardMaterial({
      color: 0x5a0c0c, roughness: 0.8,
    }));
    wound.scale.set(0.16 + rnd() * 0.12, 0.12 + rnd() * 0.1, 0.03);
    wound.position.set((rnd() - 0.5) * 0.2, 1.18 + (rnd() - 0.5) * 0.3, 0.155 * wide);
    group.add(wound);
  }

  // blob shadow
  const shadow = new THREE.Mesh(G.shadow, new THREE.MeshBasicMaterial({
    map: shadowTex, transparent: true, opacity: 0.75, depthWrite: false,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  return { group, torso, headPivot, armL, armR, legL, legR, matEye, matBelly };
}

// invisible hitboxes for raycasting
function buildHitboxes(group, type) {
  const def = ZOMBIE.types[type];
  const s = def.scale;
  const parts = [];
  const mk = (sx, sy, sz, x, y, z, part) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz));
    m.visible = false;
    m.position.set(x, y, z);
    m.userData = { part };
    group.add(m);
    parts.push(m);
    return m;
  };
  mk(0.36 * s, 0.4 * s, 0.38 * s, 0, 1.68 * s, 0.02, 'head');
  mk(0.58 * s, 0.68 * s, 0.38 * s, 0, 1.16 * s, 0, 'body');
  mk(0.5 * s, 0.3 * s, 0.34 * s, 0, 0.8 * s, 0, 'body');
  mk(0.2 * s, 0.75 * s, 0.22 * s, -0.15 * s, 0.36 * s, 0, 'legs');
  mk(0.2 * s, 0.75 * s, 0.22 * s, 0.15 * s, 0.36 * s, 0, 'legs');
  return parts;
}

// ============================================================
// Zombie entity
// ============================================================
let nextId = 1;

export class Zombie {
  constructor(type, pos) {
    this.id = nextId++;
    this.type = type;
    this.def = ZOMBIE.types[type];
    this.hp = this.def.hp;
    this.maxHp = this.def.hp;
    this.speed = this.def.speed;
    this.alive = true;
    this.state = 'spawn';       // spawn | idle | chase | windup | attack | stagger | dead
    this.stateT = 0;
    this.pos = pos.clone();
    this.vel = V(0, 0, 0);
    this.knockX = 0; this.knockZ = 0; this.knockY = 0;   // physics impulse (shots/explosions)
    this._airY = 0;
    this.yaw = Math.random() * Math.PI * 2;
    this.phase = Math.random() * Math.PI * 2;   // walk cycle offset
    this.targetYaw = this.yaw;
    this.attackCd = 0;
    this.groanT = 2 + Math.random() * 6;
    this.staggerT = 0;
    this.deathT = 0;
    this.corpseT = 0;
    this.wanderT = 0;
    this.wanderDir = Math.random() * Math.PI * 2;
    this.aggro = false;
    this.dmgMul = 1;             // wave damage multiplier
    this.hitFlash = 0;

    const built = buildZombieModel(type);
    this.group = built.group;
    this.parts = built;
    this.group.position.copy(this.pos);
    this.group.scale.setScalar(this.def.scale * (0.95 + Math.random() * 0.1));
    this.hitboxes = buildHitboxes(this.group, type);
    if (type === 'crawler') this.group.scale.y *= 0.58;
    this._spitCd = 2 + Math.random() * 2;
    this._proj = null;
    this._fuseT = -1;
    this._exploded = false;
    this._pendingExplode = false;
    this._screamCd = 2.5 + Math.random() * 2;
    this._chargeCd = 3.5;
    this._charging = 0;
    this._chargeHit = false;

    this._phaseSpeed = 0;
  }

  // amount: final damage already including weapon headshot multiplier & falloff
  takeDamage(amount, part, dir, fx, audio) {
    if (!this.alive) return { killed: false, headshot: false };
    let dmg = amount;
    const headshot = part === 'head';
    if (part === 'legs') dmg = amount * 0.65;
    if (this.def.armor && part !== 'head') dmg *= (1 - this.def.armor);

    this.hp -= dmg;
    this.hitFlash = 0.12;
    // physics knockback: impulse along the shot direction, scaled by
    // damage (headshots launch harder) — decayed in update()
    if (dir) {
      const power = Math.min(7.5, dmg / 22 + (headshot ? 2.4 : 0));
      this.knockX = (this.knockX || 0) + dir.x * power;
      this.knockZ = (this.knockZ || 0) + dir.z * power;
      if (headshot && dmg > 40) this.knockY = Math.min(3.4, dmg * 0.02);
    }
    if (fx) fx.spawnBlood(
      this.pos.clone().add(V(0, part === 'head' ? 1.62 * this.def.scale : 1.2 * this.def.scale, 0)),
      dir, headshot ? 26 : 14
    );

    // stagger chance scales with damage
    const staggerChance = headshot ? 1 : Math.min(0.75, dmg / 90);
    if (this.alive && this.state !== 'dead' && Math.random() < staggerChance) {
      this.state = 'stagger';
      this.staggerT = headshot ? 0.45 : 0.3;
      this.stateT = 0;
      this.aggro = true;
    }
    this.aggro = true;

    if (this.hp <= 0) {
      this.kill(dir, audio);
      return { killed: true, headshot };
    }
    return { killed: false, headshot };
  }

  kill(dir, audio) {
    if (!this.alive) return;
    this.alive = false;
    this.state = 'dead';
    this.deathT = 0;
    this.corpseT = ZOMBIE.corpseTime;
    this.deathDir = dir ? Math.atan2(dir.x, dir.z) : Math.random() * Math.PI * 2;
    if (this.type === 'exploder' && !this._exploded) this._pendingExplode = true;
    if (audio) audio.zombieDie(this.pos.clone().add(V(0, 1.4, 0)));
    // disable hitboxes
    for (const h of this.hitboxes) h.userData.zombie = null;
  }

  canSee(playerPos) {
    const d = this.pos.distanceTo(playerPos);
    if (d > this.def.aggroRange) return false;
    return true;
  }

  update(dt, world, player, audio, fx, time) {
    const def = this.def;
    const pPos = player.pos;

    // exploder: detonates on death (once)
    if (this._pendingExplode && world && world.explodeAt) {
      this._pendingExplode = false;
      this._exploded = true;
      world.explodeAt(this.pos.x, 0.8, this.pos.z, true);
      if (fx && fx.spawnExplosion) fx.spawnExplosion(this.pos.clone().add(V(0, 0.8, 0)));
      if (audio && audio.explosion) audio.explosion();
    }
    this._updateProj(dt, player, fx);

    // ---------- dead: fall, linger, sink ----------
    if (this.state === 'dead') {
      if (this._proj) {
        if (this._proj.mesh.parent) this._proj.mesh.parent.remove(this._proj.mesh);
        this._proj.mesh.material.dispose();
        this._proj = null;
      }
      this.deathT += dt;
      const k = Math.min(1, this.deathT / 0.55);
      const ease = 1 - (1 - k) * (1 - k);
      // topple backwards, aligned to death direction
      this.group.rotation.set(0, this.deathDir, 0);
      this.group.rotateX(-Math.PI / 2 * ease);
      this.group.position.y = -0.15 * ease;
      this.corpseT -= dt;
      if (this.corpseT < 1.5) {
        const sink = (1.5 - this.corpseT) / 1.5;
        this.group.position.y = -0.15 - sink * 1.6;
        if (this.corpseT <= 0) return false; // despawn
      }
      return true;
    }

    this.stateT += dt;
    this.attackCd = Math.max(0, this.attackCd - dt);
    if (this.hitFlash > 0) {
      this.hitFlash -= dt;
      const on = this.hitFlash > 0;
      this.parts.torso.material.emissive.setHex(on ? 0x661010 : 0x000000);
    }

    // ---------- groans ----------
    this.groanT -= dt;
    if (this.groanT <= 0) {
      this.groanT = 4 + Math.random() * 9;
      if (audio && this.pos.distanceTo(pPos) < 55) {
        audio.groan(this.pos.clone().add(V(0, 1.5, 0)), (this.type === 'brute' || this.type === 'boss') ? 0.7 : 1);
      }
    }

    const toPlayer = V(pPos.x - this.pos.x, 0, pPos.z - this.pos.z);
    const distToPlayer = toPlayer.length();

    // ---------- awareness ----------
    if (!this.aggro && distToPlayer < def.aggroRange) {
      if (world.hasLOS(
        this.pos.clone().add(V(0, 1.5, 0)),
        pPos.clone().add(V(0, 1.4, 0))
      )) this.aggro = true;
    }

    // ---------- state machine ----------
    let moveSpeed = 0;
    let wantsMove = false;

    if (this.state === 'spawn') {
      if (this.stateT > 0.4) { this.state = 'idle'; this.stateT = 0; }
    } else if (this.state === 'stagger') {
      if (this.stateT > this.staggerT) { this.state = this.aggro ? 'chase' : 'idle'; this.stateT = 0; }
    } else if (this.state === 'windup') {
      // windup → strike
      if (this.stateT >= def.attackWindup) {
        this.state = 'attack';
        this.stateT = 0;
        if (audio) audio.zombieBite(this.pos.clone().add(V(0, 1.4, 0)));
        if (distToPlayer < def.attackRange + 0.45 && player.alive) {
          player.takeDamage(def.damage * this.dmgMul, this);
        }
      }
    } else if (this.state === 'attack') {
      if (this.stateT > 0.35) {
        this.state = 'chase';
        this.stateT = 0;
        this.attackCd = def.attackCooldown;
      }
    } else if (this.state === 'chase' || this.state === 'idle') {
      if (this.aggro) {
        this.state = 'chase';
        // attack decision
        if (distToPlayer <= def.attackRange && this.attackCd <= 0) {
          this.state = 'windup';
          this.stateT = 0;
        } else if (distToPlayer > 0.4) {
          wantsMove = true;
          moveSpeed = this.speed;
          this.targetYaw = Math.atan2(toPlayer.x, toPlayer.z);
          const tb = this._typeBehavior(dt, world, player, audio, fx, distToPlayer, toPlayer);
          if (tb) {
            if (tb.speedMult) moveSpeed *= tb.speedMult;
            if (tb.stop) wantsMove = false;
            if (tb.yaw !== undefined) this.targetYaw = tb.yaw;
          }
        }
      } else {
        // wander
        this.wanderT -= dt;
        if (this.wanderT <= 0) {
          this.wanderT = 2 + Math.random() * 4;
          this.wanderDir = Math.random() * Math.PI * 2;
        }
        wantsMove = Math.random() < 0.8;
        moveSpeed = this.speed * 0.35;
        this.targetYaw = this.wanderDir;
        if (wantsMove && Math.random() < 0.01) this.wanderT = 0;
      }
    }

    // separation from other zombies (handled by manager passing neighbors)
    if (this.sepX !== undefined) {
      this.pos.x += this.sepX * dt;
      this.pos.z += this.sepZ * dt;
      this.sepX = this.sepZ = undefined;
    }

    // ---------- yaw turning ----------
    let dy = this.targetYaw - this.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    const maxTurn = def.turnRate * dt;
    this.yaw += Math.max(-maxTurn, Math.min(maxTurn, dy));

    // ---------- movement ----------
    if (wantsMove && moveSpeed > 0) {
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      this.pos.x += fx * moveSpeed * dt;
      this.pos.z += fz * moveSpeed * dt;
      this._phaseSpeed = moveSpeed;
      this.phase += dt * moveSpeed * 2.6;
    } else {
      this._phaseSpeed = 0;
    }

    // ---------- knockback physics (impulse decay + air time) ----------
    if (this.knockX || this.knockZ) {
      this.pos.x += this.knockX * dt;
      this.pos.z += this.knockZ * dt;
      const decay = Math.exp(-6 * dt);
      this.knockX *= decay; this.knockZ *= decay;
      if (Math.abs(this.knockX) < 0.02) this.knockX = 0;
      if (Math.abs(this.knockZ) < 0.02) this.knockZ = 0;
    }
    if (this.knockY || this._airY > 0) {
      this._airY += this.knockY * dt;
      this.knockY -= 12 * dt;
      if (this._airY <= 0) { this._airY = 0; this.knockY = 0; }
    }
    world.resolveCircle(this.pos, 0.42 * def.scale, 1.6);

    this.group.position.set(this.pos.x, this._airY || 0, this.pos.z);
    this.group.rotation.x = this._airY ? -this._airY * 0.18 : 0;
    this.group.rotation.y = this.yaw;

    // ---------- animation ----------
    this._animate(dt, time, wantsMove && moveSpeed > 0, distToPlayer);
    return true;
  }


  // ---------- class behaviours (toxic spit, exploder fuse, screamer,
  // boss charge, crawler lunge) — returns speed/yaw/stop overrides ----
  _typeBehavior(dt, world, player, audio, fx, dist, toPlayer) {
    const def = this.def;
    const pPos = player.pos;
    if (this.type === 'crawler' && dist < 3.4) return { speedMult: 1.7 };

    if (def.exploder) {
      if (this._fuseT < 0 && dist < 2.6) this._fuseT = 0.65;
      if (this._fuseT >= 0) {
        this._fuseT -= dt;
        if (this.parts.matBelly) {
          this.parts.matBelly.emissiveIntensity = Math.sin(performance.now() * 0.03) > 0 ? 2.8 : 0.25;
        }
        if (this._fuseT <= 0) {
          this._exploded = true;
          if (this.parts.matBelly) this.parts.matBelly.emissiveIntensity = 0.4;
          if (world && world.explodeAt) {
            world.explodeAt(this.pos.x, 0.8, this.pos.z, true);
            if (fx && fx.spawnExplosion) fx.spawnExplosion(this.pos.clone().add(V(0, 0.8, 0)));
            if (audio && audio.explosion) audio.explosion();
          }
          this.hp = 0;
          this.kill(null, audio);
        }
        return { stop: true };
      }
      return null;
    }

    if (def.ranged) {
      this._spitCd -= dt;
      if (!this._proj && this._spitCd <= 0 && dist > 5 && dist < 24 && player.alive &&
          world.hasLOS(this.pos.clone().add(V(0, 1.5, 0)), pPos.clone().add(V(0, 1.3, 0)))) {
        this._spitCd = 3.1 + Math.random() * 0.9;
        this._fireSpit(player, audio);
      }
      return dist < 4.5 ? { stop: true } : (dist > 10 ? { speedMult: 1.25 } : null);
    }

    if (def.screamer) {
      this._screamCd -= dt;
      if (this._screamCd <= 0 && dist > 6.5 && dist < 15 && player.alive) {
        this._screamCd = 6.5;
        if (audio && audio.scream) audio.scream(this.pos);
        player.trauma = Math.min(1, (player.trauma || 0) + 0.5);
        player.stamina = 0;
        player._screamT = 1.4;
        if (fx) fx.spawnDust(this.pos.clone().add(V(0, 1.6, 0)), 10, [0.9, 0.85, 0.5]);
      }
      return dist < 5 ? { stop: true } : null;
    }

    if (def.boss) {
      this._chargeCd -= dt;
      if (this._charging > 0) {
        this._charging -= dt;
        if (dist < 2.6 && !this._chargeHit && player.alive) {
          this._chargeHit = true;
          player.takeDamage(def.damage * this.dmgMul, this);
          const d = toPlayer.clone().normalize();
          player.vel.x += d.x * 7;
          player.vel.z += d.z * 7;
          player.vel.y = Math.max(player.vel.y, 3.5);
        }
        return { speedMult: 2.7, yaw: this._chargeYaw };
      }
      if (this._chargeCd <= 0 && dist >= 6 && dist <= 17 && player.alive) {
        this._charging = 0.85;
        this._chargeHit = false;
        this._chargeCd = 6.5;
        this._chargeYaw = Math.atan2(toPlayer.x, toPlayer.z);
        if (audio && audio.groan) audio.groan(this.pos, 0.55);
        return { speedMult: 2.7, yaw: this._chargeYaw };
      }
    }
    return null;
  }

  _fireSpit(player, audio) {
    const from = this.pos.clone().add(V(0, 1.45 * this.def.scale, 0));
    const to = player.pos.clone().add(V(0, 1.15, 0));
    const vel = to.sub(from);
    const dist = vel.length();
    const dy = vel.y;
    const flight = dist / 15;
    vel.normalize().multiplyScalar(15);
    vel.y = (dy + 0.5 * 9.5 * flight * flight) / flight;   // true ballistic arc
    const mesh = new THREE.Mesh(G.sphere, new THREE.MeshStandardMaterial({
      color: 0x7dff4a, emissive: 0x4dff1a, emissiveIntensity: 2.2, roughness: 0.3,
    }));
    mesh.scale.setScalar(0.22);
    mesh.position.copy(from);
    if (this.group.parent) this.group.parent.add(mesh);
    this._proj = { mesh, vel, t: 0 };
    if (audio && audio.groan) audio.groan(this.pos, 1.7);
  }

  _updateProj(dt, player, fx) {
    const pr = this._proj;
    if (!pr) return;
    pr.t += dt;
    pr.vel.y -= 9.5 * dt;
    pr.mesh.position.addScaledVector(pr.vel, dt);
    const p = pr.mesh.position;
    const pd = Math.hypot(player.pos.x - p.x, player.pos.z - p.z);
    let boom = p.y <= 0.12 || pr.t > 3;
    if (!boom && pd < 1.0 && p.y < 1.9) boom = true;
    if (boom) {
      if (fx) fx.spawnDust(p.clone(), 12, [0.4, 0.75, 0.3]);
      if (pd < 1.7 && p.y < 2.4 && player.alive) {
        player.takeDamage(16 * this.dmgMul, { type: 'acid' });
      }
      if (p.parent) p.parent.remove(p);
      pr.mesh.material.dispose();
      this._proj = null;
    }
  }

  _animate(dt, time, moving, distToPlayer) {
    const { armL, armR, legL, legR, headPivot, torso } = this.parts;
    const speed = this._phaseSpeed;
    const ph = this.phase;

    // legs
    if (moving) {
      const swing = Math.sin(ph) * (this.type === 'crawler' ? 0.4 : 0.65);
      legL.pivot.rotation.x = swing;
      legR.pivot.rotation.x = -swing;
      legL.shinPivot.rotation.x = Math.max(0, -Math.sin(ph)) * 0.9;
      legR.shinPivot.rotation.x = Math.max(0, Math.sin(ph)) * 0.9;
    } else {
      legL.pivot.rotation.x *= 0.9;
      legR.pivot.rotation.x *= 0.9;
      legL.shinPivot.rotation.x *= 0.9;
      legR.shinPivot.rotation.x *= 0.9;
    }

    // torso bob + lean
    const bob = moving ? Math.abs(Math.sin(ph)) * 0.05 : Math.sin(time * 1.6 + this.id) * 0.015;
    torso.position.y = 1.18 + bob;
    const lean = this.type === 'runner' ? 0.42 : 0.15;
    torso.rotation.x = lean + (moving ? Math.sin(ph) * 0.05 : 0);
    torso.rotation.z = moving ? Math.cos(ph * 0.5) * 0.06 : Math.sin(time * 1.1 + this.id) * 0.03;

    // head look toward player when close
    headPivot.rotation.y = 0;
    headPivot.rotation.x = lean * 0.5 + Math.sin(time * 2 + this.id) * 0.04;

    // arms
    const st = this.state;
    if (st === 'windup') {
      // arms draw back
      const k = Math.min(1, this.stateT / this.def.attackWindup);
      armL.pivot.rotation.x = -0.6 - k * 1.5;
      armR.pivot.rotation.x = -0.5 - k * 1.4;
      armL.pivot.rotation.z = 0.35;
      armR.pivot.rotation.z = -0.35;
      armL.lowerPivot.rotation.x = -0.5;
      armR.lowerPivot.rotation.x = -0.4;
    } else if (st === 'attack') {
      // violent swipe forward
      const k = Math.min(1, this.stateT / 0.14);
      armL.pivot.rotation.x = -2.1 + k * 3.4;
      armR.pivot.rotation.x = -1.9 + k * 3.2;
      armL.pivot.rotation.z = 0.2;
      armR.pivot.rotation.z = -0.2;
      armL.lowerPivot.rotation.x = -0.2;
      armR.lowerPivot.rotation.x = -0.2;
    } else if (st === 'stagger') {
      const k = this.stateT / Math.max(0.01, this.staggerT);
      armL.pivot.rotation.x = 0.9 - k * 0.4;
      armR.pivot.rotation.x = 0.7 - k * 0.3;
      armL.pivot.rotation.z = 0.7;
      armR.pivot.rotation.z = -0.7;
      armL.lowerPivot.rotation.x = -1.2;
      armR.lowerPivot.rotation.x = -1.1;
      torso.rotation.x = -0.25;
      headPivot.rotation.x = -0.3;
    } else if (this.aggro && distToPlayer < 22) {
      // reaching grab pose toward player
      const t = time * 3 + this.id;
      armL.pivot.rotation.x = -1.5 + Math.sin(t) * 0.18;
      armR.pivot.rotation.x = -1.45 + Math.cos(t * 1.1) * 0.18;
      armL.pivot.rotation.z = 0.28;
      armR.pivot.rotation.z = -0.28;
      armL.lowerPivot.rotation.x = -0.35 + Math.sin(t * 1.3) * 0.2;
      armR.lowerPivot.rotation.x = -0.3 + Math.cos(t * 0.9) * 0.2;
    } else if (moving) {
      // shamble: loose counter-swing
      const swing = Math.sin(ph) * 0.5;
      armL.pivot.rotation.x = swing * 0.7 - 0.15;
      armR.pivot.rotation.x = -swing * 0.7 - 0.15;
      armL.pivot.rotation.z = 0.18 + Math.sin(ph * 0.5) * 0.08;
      armR.pivot.rotation.z = -0.18 - Math.cos(ph * 0.5) * 0.08;
      armL.lowerPivot.rotation.x = -0.4;
      armR.lowerPivot.rotation.x = -0.35;
    } else {
      // idle sway
      const t = time * 1.4 + this.id;
      armL.pivot.rotation.x = -0.25 + Math.sin(t) * 0.08;
      armR.pivot.rotation.x = -0.22 + Math.cos(t * 1.1) * 0.08;
      armL.pivot.rotation.z = 0.2;
      armR.pivot.rotation.z = -0.2;
      armL.lowerPivot.rotation.x = -0.5;
      armR.lowerPivot.rotation.x = -0.45;
    }
  }
}

// ============================================================
// Manager
// ============================================================
export class ZombieManager {
  constructor(scene, world, audio, fx) {
    this.scene = scene;
    this.world = world;
    this.audio = audio;
    this.fx = fx;
    this.zombies = [];
    this.hitboxes = [];
  }

  spawn(type, pos, wave) {
    if (this.zombies.length >= ZOMBIE.maxActive) return null;
    const z = new Zombie(type, pos);
    const hpScale = WAVES.hpScale(wave);
    const dmgScale = WAVES.dmgScale(wave);
    z.hp = z.maxHp = Math.round(z.maxHp * hpScale);
    z.speed *= 1 + Math.min(0.35, wave * 0.015);
    z.dmgMul = dmgScale;
    this.scene.add(z.group);
    this.zombies.push(z);
    for (const h of z.hitboxes) { h.userData.zombie = z; this.hitboxes.push(h); }
    if (this.audio) this.audio.groan(pos.clone().add(V(0, 1.5, 0)), (type === 'brute' || type === 'boss') ? 0.7 : 1);
    return z;
  }

  // gunshot noise aggro
  noiseEvent(pos, radius) {
    for (const z of this.zombies) {
      if (!z.alive) continue;
      if (z.pos.distanceTo(pos) < radius) z.aggro = true;
    }
  }

  update(dt, player, time) {
    const zs = this.zombies;
    // separation pass
    for (let i = 0; i < zs.length; i++) {
      const a = zs[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < zs.length; j++) {
        const b = zs[j];
        if (!b.alive) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const minD = ZOMBIE.separation * (a.def.scale + b.def.scale) * 0.6;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const push = (minD - d) * 0.5;
          const nx = dx / d, nz = dz / d;
          a.sepX = (a.sepX || 0) - nx * push;
          a.sepZ = (a.sepZ || 0) - nz * push;
          b.sepX = (b.sepX || 0) + nx * push;
          b.sepZ = (b.sepZ || 0) + nz * push;
        }
      }
    }

    for (let i = zs.length - 1; i >= 0; i--) {
      const z = zs[i];
      const keep = z.update(dt, this.world, player, this.audio, this.fx, time);
      if (!keep) {
        this.scene.remove(z.group);
        // purge its hitboxes
        for (let k = this.hitboxes.length - 1; k >= 0; k--) {
          if (this.hitboxes[k].userData.zombie === z) this.hitboxes.splice(k, 1);
        }
        zs.splice(i, 1);
      }
    }
  }

  aliveCount() {
    let n = 0;
    for (const z of this.zombies) if (z.alive) n++;
    return n;
  }

  clear() {
    for (const z of this.zombies) this.scene.remove(z.group);
    this.zombies.length = 0;
    this.hitboxes.length = 0;
  }

  // nearest zombie in front of a ray (for melee)
  raycastMelee(origin, dir, range) {
    let best = null, bestT = range;
    for (const z of this.zombies) {
      if (!z.alive) continue;
      const to = V(z.pos.x - origin.x, 0, z.pos.z - origin.z);
      const proj = to.dot(V(dir.x, 0, dir.z));
      if (proj < 0 || proj > bestT) continue;
      const perp = Math.sqrt(Math.max(0, to.lengthSq() - proj * proj));
      if (perp < 0.7 * z.def.scale) { best = z; bestT = proj; }
    }
    return best;
  }
}
