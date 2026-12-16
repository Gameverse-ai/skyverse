// An instanced mesh that is refilled every frame, so only what is near enough to see gets drawn.
import * as THREE from 'three';

export class Pool {
  /** attrs: { name: size } extra per-instance attributes. */
  constructor(geometry, material, capacity, attrs = {}, depth = null) {
    this.capacity = capacity;
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (depth) this.mesh.userData.depth = depth;
    this.attrs = {};
    Object.entries(attrs).forEach(([name, size]) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, a);
      this.attrs[name] = a;
    });
    this.n = 0;
  }

  begin() {
    this.n = 0;
  }

  /** Returns false when full. values: { name: array } */
  add(matrix, values) {
    if (this.n >= this.capacity) return false;
    matrix.toArray(this.mesh.instanceMatrix.array, this.n * 16);
    for (const name in values) this.attrs[name].array.set(values[name], this.n * this.attrs[name].itemSize);
    this.n++;
    return true;
  }

  end() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    const send = (a, size) => {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * size);
      a.needsUpdate = true;
    };
    send(this.mesh.instanceMatrix, 16);
    Object.values(this.attrs).forEach((a) => send(a, a.itemSize));
  }
}
