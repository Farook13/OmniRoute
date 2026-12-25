// ============================================================
// NIGHTFALL — pickups: supply-chest drops (health & ammo)
// Reference: orange supply crate with dark steel bands, hazard
// plate and loot glowing out of the open lid.
// ============================================================
import * as THREE from 'three';
import { glowSprite, hazardTexture } from '../world/textures.js';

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
    this._hazard = hazardTexture();
  }

  // ---------- procedural loot chest ----------
  _chest(def, type) {
    const g = new THREE.Group();

    const wood = new THREE.MeshStandardMaterial({
      color: 0x9a5522, roughness: 0.85, metalness: 0.05,
      emissive: 0x40200a, emissiveIntensity: 0.9,
    });
    const steel = new THREE.MeshStandardMaterial({
      color: 0x3c4148, roughness: 0.5, metalness: 0.8,
      emissive: 0x14161a, emissiveIntensity: 0.6,
    });

    // body
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.3, 0.38), wood);
    body.position.y = 0.15;
    g.add(body);

    // loot glow inside (additive plane under the open lid)
    const inner = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.32),
      new THREE.MeshBasicMaterial({
        color: def.color, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })
    );
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.305;
    inner.renderOrder = 3;
    g.add(inner);

    // hinged lid, cracked open so the glow spills out
    const lid = new THREE.Group();
    const lidBox = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 0.38), wood);
    lidBox.position.y = 0.06;
    lid.add(lidBox);
    for (const bx of [-0.18, 0.18]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.15, 0.4), steel);
      band.position.set(bx, 0.06, 0);
      lid.add(band);
    }
    lid.position.set(0, 0.3, -0.19);   // hinge along the back edge
    lid.rotation.x = -1.05;            // open ~60°
    g.add(lid);

    // steel corner bands
    for (const [bx, bz] of [[-0.24, -0.17], [0.24, -0.17], [-0.24, 0.17], [0.24, 0.17]]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.32, 0.09), steel);
      c.position.set(bx, 0.15, bz);
      g.add(c);
    }

    // front latch + hazard plate
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.13, 0.04), steel);
    latch.position.set(0, 0.27, 0.2);
    g.add(latch);
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.3, 0.15),
      new THREE.MeshBasicMaterial({ map: this._hazard, transparent: false })
    );
    plate.position.set(0, 0.12, 0.192);
    g.add(plate);

    // health chests keep the white cross
    if (type === 'health') {
      const crossMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.2,
      });
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.02), crossMat);
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.02), crossMat);
      c1.position.set(0, 0.22, 0.201);
      c2.position.set(0, 0.22, 0.201);
      g.add(c1, c2);
    }

    // aura sprite
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowSprite(def.glow, def.glow.replace(/[\d.]+\)$/, '0)')),
      color: def.color, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.scale.set(1.5, 1.5, 1);
    glow.position.y = 0.55;
    g.add(glow);

    return g;
  }

  drop(pos, forceType = null) {
    // drop rates
    const type = forceType || (Math.random() < 0.16 ? 'health' : Math.random() < 0.75 ? 'ammo' : null);
    if (!type) return null;
    if (!forceType && type === 'health' && Math.random() < 0.45) return null;
    const def = TYPES[type];

    const g = this._chest(def, type);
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
