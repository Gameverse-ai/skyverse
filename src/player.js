// The player's body: walking, falling, and the one place where every hero meets the solid world.
// What is special about each hero lives in heroes/ (flight, lines, leaps).
import * as THREE from 'three';
import { moveBody } from './world/solids.js';
import { ROSTER } from './heroes/roster.js';
import { fly } from './heroes/flight.js';
import { afterMove, ride } from './heroes/lines.js';
import { POUND_LIMIT, leap, pound } from './heroes/leaps.js';

const TERMINAL = 95;
const CEILING = 650;
const AIR_CONTROL = 1.2;
const DIVE = 98;
const STEP_UP = 0.95; // kerbs, parapets and rubble are simply stepped over
const HARD_LANDING = 38;

export class Player {
  constructor() {
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.heading = Math.PI; // facing -z
    this.hero = ROSTER.guard;
    this.balls = []; // parts that stick out: head and fist in flight, or a car overhead
    this.events = [];
    this.calm();
  }

  calm() {
    Object.assign(this, { grounded: true, flying: false, diving: false, boosting: false, sonic: false, climb: 0, load: null, wet: false, line: null, cling: null, leapWait: 0, punchT: 0 });
    this.balls = [];
  }

  setHero(id) {
    this.hero = ROSTER[id] || ROSTER.guard;
    const grounded = this.grounded;
    this.calm();
    this.grounded = grounded;
  }

  reset(spawn, heading) {
    this.pos.copy(spawn);
    this.vel.set(0, 0, 0);
    this.heading = heading;
    this.calm();
  }

  /** A car overhead makes everything slower and heavier. */
  get pace() {
    return this.load ? this.hero.pace[this.load] || 1 : 1;
  }

  /** world: { layout, bounds, smash(blow) } - smash breaks a wall and returns true, if it can. */
  update(dt, input, camYaw, world) {
    const wish = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw)).multiplyScalar(input.forward);
    wish.add(new THREE.Vector3(Math.cos(camYaw), 0, -Math.sin(camYaw)).multiplyScalar(input.right));
    if (wish.lengthSq() > 1) wish.normalize();
    const wasGrounded = this.grounded;
    this.climb = 0;
    this.diving = false;
    this.punchT = Math.max(0, this.punchT - dt * 2.8);
    this.steer(dt, input, wish, world, camYaw);
    const impact = -this.vel.y;
    const hit = this.travel(dt, world);
    if (this.hero.move === 'line') afterMove(this, hit, input, wish);
    this.land(hit, wasGrounded, impact);
    this.turn(dt);
  }

  steer(dt, input, wish, world, camYaw) {
    const { move } = this.hero;
    this.flying = move === 'fly' && input.fly;
    this.boosting = input.boost && (this.flying || this.grounded);
    if (this.flying) return fly(this, dt, input, wish);
    if (move === 'line' && ride(this, dt, input, wish, world.layout, camYaw)) return undefined;
    if (move === 'leap' && leap(this, dt, input, wish)) return undefined;
    if (this.grounded) return this.walk(dt, input, wish);
    this.fall(dt, input, wish);
    if (move === 'leap') pound(this, input);
    return undefined;
  }

  /** Go where the velocity says, in short steps, breaking what this hero is strong enough to break. */
  travel(dt, { layout, bounds, smash }) {
    const { hero, pos, vel } = this;
    const strong = hero.smash;
    const body = { pos, vel, radius: hero.radius, height: hero.height, step: STEP_UP, balls: this.balls };
    if (strong) {
      body.onBlow = ({ b, n, speed }) => {
        const down = n[1] > 0.5;
        if (speed < (down ? strong.roof : strong.wall) || (down && !this.diving)) return false;
        const dir = vel.clone().normalize();
        if (!smash({ b, dir, depth: strong.depth, speed: vel.length() })) return false;
        vel.multiplyScalar(strong.keep);
        return true;
      };
    }
    const hit = moveBody(layout, body, dt);
    pos.y = Math.min(pos.y, CEILING);
    pos.x = THREE.MathUtils.clamp(pos.x, -bounds, bounds);
    pos.z = THREE.MathUtils.clamp(pos.z, -bounds, bounds);
    return hit;
  }

  land(hit, wasGrounded, impact) {
    this.grounded = hit.grounded;
    if (hit.wet && !this.wet) this.events.push({ type: 'splash', strength: impact });
    this.wet = hit.wet;
    if (!hit.grounded || hit.wet || wasGrounded || impact <= HARD_LANDING) return;
    this.events.push({ type: 'land', strength: Math.min(1, impact / 95) });
  }

  turn(dt) {
    const { vel } = this;
    let want = null;
    if (this.cling) want = Math.atan2(-this.cling.x, -this.cling.z);
    else if (Math.hypot(vel.x, vel.z) > 0.8) want = Math.atan2(vel.x, vel.z);
    if (want == null) return;
    const d = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
    this.heading += d * (1 - Math.exp(-dt * 10));
  }

  walk(dt, input, wish) {
    const { vel, hero } = this;
    const speed = (input.boost ? hero.run : hero.walk) * this.pace * (this.wet ? 0.5 : 1);
    // quick to start, quicker to stop, and a fast landing skids
    const k = 1 - Math.exp(-dt * (wish.lengthSq() > 0.01 ? 9 : 12) * this.pace);
    vel.x += (wish.x * speed - vel.x) * k;
    vel.z += (wish.z * speed - vel.z) * k;
    this.sonic = false;
    if (!input.jumpPressed) return;
    vel.y = hero.jump * (input.boost ? 1.6 : 1);
    this.grounded = false;
    this.events.push({ type: 'jump' });
  }

  fall(dt, input, wish) {
    const { vel, hero } = this;
    const k = (1 - Math.exp(-dt * AIR_CONTROL)) * (wish.lengthSq() > 0 ? 1 : 0.15);
    const target = Math.max(Math.hypot(vel.x, vel.z), hero.walk);
    vel.x += (wish.x * target - vel.x) * k;
    vel.z += (wish.z * target - vel.z) * k;
    vel.y -= hero.gravity * dt * (input.dive ? 3 : 1);
    this.diving = !!input.dive;
    vel.y = Math.max(vel.y, input.dive ? -Math.max(DIVE, POUND_LIMIT) : -TERMINAL);
    this.sonic = false;
  }

  get speed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }
}
