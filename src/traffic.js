// Street life: runs the cars and the people, and draws only what the camera can make out.
import * as THREE from 'three';
import { makeRng } from './rng.js';
import { U } from './cine/shared.js';
import { createGlowPoints } from './cine/cityMaterials.js';
import { CAR_TYPES } from './street/carModel.js';
import { PERSON_LOOKS } from './street/personModel.js';
import { createStreetLifeMaterials } from './street/streetMaterials.js';
import { Pool } from './street/pool.js';
import { CAR_COUNT, Cars } from './street/cars.js';
import { PEOPLE_COUNT, People } from './street/people.js';
import { groundHeightAt } from './cityLayout.js';

const CAR_NEAR = 70; // metres: full model inside, simple one outside
const CAR_FAR = 1400;
const MAN_NEAR = 30;
const MAN_FAR = 320;
const CHUTES = 40;
const HIP = 0.92; // metres above the heels
const CAR_ATTRS = { iColor: 3, iLight: 4 };
const MAN_ATTRS = { iAnim: 4, iTop: 3, iLow: 3, iSkin: 3, iHair: 3, iGlow: 1 };

const M = new THREE.Matrix4();
const S = new THREE.Vector3();
const P = new THREE.Vector3();
const K = new THREE.Vector3();
const Q = new THREE.Quaternion();
const ONE = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

export class Traffic {
  /** hooks: crash(at, speed), splash(at, speed), honk(at) */
  constructor(scene, hooks) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.cars = new Cars(hooks);
    this.people = new People(hooks);
    this.mats = createStreetLifeMaterials();
    this.buildPools();
  }

  buildPools() {
    const { mats } = this;
    const add = (pool) => {
      this.group.add(pool.mesh);
      return pool;
    };
    this.carNear = CAR_TYPES.map((t) => add(new Pool(t.near(), mats.car, 260, CAR_ATTRS, mats.carDepth)));
    this.carFar = CAR_TYPES.map((t) => add(new Pool(t.far(), mats.car, CAR_COUNT, CAR_ATTRS)));
    this.manNear = PERSON_LOOKS.map((l) => add(new Pool(l.near(), mats.person, 260, MAN_ATTRS, mats.personDepth)));
    this.manFar = PERSON_LOOKS.map((l) => add(new Pool(l.far(), mats.person, PEOPLE_COUNT, MAN_ATTRS)));
    const patch = new THREE.BufferGeometry();
    patch.setAttribute('position', new THREE.Float32BufferAttribute([-3, 0, 13, 3, 0, 13, -3, 0, -7, 3, 0, -7], 3));
    patch.setIndex([0, 1, 2, 1, 3, 2]);
    this.decals = add(new Pool(patch, mats.decal, 900, { iShade: 4 }));
    this.decals.mesh.renderOrder = 5;
    const dome = new THREE.SphereGeometry(1.9, 24, 8, 0, Math.PI * 2, 0, Math.PI * 0.42);
    this.canopies = add(new Pool(dome, mats.canopy, CHUTES, { iColor: 3 }, mats.carDepth));
    this.heads = this.lamps([5.0, 4.2, 3.0], 0.8);
    this.tails = this.lamps([4.6, 0.2, 0.12], 0.62);
  }

  /** Two glowing points per car. */
  lamps(color, size) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CAR_COUNT * 6), 3).setUsage(THREE.DynamicDrawUsage));
    const p = new THREE.Points(geo, createGlowPoints(color, size, U.uLamps));
    p.frustumCulled = false;
    p.renderOrder = 21;
    this.group.add(p);
    return p;
  }

  get casters() {
    return [...this.carNear, ...this.manNear, this.canopies].map((p) => p.mesh);
  }

  setCity(layout) {
    this.layout = layout;
    this.cars.setCity(layout, makeRng(layout.def.seed + 99));
    this.people.setCity(layout, makeRng(layout.def.seed + 177));
  }

  /** Move everyone. ctx: { player, eye, time } */
  update(dt, ctx) {
    if (!this.layout) return;
    const full = { ...ctx, cars: this.cars, inRoad: this.people.inRoad() };
    this.cars.update(dt, full);
    this.people.update(dt, full);
  }

  // ---- drawing ----
  draw(camera) {
    if (!this.layout) return;
    const all = [...this.carNear, ...this.carFar, ...this.manNear, ...this.manFar, this.decals, this.canopies];
    all.forEach((p) => p.begin());
    const eye = camera.position;
    const fwd = camera.getWorldDirection(new THREE.Vector3());
    this.cars.list.forEach((car, i) => this.drawCar(car, i, eye, fwd));
    this.people.list.forEach((m) => this.drawPerson(m, eye, fwd));
    all.forEach((p) => p.end());
    this.heads.geometry.attributes.position.needsUpdate = true;
    this.tails.geometry.attributes.position.needsUpdate = true;
  }

  drawCar(car, i, eye, fwd) {
    const d = P.subVectors(car.pos, eye);
    const dist = d.length();
    const behind = d.dot(fwd) < -12;
    const type = CAR_TYPES.indexOf(car.type);
    const lamps = U.uLamps.value;
    const wet = car.body ? car.body.wet : 0;
    const wreck = car.state === 'loose' && !wet && car.free > 0.6;
    const blink = wreck && (car.free * 1.6) % 1 < 0.5 ? 1 : 0; // hazard lights
    const dead = wet > 3;
    const values = { iColor: car.color, iLight: [car.brake, dead ? 0 : lamps, car.glow, blink] };
    M.compose(car.pos, car.quat, ONE);
    if (dist < CAR_NEAR) this.carNear[type].add(M, values);
    else if (!behind && dist < CAR_FAR) this.carFar[type].add(M, values);
    if (dist < 170 && !behind) this.shadeCar(car, dead ? 0 : lamps);
    const put = (points, k, s, y, z) => {
      P.set(s * (car.type.half.x - 0.3), y, z).applyQuaternion(car.quat).add(car.pos);
      points.geometry.attributes.position.setXYZ(i * 2 + k, P.x, dead ? -50 : P.y, P.z);
    };
    [-1, 1].forEach((s, k) => {
      put(this.heads, k, s, 0.68, car.type.len / 2 + 0.04);
      put(this.tails, k, s, 0.78, -car.type.len / 2 - 0.04);
    });
  }

  /** The dark patch under a car, with its headlights in front and tail glow behind. */
  shadeCar(car, lamps) {
    const floor = car.state === 'drive' ? 0 : groundHeightAt(this.layout, car.pos.x, car.pos.z);
    const lift = car.pos.y - floor;
    if (lift > 2.5 || lift < -0.6 || this.cars.inWater(car)) return;
    const nose = P.set(0, 0, 1).applyQuaternion(car.quat);
    Q.setFromAxisAngle(UP, Math.atan2(nose.x, nose.z));
    M.compose(S.set(car.pos.x, floor + 0.03, car.pos.z), Q, ONE);
    const on = lift > 0.5 ? 0 : lamps;
    this.decals.add(M, { iShade: [car.type.half.x, car.type.len / 2, on, on * (0.35 + car.brake)] });
  }

  drawPerson(m, eye, fwd) {
    const d = P.subVectors(m.pos, eye);
    const dist = d.length();
    const held = m.state === 'held';
    if (dist > MAN_FAR || (dist > MAN_NEAR && d.dot(fwd) < 0)) return;
    // tumble round the hips rather than the heels
    const hip = held ? 0 : HIP * m.size * Math.min(1, Math.abs(Math.sin(m.tilt / 2)) * 1.4);
    S.set(0, -hip, 0).applyQuaternion(m.quat).add(m.pos);
    S.y += hip * m.hip;
    M.compose(S, m.quat, K.setScalar(m.size));
    const pool = dist < MAN_NEAR || held ? this.manNear : this.manFar;
    pool[m.look].add(M, { iAnim: [m.phase, m.gait, m.arms, m.curl], iTop: m.top, iLow: m.low, iSkin: m.skin, iHair: m.hair, iGlow: [m.glow] });
    if (dist < 60 && !held && m.state !== 'fall' && m.state !== 'swim') {
      M.compose(S.set(m.pos.x, m.pos.y + 0.025, m.pos.z), Q.setFromAxisAngle(UP, m.yaw), ONE);
      this.decals.add(M, { iShade: [0.3, 0.26, 0, 0] });
    }
    if (m.chute <= 0) return;
    const s = 0.25 + 0.75 * m.chute;
    M.compose(S.set(m.pos.x, m.pos.y + 1.6 + 0.9 * m.chute, m.pos.z), Q.identity(), K.set(s, 0.6 + 0.4 * s, s));
    this.canopies.add(M, { iColor: m.top });
  }
}
