// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MAPS, TOWER, generateLayout } from '../src/cityLayout.js';
import { makeRng } from '../src/rng.js';
import { isFree, solidsIn, regionAround, towerRadius } from '../src/world/solids.js';
import { Damage } from '../src/world/damage.js';
import { Player } from '../src/player.js';
import { RigidBox } from '../src/street/rigidBox.js';
import { People } from '../src/street/people.js';

const IDLE = { forward: 0, right: 0, aim: 0, fly: false, up: false, jumpPressed: false, dive: false, boost: false, punch: false };
const layout = generateLayout(MAPS.manhattan);
const inner = layout.buildings.filter((b) => Math.hypot(b.x, b.z) > 80 && Math.hypot(b.x, b.z) < 500 && b.h > 14);
const inside = (p) => layout.buildings.find((b) => !b.cells && Math.abs(p.x - b.x) < b.w / 2 - 0.02 && Math.abs(p.z - b.z) < b.d / 2 - 0.02 && p.y < b.h - 0.05 && p.y > -1);
const world = (smash = () => false) => ({ layout, bounds: layout.half + 150, smash });

/** Stand in the street beside b, looking at it. Returns the camera yaw that faces the wall. */
function face(p, b, y = 0, gap = 2.4) {
  p.pos.set(b.x + b.w / 2 + gap, y, b.z);
  p.vel.set(0, 0, 0);
  p.grounded = y === 0;
  return Math.PI / 2;
}

test('boosting at full speed never passes through or ends up in a wall, at any frame rate', () => {
  const rng = makeRng(5);
  for (let n = 0; n < 400; n++) {
    const p = new Player();
    p.hero = { ...p.hero, smash: null };
    const b = inner[n % inner.length];
    const a = rng.range(0, Math.PI * 2);
    p.pos.set(b.x + Math.sin(a) * 40, b.h + 8, b.z + Math.cos(a) * 40);
    if (!isFree(layout, p.pos, 2)) continue; // a neighbour stands there
    p.grounded = false;
    p.balls = [{ x: 0, y: 1.2, z: 0, r: 0.4 }];
    const dt = [1 / 20, 1 / 30, 1 / 60][n % 3];
    for (let i = 0; i < 2 / dt; i++) {
      const q = p.pos.clone();
      p.update(dt, { ...IDLE, forward: 1, fly: true, boost: true, aim: -0.5 }, a, world());
      assert.ok(!inside(p.pos), `inside a building at ${p.pos.toArray()}`);
      // sliding round a corner may cut it a little; going through would put metres of the path inside
      const step = p.pos.distanceTo(q);
      let deep = 0;
      for (let k = 1; k < 12; k++) if (inside(q.clone().lerp(p.pos, k / 12))) deep += step / 12;
      assert.ok(deep < 2, `${deep.toFixed(1)} m of the path were inside a building`);
    }
  }
});

test('roof huts, crowns and the wide tower foot are solid', () => {
  const tall = layout.buildings.find((b) => b.tall);
  assert.ok(!isFree(layout, { x: tall.x, y: tall.h + 3, z: tall.z }, 0.4));
  const p = new Player();
  p.pos.set(20, 0, 0);
  for (let i = 0; i < 300; i++) p.update(1 / 60, { ...IDLE, forward: 1 }, Math.PI / 2, world());
  assert.ok(p.pos.x >= towerRadius(0), `stopped at ${p.pos.x}`);
  assert.ok(p.pos.x < TOWER.radius * 2);
});

test('a car overhead stops at the wall, not inside it', () => {
  const b = inner[3];
  const p = new Player();
  const yaw = face(p, b, 0, 6);
  p.load = 'car';
  for (let i = 0; i < 240; i++) {
    p.balls = [-1.4, 0, 1.4].map((k) => ({ x: k, y: 2.9, z: 0, r: 0.95 }));
    p.update(1 / 60, { ...IDLE, forward: 1 }, yaw, world());
  }
  assert.ok(p.pos.x - 1.4 - 0.95 >= b.x + b.w / 2 - 0.02, 'nose of the car is in the wall');
});

test('thrown cars and people stay out of buildings', () => {
  const rng = makeRng(9);
  const people = new People({ splash() {} });
  people.setCity(layout, makeRng(2));
  for (let n = 0; n < 120; n++) {
    const b = inner[(n * 7) % inner.length];
    const a = rng.range(0, Math.PI * 2);
    const from = new THREE.Vector3(b.x + Math.sin(a) * 26, b.h + 12, b.z + Math.cos(a) * 26);
    const v = new THREE.Vector3(-Math.sin(a) * 48, -14, -Math.cos(a) * 48);
    const box = new RigidBox(new THREE.Vector3(0.92, 0.72, 2.3), 1);
    box.pos.copy(from);
    box.vel.copy(v);
    box.spin.set(rng.range(-4, 4), rng.range(-4, 4), rng.range(-4, 4));
    const m = people.list[n];
    people.grab(m);
    m.pos.copy(from);
    people.release(m, v.clone());
    for (let i = 0; i < 240; i++) {
      box.update(1 / 30, layout);
      assert.ok(!inside(box.pos), `car centre inside at ${box.pos.toArray()}`);
      if (m.state !== 'walk') people.moves[m.state].call(people, m, 1 / 30, i / 30);
      assert.ok(!inside(m.pos), `person inside (${m.state}) at ${m.pos.toArray()}`);
    }
  }
});

test('Quarry charges through a building and out of the other side, leaving a tunnel', () => {
  const b = inner.find((x) => x.w > 12 && x.d > 12);
  const damage = new Damage(layout, { changed() {} });
  const p = new Player();
  p.setHero('quarry');
  const yaw = face(p, b, 0, 5);
  let blows = 0;
  const smash = ({ b: hit, dir, depth }) => {
    blows++;
    const r = { x0: p.pos.x - 1.5, x1: p.pos.x + 1.5, y0: p.pos.y + 0.1, y1: p.pos.y + 3.4, z0: p.pos.z - 1.5, z1: p.pos.z + 1.5 };
    return damage.smash(hit, r, dir, depth).length > 0;
  };
  for (let i = 0; i < 240 && p.pos.x > b.x - b.w / 2 - 1.2; i++) p.update(1 / 60, { ...IDLE, forward: 1, boost: true }, yaw, world(smash));
  assert.ok(p.pos.x < b.x - b.w / 2, `got to ${p.pos.x - b.x}`);
  assert.ok(blows >= 2);
  assert.ok(isFree(layout, { x: b.x, y: 1.5, z: p.pos.z }, 0.6), 'the tunnel is open');
  assert.ok(solidsIn(layout, regionAround({ x: b.x, y: 8, z: b.z }, 1)).length > 0, 'the floors above still stand');
  damage.repairAll();
  assert.ok(!isFree(layout, { x: b.x, y: 1.5, z: b.z }, 0.6), 'rebuilt');
});

test('Quarry walking, and Sky Guard at normal speed, are stopped by walls', () => {
  for (const [id, input] of [['quarry', { forward: 1 }], ['guard', { forward: 1, fly: true }]]) {
    const b = inner[8];
    const p = new Player();
    p.setHero(id);
    const yaw = face(p, b, id === 'guard' ? 6 : 0, 12);
    p.grounded = id !== 'guard';
    let broke = false;
    for (let i = 0; i < 180; i++) p.update(1 / 60, { ...IDLE, ...input }, yaw, world(() => (broke = true)));
    assert.equal(broke, false, id);
    assert.ok(p.pos.x >= b.x + b.w / 2, id);
  }
});

test('Kite climbs a wall from the pavement to the roof', () => {
  const b = inner.find((x) => x.h > 25 && x.h < 40 && !x.tall);
  const p = new Player();
  p.setHero('kite');
  const yaw = face(p, b);
  let clung = false;
  for (let i = 0; i < 60 * 8 && p.pos.y < b.h; i++) {
    p.update(1 / 60, { ...IDLE, forward: 1 }, yaw, world());
    clung ||= !!p.cling;
    assert.ok(!inside(p.pos));
  }
  assert.ok(clung);
  assert.ok(p.pos.y >= b.h - 0.1, `reached ${p.pos.y} of ${b.h}`);
});

test('Kite keeps swinging along a street without touching the ground', () => {
  const p = new Player();
  p.setHero('kite');
  const lane = -layout.half + 12 * layout.pitch;
  p.pos.set(lane, 30, lane + 400);
  p.grounded = false;
  const z0 = p.pos.z;
  let lines = 0;
  let low = 99;
  for (let i = 0; i < 60 * 12; i++) {
    p.update(1 / 60, { ...IDLE, forward: 1, fly: true }, 0, world());
    lines += p.drainEvents().filter((e) => e.type === 'line').length;
    low = Math.min(low, p.pos.y);
    assert.ok(p.vel.length() < 80 && !inside(p.pos));
  }
  assert.ok(lines >= 4, `${lines} lines`);
  assert.ok(z0 - p.pos.z > 150, `went ${z0 - p.pos.z} m`);
  assert.ok(low > 0.5, `lowest ${low}`);
});

test('Quarry gains height by leaping again in mid-air', () => {
  const p = new Player();
  p.setHero('quarry');
  p.pos.set(-layout.half + 12 * layout.pitch, 0, 0);
  for (let i = 0; i < 60 * 5; i++) p.update(1 / 60, { ...IDLE, fly: true, aim: 0.8 }, 0, world());
  assert.ok(p.pos.y > 80, `reached ${p.pos.y}`);
});

test('a car left on its nose against a wall falls over', () => {
  const b = inner[8];
  const box = new RigidBox(new THREE.Vector3(0.92, 0.72, 2.3), 1);
  box.pos.set(b.x + b.w / 2 + 0.75, 2.32, b.z);
  box.quat.setFromEuler(new THREE.Euler(Math.PI / 2, Math.PI / 2, 0, 'YXZ'));
  for (let i = 0; i < 600 && !box.asleep; i++) box.update(1 / 60, layout);
  const along = new THREE.Vector3(0, 0, 1).applyQuaternion(box.quat);
  assert.ok(Math.abs(along.y) < 0.6, `still upright: ${along.y}`);
});
