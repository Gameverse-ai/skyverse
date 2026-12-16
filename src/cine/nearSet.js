// Street clutter by the thousand, drawn only close to the camera: the instances in range are packed to the front.
const STEP = 25; // metres the camera travels before the set is sorted out again

export class NearSet {
  constructor(mesh, radius) {
    this.mesh = mesh;
    this.radius = radius;
    this.total = mesh.count;
    mesh.frustumCulled = false;
    const { color, normal, position, uv, ...own } = mesh.geometry.attributes;
    this.arrays = [mesh.instanceMatrix, mesh.instanceColor, ...Object.values(own).filter((a) => a.isInstancedBufferAttribute)].filter(Boolean).map((attr) => ({ attr, all: attr.array.slice() }));
    this.at = null;
  }

  /** Take instance i out of the set, or put it back. */
  hide(i, gone) {
    const { all } = this.arrays[0];
    this.kept ||= all.slice();
    for (let k = 0; k < 12; k++) all[i * 16 + k] = gone ? 0 : this.kept[i * 16 + k];
    this.at = null;
  }

  update(eye) {
    if (this.at && Math.hypot(this.at.x - eye.x, this.at.y - eye.y, this.at.z - eye.z) < STEP) return;
    this.at = { x: eye.x, y: eye.y, z: eye.z };
    const m = this.arrays[0].all;
    const r2 = (this.radius + STEP) ** 2;
    let n = 0;
    for (let i = 0; i < this.total; i++) {
      const dx = m[i * 16 + 12] - eye.x;
      const dy = m[i * 16 + 13] - eye.y;
      const dz = m[i * 16 + 14] - eye.z;
      if (dx * dx + dy * dy + dz * dz > r2) continue;
      for (const { attr, all } of this.arrays) for (let k = 0; k < attr.itemSize; k++) attr.array[n * attr.itemSize + k] = all[i * attr.itemSize + k];
      n++;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.arrays.forEach(({ attr }) => {
      attr.needsUpdate = true;
    });
  }
}
