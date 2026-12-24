// ============================================================
// NIGHTFALL — pickups: health & ammo drops
// ============================================================
import * as THREE from 'three';
import { glowSprite } from '../world/textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

const TYPES = {
  health: { color: 0x38d06a, label: '+30 HEALTH', glow: 'rgba(90,255,150,1)' },
  ammo: { color: 0xf0b23c, label: 'AMMO RESUPPLY', glow: 'rgba(255,200,90,1)' },
};

export class Pickups {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.items = [];
    this.onCollect = null;

    // shared geometries
    this.geoBox = new THREE.BoxGeometry(0.36, 0.3, 0.36);
    this.geoCross1 = new THREE.BoxGeometry(0.26, 0.08, 0.08);
    this.geoCross2 = new THREE.BoxGeometry(0.08, 0.26, 0.08);
  }

  drop(pos, forceType = null) {
    // drop rates
    const type = forceType || (Math.random() < 0.16 ? 'health' : Math.random() < 0.75 ? 'ammo' : null);
    if (!type) return null;
    if (!forceType && type === 'health' && Math.random() < 0.45) return null;
    const def = TYPES[type];

    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: def.color, emissive: def.color, emissiveIntensity: 1.6,
      roughness: 0.4, metalness: 0.2,
    });
    const crate = new THREE.Mesh(this.geoBox, mat);
    g.add(crate);
    if (type === 'health') {
      const c1 = new THREE.Mesh(this.geoCross1, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.2 }));
      const c2 = new THREE.Mesh(this.geoCross2, c1.material);
      c1.position.y = 0.19; c2.position.y = 0.19;
      g.add(c1, c2);
    }

    // glow sprite
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowSprite(def.glow, def.glow.replace(/[\d.]+\)$/, '0)')),
      color: def.color, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.scale.set(1.4, 1.4, 1);
    glow.position.y = 0.4;
    g.add(glow);

    g.position.set(pos.x, 0.45, pos.z);
    this.scene.add(g);
    this.items.push({
      group: g, type, label: def.label,
      baseY: 0.45, t: Math.random() * Math.PI * 2, life: 45,
    });
    return g;
  }

  update(dt, player, time) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      it.life -= dt;
      it.group.position.y = it.baseY + Math.sin(it.t * 2.4) * 0.09;
      it.group.rotation.y += dt * 1.4;

      // fade & despawn
      if (it.life < 4) {
        const k = Math.max(0, it.life / 4);
        it.group.scale.setScalar(0.6 + 0.4 * k);
      }
      if (it.life <= 0) {
        this.scene.remove(it.group);
        this.items.splice(i, 1);
        continue;
      }

      // collect
      const dx = player.pos.x - it.group.position.x;
      const dz = player.pos.z - it.group.position.z;
      if (dx * dx + dz * dz < 2.0 && player.alive) {
        if (this.onCollect) {
          const ok = this.onCollect(it.type, it.label);
          if (ok === false) continue; // full health → leave it
        }
        this.scene.remove(it.group);
        this.items.splice(i, 1);
      }
    }
  }

  clear() {
    for (const it of this.items) this.scene.remove(it.group);
    this.items.length = 0;
  }
}
