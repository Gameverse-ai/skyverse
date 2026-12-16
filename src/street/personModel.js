// People: lofted bodies with tagged limbs, so one shader can walk, run, panic and curl thousands of them.
import { ball, box, loft, merge, tag } from './meshKit.js';

export const P = { skin: 0, top: 1, low: 2, shoe: 3, hair: 4, extra: 5 };
const LIMB = { none: 0, legL: 1, legR: 2, armL: 3, armR: 4 };

function limbs(detail, skirt) {
  const seg = detail ? 9 : 5;
  const out = [];
  for (const s of [-1, 1]) {
    const leg = s < 0 ? LIMB.legL : LIMB.legR;
    const arm = s < 0 ? LIMB.armL : LIMB.armR;
    const lx = s * 0.092;
    const ax = s * 0.235;
    const r = (y, w, z = 0) => [y, w, z - w * 1.05, z + w * 1.05];
    out.push(tag(loft('y', [r(0.95, 0.09), r(0.82, 0.095), r(0.55, 0.062), r(0.48, 0.058), r(0.36, 0.062), r(0.1, 0.045)], { seg, square: 2.4, x: lx }), skirt ? P.skin : P.low, leg));
    out.push(tag(loft('y', [[0.0, 0.052, -0.09, 0.17], [0.05, 0.055, -0.09, 0.17], [0.12, 0.048, -0.07, 0.06]], { seg, square: 3, x: lx }), P.shoe, leg));
    out.push(tag(loft('y', [r(1.46, 0.045), r(1.4, 0.068), r(1.16, 0.054), r(1.1, 0.05), r(0.88, 0.044)], { seg, square: 2.4, x: ax }), P.top, arm));
    out.push(tag(ball(0.045, ax, 0.82, 0.01, [0.75, 1.35, 1], detail ? 8 : 5), P.skin, arm));
  }
  return out;
}

function build(detail, look) {
  const seg = detail ? 14 : 7;
  const parts = limbs(detail, look === 'skirt');
  const torso = [[0.9, 0.15, -0.1, 0.1], [1.0, 0.155, -0.1, 0.1], [1.12, 0.148, -0.095, 0.095], [1.34, 0.2, -0.115, 0.115], [1.45, 0.185, -0.095, 0.085], [1.51, 0.08, -0.06, 0.05]];
  parts.push(tag(loft('y', torso, { seg, square: 2.6 }), P.top));
  if (look === 'skirt') parts.push(tag(loft('y', [[1.02, 0.15, -0.1, 0.1], [0.86, 0.19, -0.14, 0.14], [0.6, 0.24, -0.19, 0.19]], { seg, square: 2.2 }), P.low));
  if (look === 'coat') parts.push(tag(loft('y', [[1.05, 0.158, -0.11, 0.11], [0.85, 0.185, -0.135, 0.135], [0.58, 0.2, -0.15, 0.15]], { seg, square: 2.6 }), P.top));
  parts.push(tag(loft('y', [[1.47, 0.05, -0.05, 0.045], [1.6, 0.048, -0.045, 0.05]], { seg: detail ? 8 : 5, square: 2 }), P.skin));
  parts.push(tag(ball(0.1, 0, 1.665, 0.012, [0.86, 1.18, 1], detail ? 14 : 7), P.skin));
  parts.push(tag(ball(0.112, 0, 1.7, -0.016, [0.92, 1.02, 0.98], detail ? 12 : 6), P.hair));
  if (!detail) return merge(parts);
  parts.push(tag(ball(0.014, 0, 1.655, 0.11, [0.9, 1.5, 1], 6), P.skin));
  if (look === 'skirt') parts.push(tag(loft('y', [[1.74, 0.1, -0.12, 0.0], [1.58, 0.115, -0.13, -0.02], [1.38, 0.1, -0.13, -0.07]], { seg: 10, square: 2.4 }), P.hair), tag(box(0.07, 0.22, 0.2, 0.27, 0.98, 0.0), P.extra));
  else if (look === 'coat') parts.push(tag(ball(0.075, 0, 1.84, -0.05, [1, 0.85, 1], 10), P.hair), tag(loft('y', [[1.42, 0.12, -0.11, 0.08], [1.5, 0.1, -0.1, 0.07], [1.55, 0.075, -0.07, 0.06]], { seg: 12, square: 2.2 }), P.extra));
  else parts.push(tag(loft('y', [[1.0, 0.13, -0.24, -0.09], [1.22, 0.14, -0.26, -0.09], [1.42, 0.11, -0.2, -0.08]], { seg: 10, square: 3.4 }), P.extra), tag(loft('y', [[1.4, 0.125, -0.13, 0.085], [1.49, 0.11, -0.13, 0.075], [1.54, 0.08, -0.08, 0.06]], { seg: 12, square: 2.2 }), P.top));
  return merge(parts);
}

export const PERSON_LOOKS = ['pack', 'coat', 'skirt'].map((look) => ({ look, near: () => build(true, look), far: () => build(false, look) }));
