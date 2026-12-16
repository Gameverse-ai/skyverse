// Picking things up: finds who or what is in reach, holds it in the hero's hands, and lets it go again.
import * as THREE from 'three';
import { isFree } from '../world/solids.js';

const REACH = { person: 2.6, car: 4.6 };
const ATTACH_S = 0.3; // seconds from the ground into the hero's hands
const UP = new THREE.Vector3(0, 1, 0);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class Carry {
  constructor(traffic) {
    this.traffic = traffic;
    this.held = null; // { kind: 'car' | 'person', item }
    this.target = null;
    this.blend = 1;
    this.from = { pos: V(), quat: new THREE.Quaternion() };
  }

  get kind() {
    return this.held ? this.held.kind : null;
  }

  /** Text for the on-screen prompt, or null. */
  get prompt() {
    const name = (t) => (t.kind === 'car' ? t.item.type.label : 'person');
    if (this.held) return { holding: true, name: name(this.held) };
    return this.target ? { holding: false, name: name(this.target) } : null;
  }

  /** Closest thing in reach, favouring what the hero faces. Reach grows with speed for swooping grabs. */
  find(player) {
    const face = V(Math.sin(player.heading), 0, Math.cos(player.heading));
    const extra = Math.min(2.5, player.vel.length() * 0.05);
    let best = null;
    let score = Infinity;
    const scan = (kind, list, lift, ok) => {
      for (const item of list) {
        if (!ok(item)) continue;
        const d = V().copy(item.pos).sub(player.pos);
        d.y += lift;
        const dist = d.length();
        if (dist > REACH[kind] + extra) continue;
        const ahead = dist > 0.5 ? (d.x * face.x + d.z * face.z) / dist : 1;
        const s = dist / REACH[kind] - ahead * 0.45 + (kind === 'car' ? 0.25 : 0);
        if (s < score) {
          score = s;
          best = { kind, item };
        }
      }
    };
    const { lifts } = player.hero;
    if (lifts.includes('person')) scan('person', this.traffic.people.list, 0, (m) => m.state !== 'held');
    if (lifts.includes('car')) scan('car', this.traffic.cars.list, 0.3, (c) => c.state !== 'held' && !(c.body && c.body.wet > 5));
    return best;
  }

  mark(next) {
    if (this.target && (!next || next.item !== this.target.item)) this.target.item.glow = 0;
    this.target = next;
    if (next) next.item.glow = 1;
  }

  pickUp() {
    if (this.held || !this.target) return null;
    const t = this.target;
    this.mark(null);
    this.from.pos.copy(t.item.pos);
    this.from.quat.copy(t.item.quat);
    this.blend = 0;
    if (t.kind === 'car') this.traffic.cars.grab(t.item);
    else this.traffic.people.grab(t.item);
    this.held = t;
    return t;
  }

  /** Set down gently (aim = null) or throw along aim. */
  letGo(player, aim = null) {
    if (!this.held) return null;
    const { kind, item } = this.held;
    this.held = null;
    const vel = player.vel.clone();
    if (aim) vel.multiplyScalar(0.7).addScaledVector(aim, player.hero.toss[kind]);
    if (kind === 'person') {
      item.yaw = player.heading;
      const stand = player.hero.radius + 0.45;
      const ahead = player.pos.clone().add(V(Math.sin(player.heading) * stand, 0.15, Math.cos(player.heading) * stand));
      if (!aim) item.pos.copy(isFree(this.layout, ahead.clone().setY(ahead.y + 0.8), 0.4) ? ahead : player.pos);
      this.traffic.people.release(item, vel);
      return { kind, item };
    }
    const spin = aim ? V(aim.z, 0.25, -aim.x).multiplyScalar(2.2) : V();
    if (!aim && player.grounded) this.setDown(item, player);
    this.traffic.cars.release(item, vel, spin);
    return { kind, item };
  }

  /** On the ground: put the car on its wheels in front of the hero. */
  setDown(car, player) {
    const half = car.type.len / 2;
    for (const turn of [0, 0.6, -0.6, 1.2, -1.2, Math.PI / 2, -Math.PI / 2, 2.4, -2.4, Math.PI]) {
      const a = player.heading + turn;
      const face = V(Math.sin(a), 0, Math.cos(a));
      const at = player.pos.clone().addScaledVector(face, half + player.hero.radius + 0.3).setY(player.pos.y + 0.15);
      const clear = [-1, 0, 1].every((k) => isFree(this.layout, at.clone().addScaledVector(face, k * (half - 0.9)).setY(at.y + 1.1), 0.98));
      if (!clear) continue;
      car.pos.copy(at);
      car.quat.setFromAxisAngle(UP, a);
      return;
    }
    // hemmed in on every side: it just slides off the hero's hands
  }

  /** How far the load sticks out, as balls relative to the hero's feet, so it stops at walls too. */
  balls(player) {
    if (!this.held) return [];
    const { kind, item } = this.held;
    const spots = kind === 'car' ? [-1, 0, 1].map((k) => [0, 0.75, k * (item.type.len / 2 - 0.9), 0.95]) : [0.25, 0.9, 1.5].map((y) => [0, y, 0, 0.26]);
    return spots.map(([x, y, z, r]) => {
      const p = V(x, y, z).applyQuaternion(item.quat).add(item.pos).sub(player.pos);
      return { x: p.x, y: p.y, z: p.z, r };
    });
  }

  get layout() {
    return this.traffic.layout;
  }

  drop() {
    if (this.kind === 'car') this.traffic.cars.loosen(this.held.item);
    else if (this.kind) this.held.item.state = 'walk';
    this.held = null;
    this.mark(null);
  }

  /** Look for something to lift. Call once a frame, before reading `prompt`. */
  seek(player, active) {
    this.mark(active && !this.held ? this.find(player) : null);
  }

  /** Follow the hero's hands. Call after the hero has been posed. */
  follow(dt, hero, player) {
    if (!this.held) return;
    this.blend = Math.min(1, this.blend + dt / ATTACH_S);
    const k = this.blend * this.blend * (3 - 2 * this.blend);
    const { kind, item } = this.held;
    const pos = V();
    const quat = new THREE.Quaternion();
    if (kind === 'car') hero.carHold(pos, quat);
    else hero.personHold(pos, quat);
    item.pos.lerpVectors(this.from.pos, pos, k);
    item.quat.slerpQuaternions(this.from.quat, quat, k);
    if (kind === 'car') {
      item.brake = 0;
      return;
    }
    item.curl = k;
    item.gait = 0;
    item.arms = 0;
    item.phase += dt * (1 + player.vel.length() * 0.05);
  }
}
