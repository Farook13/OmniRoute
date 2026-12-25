// ============================================================
// NIGHTFALL — weather: camera-following rain streaks
// ============================================================
import * as THREE from 'three';

export class Rain {
  constructor(scene, lowEnd = false) {
    this.scene = scene;
    this.count = lowEnd ? 380 : 1100;
    this.box = { w: 46, h: 26, d: 46 };   // volume that follows the camera
    this.speed = 24;                       // m/s downward
    this.wind = new THREE.Vector3(2.4, 0, 1.1);

    // each streak = 2 vertices (top, bottom); bottom trails the top
    const positions = new Float32Array(this.count * 6);
    this.drops = [];
    for (let i = 0; i < this.count; i++) {
      const d = {
        x: (Math.random() - 0.5) * this.box.w,
        y: Math.random() * this.box.h,
        z: (Math.random() - 0.5) * this.box.d,
        v: this.speed * (0.8 + Math.random() * 0.5),
        len: 0.45 + Math.random() * 0.55,
      };
      this.drops.push(d);
      this._write(positions, i, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.baseOpacity = lowEnd ? 0.16 : 0.22;
    this.mat = new THREE.LineBasicMaterial({
      color: 0x9db4d4,
      transparent: true,
      opacity: this.baseOpacity,
      fog: true,
      depthWrite: false,
    });
    this.mesh = new THREE.LineSegments(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);

    this._center = new THREE.Vector3();
    this._active = true;
  }

  _write(arr, i, d) {
    const o = i * 6;
    arr[o] = d.x;               arr[o + 1] = d.y;             arr[o + 2] = d.z;
    arr[o + 3] = d.x - this.wind.x * 0.02;
    arr[o + 4] = d.y + d.len;   // streak trails upward (rain falls down)
    arr[o + 5] = d.z - this.wind.z * 0.02;
  }

  setActive(on) {
    this._active = on;
    this.mesh.visible = on;
  }

  update(dt, camera, wind) {
    if (!this._active || dt <= 0) return;
    if (wind) this.wind.copy(wind);   // live gusts lean the streaks
    // keep the rain volume centred on the camera (snapped to reduce popping)
    const c = this._center;
    c.set(
      Math.round(camera.position.x / 4) * 4,
      0,
      Math.round(camera.position.z / 4) * 4
    );
    this.mesh.position.copy(c);

    const pos = this.mesh.geometry.attributes.position.array;
    const h = this.box.h;
    for (let i = 0; i < this.count; i++) {
      const d = this.drops[i];
      d.y -= d.v * dt;
      d.x += this.wind.x * dt;
      d.z += this.wind.z * dt;
      if (d.y < 0) {
        d.y += h;
        d.x = (Math.random() - 0.5) * this.box.w;
        d.z = (Math.random() - 0.5) * this.box.d;
      }
      if (d.x > this.box.w / 2) d.x -= this.box.w;
      if (d.x < -this.box.w / 2) d.x += this.box.w;
      if (d.z > this.box.d / 2) d.z -= this.box.d;
      if (d.z < -this.box.d / 2) d.z += this.box.d;
      this._write(pos, i, d);
    }
    // positions are local to mesh (which sits at camera-snapped centre)
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}
