// Everything solid, as plain boxes: buildings, what stands on their roofs, and the cells that are left of a
// broken building. All movement goes through here, in steps short enough that nothing can skip a wall.
import { SHORE, TOWER, WATER_Y } from '../cityLayout.js';

/** Faces of a box that are covered by another solid, so nothing is ever pushed out through them. */
export const SHUT = { px: 1, nx: 2, py: 4, ny: 8, pz: 16, nz: 32 };
const STAND = 0.05; // standing exactly on a roof still counts as touching it
const WADE_Y = -2.75; // a hero in the river floats chest deep
const STRIDE = 0.3; // longest move between two checks, metres
const MAX_BREAKS = 6; // walls one body can burst through in a single frame
const FACES = [
  { bit: SHUT.px, n: [1, 0, 0] }, { bit: SHUT.nx, n: [-1, 0, 0] }, { bit: SHUT.py, n: [0, 1, 0] },
  { bit: SHUT.ny, n: [0, -1, 0] }, { bit: SHUT.pz, n: [0, 0, 1] }, { bit: SHUT.nz, n: [0, 0, -1] },
];
const SIDES = FACES.filter((f) => f.n[1] === 0);

const isWet = (layout, x, z) => Math.max(Math.abs(x), Math.abs(z)) > layout.half + SHORE;

/** The tower is an eight-sided cone under a wider cap. */
export function towerRadius(y) {
  if (y > TOWER.height - 3) return TOWER.radius;
  return TOWER.radius * (1.55 - 0.69 * Math.max(0, y / TOWER.height));
}

function wholeBox(b) {
  if (!b.box) b.box = { x0: b.x - b.w / 2, x1: b.x + b.w / 2, y0: 0, y1: b.h, z0: b.z - b.d / 2, z1: b.z + b.d / 2, shut: SHUT.ny, b };
  return b.box;
}

const touches = (s, r) => s.x1 > r.x0 && s.x0 < r.x1 && s.y1 > r.y0 && s.y0 < r.y1 && s.z1 > r.z0 && s.z0 < r.z1;

/** The cells still standing in a broken building, inside region r. */
function cellBoxes(b, r, out) {
  const c = b.cells;
  const box = wholeBox(b);
  const span = (lo, hi, from, size, n) => [Math.max(0, Math.floor((lo - from) / size)), Math.min(n - 1, Math.floor((hi - from) / size))];
  const [i0, i1] = span(r.x0, r.x1, box.x0, c.cw, c.nx);
  const [j0, j1] = span(r.y0, r.y1, 0, c.ch, c.ny);
  const [k0, k1] = span(r.z0, r.z1, box.z0, c.cd, c.nz);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      for (let k = k0; k <= k1; k++) {
        if (!c.solid(i, j, k)) continue;
        let shut = j === 0 ? SHUT.ny : 0;
        for (const { bit, n } of FACES) if (c.solid(i + n[0], j + n[1], k + n[2])) shut |= bit;
        const x0 = box.x0 + i * c.cw;
        const z0 = box.z0 + k * c.cd;
        out.push({ x0, x1: x0 + c.cw, y0: j * c.ch, y1: (j + 1) * c.ch, z0, z1: z0 + c.cd, shut, b });
      }
    }
  }
}

/** Every solid box touching region r = {x0,x1,y0,y1,z0,z1}. */
export function solidsIn(layout, r) {
  const out = [];
  const { map, cell } = layout.grid;
  const seen = new Set();
  for (let cx = Math.floor(r.x0 / cell); cx <= Math.floor(r.x1 / cell); cx++) {
    for (let cz = Math.floor(r.z0 / cell); cz <= Math.floor(r.z1 / cell); cz++) {
      for (const i of map.get(cx * 4096 + cz) || []) {
        if (seen.has(i)) continue;
        seen.add(i);
        const b = layout.buildings[i];
        if (touches(wholeBox(b), r)) {
          if (b.cells) cellBoxes(b, r, out);
          else out.push(b.box);
        }
        if (b.roof && r.y1 > b.h) for (const s of b.roof) if (!s.gone && touches(s, r)) out.push(s);
      }
    }
  }
  return out;
}

export function regionAround(p, reach) {
  return { x0: p.x - reach, x1: p.x + reach, y0: p.y - reach, y1: p.y + reach, z0: p.z - reach, z1: p.z + reach };
}

/** First solid along a ray (dir is unit length). Returns { t, s } or null. Solids round the origin are ignored. */
export function rayHit(layout, o, dir, max, pad = 0) {
  const e = { x: o.x + dir.x * max, y: o.y + dir.y * max, z: o.z + dir.z * max };
  const r = {
    x0: Math.min(o.x, e.x) - pad, x1: Math.max(o.x, e.x) + pad, y0: Math.min(o.y, e.y) - pad,
    y1: Math.max(o.y, e.y) + pad, z0: Math.min(o.z, e.z) - pad, z1: Math.max(o.z, e.z) + pad,
  };
  let best = null;
  for (const s of solidsIn(layout, r)) {
    let t0 = 0;
    let t1 = best ? best.t : max;
    for (const a of ['x', 'y', 'z']) {
      const inv = 1 / (Math.abs(dir[a]) < 1e-6 ? 1e-6 : dir[a]);
      const u = (s[`${a}0`] - pad - o[a]) * inv;
      const v = (s[`${a}1`] + pad - o[a]) * inv;
      t0 = Math.max(t0, Math.min(u, v));
      t1 = Math.min(t1, Math.max(u, v));
      if (t0 > t1) break;
    }
    if (t0 <= t1 && t0 > 0) best = { t: t0, s };
  }
  return best;
}

/** How far each side of box s would have to push a body out, smallest first that is not covered. */
function sideOut(s, x, z, radius) {
  let best = null;
  for (const { bit, n } of SIDES) {
    if (s.shut & bit) continue;
    const depth = n[0] ? (n[0] > 0 ? s.x1 - x : x - s.x0) + radius : (n[2] > 0 ? s.z1 - z : z - s.z0) + radius;
    if (!best || depth < best.depth) best = { n, depth };
  }
  return best;
}

/** Closest way for a ball at c to leave box s, or null when it does not touch. */
function ballOut(s, c, r) {
  const q = { x: Math.min(s.x1, Math.max(s.x0, c.x)), y: Math.min(s.y1, Math.max(s.y0, c.y)), z: Math.min(s.z1, Math.max(s.z0, c.z)) };
  const d = [c.x - q.x, c.y - q.y, c.z - q.z];
  const len = Math.hypot(...d);
  if (len >= r) return null;
  if (len > 1e-4) return { n: d.map((v) => v / len), depth: r - len };
  let best = null;
  for (const { bit, n } of FACES) {
    if (s.shut & bit) continue;
    const depth = (n[0] ? (n[0] > 0 ? s.x1 - c.x : c.x - s.x0) : n[1] ? (n[1] > 0 ? s.y1 - c.y : c.y - s.y0) : n[2] > 0 ? s.z1 - c.z : c.z - s.z0) + r;
    if (!best || depth < best.depth) best = { n, depth };
  }
  return best;
}

const into = (vel, n) => -(vel.x * n[0] + vel.y * n[1] + vel.z * n[2]);

function shove(body, n, depth) {
  const { pos, vel } = body;
  pos.x += n[0] * depth;
  pos.y += n[1] * depth;
  pos.z += n[2] * depth;
  const v = into(vel, n);
  if (v <= 0) return;
  vel.x += n[0] * v;
  vel.y += n[1] * v;
  vel.z += n[2] * v;
}

/** Report a blow. True when the wall gave way and the body should carry on. */
function bursts(body, s, n, res) {
  const speed = into(body.vel, n);
  if (n[1] < 0.5 && (!res.wall || speed > res.wall.speed)) res.wall = { n, speed, s };
  return !!(s.b && body.onBlow && speed > 1 && body.onBlow({ b: s.b, n, speed }));
}

/** The upright part of the body: feet at pos, `height` tall. Returns true when something broke. */
function standOut(body, s, prevY, res) {
  const { pos, vel, radius, height, step } = body;
  if (pos.x + radius <= s.x0 || pos.x - radius >= s.x1 || pos.z + radius <= s.z0 || pos.z - radius >= s.z1) return false;
  if (pos.y > s.y1 + STAND || pos.y + height <= s.y0 + 0.02) return false;
  if (prevY >= s.y1 - step && !(s.shut & SHUT.py)) {
    if (vel.y > 0.5 && pos.y >= s.y1 - STAND) return false; // already on the way up
    if (bursts(body, s, [0, 1, 0], res)) return true;
    pos.y = s.y1;
    if (vel.y < 0) vel.y = 0;
    res.grounded = true;
    return false;
  }
  if (prevY + height <= s.y0 + 0.6 && !(s.shut & SHUT.ny)) {
    if (bursts(body, s, [0, -1, 0], res)) return true;
    if (vel.y > 0) vel.y = 0;
    pos.y = Math.min(pos.y, Math.max(prevY - 0.6, s.y0 - height));
    return false;
  }
  const out = sideOut(s, pos.x, pos.z, radius);
  if (!out || out.depth <= 0) return false;
  if (bursts(body, s, out.n, res)) return true;
  shove(body, out.n, out.depth);
  return false;
}

/** Balls that travel with the body: head and fist in flight, or the car held overhead. */
function ballsOut(body, s, res) {
  for (const b of body.balls) {
    const c = { x: body.pos.x + b.x, y: body.pos.y + b.y, z: body.pos.z + b.z };
    const out = ballOut(s, c, b.r);
    if (!out) continue;
    let { n } = out;
    if (res.grounded) {
      const flat = Math.hypot(n[0], n[2]);
      if (flat < 0.15) continue; // only the ceiling is in the way: walls matter, headroom does not
      n = [n[0] / flat, 0, n[2] / flat];
    }
    if (bursts(body, s, n, res)) return true;
    shove(body, n, out.depth);
  }
  return false;
}

function towerOut(body, prevY, res) {
  const { pos, radius, vel } = body;
  const R = towerRadius(pos.y);
  const r = Math.hypot(pos.x, pos.z);
  if (pos.y > TOWER.height + STAND) return;
  if (r < TOWER.radius + 0.3 && prevY >= TOWER.height - body.step) {
    pos.y = TOWER.height;
    if (vel.y < 0) vel.y = 0;
    res.grounded = true;
    return;
  }
  for (const b of [{ x: 0, y: 0, z: 0, r: radius }, ...body.balls]) {
    const x = pos.x + b.x;
    const z = pos.z + b.z;
    const d = Math.hypot(x, z);
    if (d >= R + b.r || pos.y + b.y - b.r > TOWER.height) continue;
    const n = d > 1e-3 ? [x / d, 0, z / d] : [1, 0, 0];
    if (into(vel, n) > 0) res.wall = { n, speed: into(vel, n), s: null };
    shove(body, n, R + b.r - d);
  }
}

function reachOf(body) {
  return body.balls.reduce((m, b) => Math.max(m, Math.hypot(b.x, b.y, b.z) + b.r), Math.max(body.radius, body.height)) + 1;
}

/**
 * Move a body for dt seconds and keep it out of everything solid. Changes body.pos and body.vel.
 * body: { pos, vel, radius, height, step, balls, onBlow? }
 * onBlow({b, n, speed}) may break the building and return true.
 * Returns { grounded, wet, wall: {n, speed, s} | null }.
 */
export function moveBody(layout, body, dt) {
  const { pos, vel } = body;
  const steps = Math.max(1, Math.ceil((Math.hypot(vel.x, vel.y, vel.z) * dt) / STRIDE));
  const h = dt / steps;
  const reach = reachOf(body);
  const gather = () => solidsIn(layout, regionAround(pos, reach + Math.hypot(vel.x, vel.y, vel.z) * dt));
  let near = gather();
  let breaks = 0;
  let res = { grounded: false, wet: false, wall: null };
  let wall = null;
  for (let i = 0; i < steps; i++) {
    const prevY = pos.y;
    pos.x += vel.x * h;
    pos.y += vel.y * h;
    pos.z += vel.z * h;
    res = { grounded: false, wet: false, wall: null };
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < near.length; k++) {
        if (!standOut(body, near[k], prevY, res) && !ballsOut(body, near[k], res)) continue;
        if (++breaks > MAX_BREAKS) body.onBlow = null;
        near = gather();
        k = -1;
      }
    }
    if (Math.hypot(pos.x, pos.z) < 14) towerOut(body, prevY, res);
    floorOut(layout, body, res);
    if (res.wall && (!wall || res.wall.speed > wall.speed)) wall = res.wall;
  }
  return { ...res, wall };
}

function floorOut(layout, body, res) {
  const { pos, vel } = body;
  const wet = isWet(layout, pos.x, pos.z);
  const floor = wet ? WADE_Y : 0;
  if (pos.y <= floor + STAND) {
    pos.y = floor;
    if (vel.y < 0) vel.y = 0;
    res.grounded = true;
  }
  res.wet = wet && pos.y < WATER_Y;
}

/** True when a ball of radius r at p touches nothing solid. */
export function isFree(layout, p, r) {
  if (p.y < TOWER.height && Math.hypot(p.x, p.z) < towerRadius(p.y) + r) return false;
  return !solidsIn(layout, regionAround(p, r)).some((s) => ballOut(s, p, r));
}
