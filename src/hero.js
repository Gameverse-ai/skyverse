// The figure on screen: holds the current hero's body and blends it between poses for standing, running,
// flying, falling, swinging, climbing, punching and carrying. The bodies themselves are in heroes/figure.js.
import * as THREE from 'three';
import { patch } from './cine/shared.js';
import { buildFigure } from './heroes/figure.js';
import { ROSTER } from './heroes/roster.js';

const mix = (a, b, k) => a + (b - a) * k;

export class Hero {
  constructor() {
    const std = (o, p) => patch(new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, ...o }), { rim: 0.35, ...p });
    this.mats = {
      suit: std({ roughness: 0.52 }, { fabric: 1 }),
      cape: std({ roughness: 0.78, side: THREE.DoubleSide }, { rim: 0.2, trans: 0.22 }),
      trim: std({ roughness: 0.34, metalness: 0.35 }, { rim: 0.6 }),
      hair: std({ roughness: 0.5 }, { rim: 0.5 }),
      skin: std({ roughness: 0.55 }, { rim: 0.25 }),
      boot: std({ color: '#1e1a2e', roughness: 0.4 }),
      stone: std({ color: '#6c7280', roughness: 0.95, flatShading: true }, { rim: 0.2 }),
      rope: std({ color: '#b89a62', roughness: 0.9 }),
      lens: std({ color: '#f0a040', roughness: 0.12, metalness: 0.4 }, { rim: 0.9 }),
      glow: patch(new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.5, 1.3) })),
    };
    this.eyes = patch(new THREE.MeshBasicMaterial({ color: '#dfe9f2' }));
    this.lips = patch(new THREE.MeshBasicMaterial({ color: '#4a1f1c' }));
    this.root = new THREE.Group(); // positioned at the feet, yawed to heading
    this.body = new THREE.Group(); // pitched for flight around the hips
    this.body.position.y = 1.0;
    this.root.add(this.body);
    this.time = 0;
    this.pose = { fly: 0, run: 0, fall: 0, dive: 0, land: 0, car: 0, hug: 0, climb: 0, swing: 0 };
    this.toss = 0;
    this.bank = 0;
    this.crawl = 0;
    this.become(ROSTER.guard, ROSTER.guard.suits[0]);
  }

  /** Change into another hero, or another outfit of the same one. */
  become(type, suit) {
    if (this.type !== type) {
      this.type = type;
      this.body.traverse((o) => o.geometry && o.geometry.dispose());
      this.body.clear();
      const { parts, cloth, ...joints } = buildFigure(type.figure, this.mats, this.eyes, this.lips);
      this.body.add(...parts);
      Object.assign(this, joints);
      this.cloth = cloth;
      this.clothBase = cloth ? Float32Array.from(cloth.mesh.geometry.attributes.position.array) : null;
      this.root.scale.setScalar(type.scale);
    }
    ['suit', 'cape', 'trim', 'hair', 'skin'].forEach((k) => this.mats[k].color.set(suit[k]));
    this.suit = suit;
  }

  /** The parts that reach beyond the upright body in flight, as balls relative to the feet. */
  reachBalls() {
    const out = Math.max(this.pose.fly, this.pose.dive);
    if (out < 0.25) return [];
    const s = this.type.scale;
    const cruise = this.pose.car > 0.3 ? 0 : this.cruise || 0;
    return [[0.8, 0.32], [1.15 + 0.42 * cruise, 0.24], [-0.78, 0.28]].map(([up, r]) => {
      const p = new THREE.Vector3(0, up * out, 0).applyEuler(this.body.rotation);
      p.y += this.body.position.y;
      p.multiplyScalar(s).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.root.rotation.y);
      return { x: p.x, y: p.y, z: p.z, r: r * s };
    });
  }

  /** Hard landing: drop to one knee, then rise. */
  land(strength) {
    this.pose.land = 0.55 + strength * 0.45;
  }

  /** Arms overhead with a car resting on the palms. */
  carHold(pos, quat) {
    this.root.updateMatrixWorld(true);
    const l = this.foreL.localToWorld(new THREE.Vector3(0, -0.36, 0));
    const r = this.foreR.localToWorld(new THREE.Vector3(0, -0.36, 0));
    pos.addVectors(l, r).multiplyScalar(0.5);
    const tilt = new THREE.Euler(this.body.rotation.x * 0.55, this.root.rotation.y, this.body.rotation.z * 0.8, 'YXZ');
    quat.setFromEuler(tilt);
    pos.add(new THREE.Vector3(0, -0.2, 0).applyQuaternion(quat)); // the sills sit a little above the origin
  }

  /** Lying across both forearms, head to the left. */
  personHold(pos, quat) {
    this.root.updateMatrixWorld(true);
    const l = this.foreL.localToWorld(new THREE.Vector3(0, -0.2, 0));
    const r = this.foreR.localToWorld(new THREE.Vector3(0, -0.2, 0));
    const body = this.body.getWorldQuaternion(new THREE.Quaternion());
    quat.copy(body).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.2 * this.pose.fly, 0, 0)));
    const across = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0.18, 0).normalize(), new THREE.Vector3(-0.18, 1, 0).normalize());
    quat.multiply(new THREE.Quaternion().setFromRotationMatrix(across));
    pos.addVectors(l, r).multiplyScalar(0.5);
    pos.add(new THREE.Vector3(0, -1.06, 0.12).applyQuaternion(quat)); // rest on the small of the back
  }

  handWorld(out) {
    return this.foreR.localToWorld(out.set(0, -0.32, 0));
  }

  /**
   * Blend toward the pose for the current movement state and animate the cape.
   * state: { flying, grounded, speed, vy, diving, boosting }
   */
  animate(dt, state) {
    this.time += dt;
    const k = 1 - Math.exp(-dt * 8);
    const p = this.pose;
    const runTarget = state.grounded && !state.flying ? Math.min(state.speed / 14, 1) : 0;
    p.fly += ((state.flying ? 1 : 0) - p.fly) * k;
    p.run += (runTarget - p.run) * k;
    p.fall += ((!state.grounded && !state.flying ? 1 : 0) - p.fall) * k;
    p.dive += ((state.diving ? 1 : 0) - p.dive) * k;

    p.car += ((state.load === 'car' ? 1 : 0) - p.car) * k;
    p.hug += ((state.load === 'person' ? 1 : 0) - p.hug) * k;
    p.climb += ((state.cling ? 1 : 0) - p.climb) * (1 - Math.exp(-dt * 14));
    p.swing += ((state.line ? 1 : 0) - p.swing) * (1 - Math.exp(-dt * 12));
    this.toss = Math.max(0, this.toss - dt * 2.6);

    const t = this.time;
    const stride = Math.sin(t * (6 + state.speed * 0.35)) * 0.9 * p.run;
    const flyPitch = p.fly * Math.min(1.35, 0.5 + state.speed / 60) - (state.flying ? state.climb * 0.5 : 0);
    this.body.rotation.x = (flyPitch + p.dive * 1.3) * (1 - p.car * 0.72) * (1 - p.hug * 0.35) + p.run * 0.15;
    this.body.position.z = 0;
    this.body.position.y = 1.0 + p.fly * 0.1 + Math.sin(t * 2) * 0.03 * p.fly;

    p.land = Math.max(0, p.land - dt * (state.speed > 3 || !state.grounded ? 5 : 0.95));
    const l = Math.min(1, p.land * 1.6);
    const ground = 1 - p.fly;
    // lean into turns while flying
    this.bank += (THREE.MathUtils.clamp((state.turn || 0) * 0.55, -0.85, 0.85) * p.fly - this.bank) * (1 - Math.exp(-dt * 5));
    this.body.rotation.y = this.bank * -0.25;
    this.body.rotation.z = this.bank;
    this.body.rotation.x += l * 0.55;
    this.body.position.y -= l * 0.47;

    const breathe = Math.sin(t * 1.7) * 0.025 * ground;
    const cruise = p.fly * Math.min(1, state.speed / 45);
    // arms: flying fast = right fist forward, left at side; hovering = open hands; falling = arms up
    this.armR.rotation.x = stride * 0.8 * ground + (-0.25 * (1 - cruise) - 3.0 * cruise) * p.fly - 2.6 * p.fall * ground - l * 0.15;
    this.armL.rotation.x = -stride * 0.8 * ground + (-0.25 * (1 - cruise) + 0.12 * cruise) * p.fly - 2.4 * p.fall * ground + l * 0.75;
    this.armL.rotation.z = -0.14 - breathe - 0.35 * p.fall - 0.28 * p.fly * (1 - cruise) - l * 0.55;
    this.armR.rotation.z = 0.14 + breathe + 0.35 * p.fall + 0.28 * p.fly * (1 - cruise);
    this.foreR.rotation.x = -0.18 - 0.9 * p.run - 0.3 * p.fly * (1 - cruise) + 0.16 * cruise;
    this.foreL.rotation.x = -0.18 - 0.9 * p.run - 0.3 * p.fly - 0.2 * l;
    this.cruise = cruise;
    this.holdArms(p);
    this.legL.rotation.x = -stride + p.fly * 0.05 - p.fall * 0.5 - l * 1.65;
    this.legR.rotation.x = stride + p.fly * 0.12 + p.fall * 0.15 - l * 0.35;
    this.legL.rotation.z = -0.035;
    this.legR.rotation.z = 0.035;
    this.shinL.rotation.x = p.run * (0.35 + 0.75 * Math.max(0, Math.sin(t * (6 + state.speed * 0.35) + 1.2))) + p.fly * 0.12 + p.fall * 0.9 + l * 1.45;
    this.shinR.rotation.x = p.run * (0.35 + 0.75 * Math.max(0, -Math.sin(t * (6 + state.speed * 0.35) + 1.2))) + p.fly * (0.75 * (1 - cruise) + 0.15) + p.fall * 0.5 + l * 1.75;
    this.head.rotation.x = -this.body.rotation.x * 0.62;

    this.climbPose(dt, state, p.climb);
    this.swingPose(state, p.swing * (1 - p.climb));
    this.punchPose(state.punch || 0);
    if (this.cloth) this.updateCape(state);
  }

  /** Flat against the wall, hand over hand. */
  climbPose(dt, state, k) {
    if (k < 0.01) return;
    this.crawl += dt * (Math.abs(state.vy) + state.speed) * 1.5;
    const c = Math.sin(this.crawl);
    const set = (o, axis, v) => {
      o.rotation[axis] = mix(o.rotation[axis], v, k);
    };
    set(this.body, 'x', 0.12);
    this.body.position.z = 0.06 * k;
    set(this.armR, 'x', -2.45 - c * 0.5);
    set(this.armL, 'x', -2.45 + c * 0.5);
    set(this.armR, 'z', 0.5);
    set(this.armL, 'z', -0.5);
    set(this.foreR, 'x', -0.55 + c * 0.35);
    set(this.foreL, 'x', -0.55 - c * 0.35);
    set(this.legR, 'x', -0.75 + c * 0.45);
    set(this.legL, 'x', -0.75 - c * 0.45);
    set(this.legR, 'z', 0.55);
    set(this.legL, 'z', -0.55);
    set(this.shinR, 'x', 1.25 - c * 0.35);
    set(this.shinL, 'x', 1.25 + c * 0.35);
    set(this.head, 'x', -0.5);
  }

  /** Hanging from a line by the right hand, legs trailing or tucked. */
  swingPose(state, k) {
    if (k < 0.01) return;
    const set = (o, axis, v) => {
      o.rotation[axis] = mix(o.rotation[axis], v, k);
    };
    const tip = state.line ? state.line.tip : 0; // how far the line leans forward
    const rush = THREE.MathUtils.clamp(state.vy / 30, -1, 1);
    set(this.body, 'x', tip * 0.75);
    set(this.armR, 'x', -3.05 + tip * 0.25);
    set(this.armR, 'z', -0.08);
    set(this.foreR, 'x', -0.06);
    set(this.armL, 'x', 0.5 - rush * 0.5);
    set(this.armL, 'z', -0.75);
    set(this.foreL, 'x', -0.7);
    set(this.legR, 'x', -0.2 - Math.max(0, rush) * 0.9);
    set(this.legL, 'x', 0.35 - Math.max(0, rush) * 1.2);
    set(this.shinR, 'x', 0.5);
    set(this.shinL, 'x', 1.0);
    set(this.head, 'x', -tip * 0.4);
  }

  /** t runs 1 to 0: wind up, then drive the right fist through. */
  punchPose(t) {
    if (t <= 0) return;
    const k = Math.sin(Math.min(1, t * 1.25) * Math.PI) ** 0.6 || 0;
    const wind = THREE.MathUtils.smoothstep(t, 0.75, 1);
    this.armR.rotation.x = mix(this.armR.rotation.x, mix(-1.6, 0.8, wind), k);
    this.foreR.rotation.x = mix(this.foreR.rotation.x, mix(-0.05, -1.6, wind), k);
    this.body.rotation.y += mix(0.5, -0.5, wind) * k;
    this.body.rotation.x += 0.2 * k;
  }

  /** Carrying and throwing override whatever the arms were doing. */
  holdArms(p) {
    const throwK = Math.sin(Math.min(1, this.toss) * Math.PI);
    [[this.armL, this.foreL, -1], [this.armR, this.foreR, 1]].forEach(([arm, fore, side]) => {
      arm.rotation.x = mix(arm.rotation.x, -3.0 - this.body.rotation.x * 0.4, p.car);
      arm.rotation.z = mix(arm.rotation.z, side * 0.16, p.car);
      fore.rotation.x = mix(fore.rotation.x, -0.12, p.car);
      arm.rotation.x = mix(arm.rotation.x, -0.62 - p.fly * 0.25, p.hug);
      arm.rotation.z = mix(arm.rotation.z, side * 0.1, p.hug);
      fore.rotation.x = mix(fore.rotation.x, -0.95, p.hug);
      arm.rotation.x = mix(arm.rotation.x, -1.75, throwK);
      fore.rotation.x = mix(fore.rotation.x, -0.1, throwK);
    });
  }

  /** Travelling waves that grow toward the hem, cross folds, and drag from the airflow. */
  updateCape(state) {
    const { mesh, w, h } = this.cloth;
    const pos = mesh.geometry.attributes.position;
    const base = this.clothBase;
    const t = this.time;
    const air = Math.min(1, (state.speed + Math.abs(state.vy)) / 40);
    const lift = this.pose.fly * 0.5 + this.pose.fall * 1.1 + this.pose.run * 0.55 + 0.16;
    const rate = 2.6 + air * 13;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3];
      const down = -base[i * 3 + 1] / h; // 0 at shoulders, 1 at hem
      const across = x / (w / 2);
      const wave = Math.sin(t * rate - down * 6.5 + across * 1.3) * (0.035 + air * 0.085) * down + Math.sin(t * rate * 0.63 - down * 3.1 - across * 2.2) * 0.06 * down;
      const fold = Math.cos(across * 9.5 + Math.sin(t * 1.3) * 0.5) * 0.028 * Math.min(1, down * 2.2);
      const bend = lift * (0.35 + 0.65 * down);
      const wrap = (1 - down) * across * across * 0.07; // hugs the shoulders at the top
      const len = down * h;
      pos.setXYZ(i, x * (0.82 + down * 0.5), -len * Math.cos(bend) + wave * 0.35, -len * Math.sin(bend) - wave - fold + wrap - Math.sin(Math.min(1, down * 6) * Math.PI * 0.5) * 0.075);
    }
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  }
}
