// Breaking buildings: a building that gets hit is divided into room-sized cells, and blows take cells away.
// What is left is what you see (ruins.js) and what you bump into (solids.js): the same cells for both.
const CELL = { wide: 3.4, high: 3.7 };
const TRIM = 0.3; // a cell that is only brushed against stays up
const KEEP = 24; // broken buildings kept at once; beyond that the farthest is rebuilt
const REPAIR_AT = 140; // metres from the camera before a rebuild can go unnoticed

class Cells {
  constructor(b) {
    this.b = b;
    this.nx = Math.max(1, Math.round(b.w / CELL.wide));
    this.ny = Math.max(1, Math.round(b.h / CELL.high));
    this.nz = Math.max(1, Math.round(b.d / CELL.wide));
    this.cw = b.w / this.nx;
    this.ch = b.h / this.ny;
    this.cd = b.d / this.nz;
    this.open = new Set();
  }

  key(i, j, k) {
    return i + this.nx * (j + this.ny * k);
  }

  inside(i, j, k) {
    return i >= 0 && j >= 0 && k >= 0 && i < this.nx && j < this.ny && k < this.nz;
  }

  solid(i, j, k) {
    return this.inside(i, j, k) && !this.open.has(this.key(i, j, k));
  }

  isOpen(i, j, k) {
    return this.inside(i, j, k) && this.open.has(this.key(i, j, k));
  }

  /** Take away every standing cell that region r reaches into. Returns their centres. */
  carve(r) {
    const { b } = this;
    const range = (lo, hi, from, size, n) => [Math.max(0, Math.floor((lo + TRIM - from) / size)), Math.min(n - 1, Math.floor((hi - TRIM - from) / size))];
    const x0 = b.x - b.w / 2;
    const z0 = b.z - b.d / 2;
    const [i0, i1] = range(r.x0, r.x1, x0, this.cw, this.nx);
    const [j0, j1] = range(r.y0, r.y1, 0, this.ch, this.ny);
    const [k0, k1] = range(r.z0, r.z1, z0, this.cd, this.nz);
    const gone = [];
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        for (let k = k0; k <= k1; k++) {
          if (!this.solid(i, j, k)) continue;
          this.open.add(this.key(i, j, k));
          gone.push({ x: x0 + (i + 0.5) * this.cw, y: (j + 0.5) * this.ch, z: z0 + (k + 0.5) * this.cd });
        }
      }
    }
    return gone;
  }
}

export class Damage {
  /** hooks: changed(b) after a building was broken or rebuilt */
  constructor(layout, hooks) {
    this.layout = layout;
    this.hooks = hooks;
    this.broken = new Set();
    this.dirty = new Set();
  }

  /**
   * Break building b: region r, swept `depth` metres along dir. Returns the centres of the cells that went.
   */
  smash(b, r, dir, depth) {
    const fresh = !b.cells;
    const cells = b.cells || new Cells(b);
    const gone = [];
    for (let t = 0; ; t = Math.min(depth, t + 1)) {
      const at = { x0: r.x0 + dir.x * t, x1: r.x1 + dir.x * t, y0: r.y0 + dir.y * t, y1: r.y1 + dir.y * t, z0: r.z0 + dir.z * t, z1: r.z1 + dir.z * t };
      gone.push(...cells.carve(at));
      if (t >= depth) break;
    }
    if (!gone.length) return gone;
    if (fresh) b.cells = cells;
    this.broken.add(b);
    this.dirty.add(b);
    this.dropRoof(b);
    return gone;
  }

  /** Whatever stood on a part of the roof that is gone, goes too. */
  dropRoof(b) {
    const c = b.cells;
    const top = c.ny - 1;
    for (const s of [...b.roof, ...(b.trinkets || [])]) {
      const i = [s.x0, (s.x0 + s.x1) / 2, s.x1].map((x) => Math.floor((x - (b.x - b.w / 2)) / c.cw));
      const k = [s.z0, (s.z0 + s.z1) / 2, s.z1].map((z) => Math.floor((z - (b.z - b.d / 2)) / c.cd));
      if (i.some((a) => k.some((e) => c.isOpen(a, top, e)))) s.gone = true;
    }
  }

  repair(b) {
    b.cells = null;
    for (const s of [...b.roof, ...(b.trinkets || [])]) s.gone = false;
    this.broken.delete(b);
    this.dirty.delete(b);
    this.hooks.changed(b);
  }

  repairAll() {
    [...this.broken].forEach((b) => this.repair(b));
  }

  /** Once a frame: redraw what changed, and quietly rebuild what is far away when there is too much. */
  tick(eye) {
    this.dirty.forEach((b) => this.hooks.changed(b));
    this.dirty.clear();
    if (this.broken.size <= KEEP) return;
    const far = [...this.broken].map((b) => ({ b, d: Math.hypot(b.x - eye.x, b.z - eye.z) })).sort((p, q) => q.d - p.d)[0];
    if (far.d > REPAIR_AT) this.repair(far.b);
  }
}
