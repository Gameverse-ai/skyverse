// A tumbling box: gravity, contacts along its edges against streets, roofs and walls, friction, and water.
import * as THREE from 'three';
import { TOWER, WATER_Y, isWater } from '../cityLayout.js';
import { SHUT, regionAround, solidsIn, towerRadius } from '../world/solids.js';

const GRAVITY = 30;
const BOUNCE = 0.28;
const FRICTION = 0.62;
const STEP = 1 / 120;
const CORNERS = []; // corners first, then points along the long edges, so a house corner cannot slip in between
for (const z of [-1, 1, -0.5, 0, 0.5]) for (const x of [-1, 1]) for (const y of [-1, 1]) CORNERS.push(new THREE.Vector3(x, y, z));
const SIDES = [[SHUT.px, 1, 0], [SHUT.nx, -1, 0], [SHUT.pz, 0, 1], [SHUT.nz, 0, -1]];

const r = new THREE.Vector3();
const p = new THREE.Vector3();
const n = new THREE.Vector3();
const vel = new THREE.Vector3();
const tan = new THREE.Vector3();
const tmp = new THREE.Vector3();
const inv = new THREE.Quaternion();
const dq = new THREE.Quaternion();

export class RigidBox {
  constructor(half, mass) {
    this.half = half;
    this.mass = mass;
    this.pos = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.vel = new THREE.Vector3();
    this.spin = new THREE.Vector3(); // radians per second, world axes
    const { x, y, z } = half;
    const k = mass / 3;
    this.invI = new THREE.Vector3(1 / (k * (y * y + z * z)), 1 / (k * (x * x + z * z)), 1 / (k * (x * x + y * y)));
    this.quiet = 0;
    this.nudges = 0;
    this.wet = 0; // seconds in the water
    this.hit = 0; // hardest impact this frame, m/s
    this.hitAt = new THREE.Vector3();
    this.hitWall = null; // the building behind the hardest impact
    this.splash = 0;
  }

  get asleep() {
    return this.quiet > 0.7;
  }

  get up() {
    return tmp.set(0, 1, 0).applyQuaternion(this.quat).y;
  }

  wake() {
    this.quiet = 0;
  }

  /** Standing on its nose or tail is no way to come to rest: tip it over, away from what it leans on. */
  topple() {
    const along = new THREE.Vector3(0, 0, 1).applyQuaternion(this.quat);
    if (Math.abs(along.y) < 0.6) return;
    const lean = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat).setY(0);
    lean.multiplyScalar(this.nudges % 2 ? 1 : -1).normalize();
    this.vel.addScaledVector(lean, 1.6);
    this.spin.add(new THREE.Vector3(lean.z, 0, -lean.x).multiplyScalar(2.2));
    this.nudges++;
    this.quiet = 0;
  }

  /** World-space inverse inertia times v, in place. */
  turnBy(v) {
    inv.copy(this.quat).invert();
    return v.applyQuaternion(inv).multiply(this.invI).applyQuaternion(this.quat);
  }

  push(impulse, at) {
    this.wake();
    this.vel.addScaledVector(impulse, 1 / this.mass);
    this.spin.add(this.turnBy(new THREE.Vector3().subVectors(at, this.pos).cross(impulse)));
  }

  /** Resolve one touching corner. depth: how far it is inside along normal n. */
  contact(depth, gently, b = null) {
    vel.copy(this.spin).cross(r).add(this.vel);
    const vn = vel.dot(n);
    this.pos.addScaledVector(n, depth * 0.35);
    if (vn >= 0) return;
    if (-vn > this.hit) {
      this.hit = -vn;
      this.hitAt.copy(p);
      this.hitWall = b;
    }
    const denom = (dir) => 1 / this.mass + tmp.copy(this.turnBy(new THREE.Vector3().copy(r).cross(dir))).cross(r).dot(dir);
    const j = (-(1 + (-vn > 2.5 ? BOUNCE : 0)) * vn) / denom(n) / gently;
    this.apply(n, j);
    vel.copy(this.spin).cross(r).add(this.vel);
    tan.copy(vel).addScaledVector(n, -vel.dot(n));
    const slide = tan.length();
    if (slide < 1e-4) return;
    tan.multiplyScalar(1 / slide);
    this.apply(tan, -Math.min(FRICTION * j, slide / denom(tan) / gently));
  }

  apply(dir, j) {
    this.vel.addScaledVector(dir, j / this.mass);
    this.spin.add(this.turnBy(new THREE.Vector3().copy(r).cross(dir).multiplyScalar(j)));
  }

  corner(layout, c, blocks, gently) {
    r.copy(c).multiply(this.half).applyQuaternion(this.quat);
    p.copy(this.pos).add(r);
    if (p.y < 0 && !isWater(layout, p.x, p.z)) {
      n.set(0, 1, 0);
      this.contact(-p.y, gently);
    }
    for (const b of blocks) if (p.x > b.x0 && p.x < b.x1 && p.y > b.y0 && p.y < b.y1 && p.z > b.z0 && p.z < b.z1) this.block(b, gently);
    const d = Math.hypot(p.x, p.z);
    if (p.y < TOWER.height && d < towerRadius(p.y) && d > 0.01) {
      if (this.pos.y > TOWER.height - 0.4) n.set(0, 1, 0);
      else n.set(p.x / d, 0, p.z / d);
      this.contact(n.y ? TOWER.height - p.y : towerRadius(p.y) - d, gently);
    }
  }

  /** A point inside a solid: out through the top, the underside, or the nearest side that is open. */
  block(b, gently) {
    const up = b.y1 - p.y;
    if (up < 1.6 && this.pos.y > b.y1 - 0.4 && !(b.shut & SHUT.py)) {
      n.set(0, 1, 0);
      this.contact(Math.min(1.2, up), gently, b.b);
      return;
    }
    const down = p.y - b.y0;
    if (down < 1.6 && this.pos.y < b.y0 + 0.4 && !(b.shut & SHUT.ny)) {
      n.set(0, -1, 0);
      this.contact(Math.min(1.2, down), gently, b.b);
      return;
    }
    let best = Infinity;
    for (const [bit, x, z] of SIDES) {
      if (b.shut & bit) continue;
      const depth = x ? (x > 0 ? b.x1 - p.x : p.x - b.x0) : z > 0 ? b.z1 - p.z : p.z - b.z0;
      if (depth >= best) continue;
      best = depth;
      n.set(x, 0, z);
    }
    if (best < Infinity) this.contact(Math.min(1.2, best), gently, b.b);
  }

  float(dt) {
    // air in the cabin keeps it up for a few seconds, then it goes down
    const deep = THREE.MathUtils.clamp((WATER_Y - (this.pos.y - this.half.y)) / (this.half.y * 2), 0, 1);
    if (deep <= 0) return;
    if (!this.wet) this.splash = Math.max(2, -this.vel.y);
    if (this.vel.y < -3 && this.wet < 2) this.vel.y *= Math.exp(-dt * 7); // the slap of the surface takes most of the fall
    this.wet += dt;
    const lift = GRAVITY * THREE.MathUtils.lerp(1.75, 0.82, Math.min(1, this.wet / 7));
    this.vel.y += lift * deep * dt;
    this.vel.multiplyScalar(Math.exp(-dt * 2.2 * deep));
    this.spin.multiplyScalar(Math.exp(-dt * 2.6 * deep));
    // roll back upright
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat);
    this.spin.addScaledVector(up.cross(new THREE.Vector3(0, 1, 0)), dt * 3 * deep);
  }

  update(dt, layout) {
    this.hit = 0;
    this.hitWall = null;
    this.splash = 0;
    if (this.asleep) return;
    const blocks = solidsIn(layout, regionAround(this.pos, 3.2 + this.vel.length() * dt));
    const steps = Math.max(1, Math.ceil(dt / STEP));
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
      this.vel.y -= GRAVITY * h;
      this.vel.multiplyScalar(Math.exp(-h * 0.08));
      this.spin.multiplyScalar(Math.exp(-h * 0.35));
      if (isWater(layout, this.pos.x, this.pos.z)) this.float(h);
      if (this.vel.lengthSq() > 110 * 110) this.vel.setLength(110);
      if (this.spin.lengthSq() > 14 * 14) this.spin.setLength(14);
      this.pos.addScaledVector(this.vel, h);
      dq.set(this.spin.x * h * 0.5, this.spin.y * h * 0.5, this.spin.z * h * 0.5, 0).multiply(this.quat);
      this.quat.set(this.quat.x + dq.x, this.quat.y + dq.y, this.quat.z + dq.z, this.quat.w + dq.w).normalize();
      for (const c of CORNERS) this.corner(layout, c, blocks, 2);
    }
    const calm = this.vel.lengthSq() < 0.5 && this.spin.lengthSq() < 0.25 && !this.wet;
    this.quiet = calm ? this.quiet + dt : 0;
    if (calm && this.quiet > 0.2 && this.nudges < 8) this.topple();
    if (this.asleep) {
      this.vel.set(0, 0, 0);
      this.spin.set(0, 0, 0);
    }
  }
}
