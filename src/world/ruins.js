// Draws broken buildings. An untouched building is one box in a big batch; a broken one leaves the batch and gets
// its own shell with ragged holes (same facade shader, so nothing else about it changes) and the rooms behind them.
import * as THREE from 'three';
import { makeRng } from '../rng.js';
import { RoomMesh, SURF, createInteriorMaterial } from './interior.js';
import { KIND } from './roofs.js';

const TEETH = 5; // points along each broken edge
const BITE = [0.1, 0.6]; // how far the ragged edge reaches into the hole, metres
const THICK = 0.34; // outer wall thickness shown at the break
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** The five outer faces. u runs across, v up (or along z on the roof). cell(u, v) gives the cell behind it. */
function outerFaces(b, c) {
  const at = (x, y, z) => [b.x + x, y, b.z + z];
  const w = b.w / 2;
  const d = b.d / 2;
  return [
    { n: [0, 0, 1], nu: c.nx, nv: c.ny, du: c.cw, dv: c.ch, cell: (u, v) => [u, v, c.nz - 1], p: (u, v) => at(u - w, v, d) },
    { n: [0, 0, -1], nu: c.nx, nv: c.ny, du: c.cw, dv: c.ch, cell: (u, v) => [u, v, 0], p: (u, v) => at(u - w, v, -d) },
    { n: [1, 0, 0], nu: c.nz, nv: c.ny, du: c.cd, dv: c.ch, cell: (u, v) => [c.nx - 1, v, u], p: (u, v) => at(w, v, u - d) },
    { n: [-1, 0, 0], nu: c.nz, nv: c.ny, du: c.cd, dv: c.ch, cell: (u, v) => [0, v, u], p: (u, v) => at(-w, v, u - d) },
    { n: [0, 1, 0], nu: c.nx, nv: c.nz, du: c.cw, dv: c.cd, roof: true, cell: (u, v) => [u, c.ny - 1, v], p: (u, v) => at(u - w, b.h, v - d) },
  ];
}

class Shell {
  constructor(b) {
    this.b = b;
    this.pos = [];
    this.nor = [];
  }

  /** Corners in world metres, stored in the unit box the facade shader expects. */
  quad(p, n) {
    const { b } = this;
    const e1 = p[1].map((v, i) => v - p[0][i]);
    const e2 = p[2].map((v, i) => v - p[0][i]);
    const turn = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2];
    for (const i of turn >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
      this.pos.push((p[i][0] - b.x) / b.w, p[i][1] / b.h, (p[i][2] - b.z) / b.d);
      this.nor.push(...n);
    }
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array([KIND.building]), 1));
    return g;
  }
}

/** Broken edges of one open cell on a face: facade teeth reaching into the hole, brick behind them. */
function raggedEdge(face, u, v, c, shell, rooms, day) {
  const { du, dv, n } = face;
  const solid = (a, e) => a >= 0 && e >= 0 && a < face.nu && e < face.nv && c.solid(...face.cell(a, e));
  const edges = [
    { on: solid(u - 1, v), at: (t, o) => [u * du + o, (v + t) * dv] },
    { on: solid(u + 1, v), at: (t, o) => [(u + 1) * du - o, (v + t) * dv] },
    { on: solid(u, v + 1), at: (t, o) => [(u + t) * du, (v + 1) * dv - o] },
    { on: solid(u, v - 1), at: (t, o) => [(u + t) * du, v * dv + o * 0.45] },
  ];
  edges.forEach(({ on, at }, side) => {
    if (!on) return;
    const rng = makeRng((u * 73 + v * 911 + side * 37 + Math.round(face.p(0, 0)[0] * 10)) >>> 0);
    const teeth = Array.from({ length: TEETH + 1 }, () => rng.range(...BITE));
    for (let i = 0; i < TEETH; i++) {
      const t0 = i / TEETH;
      const t1 = (i + 1) / TEETH;
      const outer0 = face.p(...at(t0, 0));
      const outer1 = face.p(...at(t1, 0));
      const tip0 = face.p(...at(t0, teeth[i]));
      const tip1 = face.p(...at(t1, teeth[i + 1]));
      shell.quad([outer0, outer1, tip1, tip0], n);
      const back = (p) => p.map((x, k) => x - n[k] * THICK);
      const a = new THREE.Vector3(...tip1).sub(new THREE.Vector3(...tip0));
      const m = a.cross(new THREE.Vector3(...n)).normalize().toArray();
      rooms.quad([tip0, tip1, back(tip1), back(tip0)], m, [[t0 * du, 0], [t1 * du, 0], [t1 * du, THICK], [t0 * du, THICK]], SURF.brick, day);
      rooms.quad([back(outer0), back(outer1), back(tip1), back(tip0)], n.map((x) => -x), [[t0 * du, 0], [t1 * du, 0], [t1 * du, teeth[i + 1]], [t0 * du, teeth[i]]], SURF.brick, day);
    }
  });
}

/** Walls, floor and ceiling round one open cell, wherever its neighbour still stands. */
function roomSides(b, c, [i, j, k], rooms, day) {
  const x0 = b.x - b.w / 2 + i * c.cw;
  const x1 = x0 + c.cw;
  const z0 = b.z - b.d / 2 + k * c.cd;
  const z1 = z0 + c.cd;
  const y0 = j * c.ch;
  const y1 = y0 + c.ch;
  const wall = (p, q, n, len) => rooms.quad([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], n, [[0, 0], [len, 0], [len, c.ch], [0, c.ch]], SURF.wall, day);
  if (c.solid(i - 1, j, k)) wall([x0, z0], [x0, z1], [1, 0, 0], c.cd);
  if (c.solid(i + 1, j, k)) wall([x1, z0], [x1, z1], [-1, 0, 0], c.cd);
  if (c.solid(i, j, k - 1)) wall([x0, z0], [x1, z0], [0, 0, 1], c.cw);
  if (c.solid(i, j, k + 1)) wall([x0, z1], [x1, z1], [0, 0, -1], c.cw);
  const flat = (y, n, surf) => rooms.quad([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], n, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], surf, day);
  const grounded = j === 0 || c.solid(i, j - 1, k);
  if (grounded) flat(y0 + 0.03, [0, 1, 0], SURF.floor);
  if (c.solid(i, j + 1, k)) flat(y1, [0, -1, 0], SURF.ceiling);
  if (!grounded) return;
  const rng = makeRng((i * 31 + j * 1009 + k * 7919 + Math.round(b.x * 7)) >>> 0);
  const lumps = rng.int(3, 7);
  for (let a = 0; a < lumps; a++) {
    const s = rng.range(0.14, 0.5);
    rooms.lump(rng.range(x0 + 0.4, x1 - 0.4), y0 + s * 0.25, rng.range(z0 + 0.4, z1 - 0.4), s * rng.range(0.9, 1.7), s * 0.7, s, rng.range(0, 6), day);
  }
}

export class Ruins {
  /** parts: { layout, facade, walls, roofs: {boxes, tanks}, dress: [{set, items, kind}] } */
  constructor(parts) {
    Object.assign(this, parts);
    this.group = new THREE.Group();
    this.inside = createInteriorMaterial();
    this.meshes = new Map();
    this.index = new Map(parts.layout.buildings.map((b, i) => [b, i]));
    this.keep = new THREE.Matrix4();
    this.saved = [parts.walls, parts.roofs.boxes, parts.roofs.tanks].map((m) => m.instanceMatrix.array.slice());
    this.dressOf = new Map();
    parts.dress.forEach(({ set, items, kind }) =>
      items.forEach((item, i) => {
        const list = this.dressOf.get(item[9]) || [];
        list.push({ set, i, kind, item });
        this.dressOf.set(item[9], list);
      }),
    );
  }

  hideInstance(mesh, i, gone, saved) {
    mesh.setMatrixAt(i, gone ? ZERO : this.keep.fromArray(saved, i * 16));
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** Redraw building b after it was hit or rebuilt. */
  refresh(b) {
    const old = this.meshes.get(b);
    if (old) {
      this.group.remove(old);
      old.traverse((o) => o.geometry && o.geometry.dispose());
      this.meshes.delete(b);
    }
    const broken = !!b.cells;
    this.hideInstance(this.walls, this.index.get(b), broken, this.saved[0]);
    for (const s of [...b.roof, ...(b.trinkets || [])]) this.hideInstance(this.roofs[s.set], s.index, s.gone, this.saved[s.set === 'boxes' ? 1 : 2]);
    const dress = this.dressOf.get(b) || [];
    dress.forEach((d) => d.set.hide(d.i, broken && (d.kind === 'ledge' || this.overHole(b, d.item))));
    if (broken) this.draw(b, dress.filter((d) => d.kind === 'ledge').map((d) => d.item));
  }

  /** Is the wall behind an awning or fire escape gone? */
  overHole(b, [x, y, z, w]) {
    const c = b.cells;
    const onX = Math.abs(Math.abs(x - b.x) - b.w / 2) < 0.05; // hangs on an x face, so it stretches along z
    const half = Math.max(1.4, w / 2);
    for (const s of [-1, 0, 1]) {
      for (const up of [0.1, 2]) {
        const i = onX ? (x > b.x ? c.nx - 1 : 0) : Math.floor((x + s * half - b.x + b.w / 2) / c.cw);
        const k = onX ? Math.floor((z + s * half - b.z + b.d / 2) / c.cd) : z > b.z ? c.nz - 1 : 0;
        if (c.isOpen(i, Math.floor((y + up) / c.ch), k)) return true;
      }
    }
    return false;
  }

  draw(b, ledges) {
    const c = b.cells;
    const shell = new Shell(b);
    const rooms = new RoomMesh(((b.x * 12.9898 + b.z * 78.233) % 1 + 1) % 1);
    const depthIn = (i, k) => Math.min(i, c.nx - 1 - i, k, c.nz - 1 - k);
    for (const face of outerFaces(b, c)) {
      for (let u = 0; u < face.nu; u++) {
        for (let v = 0; v < face.nv; v++) {
          if (c.solid(...face.cell(u, v))) {
            const { du, dv } = face;
            shell.quad([face.p(u * du, v * dv), face.p((u + 1) * du, v * dv), face.p((u + 1) * du, (v + 1) * dv), face.p(u * du, (v + 1) * dv)], face.n);
          } else raggedEdge(face, u, v, c, shell, rooms, 1);
        }
      }
    }
    for (const key of c.open) {
      const i = key % c.nx;
      const j = Math.floor(key / c.nx) % c.ny;
      const k = Math.floor(key / c.nx / c.ny);
      roomSides(b, c, [i, j, k], rooms, 1 / (1 + depthIn(i, k) * 1.1));
    }
    const out = new THREE.Group();
    const wall = new THREE.InstancedMesh(shell.build(), this.facade, 1);
    const n = this.index.get(b);
    wall.setMatrixAt(0, this.keep.fromArray(this.saved[0], n * 16));
    const tint = new THREE.Color();
    this.walls.getColorAt(n, tint);
    wall.setColorAt(0, tint);
    out.add(wall, new THREE.Mesh(rooms.build(), this.inside));
    const strips = ledges.flatMap((l) => this.ledgeStrips(b, l));
    if (strips.length) out.add(this.stripMesh(strips));
    this.group.add(out);
    this.meshes.set(b, out);
  }

  /** A ledge goes all the way round: keep only the stretches that still have wall behind them. */
  ledgeStrips(b, [, y, , w, h, , color]) {
    const c = b.cells;
    const j = Math.min(c.ny - 1, Math.floor((y + h / 2) / c.ch));
    const proud = (w - b.w) / 2;
    const deep = proud + 0.1;
    const strips = [];
    for (const onX of [false, true]) {
      const n = onX ? c.nz : c.nx;
      const size = onX ? c.cd : c.cw;
      const along = onX ? b.z - b.d / 2 : b.x - b.w / 2;
      for (const s of [-1, 1]) {
        const last = s < 0 ? 0 : (onX ? c.nx : c.nz) - 1;
        const stands = (u) => (onX ? c.solid(last, j, u) : c.solid(u, j, last));
        const off = (onX ? b.x : b.z) + s * ((onX ? b.w : b.d) / 2 + proud - deep / 2);
        for (let u = 0; u < n; u++) {
          if (!stands(u)) continue;
          let e = u;
          while (e + 1 < n && stands(e + 1)) e++;
          const lo = along + u * size - (u === 0 ? proud : 0);
          const hi = along + (e + 1) * size + (e === n - 1 ? proud : 0);
          strips.push(onX ? [off, y, (lo + hi) / 2, deep, h, hi - lo, color] : [(lo + hi) / 2, y, off, hi - lo, h, deep, color]);
          u = e;
        }
      }
    }
    return strips;
  }

  stripMesh(strips) {
    const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(strips.length).fill(KIND.detail), 1));
    const mesh = new THREE.InstancedMesh(geo, this.facade, strips.length);
    const m = new THREE.Matrix4();
    strips.forEach(([x, y, z, w, h, d, color], i) => {
      mesh.setMatrixAt(i, m.makeScale(w, h, d).setPosition(x, y, z));
      mesh.setColorAt(i, new THREE.Color(color).convertLinearToSRGB());
    });
    return mesh;
  }
}
