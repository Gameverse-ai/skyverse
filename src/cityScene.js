// Turns a city layout into three.js meshes: buildings, rooftops, streets, lamps, water, far skyline, tower.
import * as THREE from 'three';
import { makeRng } from './rng.js';
import { KIND, TRIMS } from './world/roofs.js';
import { Ruins } from './world/ruins.js';
import { SHORE, TOWER, WATER_Y } from './cityLayout.js';
import { makeTowerTop, makeTowerSide } from './textures.js';
import { U, patch } from './cine/shared.js';
import { bar, box, merge, tag } from './street/meshKit.js';
import { createGlowPoints, createSignalPoints } from './cine/cityMaterials.js';
import { createFacadeMaterial } from './cine/facade.js';
import { NearSet } from './cine/nearSet.js';
import { createStreetMaterial, createWaterMaterial } from './cine/ground.js';

const FAR_BUILDINGS = 2200;
const FAR_SHORE = 1480; // where the land across the water begins

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const tmpC = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

/** items: [x, y, z, w, h, d, color, kind] with y at the base. */
function instanced(geometry, material, items) {
  const geo = geometry.clone();
  geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(Float32Array.from(items, (it) => it[7]), 1));
  const mesh = new THREE.InstancedMesh(geo, material, items.length);
  items.forEach(([x, y, z, w, h, d, color, , yaw = 0], i) => {
    tmpM.compose(tmpP.set(x, y, z), tmpQ.setFromAxisAngle(UP, yaw), tmpS.set(w, h, d));
    mesh.setMatrixAt(i, tmpM);
    // keep the picked sRGB numbers: the facade shader does its own toe
    mesh.setColorAt(i, tmpC.set(color).convertLinearToSRGB());
  });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

const boxGeo = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);

/** Ledges, shop cornices, awnings and fire escapes. Too thin to cast city-wide shadows. */
function dressing(layout) {
  const rng = makeRng(layout.def.seed + 53);
  const ledges = [];
  const awnings = [];
  const ladders = [];
  for (const b of layout.buildings) {
    const trim = rng.pick(TRIMS);
    const from = [ledges.length, awnings.length, ladders.length];
    ledges.push([b.x, b.h - 0.5, b.z, b.w + 0.9, 0.42, b.d + 0.9, trim, KIND.detail], [b.x, b.h - 0.95, b.z, b.w + 0.45, 0.45, b.d + 0.45, trim, KIND.detail]);
    ledges.push([b.x, 4.4, b.z, b.w + 0.5, 0.32, b.d + 0.5, trim, KIND.detail]);
    if (b.h > 24 && rng.chance(0.5)) ledges.push([b.x, b.h * 0.62, b.z, b.w + 0.4, 0.4, b.d + 0.4, trim, KIND.detail]);
    const face = rng.int(0, 3); // 0 +z, 1 +x, 2 -z, 3 -x
    const yaw = (face * Math.PI) / 2;
    const wide = face % 2 ? b.d : b.w;
    const out = (face % 2 ? b.w : b.d) / 2;
    const at = (u, d) => [b.x + Math.cos(yaw) * u + Math.sin(yaw) * (out + d), b.z - Math.sin(yaw) * u + Math.cos(yaw) * (out + d)];
    if (rng.chance(0.55)) {
      const [x, z] = at(rng.range(-0.25, 0.25) * wide, 0);
      awnings.push([x, 2.75, z, Math.min(wide * 0.6, rng.range(3, 5.4)), 0.75, 1.15, rng.pick(['#a8323c', '#2f6f74', '#3a3f7a', '#b8662e', '#355a3c']), KIND.awning, yaw]);
    }
    if (!b.tall && b.h > 14 && b.h < 46 && wide > 8 && rng.chance(0.3)) {
      const [x, z] = at(rng.range(-0.2, 0.2) * wide, 0);
      const floors = Math.min(9, Math.floor((b.h - 7) / 3.6));
      for (let f = 0; f < floors; f++) ladders.push([x, 5.4 + f * 3.6, z, f % 2 ? -1 : 1, 1, 1, '#4a4650', KIND.detail, yaw]);
    }
    [ledges, awnings, ladders].forEach((list, i) => {
      for (let n = from[i]; n < list.length; n++) list[n][9] = b;
    });
  }
  return { ledges, awnings, ladders };
}

/** One storey of fire escape: platform, railing and a flight of stairs. */
function ladderGeometry() {
  const parts = [box(3.4, 0.07, 1.05, 0, 0, 0.55), box(3.4, 0.05, 0.05, 0, 0.95, 1.05), box(3.4, 0.04, 0.04, 0, 0.5, 1.05)];
  for (const x of [-1.7, -0.85, 0, 0.85, 1.7]) parts.push(box(0.04, 0.95, 0.04, x, 0.48, 1.05));
  for (const x of [-1.7, 1.7]) parts.push(box(0.05, 0.05, 1.0, x, 0.95, 0.55));
  for (const z of [0.35, 0.85]) parts.push(bar([-1.2, 0, z], [1.2, 3.6, z], 0.07));
  for (let i = 1; i < 9; i++) parts.push(box(0.24, 0.03, 0.5, -1.2 + i * 0.267, i * 0.4, 0.6));
  return merge(parts.map((g) => tag(g, 0)));
}

/** Sloped awning with a short valance, hung from the wall at z = 0. */
function awningGeometry() {
  const p = [[-0.5, 1, 0], [0.5, 1, 0], [0.5, 0.25, 1], [-0.5, 0.25, 1], [-0.5, 0, 1], [0.5, 0, 1]];
  const tri = [0, 3, 2, 0, 2, 1, 3, 4, 5, 3, 5, 2];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap((i) => p[i]), 3));
  g.computeVertexNormals();
  return g;
}

/** Water tank: barrel with a conical hat, unit size. */
function tankGeometry() {
  return new THREE.LatheGeometry([[0.001, 0], [0.5, 0], [0.5, 0.72], [0.56, 0.72], [0.001, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 12);
}

function farItems(layout) {
  const rng = makeRng(layout.def.seed + 31);
  const centres = Array.from({ length: 9 }, () => [rng.range(0, Math.PI * 2), rng.range(1850, 2900)]);
  return Array.from({ length: FAR_BUILDINGS }, () => {
    const [ca, cr] = rng.pick(centres);
    const core = rng.chance(0.55);
    const a = core ? ca + rng.range(-0.22, 0.22) * rng.range(0.2, 1) : rng.range(0, Math.PI * 2);
    const r = core ? cr + rng.range(-300, 620) : FAR_SHORE + 40 + rng.range(0, 1) ** 1.6 * 2000;
    const peak = core ? 1 - Math.min(1, Math.abs(a - ca) / 0.22) : 0;
    const spire = rng.chance(0.07) ? rng.range(80, 210) : 0;
    const h = rng.range(14, 44) + peak * (rng.range(0, 1) ** 2.4 * 190 + spire);
    const w = h > 130 ? rng.range(20, 32) : rng.range(22, 52);
    return [Math.sin(a) * Math.max(r, FAR_SHORE + 40), -0.4, Math.cos(a) * Math.max(r, FAR_SHORE + 40), w, h, w * rng.range(0.8, 1.3), rng.pick(layout.def.palette), KIND.far];
  });
}

function buildTower() {
  const group = new THREE.Group();
  const R = TOWER.radius;
  const H = TOWER.height;
  const std = (o) => patch(new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.1, ...o }));
  const add = (geo, mat, y, ry = Math.PI / 8) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    m.rotation.y = ry;
    group.add(m);
    return m;
  };
  const sideTex = makeTowerSide();
  sideTex.repeat.set(4, 30);
  add(new THREE.CylinderGeometry(R * 0.88, R * 1.6, H - 3, 8, 1, true), std({ map: sideTex }), (H - 3) / 2);
  add(new THREE.CylinderGeometry(R * 0.99, R * 0.95, 0.5, 8, 1, true), patch(new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 1.9, 0.6) })), H - 2.2);
  const brass = std({ color: '#b98a4e', roughness: 0.42, metalness: 0.25 });
  add(new THREE.CylinderGeometry(R, R * 0.98, 1.2, 8), brass, H - 0.6);
  const top = add(new THREE.CircleGeometry(R, 8), std({ map: makeTowerTop(), roughness: 0.8 }), H + 0.02, 0);
  top.rotation.set(-Math.PI / 2, 0, Math.PI / 8);
  const rim = add(new THREE.TorusGeometry(R - 0.08, 0.1, 6, 8), brass, H + 0.1, 0);
  rim.rotation.set(Math.PI / 2, 0, Math.PI / 8);
  return group;
}

function buildLamps(layout) {
  const { half, pitch, def } = layout;
  const pts = [];
  const off = def.street / 2 + 0.2;
  for (let k = 0; k <= def.grid; k++) {
    const line = -half + k * pitch;
    for (let j = 0; j < def.grid * 2; j++) {
      const along = -half + (j + 0.5) * pitch * 0.5;
      const side = (j + k) % 2 ? off : -off;
      pts.push(line + side, 5.6, along, along, 5.6, line + side);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const points = new THREE.Points(geo, createGlowPoints([4.6, 2.3, 0.85], 0.95, U.uLamps));
  points.frustumCulled = false;
  points.renderOrder = 20;
  const poles = [];
  for (let i = 0; i < pts.length; i += 3) poles.push([pts[i], 0, pts[i + 2], 0.13, 5.6, 0.13, '#8f8a96', KIND.detail]);
  return { points, poles };
}

/** Two posts at every crossing, each with a head for either street. */
function buildSignals(layout) {
  const { half, pitch, def } = layout;
  const off = def.street / 2 + 0.35;
  const posts = [];
  const pos = [];
  const lamp = [];
  for (let kx = 0; kx <= def.grid; kx++) {
    for (let kz = 0; kz <= def.grid; kz++) {
      for (const s of [-1, 1]) {
        const x = -half + kx * pitch + s * off;
        const z = -half + kz * pitch + s * off;
        posts.push([x, 0, z, 0.13, 4.6, 0.13, '#2b2b33', KIND.detail], [x - s * 0.9, 4.5, z, 1.9, 0.09, 0.09, '#2b2b33', KIND.detail]);
        posts.push([x - s * 1.7, 3.95, z, 0.3, 0.62, 0.3, '#1d1c22', KIND.detail], [x, 3.4, z, 0.3, 0.62, 0.3, '#1d1c22', KIND.detail]);
        for (const f of [-0.2, 0.2]) {
          pos.push(x - s * 1.7, 4.26, z + f, x + f, 3.71, z); // just proud of both faces
          lamp.push(1, kx, kz, 0, kx, kz);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aLamp', new THREE.Float32BufferAttribute(lamp, 3));
  const points = new THREE.Points(geo, createSignalPoints());
  points.frustumCulled = false;
  points.renderOrder = 22;
  return { posts, signals: points };
}

/** Stone wall down to the river. */
function quay(layout) {
  const e = layout.half + SHORE;
  const L = e * 2 + 1;
  return [[0, -5, e, L, 5.5, 1], [0, -5, -e, L, 5.5, 1], [e, -5, 0, 1, 5.5, L], [-e, -5, 0, 1, 5.5, L]].map((b) => [...b, '#8d8288', KIND.detail]);
}

function buildGround(layout) {
  const size = (layout.half + SHORE) * 2;
  const street = new THREE.Mesh(new THREE.PlaneGeometry(size, size), createStreetMaterial(layout));
  street.rotation.x = -Math.PI / 2;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), createWaterMaterial());
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER_Y;
  const land = new THREE.Mesh(new THREE.RingGeometry(FAR_SHORE, 4400, 96, 1), patch(new THREE.MeshLambertMaterial({ color: '#3b3a38' })));
  land.rotation.x = -Math.PI / 2;
  land.position.y = -0.4;
  return [street, water, land];
}

/** Build every mesh for a city. `solid` is what casts shadows; `group` is everything. */
export function buildCityScene(layout) {
  const group = new THREE.Group();
  const solid = new THREE.Group();
  const facade = createFacadeMaterial();
  const main = layout.buildings.map((b) => [b.x, 0, b.z, b.w, b.h, b.d, b.tall ? layout.def.towerColor : b.color, KIND.building]);
  const { boxes, tanks } = layout.roofs;
  const walls = instanced(boxGeo(), facade, main);
  const roofs = { boxes: instanced(boxGeo(), facade, boxes), tanks: instanced(tankGeometry(), facade, tanks) };
  solid.add(walls, roofs.boxes, roofs.tanks, buildTower());
  const { points: lamps, poles } = buildLamps(layout);
  const { posts, signals } = buildSignals(layout);
  const { ledges, awnings, ladders } = dressing(layout);
  const cloth = createFacadeMaterial(); // not clone(): that would copy the shared light instead of sharing it
  cloth.side = THREE.DoubleSide;
  const wall = instanced(boxGeo(), facade, quay(layout));
  const small = new THREE.Group();
  const near = [
    new NearSet(instanced(boxGeo(), facade, [...poles, ...posts]), 320),
    new NearSet(instanced(ladderGeometry(), cloth, ladders), 190),
    new NearSet(instanced(awningGeometry(), cloth, awnings), 380),
    new NearSet(instanced(boxGeo(), facade, ledges), 620),
  ];
  small.add(...near.map((n) => n.mesh), signals);
  const ground = [...buildGround(layout), wall];
  group.add(solid, small, instanced(boxGeo(), facade, farItems(layout)), ...ground, lamps);
  const ruins = new Ruins({ layout, facade, walls, roofs, dress: [{ set: near[3], items: ledges, kind: 'ledge' }, { set: near[2], items: awnings, kind: 'awning' }, { set: near[1], items: ladders, kind: 'ladder' }] });
  group.add(ruins.group);
  const dispose = () =>
    group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (!o.material) return;
      if (o.material.map) o.material.map.dispose();
      o.material.dispose();
    });
  return { group, solid, ground, near, ruins, dispose };
}
