// Cars built from lofted shells: sedan, taxi, hatchback and delivery van. Origin on the road, nose toward +z.
import * as THREE from 'three';
import { bar, ball, box, loft, merge, tag } from './meshKit.js';
import { SIGN_CELLS } from './signs.js';

export const PART = { paint: 0, glass: 1, rubber: 2, chrome: 3, head: 4, tail: 5, sign: 6, plate: 7 };

const SEDAN = {
  len: 4.6, halfW: 0.92, roof: 1.43,
  body: [[-2.3, 0.74, 0.4, 0.74], [-2.24, 0.84, 0.32, 0.9], [-2.0, 0.9, 0.27, 0.96], [-1.2, 0.92, 0.24, 0.97], [0.9, 0.92, 0.24, 0.95], [1.5, 0.91, 0.25, 0.9], [2.1, 0.86, 0.29, 0.8], [2.27, 0.76, 0.36, 0.68]],
  cabin: [[0.9, 0.82, -1.55, 1.05], [1.0, 0.8, -1.48, 0.94], [1.36, 0.66, -0.98, 0.3]],
  lid: [[1.35, 0.67, -1.0, 0.32], [1.4, 0.66, -0.97, 0.28], [1.43, 0.56, -0.8, 0.14]],
  posts: [[1.0, 0.26], [-0.28, -0.3], [-1.48, -0.94]],
  wheels: [-1.4, 1.42], lampY: 0.66, tailY: 0.74, mirrorZ: 0.72,
};
const HATCH = {
  ...SEDAN, len: 4.1, halfW: 0.9, roof: 1.5,
  body: [[-2.04, 0.76, 0.4, 0.8], [-1.98, 0.85, 0.3, 0.95], [-1.2, 0.9, 0.24, 1.0], [0.8, 0.9, 0.24, 0.97], [1.5, 0.87, 0.26, 0.88], [1.92, 0.8, 0.32, 0.76], [2.05, 0.7, 0.38, 0.66]],
  cabin: [[0.94, 0.81, -1.95, 0.98], [1.04, 0.79, -1.9, 0.86], [1.43, 0.66, -1.5, 0.25]],
  lid: [[1.42, 0.67, -1.54, 0.27], [1.47, 0.66, -1.5, 0.22], [1.5, 0.56, -1.3, 0.08]],
  posts: [[0.92, 0.22], [-0.35, -0.38], [-1.86, -1.46]], wheels: [-1.25, 1.28], mirrorZ: 0.62, tailY: 0.82,
};
const VAN = {
  len: 5.6, halfW: 1.04, roof: 2.5,
  body: [[-2.8, 0.98, 0.42, 2.42], [-2.76, 1.02, 0.34, 2.48], [-2.4, 1.04, 0.3, 2.5], [0.9, 1.04, 0.28, 2.5], [1.16, 1.02, 0.28, 2.3], [1.75, 1.0, 0.28, 1.34], [2.5, 0.96, 0.3, 1.12], [2.76, 0.86, 0.38, 0.92]],
  cabin: [[1.2, 0.98, 0.62, 1.98], [1.34, 0.97, 0.62, 1.82], [2.12, 0.88, 0.62, 1.3]],
  lid: null, posts: [[1.94, 1.34]], wheels: [-1.75, 1.8], lampY: 0.76, tailY: 1.0, mirrorZ: 1.62,
};

function wheels(spec, detail) {
  const out = [];
  const seg = detail ? 18 : 7;
  for (const z of spec.wheels) {
    for (const s of [-1, 1]) {
      const cyl = (r, w, x, part) => tag(new THREE.CylinderGeometry(r, r, w, seg).rotateZ(Math.PI / 2).translate(s * x, 0.33, z), part);
      out.push(cyl(0.33, 0.22, spec.halfW - 0.1, PART.rubber));
      if (!detail) continue;
      out.push(cyl(0.41, 0.06, spec.halfW - 0.045, PART.rubber)); // dark arch behind the tyre
      out.push(cyl(0.2, 0.03, spec.halfW + 0.015, PART.chrome), cyl(0.07, 0.05, spec.halfW + 0.02, PART.rubber));
    }
  }
  return out;
}

function trimParts(spec) {
  const w = spec.halfW;
  const f = spec.len / 2;
  const out = [
    tag(loft('z', [[f - 0.18, w * 0.98, 0.3, 0.46], [f + 0.02, w * 0.9, 0.31, 0.45]], { square: 4 }), PART.rubber),
    tag(loft('z', [[-f - 0.02, w * 0.9, 0.31, 0.47], [-f + 0.18, w * 0.98, 0.3, 0.48]], { square: 4 }), PART.rubber),
    tag(box(0.9, 0.16, 0.04, 0, spec.lampY - 0.02, f - 0.06), PART.rubber), // grille
    tag(box(0.94, 0.02, 0.05, 0, spec.lampY + 0.07, f - 0.06), PART.chrome),
    tag(box(0.48, 0.14, 0.03, 0, spec.tailY - 0.17, -f - 0.005), PART.plate),
    tag(box(0.2, 0.03, 0.03, 0, spec.tailY + 0.0, -f + 0.0), PART.chrome),
  ];
  for (const s of [-1, 1]) {
    out.push(tag(box(0.34, 0.15, 0.1, s * (w - 0.3), spec.lampY, f - 0.1), PART.head));
    out.push(tag(box(0.46, 0.16, 0.1, s * (w - 0.31), spec.tailY, -f + 0.03), PART.tail));
    out.push(tag(ball(0.1, s * (w + 0.13), 1.03, spec.mirrorZ, [1.25, 0.8, 0.55]), PART.rubber));
    out.push(tag(bar([s * (w - 0.08), 0.96, spec.mirrorZ], [s * (w + 0.1), 1.02, spec.mirrorZ], 0.04), PART.rubber));
  }
  if (!spec.lid) return out;
  for (const s of [-1, 1]) {
    const [y0, x0] = spec.cabin[1];
    const [y1, x1] = spec.cabin[2];
    spec.posts.forEach(([z0, z1], i) => out.push(tag(bar([s * (x0 - 0.075), y0 - 0.06, z0 + (i ? 0.05 : -0.1)], [s * (x1 - 0.085), y1 - 0.02, z1 + (i ? 0.04 : -0.07)], 0.06), PART.paint)));
    for (const z of [0.1, -1.0]) out.push(tag(box(0.03, 0.03, 0.17, s * w, 0.8, z), PART.chrome));
  }
  return out;
}

/** Roof board: a wedge with an advert on each flank and TAXI at both ends. */
function taxiSign(y) {
  const quad = (pts, cell) => {
    const [u0, v0, u1, v1] = cell;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    return tag(g, PART.sign);
  };
  const L = 0.62;
  const B = 0.2;
  const T = 0.05;
  const h = y + 0.36;
  const c = -0.35;
  return [
    tag(box(0.46, 0.04, 1.34, 0, y + 0.01, c), PART.rubber),
    tag(box(0.1, 0.03, 1.28, 0, h, c), PART.rubber),
    quad([[B, y, c + L], [B, y, c - L], [T, h, c - L], [T, h, c + L]], SIGN_CELLS.ad),
    quad([[-B, y, c - L], [-B, y, c + L], [-T, h, c + L], [-T, h, c - L]], SIGN_CELLS.ad),
    quad([[-B, y, c + L], [B, y, c + L], [T, h, c + L], [-T, h, c + L]], SIGN_CELLS.taxi),
    quad([[B, y, c - L], [-B, y, c - L], [-T, h, c - L], [T, h, c - L]], SIGN_CELLS.taxi),
  ];
}

function build(spec, detail, taxi = false) {
  const seg = detail ? 20 : 8;
  const body = detail ? spec.body : spec.body.filter((_, i) => i % 2 === 0 || i === spec.body.length - 1);
  const parts = [tag(loft('z', body, { seg, square: spec.lid ? 4.2 : 9 }), PART.paint), tag(loft('y', spec.cabin, { seg, square: 6 }), PART.glass), ...wheels(spec, detail)];
  if (spec.lid) parts.push(tag(loft('y', spec.lid, { seg, square: 6 }), PART.paint));
  if (detail) parts.push(...trimParts(spec));
  if (detail && taxi) parts.push(...taxiSign(spec.roof));
  else if (taxi) parts.push(tag(box(0.3, 0.3, 1.2, 0, spec.roof + 0.16, -0.35), PART.rubber));
  return merge(parts);
}

const type = (id, label, spec, taxi) => ({
  id, label, len: spec.len, half: new THREE.Vector3(spec.halfW, spec.roof / 2, spec.len / 2), mass: spec === VAN ? 1.7 : 1,
  near: () => build(spec, true, taxi), far: () => build(spec, false, taxi),
});

export const CAR_TYPES = [type('sedan', 'car', SEDAN), type('taxi', 'taxi', SEDAN, true), type('hatch', 'car', HATCH), type('van', 'van', VAN)];
