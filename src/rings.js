// Checkpoint rings for the active course, and short-lived effects (shockwaves, sonic booms).
import * as THREE from 'three';

export const RING_RADIUS = 10;
const TEAL = new THREE.Color('#5fe8d6').multiplyScalar(2.4);
const GOLD = new THREE.Color('#ffb060').multiplyScalar(2.8);

export class Rings {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.items = [];
    this.next = 0;
    this.torusGeo = new THREE.TorusGeometry(RING_RADIUS, 0.34, 12, 96);
    this.discGeo = new THREE.CircleGeometry(RING_RADIUS - 0.6, 40);
    this.beamGeo = new THREE.CylinderGeometry(0.16, 0.16, 1, 8, 1, true).translate(0, 0.5, 0);
  }

  clear() {
    for (const it of this.items) {
      this.group.remove(it.obj);
      it.obj.traverse((o) => o.material && o.material.dispose());
    }
    this.items = [];
    this.next = 0;
  }

  /** points: [{x,y,z}] */
  set(points) {
    this.clear();
    points.forEach((p, i) => {
      const last = i === points.length - 1;
      const color = last ? GOLD : TEAL;
      const obj = new THREE.Group();
      obj.position.set(p.x, p.y, p.z);
      const ring = new THREE.Mesh(this.torusGeo, new THREE.MeshBasicMaterial({ color, transparent: true, fog: false }));
      const disc = new THREE.Mesh(
        this.discGeo,
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false, fog: false }),
      );
      const beam = new THREE.Mesh(
        this.beamGeo,
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false, fog: false }),
      );
      beam.scale.y = 600;
      beam.position.y = RING_RADIUS;
      obj.add(ring, disc, beam);
      const nextP = points[i + 1] || points[i - 1];
      if (nextP) {
        const dir = new THREE.Vector3(nextP.x - p.x, 0, nextP.z - p.z);
        if (i === points.length - 1) dir.negate();
        ring.rotation.y = Math.atan2(dir.x, dir.z);
        disc.rotation.y = ring.rotation.y;
      }
      this.group.add(obj);
      this.items.push({ obj, ring, disc, beam, p: new THREE.Vector3(p.x, p.y, p.z), passed: false, pop: 0 });
    });
    this.refresh();
  }

  refresh() {
    this.items.forEach((it, i) => {
      const isNext = i === this.next;
      const isAfter = i === this.next + 1;
      it.obj.visible = !it.passed && (isNext || isAfter || i > this.next);
      it.ring.material.opacity = isNext ? 1 : isAfter ? 0.45 : 0.18;
      it.disc.material.opacity = isNext ? 0.045 : 0.012;
      it.beam.visible = isNext;
    });
  }

  get target() {
    const it = this.items[this.next];
    return it ? it.p : null;
  }

  get done() {
    return this.items.length > 0 && this.next >= this.items.length;
  }

  /** Check whether the segment a→b passed through the next ring. Returns true on a pass. */
  check(a, b) {
    const it = this.items[this.next];
    if (!it) return false;
    const ab = new THREE.Vector3().subVectors(b, a);
    const len2 = ab.lengthSq();
    const t = len2 > 0 ? THREE.MathUtils.clamp(new THREE.Vector3().subVectors(it.p, a).dot(ab) / len2, 0, 1) : 0;
    const closest = a.clone().addScaledVector(ab, t);
    if (closest.distanceTo(it.p) > RING_RADIUS + 0.5) return false;
    it.passed = true;
    this.next += 1;
    this.refresh();
    return true;
  }

  update(dt, time) {
    this.items.forEach((it, i) => {
      if (i === this.next) {
        const s = 1 + Math.sin(time * 4) * 0.04;
        it.ring.scale.setScalar(s);
      }
    });
  }
}

/** Expanding rings used for landings and sonic booms. */
export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
    this.geo = new THREE.RingGeometry(0.85, 1, 48);
  }

  burst(pos, { color = '#ffedcf', size = 14, life = 0.6, flat = true, facing = null } = {}) {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6), transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, fog: false });
    const mesh = new THREE.Mesh(this.geo, mat);
    mesh.position.copy(pos);
    if (flat) mesh.rotation.x = -Math.PI / 2;
    if (facing) mesh.lookAt(pos.clone().add(facing));
    this.scene.add(mesh);
    this.list.push({ mesh, t: 0, life, size });
  }

  update(dt) {
    this.list = this.list.filter((e) => {
      e.t += dt;
      const k = e.t / e.life;
      if (k >= 1) {
        this.scene.remove(e.mesh);
        e.mesh.material.dispose();
        return false;
      }
      e.mesh.scale.setScalar(1 + e.size * (1 - Math.pow(1 - k, 3)));
      e.mesh.material.opacity = 0.9 * (1 - k);
      return true;
    });
  }
}
