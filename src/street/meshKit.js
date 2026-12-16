// Small modelling kit: smooth lofts, boxes and bars that merge into one geometry.
// Every vertex carries aPart = (surface type, limb), which the shaders read.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Tag a geometry with its surface type and limb, and keep only what the shaders use. */
export function tag(geo, part, limb = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', g.attributes.position);
  out.setAttribute('normal', g.attributes.normal);
  out.setAttribute('uv', g.attributes.uv || new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  out.setAttribute('aPart', new THREE.BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => (i % 2 ? limb : part)), 2));
  return out;
}

export const merge = (list) => mergeGeometries(list, false);

function signedVolume(p, idx) {
  const v = (i) => new THREE.Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
  let s = 0;
  for (let i = 0; i < idx.length; i += 3) s += v(idx[i]).dot(v(idx[i + 1]).cross(v(idx[i + 2])));
  return s;
}

/**
 * Skin a row of rounded-rectangle rings. axis 'z' or 'y' is the spine.
 * ring: [at, half width, low, high] - low/high are the limits on the remaining axis.
 * square: 2 = ellipse, higher = boxier.
 */
export function loft(axis, rings, { seg = 16, square = 5, x = 0, open = false } = {}) {
  const pos = [];
  rings.forEach(([at, hw, lo, hi]) => {
    for (let i = 0; i < seg; i++) {
      const a = ((i + 0.5) / seg) * Math.PI * 2;
      const pow = (v) => Math.sign(v) * Math.abs(v) ** (2 / square);
      const u = x + pow(Math.cos(a)) * hw;
      const w = (lo + hi) / 2 + (pow(Math.sin(a)) * (hi - lo)) / 2;
      pos.push(...(axis === 'z' ? [u, w, at] : [u, at, w]));
    }
  });
  const idx = [];
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg;
      const a = r * seg + i;
      const b = r * seg + j;
      idx.push(a, b, a + seg, b, b + seg, a + seg);
    }
  }
  if (!open) {
    const last = (rings.length - 1) * seg;
    for (let i = 1; i < seg - 1; i++) idx.push(0, i + 1, i, last, last + i, last + i + 1);
  }
  if (signedVolume(pos, idx) < 0) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

export const ball = (r, x, y, z, s = [1, 1, 1], seg = 10) => new THREE.SphereGeometry(r, seg, Math.max(5, seg - 2)).scale(...s).translate(x, y, z);

/** Square bar between two points. */
export function bar(a, b, t) {
  const p = new THREE.Vector3(...a);
  const q = new THREE.Vector3(...b);
  const g = new THREE.BoxGeometry(t, t, p.distanceTo(q));
  const m = new THREE.Matrix4().lookAt(q, p, new THREE.Vector3(0, 1, 0)).setPosition(p.clone().add(q).multiplyScalar(0.5));
  return g.applyMatrix4(m);
}
