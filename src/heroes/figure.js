// The bodies: one shared skeleton (so every pose works for everyone), three builds and outfits.
import * as THREE from 'three';

const BUILDS = {
  guard: { torso: 1, arm: 1, leg: 1, shoulder: 0.25, hip: 0.095, head: 1.1, cloth: [0.66, 1.42] },
  kite: { torso: 0.88, arm: 0.84, leg: 0.88, shoulder: 0.218, hip: 0.085, head: 1.08, cloth: [0.17, 1.15] },
  quarry: { torso: 1.62, arm: 1.75, leg: 1.5, shoulder: 0.43, hip: 0.15, head: 0.98, cloth: null },
};

export function part(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

function pivot(x, y, z, child) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.add(child);
  return g;
}

/** Smooth limb hanging down from its joint. rings: [distance down, radius]; fat scales the girth. */
function limb(rings, fat = 1, flat = 1) {
  return new THREE.LatheGeometry(rings.map(([d, r]) => new THREE.Vector2(r, -d)).reverse(), 16).scale(fat, 1, fat * flat);
}

function ball(r, mat, x, y, z, sx = 1, sy = 1, sz = 1) {
  const p = part(new THREE.SphereGeometry(r, 18, 14), mat, x, y, z);
  p.scale.set(sx, sy, sz);
  return p;
}

const box = (w, h, d, mat, x, y, z) => part(new THREE.BoxGeometry(w, h, d), mat, x, y, z);

function ring(r, tube, mat, x, y, z, rx = Math.PI / 2) {
  const t = part(new THREE.TorusGeometry(r, tube, 8, 22), mat, x, y, z);
  t.rotation.x = rx;
  return t;
}

/** A faceted lump of rock, the same one every time for the same size. */
function rock(r, mat, x, y, z, sx = 1, sy = 1, sz = 1, turn = 0.4) {
  const p = part(new THREE.DodecahedronGeometry(r, 0), mat, x, y, z);
  p.scale.set(sx, sy, sz);
  p.rotation.set(turn, turn * 2.1, turn * 0.7);
  return p;
}

function face(m, eyes, lips) {
  return [
    ball(0.112, m.skin, 0, 0.03, 0, 0.88, 1.08, 1.0),
    ball(0.078, m.skin, 0, -0.045, 0.022, 0.9, 0.85, 1.0), // jaw
    ball(0.016, m.skin, 0, -0.008, 0.113, 0.8, 1.5, 1.0), // nose
    ball(0.017, eyes, -0.038, 0.029, 0.108, 1.15, 0.5, 0.5),
    ball(0.017, eyes, 0.038, 0.029, 0.108, 1.15, 0.5, 0.5),
    ball(0.02, lips, 0, -0.062, 0.094, 1.1, 0.16, 0.4),
  ];
}

const HEADS = {
  guard: (m, eyes, lips) => [
    ...face(m, eyes, lips),
    ball(0.1, m.boot, 0, 0.028, 0.02, 1.0, 0.32, 0.99), // domino mask
    ball(0.12, m.hair, 0, 0.055, -0.018, 0.93, 1.0, 1.02),
    ball(0.07, m.hair, 0.012, 0.118, 0.05, 1.25, 0.5, 0.85), // swept fringe
  ],
  // hood up, round flying goggles on the brow line, a lock of hair escaping
  kite: (m, eyes, lips) => {
    const goggles = [-1, 1].flatMap((s) => {
      const lens = part(new THREE.CylinderGeometry(0.034, 0.034, 0.022, 18), m.lens, s * 0.042, 0.032, 0.108);
      lens.rotation.x = Math.PI / 2;
      return [lens, ring(0.036, 0.009, m.trim, s * 0.042, 0.032, 0.118, 0)];
    });
    const hood = ball(0.142, m.suit, 0, 0.045, -0.034, 0.95, 1.06, 1.0);
    return [...face(m, eyes, lips), hood, ring(0.112, 0.02, m.cape, 0, 0.03, 0.045, 0.12), ...goggles, ball(0.045, m.hair, 0.028, 0.112, 0.085, 1.5, 0.55, 0.7)];
  },
  // miner's helmet with a lamp, eyebrows, and a beard to be proud of
  quarry: (m, eyes, lips) => {
    const brim = part(new THREE.CylinderGeometry(0.168, 0.172, 0.016, 24), m.trim, 0, 0.076, 0.014);
    const lamp = part(new THREE.CylinderGeometry(0.034, 0.026, 0.04, 16), m.boot, 0, 0.12, 0.128);
    lamp.rotation.x = Math.PI / 2;
    return [
      ...face(m, eyes, lips), ball(0.134, m.trim, 0, 0.078, 0, 0.98, 0.86, 1.04), brim, lamp, ball(0.026, m.glow, 0, 0.12, 0.146, 1, 1, 0.4),
      ball(0.098, m.hair, 0, -0.098, 0.052, 1.0, 1.2, 0.78), ball(0.06, m.hair, 0, -0.2, 0.06, 0.9, 1.3, 0.7),
      ball(0.022, m.hair, -0.04, 0.056, 0.104, 1.5, 0.5, 0.6), ball(0.022, m.hair, 0.04, 0.056, 0.104, 1.5, 0.5, 0.6),
    ];
  },
};

/** What is worn on the trunk. */
const OUTFITS = {
  guard: (m) => {
    // a sunrise: half disc over a horizon bar, with three rays
    const sun = part(new THREE.CylinderGeometry(0.042, 0.042, 0.014, 20, 1, false, Math.PI / 2, Math.PI), m.cape, 0, 0.43, 0.156);
    sun.rotation.x = -Math.PI / 2 - 0.1;
    const rays = [-0.8, 0, 0.8].map((a) => {
      const r = box(0.011, 0.036, 0.012, m.trim, Math.sin(a) * 0.072, 0.432 + Math.cos(a) * 0.072, 0.153);
      r.rotation.z = -a;
      return r;
    });
    return [sun, ...rays, box(0.15, 0.013, 0.014, m.trim, 0, 0.422, 0.157), box(0.085, 0.07, 0.03, m.trim, 0, 0.03, 0.128), ring(0.088, 0.02, m.trim, 0, 0.625, -0.005)];
  },
  // line reel on the back, chest strap, and a thick wrap of scarf
  kite: (m) => {
    const reel = part(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 20), m.boot, 0, 0.36, -0.17);
    reel.rotation.x = Math.PI / 2;
    const strap = box(0.045, 0.56, 0.02, m.boot, 0, 0.34, 0.137);
    strap.rotation.z = 0.62;
    const zip = box(0.014, 0.5, 0.012, m.trim, 0, 0.3, 0.142);
    return [reel, ring(0.072, 0.012, m.glow, 0, 0.36, -0.205, 0), strap, zip, ring(0.098, 0.042, m.cape, 0, 0.65, 0), ring(0.09, 0.034, m.cape, 0, 0.7, 0.012, 1.4)];
  },
  // work bib and braces, coil of rope, rocks for shoulder guards
  quarry: (m) => {
    const braces = [-1, 1].map((s) => {
      const b = box(0.075, 0.5, 0.03, m.suit, s * 0.15, 0.42, 0.232);
      b.rotation.x = -0.12;
      return b;
    });
    return [
      box(0.42, 0.3, 0.05, m.suit, 0, 0.2, 0.2), ...braces, box(0.05, 0.05, 0.04, m.trim, -0.15, 0.33, 0.25), box(0.05, 0.05, 0.04, m.trim, 0.15, 0.33, 0.25),
      rock(0.17, m.stone, -0.44, 0.62, -0.01, 1.1, 0.8, 1.05, 0.5), rock(0.17, m.stone, 0.44, 0.62, -0.01, 1.1, 0.8, 1.05, 1.1), ring(0.13, 0.03, m.rope, 0.3, -0.02, 0.1, 0.3),
    ];
  },
};

function makeArm(kind, build, m, side) {
  const { arm: fat } = build;
  const bare = kind === 'quarry';
  const sleeve = bare ? m.skin : m.suit;
  const upper = part(limb([[0, 0.06], [0.06, 0.076], [0.16, 0.068], [0.29, 0.05], [0.31, 0.03]], fat), sleeve);
  const fore = pivot(0, -0.29, 0, part(limb([[-0.02, 0.03], [0, 0.05], [0.08, 0.057], [0.2, 0.042], [0.25, 0.036]], fat), sleeve));
  if (bare) {
    // gauntlets of raw stone
    fore.add(rock(0.13, m.stone, 0, -0.16, 0, 1.0, 1.25, 1.0, side * 0.6), rock(0.15, m.stone, 0, -0.315, 0.01, 0.95, 0.85, 1.05, side), part(limb([[0.02, 0.066], [0.07, 0.068]], fat), m.trim));
  } else {
    fore.add(part(limb([[0.13, 0.054], [0.2, 0.05], [0.26, 0.044]], fat), m.trim), ball(0.052, kind === 'kite' ? m.boot : m.skin, 0, -0.305, 0.004, 0.8, 1.1, 0.95));
    if (kind === 'kite') fore.add(ring(0.05, 0.012, m.glow, 0, -0.17, 0));
  }
  const g = pivot(side * build.shoulder, 0.53, -0.005, upper);
  g.add(ball(0.082 * fat, sleeve, 0, -0.005, 0, 1, 0.95, 0.95), fore);
  return [g, fore];
}

function makeLeg(kind, build, m, side) {
  const { leg: fat } = build;
  const cloth = kind === 'kite' ? m.boot : m.suit;
  const thigh = part(limb([[-0.03, 0.05], [0.04, 0.1], [0.14, 0.104], [0.3, 0.08], [0.43, 0.06], [0.46, 0.03]], fat), cloth);
  const shin = pivot(0, -0.43, 0, part(limb([[-0.03, 0.03], [0, 0.06], [0.12, 0.068], [0.2, 0.06]], fat), cloth));
  const foot = part(new THREE.SphereGeometry(0.06, 14, 10), m.boot, 0, -0.485, 0.05);
  foot.scale.set(0.85 * fat, 0.72, 2.0 * Math.sqrt(fat));
  const sole = kind === 'kite' ? m.trim : m.boot;
  shin.add(part(limb([[0.15, 0.074], [0.2, 0.07], [0.4, 0.052], [0.49, 0.056]], fat), sole), foot);
  if (kind === 'kite') shin.add(ball(0.062, m.trim, 0, -0.01, 0.02, 0.9, 1.1, 0.8));
  const g = pivot(side * build.hip, -0.03, 0, thigh);
  g.add(shin);
  return [g, shin];
}

/** Returns { parts, head, arms, forearms, legs, shins, cloth: {mesh, w, h} | null }. */
export function buildFigure(kind, mats, eyes, lips) {
  const build = BUILDS[kind];
  const m = mats;
  const chest = [[-0.64, 0.07], [-0.6, 0.16], [-0.52, 0.235], [-0.4, 0.245], [-0.24, 0.2], [-0.1, 0.168], [0, 0.178], [0.08, 0.165], [0.13, 0.08]];
  const torso = part(limb(chest, build.torso, 0.66), kind === 'quarry' ? m.cape : m.suit);
  const belt = part(new THREE.CylinderGeometry(0.183, 0.187, 0.062, 20).scale(build.torso, 1, build.torso * 0.7), kind === 'guard' ? m.trim : m.boot, 0, 0.03, 0);
  const neck = part(limb([[0, 0.06], [0.14, 0.08]], Math.sqrt(build.torso)), m.skin, 0, 0.73, -0.005);
  const head = new THREE.Group();
  head.position.set(0, kind === 'quarry' ? 0.83 : 0.785, kind === 'quarry' ? 0.05 : 0.012);
  head.scale.setScalar(build.head);
  head.add(...HEADS[kind](m, eyes, lips));
  const [armL, foreL] = makeArm(kind, build, m, -1);
  const [armR, foreR] = makeArm(kind, build, m, 1);
  const [legL, shinL] = makeLeg(kind, build, m, -1);
  const [legR, shinR] = makeLeg(kind, build, m, 1);
  let cloth = null;
  if (build.cloth) {
    const [w, h] = build.cloth;
    const mesh = part(new THREE.PlaneGeometry(w, h, kind === 'kite' ? 4 : 14, 26).translate(0, -h / 2, 0), m.cape, 0, kind === 'kite' ? 0.66 : 0.615, kind === 'kite' ? -0.09 : -0.125);
    mesh.frustumCulled = false;
    cloth = { mesh, w, h };
  }
  const parts = [torso, belt, neck, head, ...OUTFITS[kind](m), armL, armR, legL, legR];
  return { parts: cloth ? [...parts, cloth.mesh] : parts, head, armL, armR, foreL, foreR, legL, legR, shinL, shinR, cloth };
}
