// Cars: they queue, brake, obey the lights and stop for the hero. Hit one, lift one or drop one and it
// turns into a rigid body; set it down on a street the right way up and it drives off again.
import * as THREE from 'three';
import { WATER_Y, isWater } from '../cityLayout.js';
import { CAR_TYPES } from './carModel.js';
import { RigidBox } from './rigidBox.js';
import { signal } from './signals.js';

export const CAR_COUNT = 700;
const COLORS = ['#e6ddd0', '#b83a3c', '#31508e', '#23242e', '#7d8c9c', '#4f97b8', '#d4682e', '#f3f0ea', '#2f6b5c', '#8c3f6a', '#c9a24a'];
const TAXI = '#f0a818';
const VANS = ['#e9e4da', '#c9cfd4', '#5b7fa6', '#a8533c'];
const LANE = 0.22; // lane centre, as a share of the street width
const FOLLOW = 2.2; // metres left to the car in front
const FORGET = 130; // a wreck this far from the camera goes back into traffic
const SMASH_SPEED = 24; // hero speed that sends a car flying instead of stopping the hero
const BUSY = { reach: 330, cars: 420 }; // this many cars within this many metres of the camera
const WALL_BREAK = 27; // a car hitting a wall this fast goes through it
const UP = new THREE.Vector3(0, 1, 0);
const V = () => new THREE.Vector3();

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Cars {
  /** hooks: crash(at, speed), splash(at, speed), honk(at), smash({b, at, dir, speed}) */
  constructor(hooks) {
    this.hooks = hooks;
    this.list = [];
    this.lanes = [];
    this.layout = null;
  }

  setCity(layout, rng) {
    this.layout = layout;
    this.half = layout.half;
    const street = layout.def.street;
    this.lanes = [];
    for (let k = 0; k <= layout.def.grid; k++) {
      for (const axis of ['x', 'z']) {
        for (const dir of [1, -1]) {
          // keep right: facing +x the right hand is +z, facing +z it is -x
          const side = (axis === 'x' ? 1 : -1) * dir * street * LANE;
          this.lanes.push({ axis, dir, k, at: -layout.half + k * layout.pitch + side, cars: [] });
        }
      }
    }
    this.list = Array.from({ length: CAR_COUNT }, (_, id) => this.create(id, rng));
    this.list.forEach((c) => this.settle(c));
  }

  create(id, rng) {
    const pick = rng.range(0, 1);
    const type = CAR_TYPES[pick < 0.36 ? 0 : pick < 0.6 ? 1 : pick < 0.86 ? 2 : 3];
    const color = new THREE.Color(type.id === 'taxi' ? TAXI : rng.pick(type.id === 'van' ? VANS : COLORS));
    const car = {
      id, type, color: color.toArray(), state: 'drive', v: 0, cruise: rng.range(9, 14), brake: 0, glow: 0, honked: 0, free: 0,
      pos: V(), quat: new THREE.Quaternion(), yaw: 0, off: V(), offYaw: 0, body: null, t: 0, lane: null,
    };
    this.enter(car, this.lanes[id % this.lanes.length], rng.range(-this.half, this.half));
    car.v = car.cruise;
    return car;
  }

  enter(car, lane, t) {
    car.lane = lane;
    car.t = t;
    car.state = 'drive';
    car.body = null;
    const at = lane.cars.findIndex((o) => (o.t - t) * lane.dir > 0);
    lane.cars.splice(at < 0 ? lane.cars.length : at, 0, car);
  }

  leave(car) {
    if (!car.lane) return;
    car.lane.cars.splice(car.lane.cars.indexOf(car), 1);
    car.lane = null;
  }

  /** Place a driving car on its lane, plus whatever is left of the glide back into it. */
  settle(car) {
    const { lane } = car;
    const x = lane.axis === 'x';
    car.pos.set(x ? car.t : lane.at, 0, x ? lane.at : car.t).add(car.off);
    car.yaw = (x ? (lane.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : lane.dir > 0 ? 0 : Math.PI) + car.offYaw;
    car.quat.setFromAxisAngle(UP, car.yaw);
  }

  // ---- leaving and rejoining traffic ----
  /** Turn into a rigid body where it stands. */
  loosen(car) {
    if (car.body) return car.body;
    const moving = car.state === 'drive' ? V().set(Math.sin(car.yaw), 0, Math.cos(car.yaw)).multiplyScalar(car.v) : V();
    this.leave(car);
    const b = new RigidBox(car.type.half.clone(), car.type.mass);
    b.quat.copy(car.quat);
    b.pos.copy(car.pos).add(V().set(0, car.type.half.y, 0).applyQuaternion(car.quat));
    b.vel.copy(moving);
    car.body = b;
    car.state = 'loose';
    car.free = 0;
    return b;
  }

  grab(car) {
    this.leave(car);
    car.body = null;
    car.state = 'held';
    car.v = 0;
  }

  release(car, vel, spin) {
    const b = this.loosen(car);
    b.vel.copy(vel);
    b.spin.copy(spin);
  }

  rejoin(car) {
    const nose = V().set(0, 0, 1).applyQuaternion(car.quat);
    const axis = Math.abs(nose.x) > Math.abs(nose.z) ? 'x' : 'z';
    const dir = Math.sign(axis === 'x' ? nose.x : nose.z) || 1;
    const cross = axis === 'x' ? car.pos.z : car.pos.x;
    const along = axis === 'x' ? car.pos.x : car.pos.z;
    const k = Math.round((cross + this.half) / this.layout.pitch);
    const lane = this.lanes.find((l) => l.axis === axis && l.dir === dir && l.k === k);
    if (!lane || Math.abs(lane.at - cross) > 5 || Math.abs(along) > this.half) return false;
    const from = car.pos.clone();
    const yaw = Math.atan2(nose.x, nose.z);
    this.enter(car, lane, along);
    car.off.set(0, 0, 0);
    car.offYaw = 0;
    this.settle(car);
    car.off.copy(from).sub(car.pos);
    car.offYaw = wrapAngle(yaw - car.yaw);
    car.v = 0;
    this.settle(car);
    return true;
  }

  /** Bring far-off cars into the streets round the camera until there is proper traffic. */
  gather(eye) {
    if (Math.max(Math.abs(eye.x), Math.abs(eye.z)) > this.half) return;
    const dist = (c) => Math.hypot(c.pos.x - eye.x, c.pos.z - eye.z);
    const near = this.list.filter((c) => dist(c) < BUSY.reach).length;
    if (near >= BUSY.cars) return;
    const cut = near < BUSY.cars * 0.5;
    const away = this.list.filter((c) => c.state === 'drive' && dist(c) > BUSY.reach * 1.5);
    away.slice(0, cut ? BUSY.cars - near : 4).forEach((car) => this.bring(car, eye, cut ? 0 : 0.5));
  }

  bring(car, eye, inner) {
    const a = Math.random() * Math.PI * 2;
    const r = BUSY.reach * 0.95 * Math.sqrt(inner + (1 - inner) * Math.random());
    const at = { x: eye.x + Math.cos(a) * r, z: eye.z + Math.sin(a) * r };
    const lanes = this.lanes.filter((l) => Math.abs(l.at - (l.axis === 'x' ? at.z : at.x)) < this.layout.pitch / 2);
    const lane = lanes[Math.floor(Math.random() * lanes.length)];
    if (!lane) return;
    const t = lane.axis === 'x' ? at.x : at.z;
    if (Math.abs(t) > this.half || lane.cars.some((o) => Math.abs(o.t - t) < 11)) return;
    this.leave(car);
    car.off.set(0, 0, 0);
    car.offYaw = 0;
    this.enter(car, lane, t);
    this.settle(car);
  }

  /** Quietly put a forgotten wreck back on the road, far from the camera. */
  recycle(car, eye) {
    const far = this.lanes.filter((l) => Math.abs(l.at - (l.axis === 'x' ? eye.z : eye.x)) > 160);
    const lane = far[(car.id * 7919) % far.length] || this.lanes[0];
    car.off.set(0, 0, 0);
    car.offYaw = 0;
    this.enter(car, lane, (((car.id * 977) % 100) / 50 - 1) * this.half);
    this.settle(car);
  }

  // ---- driving ----
  /** Free metres ahead: the next car in the lane, or the stop line at a red light. */
  room(car, i, time) {
    const { lane } = car;
    const n = lane.cars.length;
    let gap = 200;
    if (n > 1) {
      const lead = lane.cars[(i + 1) % n];
      const d = (lead.t - car.t) * lane.dir + (i === n - 1 ? this.half * 2 : 0);
      gap = d - (lead.type.len + car.type.len) / 2 - FOLLOW;
    }
    const { pitch, def } = this.layout;
    const nose = car.t * lane.dir + car.type.len / 2 + def.street / 2 + 3; // measured to the stop line of a crossing
    const k = Math.ceil((nose + this.half) / pitch - 0.02);
    const along = lane.dir > 0 ? k : def.grid - k;
    if (along < 0 || along > def.grid) return gap;
    const toLine = k * pitch - this.half - nose;
    const light = lane.axis === 'x' ? signal(time, 'x', along, lane.k) : signal(time, 'z', lane.k, along);
    const canStop = toLine > (car.v * car.v) / 18;
    return light === 0 || (light === 1 && canStop) ? Math.min(gap, toLine) : gap;
  }

  /** things in the road: [{x, z, r, hero}]. Returns [free metres, is it the hero]. */
  block(car, things) {
    const { lane } = car;
    const x = lane.axis === 'x';
    let gap = 200;
    let hero = false;
    for (const o of things) {
      const along = ((x ? o.x : o.z) - car.t) * lane.dir;
      if (along < 0 || along > 40 || Math.abs((x ? o.z : o.x) - lane.at) > o.r + 1.05) continue;
      const d = along - car.type.len / 2 - o.r - 1.4;
      if (d >= gap) continue;
      gap = d;
      hero = !!o.hero;
    }
    return [gap, hero];
  }

  driveOne(car, i, dt, time, things) {
    const { lane } = car;
    let gap = this.room(car, i, time);
    const [g, hero] = things.length ? this.block(car, things) : [200, false];
    if (g < gap) {
      gap = g;
      if (hero && car.v < 2 && time > car.honked) {
        car.honked = time + 4 + (car.id % 5);
        this.hooks.honk(car.pos);
      }
    }
    const want = THREE.MathUtils.clamp(Math.sqrt(Math.max(0, gap) * 11), 0, car.cruise);
    const a = THREE.MathUtils.clamp((want - car.v) * 3, -16, 3.2);
    car.v = gap <= 0.02 ? 0 : Math.max(0, car.v + a * dt);
    const braking = a < -1.2 || car.v < 0.4;
    car.brake += ((braking ? 1 : 0) - car.brake) * (1 - Math.exp(-dt * 12));
    car.t += car.v * dt * lane.dir;
    const fade = Math.exp(-dt * (0.5 + car.v * 0.35));
    car.off.multiplyScalar(fade);
    car.offYaw *= fade;
  }

  drive(dt, time, things) {
    for (const lane of this.lanes) {
      for (let i = lane.cars.length - 1; i >= 0; i--) this.driveOne(lane.cars[i], i, dt, time, things);
      this.wrapLane(lane);
      lane.cars.forEach((c) => this.settle(c));
    }
  }

  /** Cars leaving one end of the street come back in at the other, once there is room. */
  wrapLane(lane) {
    const last = lane.cars[lane.cars.length - 1];
    if (!last || last.t * lane.dir <= this.half) return;
    const first = lane.cars[0];
    const start = -this.half * lane.dir;
    if (first === last || (first.t - start) * lane.dir > 12) {
      last.t = start;
      lane.cars.unshift(lane.cars.pop());
    } else {
      last.t = this.half * lane.dir;
      last.v = 0;
    }
  }

  // ---- rigid ones ----
  tumble(car, dt, eye) {
    const b = car.body;
    const before = b.vel.clone();
    b.update(dt, this.layout);
    if (b.hitWall && b.hit > WALL_BREAK && before.length() > WALL_BREAK && this.hooks.smash({ b: b.hitWall, at: b.pos, dir: before.clone().normalize(), speed: b.hit })) {
      b.vel.copy(before).multiplyScalar(0.62);
    }
    if (b.hit > 4) this.hooks.crash(b.hitAt, b.hit);
    if (b.splash) this.hooks.splash(b.pos, b.splash * 1.4);
    car.quat.copy(b.quat);
    car.pos.copy(b.pos).sub(V().set(0, car.type.half.y, 0).applyQuaternion(b.quat));
    car.free += dt;
    if (b.vel.lengthSq() > 9) this.ram(car);
    if (b.asleep && b.up > 0.96 && car.pos.y < 0.4 && car.free > 1.2 && this.rejoin(car)) return;
    const forgotten = car.free > 4 && car.pos.distanceTo(eye) > FORGET;
    if ((b.wet > 8 && b.pos.y < WATER_Y - 5) || forgotten) this.recycle(car, eye);
  }

  /** Wrecks standing at street level, for people to walk round. */
  wrecks() {
    return this.list.filter((c) => c.state === 'loose' && c.pos.y < 2);
  }

  /** Pass the blow on to whatever it runs into. */
  ram(car) {
    const b = car.body;
    const reach = 2.5;
    for (const o of this.list) {
      if (o === car || o.state === 'held') continue;
      if (Math.abs(o.pos.x - b.pos.x) > reach || Math.abs(o.pos.z - b.pos.z) > reach) continue;
      const to = V().set(o.pos.x - b.pos.x, o.pos.y + o.type.half.y - b.pos.y, o.pos.z - b.pos.z);
      const d = to.length();
      if (d > reach || d < 0.01) continue;
      to.multiplyScalar(1 / d);
      const closing = b.vel.dot(to) - (o.body ? o.body.vel.dot(to) : 0);
      if (closing < 1.5) continue;
      const other = this.loosen(o);
      const j = (closing * 1.25) / (1 / b.mass + 1 / other.mass);
      const at = b.pos.clone().addScaledVector(to, d / 2);
      b.push(to.clone().multiplyScalar(-j), at);
      other.push(to.clone().multiplyScalar(j).setY(Math.max(0, to.y * j) + j * 0.16), at.clone().setY(at.y - 0.2));
      this.hooks.crash(at, closing);
    }
  }

  /** Everything in or near the road that a driver should stop for. */
  hazards(hero, people) {
    const out = [...people];
    if (hero.pos.y < 2.2) out.push({ x: hero.pos.x, z: hero.pos.z, r: 0.5, hero: true });
    for (const c of this.list) if (c.state !== 'drive' && c.pos.y < 2.6 && Math.abs(c.pos.x) < this.half) out.push({ x: c.pos.x, z: c.pos.z, r: 1.9 });
    return out;
  }

  /** ctx: { player, eye, time, inRoad } */
  update(dt, ctx) {
    this.gather(ctx.eye);
    this.drive(dt, ctx.time, this.hazards(ctx.player, ctx.inRoad));
    for (const car of this.list) if (car.state === 'loose') this.tumble(car, dt, ctx.eye);
  }

  /** A hard landing: hop everything close by. */
  shock(at, strength) {
    const R = 6 + strength * 9;
    for (const car of this.list) {
      if (car.state === 'held') continue;
      const d = Math.hypot(car.pos.x - at.x, car.pos.z - at.z);
      if (d > R || Math.abs(car.pos.y - at.y) > 4) continue;
      const k = (1 - d / R) * strength;
      const away = V().set(car.pos.x - at.x, 0, car.pos.z - at.z).normalize();
      const b = this.loosen(car);
      b.push(away.clone().multiplyScalar(7 * k).setY(9 * k).multiplyScalar(b.mass), b.pos.clone().addScaledVector(away, -0.25));
    }
  }

  /** Hero against cars: stand on roofs, get stopped by doors, send them flying at speed. */
  touchHero(player, prevY, dt) {
    const { pos } = player;
    for (const car of this.list) {
      if (car.state === 'held') continue;
      const d = V().subVectors(pos, car.pos);
      if (Math.abs(d.x) > 5 || Math.abs(d.z) > 5 || d.y > 4 || d.y < -3) continue;
      const { half } = car.type;
      const q = d.applyQuaternion(car.quat.clone().invert());
      const px = half.x + 0.34 - Math.abs(q.x);
      const pz = half.z + 0.34 - Math.abs(q.z);
      const top = car.pos.y + half.y * 2;
      if (px <= 0 || pz <= 0 || pos.y > top + 0.04 || pos.y + 1.7 < car.pos.y) continue;
      this.meetHero(player, car, { q, px, pz, top, prevY, dt });
    }
  }

  meetHero(player, car, { q, px, pz, top, prevY, dt }) {
    const { pos, vel } = player;
    const speed = vel.length();
    if (speed > Math.min(SMASH_SPEED, player.hero.smash ? player.hero.smash.wall * 1.4 : SMASH_SPEED)) {
      const b = this.loosen(car);
      const hit = vel.clone().multiplyScalar(0.55 * b.mass);
      hit.y = Math.max(hit.y, speed * 0.16 * b.mass);
      b.push(hit, pos.clone().setY(pos.y + 0.9));
      vel.multiplyScalar(0.72);
      player.events.push({ type: 'smash' });
      this.hooks.crash(pos.clone().setY(pos.y + 1), speed * 0.5);
      return;
    }
    const upright = V().set(0, 1, 0).applyQuaternion(car.quat).y > 0.9;
    if (upright && prevY >= top - 0.55 && vel.y <= 0.5) {
      pos.y = top;
      vel.y = 0;
      player.grounded = true;
      if (car.state === 'drive') pos.addScaledVector(V().set(Math.sin(car.yaw), 0, Math.cos(car.yaw)), car.v * dt);
      return;
    }
    const out = px < pz ? V().set(Math.sign(q.x) * px, 0, 0) : V().set(0, 0, Math.sign(q.z) * pz);
    out.applyQuaternion(car.quat).setY(0);
    pos.add(out);
    out.normalize();
    const into = vel.dot(out);
    if (into < 0) vel.addScaledVector(out, -into);
    if (car.body && into < -1) car.body.push(out.multiplyScalar(into * 0.25), pos);
  }

  inWater(car) {
    return isWater(this.layout, car.pos.x, car.pos.z);
  }
}
