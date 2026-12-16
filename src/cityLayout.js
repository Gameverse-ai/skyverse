// City layout: where each building stands, how tall it is and what is on its roof. Collision is in world/solids.js.
import { makeRng } from './rng.js';
import { raiseRoofs } from './world/roofs.js';

export const MAPS = {
  manhattan: {
    id: 'manhattan',
    name: 'Manhattan',
    seed: 1337,
    grid: 33,
    block: 32,
    street: 9,
    heightScale: 1,
    palette: ['#8c6450', '#a8937a', '#6e564c', '#b8a58c', '#5a5c68', '#84503e', '#8e8078', '#a08468', '#4e5462'],
    towerColor: '#a39a90',
  },
  sunset: {
    id: 'sunset',
    name: 'Gold Coast',
    seed: 90210,
    grid: 27,
    block: 38,
    street: 12,
    heightScale: 0.7,
    palette: ['#b87a5e', '#cda27c', '#a0604e', '#d8b892', '#8a6a62', '#b4684a', '#d0b088', '#946052'],
    towerColor: '#c8a486',
  },
};

export const TOWER = { radius: 4.4, height: 232 };
export const SHORE = 26; // pavement beyond the last block before the water
export const WATER_Y = -1.6;

/** True outside the city's edge, where the river begins. */
export function isWater(layout, x, z) {
  return Math.max(Math.abs(x), Math.abs(z)) > layout.half + SHORE;
}

function buildingHeight(rng, distNorm, scale) {
  const core = Math.max(0, 1 - distNorm);
  let h = rng.range(10, 30) + core * rng.range(5, 35);
  if (rng.chance(0.02 + core * 0.02)) h = rng.range(95, 165);
  return Math.min(h * scale, 180);
}

/** Generate buildings for a map. Returns plain data (no meshes). */
export function generateLayout(mapDef) {
  const rng = makeRng(mapDef.seed);
  const pitch = mapDef.block + mapDef.street;
  const half = (mapDef.grid * pitch) / 2;
  const center = Math.floor(mapDef.grid / 2);
  const buildings = [];

  for (let bx = 0; bx < mapDef.grid; bx++) {
    for (let bz = 0; bz < mapDef.grid; bz++) {
      const x0 = -half + bx * pitch + mapDef.street / 2;
      const z0 = -half + bz * pitch + mapDef.street / 2;
      const distNorm = Math.hypot(bx - center, bz - center) / (mapDef.grid * 0.6);
      if (bx === center && bz === center) continue; // tower plaza
      if (rng.chance(0.04)) continue; // little parks
      const nx = rng.int(1, 3);
      const nz = rng.int(1, 3);
      const lw = mapDef.block / nx;
      const ld = mapDef.block / nz;
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          const inset = rng.range(1, 3);
          const w = lw - inset * 2;
          const d = ld - inset * 2;
          buildings.push({
            x: x0 + lw * (i + 0.5),
            z: z0 + ld * (j + 0.5),
            w,
            d,
            h: buildingHeight(rng, distNorm, mapDef.heightScale),
            color: rng.pick(mapDef.palette),
            tall: false,
          });
        }
      }
    }
  }
  for (const b of buildings) if (b.h > 105) b.tall = true;
  return raiseRoofs({ buildings, half, pitch, def: mapDef, grid: makeGrid(buildings, pitch) });
}

function cellKey(cx, cz) {
  return cx * 4096 + cz;
}

function makeGrid(buildings, cell) {
  const map = new Map();
  buildings.forEach((b, i) => {
    const minx = Math.floor((b.x - b.w / 2) / cell);
    const maxx = Math.floor((b.x + b.w / 2) / cell);
    const minz = Math.floor((b.z - b.d / 2) / cell);
    const maxz = Math.floor((b.z + b.d / 2) / cell);
    for (let cx = minx; cx <= maxx; cx++) {
      for (let cz = minz; cz <= maxz; cz++) {
        const k = cellKey(cx, cz);
        if (!map.has(k)) map.set(k, []);
        map.get(k).push(i);
      }
    }
  });
  return { map, cell };
}

/** Buildings whose cell overlaps the point (x,z). */
export function nearby(layout, x, z) {
  const { map, cell } = layout.grid;
  const cx = Math.floor(x / cell);
  const cz = Math.floor(z / cell);
  const out = new Set();
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const list = map.get(cellKey(cx + i, cz + j));
      if (list) list.forEach((n) => out.add(n));
    }
  }
  return [...out].map((n) => layout.buildings[n]);
}

/** Highest roof under (x,z), counting the tower. */
export function groundHeightAt(layout, x, z) {
  let h = 0;
  for (const b of nearby(layout, x, z)) {
    if (Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2) h = Math.max(h, b.h);
  }
  if (Math.hypot(x, z) <= TOWER.radius) h = Math.max(h, TOWER.height);
  return h;
}
