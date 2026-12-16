// Chunks of wall thrown out by a blow: they tumble, bounce off whatever is solid, lie about, then crumble away.
import * as THREE from 'three';
import { patch } from '../cine/shared.js';
import { isWater, WATER_Y } from '../cityLayout.js';
import { solidsIn } from './solids.js';

const MAX = 220;
const GRAVITY = 28;
const LIFE = 9;
const BRICKS = ['#8a4a36', '#9c8f80', '#6e5a50', '#b3a391'];
const rand = (a, b) => a + Math.random() * (b - a);

export class Debris {
  constructor(scene) {
    this.list = [];
    const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }));
    this.mesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.6, 0), mat, MAX);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX; i++) this.mesh.setColorAt(i, new THREE.Color('#ffffff'));
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  clear() {
    this.list = [];
    this.mesh.count = 0;
  }

  /** Burst `count` chunks from a broken cell at `at`, flying mostly along dir. */
  burst(at, dir, speed, count, color) {
    for (let i = 0; i < count; i++) {
      if (this.list.length >= MAX) this.list.shift();
      const size = rand(0.12, 0.2) + Math.random() ** 3 * 0.75;
      this.list.push({
        p: new THREE.Vector3(at.x + rand(-1.2, 1.2), at.y + rand(-1.4, 1.4), at.z + rand(-1.2, 1.2)),
        v: new THREE.Vector3(dir.x * speed * rand(0.2, 1) + rand(-5, 5), dir.y * speed * 0.5 + rand(1, 8), dir.z * speed * rand(0.2, 1) + rand(-5, 5)),
        q: new THREE.Quaternion().random(),
        spin: new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)),
        s: new THREE.Vector3(size * rand(0.8, 1.6), size * rand(0.6, 1), size),
        color: new THREE.Color(Math.random() < 0.4 ? color : BRICKS[Math.floor(Math.random() * BRICKS.length)]),
        t: 0, still: false, size,
      });
    }
  }

  move(c, dt, layout) {
    const prevY = c.p.y;
    c.v.y -= GRAVITY * dt;
    c.p.addScaledVector(c.v, dt);
    const r = c.size * 0.4;
    const hit = solidsIn(layout, { x0: c.p.x - r, x1: c.p.x + r, y0: c.p.y - r, y1: c.p.y + r, z0: c.p.z - r, z1: c.p.z + r })[0];
    const floor = hit && prevY - r >= hit.y1 - 0.5 ? hit.y1 : 0;
    if (hit && !floor) {
      c.p.addScaledVector(c.v, -dt); // back out of the wall it ran into
      c.v.x *= -0.3;
      c.v.z *= -0.3;
    } else if (c.p.y < floor + r && (floor || !isWater(layout, c.p.x, c.p.z))) {
      c.p.y = floor + r;
      c.v.set(c.v.x * 0.6, -c.v.y * 0.3, c.v.z * 0.6);
      c.spin.multiplyScalar(0.55);
      if (c.v.lengthSq() < 1.5) c.still = true;
    }
    const a = c.spin.length() * dt;
    if (a > 1e-4) c.q.premultiply(new THREE.Quaternion().setFromAxisAngle(c.spin.clone().normalize(), a));
  }

  update(dt, layout) {
    this.list = this.list.filter((c) => c.t < LIFE && c.p.y > WATER_Y - 1);
    const m = new THREE.Matrix4();
    const s = new THREE.Vector3();
    this.list.forEach((c, i) => {
      c.t += dt;
      if (!c.still) this.move(c, dt, layout);
      this.mesh.setMatrixAt(i, m.compose(c.p, c.q, s.copy(c.s).multiplyScalar(Math.min(1, (LIFE - c.t) / 1.5))));
      this.mesh.setColorAt(i, c.color);
    });
    this.mesh.count = this.list.length;
    this.mesh.visible = this.list.length > 0;
    if (!this.list.length) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }
}
