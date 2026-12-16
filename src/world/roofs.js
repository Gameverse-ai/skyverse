// What stands on the roofs: parapets, huts, chimneys, water tanks and the stepped crowns of the tall ones.
import * as THREE from 'three';
import { makeRng } from '../rng.js';

export const KIND = { building: 0, detail: 1, beacon: 2, far: 3, awning: 4 };
export const TRIMS = ['#a3666a', '#5f9aa0', '#d8c09a', '#8e5a86', '#c98a62'];
const MIN_SOLID = 0.42; // thinner than this you brush past

function crownItems(b, color) {
  const K = KIND;
  const y = b.h + 0.7;
  const t = b.h * 0.07;
  return [
    [b.x, y, b.z, b.w * 0.74, t, b.d * 0.74, color, K.building],
    [b.x, y + t, b.z, b.w * 0.5, t * 0.9, b.d * 0.5, color, K.building],
    [b.x, y + t * 1.9, b.z, b.w * 0.26, t * 0.8, b.d * 0.26, color, K.detail],
    [b.x, y + t * 2.7, b.z, 0.5, 17, 0.5, '#8a8480', K.detail],
    [b.x, y + t * 2.7 + 17, b.z, 0.9, 0.9, 0.9, '#ff3a22', K.beacon],
  ];
}

/** Boxes [x, y, z, w, h, d, color, kind] with y at the base, plus the building each one stands on. */
export function roofItems(layout) {
  const rng = makeRng(layout.def.seed + 7);
  const boxes = [];
  const tanks = [];
  const owners = { boxes: [], tanks: [] };
  const claim = (b) => {
    while (owners.boxes.length < boxes.length) owners.boxes.push(b);
    while (owners.tanks.length < tanks.length) owners.tanks.push(b);
  };
  for (const b of layout.buildings) {
    const base = b.tall ? layout.def.towerColor : b.color;
    const rim = rng.chance(0.6) ? new THREE.Color(rng.pick(TRIMS)) : new THREE.Color(base).offsetHSL(0, -0.04, 0.06);
    // parapet: four thin walls, so the roof itself sits in their shade
    const t = 0.45;
    boxes.push([b.x, b.h, b.z - b.d / 2 + t / 2, b.w, 0.9, t, rim, KIND.detail], [b.x, b.h, b.z + b.d / 2 - t / 2, b.w, 0.9, t, rim, KIND.detail]);
    boxes.push([b.x - b.w / 2 + t / 2, b.h, b.z, t, 0.9, b.d, rim, KIND.detail], [b.x + b.w / 2 - t / 2, b.h, b.z, t, 0.9, b.d, rim, KIND.detail]);
    if (b.tall) {
      boxes.push(...crownItems(b, base));
      claim(b);
      continue;
    }
    const clutter = rng.int(1, 4);
    for (let k = 0; k < clutter; k++) {
      const w = rng.range(1.4, Math.max(1.6, Math.min(5.5, b.w * 0.32)));
      const d = rng.range(1.4, Math.max(1.6, Math.min(5.5, b.d * 0.32)));
      const x = b.x + rng.range(-0.5, 0.5) * Math.max(0, b.w - w - 2);
      const z = b.z + rng.range(-0.5, 0.5) * Math.max(0, b.d - d - 2);
      boxes.push([x, b.h, z, w, rng.range(0.9, 3.4), d, rng.chance(0.5) ? '#8d8a86' : rim, KIND.detail]);
    }
    if (rng.chance(0.4)) {
      // brick chimney with clay pots
      const x = b.x + (rng.chance(0.5) ? 1 : -1) * (b.w / 2 - 1.3);
      const z = b.z + rng.range(-0.3, 0.3) * b.d;
      boxes.push([x, b.h, z, 1.1, 3.1, 1.9, '#9a5a44', KIND.detail], [x, b.h + 3.1, z, 1.35, 0.25, 2.15, '#c9a27e', KIND.detail]);
      [-0.6, 0, 0.6].forEach((o) => boxes.push([x, b.h + 3.35, z + o, 0.3, 0.55, 0.3, '#c8743e', KIND.detail]));
    }
    if (rng.chance(0.22) && b.w > 8 && b.d > 8) {
      const x = b.x + rng.range(-0.25, 0.25) * b.w;
      const z = b.z + rng.range(-0.25, 0.25) * b.d;
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([i, j]) => boxes.push([x + i, b.h, z + j, 0.18, 3, 0.18, '#4a4440', KIND.detail]));
      tanks.push([x, b.h + 3, z, 3.2, 3.4, 3.2, '#7a5238', KIND.detail]);
    }
    claim(b);
  }
  return { boxes, tanks, owners };
}


/** Give every building the list of solid things on its roof (b.roof), and keep the items for drawing. */
export function raiseRoofs(layout) {
  const items = roofItems(layout);
  for (const b of layout.buildings) b.roof = [];
  for (const set of ['boxes', 'tanks']) {
    items[set].forEach(([x, y, z, w, h, d, , kind], index) => {
      const b = items.owners[set][index];
      const thin = Math.min(w, d) < MIN_SOLID || kind === KIND.beacon;
      const s = { x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + h, z0: z - d / 2, z1: z + d / 2, shut: 0, b: null, set, index, gone: false };
      if (thin) (b.trinkets ||= []).push(s);
      else b.roof.push(s);
    });
  }
  return { ...layout, roofs: items };
}
