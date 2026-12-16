// People: they walk the pavements, wait at red lights, run from trouble, get knocked over and get up again.
// Anyone who falls from a height opens a parachute, and anyone in the river swims for the shore.
import * as THREE from 'three';
import { SHORE, WATER_Y } from '../cityLayout.js';
import { moveBody } from '../world/solids.js';
import { PERSON_LOOKS } from './personModel.js';
import { signal } from './signals.js';

export const PEOPLE_COUNT = 1400;
const TOPS = ['#b83a4e', '#2f56a6', '#e0a53a', '#262634', '#3fb5a8', '#e2d4c0', '#73458f', '#3f7d55', '#d56a32', '#7f96a8', '#d98a9c'];
const LOWS = ['#1f2536', '#2c3f66', '#3a3230', '#5d5148', '#15161c', '#6b3344'];
const SKINS = ['#e9b48e', '#c88e6a', '#8e5a3c', '#f2c6a0', '#5a3a28'];
const HAIRS = ['#17110f', '#3a2116', '#6b4426', '#b08a4e', '#8c8a88', '#7a2f1e'];
const UP = new THREE.Vector3(0, 1, 0);
const SIDE = new THREE.Vector3(1, 0, 0);
const GRAVITY = 26;
const CHUTE_SPEED = -15; // falling faster than this opens the parachute
const FORGET = 150;
const CROWD = { reach: 250, perFrame: 30 }; // metres round the camera
const LYING_HIP = 0.17;
const V = () => new THREE.Vector3();
const turnTo = (from, to, k) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);

export class People {
  /** hooks: splash(at, speed) */
  constructor(hooks) {
    this.hooks = hooks;
    this.list = [];
    this.moves = {
      walk: this.stroll, fall: this.fall, down: this.lie, getup: this.rise, return: this.goBack, swim: this.swim, stuck: this.wave,
    };
  }

  setCity(layout, rng) {
    this.layout = layout;
    this.half = layout.half;
    this.walk = layout.def.street / 2 + 0.62; // pavement line, from the street centre
    this.list = Array.from({ length: PEOPLE_COUNT }, (_, id) => this.create(id, rng));
  }

  create(id, rng) {
    const col = (arr) => new THREE.Color(rng.pick(arr)).toArray();
    const m = {
      id, look: rng.int(0, PERSON_LOOKS.length - 1), top: col(TOPS), low: col(LOWS), skin: col(SKINS), hair: col(HAIRS), size: rng.range(0.93, 1.06),
      state: 'walk', axis: rng.chance(0.5) ? 'x' : 'z', k: rng.int(0, this.layout.def.grid), side: rng.chance(0.5) ? 1 : -1, dir: rng.chance(0.5) ? 1 : -1,
      t: rng.range(-this.half, this.half), pace: rng.range(1.15, 1.75), v: 1, pos: V(), vel: V(), yaw: 0, tilt: 0, spin: 0, quat: new THREE.Quaternion(),
      phase: rng.range(0, 6.28), gait: 0, arms: 0, curl: 0, chute: 0, fear: 0, clock: 0, glow: 0, hip: LYING_HIP,
    };
    this.settle(m);
    m.yaw = this.heading(m);
    return m;
  }

  settle(m) {
    const c = -this.half + m.k * this.layout.pitch + m.side * this.walk;
    m.pos.set(m.axis === 'x' ? m.t : c, 0.02, m.axis === 'x' ? c : m.t);
  }

  heading(m) {
    if (m.axis === 'x') return m.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    return m.dir > 0 ? 0 : Math.PI;
  }

  /** Keep the pavements round the camera busy: whoever is too far to be seen moves to a street nearby. */
  gather(eye) {
    if (Math.max(Math.abs(eye.x), Math.abs(eye.z)) > this.half) return;
    const away = this.list.filter((m) => m.state === 'walk' && Math.hypot(m.pos.x - eye.x, m.pos.z - eye.z) > CROWD.reach);
    const cut = away.length > this.list.length * 0.4; // the camera jumped: fill in at every distance at once
    away.slice(0, cut ? away.length : CROWD.perFrame).forEach((m) => {
      const a = Math.random() * Math.PI * 2;
      const r = CROWD.reach * 0.95 * Math.sqrt(cut ? Math.random() : 0.4 + 0.6 * Math.random());
      const at = { x: eye.x + Math.cos(a) * r, z: eye.z + Math.sin(a) * r };
      const { pitch, def } = this.layout;
      m.k = Math.min(def.grid, Math.max(0, Math.round(((m.axis === 'x' ? at.z : at.x) + this.half) / pitch)));
      m.t = Math.min(this.half, Math.max(-this.half, m.axis === 'x' ? at.x : at.z));
      m.fear = 0;
      this.settle(m);
      m.yaw = this.heading(m);
    });
  }

  /** At the kerb while the cars have their turn. */
  mustWait(m, time) {
    const { pitch, def } = this.layout;
    const kerb = this.walk - 0.3;
    const s = m.t * m.dir + this.half + kerb;
    const k = Math.ceil(s / pitch);
    if (k * pitch - s > 0.7) return false;
    const along = m.dir > 0 ? k : def.grid - k;
    if (along < 0 || along > def.grid) return false;
    return (m.axis === 'x' ? signal(time, 'x', along, m.k) : signal(time, 'z', m.k, along)) < 2;
  }

  stroll(m, dt, time) {
    m.fear = Math.max(0, m.fear - dt);
    const running = m.fear > 0;
    const want = running ? 5.2 : this.mustWait(m, time) ? 0 : m.pace;
    m.v += (want - m.v) * ease(dt, 6);
    m.t += m.v * m.dir * dt;
    if (Math.abs(m.t) > this.half) m.t = -Math.sign(m.t) * this.half;
    this.settle(m);
    m.yaw = turnTo(m.yaw, this.heading(m), ease(dt, 8));
    m.phase += dt * (m.v > 0.2 ? 3.2 + m.v * 2.3 : 0.4);
    m.gait = Math.min(1.5, m.v / 1.9);
    m.arms += ((running ? 0.55 : 0) - m.arms) * ease(dt, 6);
    m.curl = 0;
    m.tilt = 0;
  }

  // ---- losing and finding their feet ----
  grab(m) {
    m.state = 'held';
    m.vel.set(0, 0, 0);
    m.chute = 0;
    m.clock = 0;
  }

  /** Let go with a velocity; they land on their feet when the ground is right there. */
  release(m, vel) {
    m.vel.copy(vel);
    m.state = 'fall';
    m.clock = 0;
    m.curl = 0;
    m.spin = Math.min(7, vel.length() * 0.2);
    m.tilt = 0;
  }

  knock(m, vel) {
    if (m.state === 'held' || m.state === 'fall') return;
    this.release(m, vel);
    m.spin = 5 + (m.id % 4);
  }

  glide(m, dt) {
    m.chute = Math.min(1, m.chute + dt * 2.2);
    m.vel.y += (-4.2 - m.vel.y) * ease(dt, 4 * m.chute);
    m.vel.x *= Math.exp(-dt * 0.7);
    m.vel.z *= Math.exp(-dt * 0.7);
    m.tilt = turnTo(m.tilt, 0, ease(dt, 4));
    m.arms += (1 - m.arms) * ease(dt, 6);
    m.phase += dt * 0.8;
  }

  /** Move by the current velocity without entering anything solid. */
  travel(m, dt, radius) {
    return moveBody(this.layout, { pos: m.pos, vel: m.vel, radius, height: radius > 0.4 ? 1 : 1.7, step: 0.5, balls: [] }, dt);
  }

  fall(m, dt) {
    m.clock += dt;
    m.vel.y -= GRAVITY * dt;
    m.gait = 0;
    if (!m.chute && m.vel.y < CHUTE_SPEED && m.clock > 0.5) m.chute = 0.01;
    if (m.chute) this.glide(m, dt);
    else {
      m.tilt += m.spin * dt;
      m.arms += (0.8 - m.arms) * ease(dt, 5);
      m.phase += dt * 9;
    }
    const down = -m.vel.y;
    const hit = this.travel(m, dt, m.chute ? 0.4 : 0.6); // limbs fly wide in a tumble
    if (hit.wet && m.pos.y < WATER_Y - 1) {
      this.hooks.splash(m.pos, Math.max(3, down));
      Object.assign(m, { state: 'swim', chute: 0, tilt: 0 });
      return;
    }
    if (!hit.grounded) return;
    m.vel.x *= 0.55;
    m.vel.z *= 0.55;
    if (m.chute || (down < 6 && m.clock < 0.45)) Object.assign(m, { state: 'getup', clock: m.chute ? 0.5 : 0.8, chute: 0 });
    else if (down > 7) m.vel.y = down * 0.22;
    else Object.assign(m, { state: 'down', clock: 0 });
  }

  lie(m, dt) {
    m.clock += dt;
    const flat = Math.round((m.tilt - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2;
    m.tilt = turnTo(m.tilt, flat, ease(dt, 10));
    m.arms *= Math.exp(-dt * 4);
    m.vel.y -= GRAVITY * dt;
    m.vel.x *= Math.exp(-dt * 5);
    m.vel.z *= Math.exp(-dt * 5);
    this.travel(m, dt, 0.8); // lying flat takes up room
    if (m.clock > 1.3) Object.assign(m, { state: 'getup', clock: 0 });
  }

  rise(m, dt) {
    m.clock += dt;
    m.tilt = turnTo(m.tilt, 0, ease(dt, 5));
    m.arms *= Math.exp(-dt * 4);
    m.curl = Math.max(0, 0.7 * (1 - m.clock / 0.9));
    m.gait = 0;
    if (m.clock > 1.1) Object.assign(m, { state: m.pos.y > 3 ? 'stuck' : 'return', curl: 0, tilt: 0, clock: 0 });
  }

  /** Left on a roof: wave for a lift. */
  wave(m, dt) {
    m.phase += dt * 4;
    m.gait = 0;
    m.arms += (1 - m.arms) * ease(dt, 3);
  }

  nearestLine(c) {
    const { pitch, def } = this.layout;
    const k = THREE.MathUtils.clamp(Math.round((c + this.half) / pitch), 0, def.grid);
    const centre = k * pitch - this.half;
    const side = c < centre ? -1 : 1;
    return { k, side, gap: centre + side * this.walk - c };
  }

  /** Walk back to the nearest pavement. */
  goBack(m, dt) {
    const nx = this.nearestLine(m.pos.x);
    const nz = this.nearestLine(m.pos.z);
    const alongX = Math.abs(nz.gap) < Math.abs(nx.gap); // a pavement along x sits at a fixed z
    const { k, side, gap } = alongX ? nz : nx;
    if (Math.abs(gap) < 0.12) {
      Object.assign(m, { axis: alongX ? 'x' : 'z', k, side, t: alongX ? m.pos.x : m.pos.z, state: 'walk', v: 1, arms: 0 });
      return;
    }
    const step = Math.sign(gap) * Math.min(Math.abs(gap), 2.4 * dt);
    m.vel.set(alongX ? 0 : step / dt, -6, alongX ? step / dt : 0);
    if (dt > 0) this.travel(m, dt, 0.3);
    const face = alongX ? (gap > 0 ? 0 : Math.PI) : gap > 0 ? Math.PI / 2 : -Math.PI / 2;
    m.yaw = turnTo(m.yaw, face, ease(dt, 8));
    m.phase += dt * 8;
    m.gait = 1;
    m.arms *= Math.exp(-dt * 4);
  }

  swim(m, dt, time) {
    const useX = Math.abs(m.pos.x) > Math.abs(m.pos.z);
    const s = Math.sign(useX ? m.pos.x : m.pos.z);
    if (useX) m.pos.x -= s * dt * 1.6;
    else m.pos.z -= s * dt * 1.6;
    const face = useX ? (s > 0 ? -Math.PI / 2 : Math.PI / 2) : s > 0 ? Math.PI : 0;
    m.yaw = turnTo(m.yaw, face, ease(dt, 3));
    m.pos.y += (WATER_Y - 1.32 + Math.sin(time * 2.2 + m.id) * 0.07 - m.pos.y) * ease(dt, 4);
    m.phase += dt * 5;
    m.gait = 0.8;
    m.arms = 0.35;
    if (Math.abs(useX ? m.pos.x : m.pos.z) >= this.half + SHORE) return;
    m.pos.y = 0;
    Object.assign(m, { arms: 0, state: 'return' });
  }

  // ---- reacting ----
  /** hard > 0 also knocks over whoever is closest. */
  scare(at, radius, hard = 0) {
    for (const m of this.list) {
      const dx = m.pos.x - at.x;
      const dz = m.pos.z - at.z;
      const d = Math.hypot(dx, dz) || 0.01;
      if (d > radius || Math.abs(m.pos.y - at.y) > 5) continue;
      if (hard && d < radius * 0.35) {
        this.knock(m, V().set((dx / d) * 5 * hard, 5 * hard, (dz / d) * 5 * hard));
        continue;
      }
      if (m.state !== 'walk') continue;
      m.fear = 2.2 + (m.id % 7) * 0.2;
      const along = m.axis === 'x' ? dx : dz;
      if (Math.abs(along) > 0.5) m.dir = Math.sign(along);
    }
  }

  /** ctx: { player, cars, eye, time } */
  update(dt, ctx) {
    const { player, cars, eye, time } = ctx;
    this.gather(eye);
    const wrecks = cars.wrecks();
    const fast = cars.list.filter((c) => c.state === 'loose' && c.body && c.body.vel.lengthSq() > 9);
    const tip = new THREE.Quaternion();
    for (const m of this.list) {
      if (m.state === 'held') continue;
      this.moves[m.state].call(this, m, dt, time);
      m.hip += ((m.state === 'fall' ? 1 : LYING_HIP) - m.hip) * ease(dt, 12);
      m.quat.setFromAxisAngle(UP, m.yaw).multiply(tip.setFromAxisAngle(SIDE, m.tilt));
      const limit = m.state === 'stuck' ? FORGET * 3 : FORGET;
      if (m.state !== 'walk' && m.pos.distanceTo(eye) > limit) m.state = 'walk';
      this.touch(m, player, fast);
      if (m.state === 'walk') this.avoid(m, wrecks);
    }
  }

  /** Turn back from a wreck lying across the pavement. */
  avoid(m, wrecks) {
    for (const c of wrecks) {
      const dx = c.pos.x - m.pos.x;
      const dz = c.pos.z - m.pos.z;
      if (Math.hypot(dx, dz) > 2.7) continue;
      const ahead = (m.axis === 'x' ? dx : dz) * m.dir;
      if (ahead > 0) m.dir = -m.dir;
    }
  }

  touch(m, player, fast) {
    const dx = m.pos.x - player.pos.x;
    const dz = m.pos.z - player.pos.z;
    if (Math.abs(dx) < 1.2 && Math.abs(dz) < 1.2 && Math.abs(m.pos.y - player.pos.y) < 1.6) {
      const d = Math.hypot(dx, dz);
      if (player.vel.length() > 16 && d < 1.1) this.knock(m, player.vel.clone().multiplyScalar(0.4).setY(6));
      else if (d < 0.62 && d > 0.01) {
        // nobody walks through anybody: both give way
        const give = (0.62 - d) / d;
        player.pos.x -= dx * give * 0.6;
        player.pos.z -= dz * give * 0.6;
        if (m.state === 'walk') m.t += (m.axis === 'x' ? dx : dz) * give * 0.5;
      }
    }
    for (const c of fast) {
      const cx = m.pos.x - c.body.pos.x;
      const cz = m.pos.z - c.body.pos.z;
      const d = Math.hypot(cx, cz);
      if (d > 9 || Math.abs(m.pos.y - c.body.pos.y) > 4) continue;
      if (d < 1.7) this.knock(m, c.body.vel.clone().multiplyScalar(0.5).setY(5));
      else if (m.state === 'walk' && m.fear <= 0) {
        m.fear = 2.5;
        m.dir = Math.sign(m.axis === 'x' ? cx : cz) || m.dir;
      }
    }
  }

  /** People standing or lying where cars drive. */
  inRoad() {
    return this.list.filter((m) => (m.state === 'down' || m.state === 'getup' || m.state === 'return') && m.pos.y < 1).map((m) => ({ x: m.pos.x, z: m.pos.z, r: 0.5 }));
  }
}
