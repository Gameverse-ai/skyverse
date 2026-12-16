// Building facades: painted masonry, coloured trim, dressed windows and named shops, all from one shader.
import * as THREE from 'three';
import { U, ATMOS } from './shared.js';
import { SHOP_COUNT, SIGN_GRID, makeSignAtlas } from '../street/signs.js';

const vert = /* glsl */ `
  attribute float aKind; // 0 building, 1 roof detail, 2 beacon, 3 far skyline, 4 striped awning
  varying vec3 vP, vN, vTint, vLocal, vSize;
  varying float vSeed, vKind;
  void main() {
    vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vP = w.xyz;
    vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    vLocal = position * vSize;
    vN = normalize(mat3(instanceMatrix) * (normal / (vSize * vSize)));
    vTint = instanceColor;
    vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
    vKind = aKind;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const HELPERS = /* glsl */ `
  // pulse train a..b, averaged over the pixel: windows never shimmer, they melt into tone
  float pulse(float x, float a, float b, float w) {
    w = max(w, 1e-3);
    float p = x - w * 0.5, q = x + w * 0.5;
    float ip = floor(p) * (b - a) + clamp(fract(p) - a, 0.0, b - a);
    float iq = floor(q) * (b - a) + clamp(fract(q) - a, 0.0, b - a);
    return clamp((iq - ip) / w, 0.0, 1.0);
  }
  vec3 trimOf(float seed) {
    float t = h21(vec2(seed * 53.0, 2.0));
    return t < 0.28 ? vec3(0.46, 0.13, 0.18) : t < 0.5 ? vec3(0.10, 0.30, 0.33) : t < 0.78 ? vec3(0.52, 0.42, 0.30) : vec3(0.28, 0.15, 0.30);
  }
  float disc(vec2 p, vec2 c, vec2 r) { return smoothstep(1.08, 0.92, length((p - c) / r)); }
  // what stands in the window, as a dark cut-out: plant, person, standing lamp, cello
  float figure(vec2 g, float pick) {
    if (pick < 0.12) return max(max(disc(g, vec2(0.5, 0.10), vec2(0.10, 0.09)), disc(g, vec2(0.5, 0.36), vec2(0.06, 0.20))), max(max(disc(g, vec2(0.38, 0.40), vec2(0.11, 0.05)), disc(g, vec2(0.62, 0.46), vec2(0.11, 0.05))), disc(g, vec2(0.42, 0.55), vec2(0.07, 0.07))));
    if (pick < 0.22) return max(disc(g, vec2(0.46, 0.56), vec2(0.095, 0.085)), disc(g, vec2(0.46, 0.18), vec2(0.20, 0.30)));
    if (pick < 0.31) return max(disc(g, vec2(0.66, 0.55), vec2(0.14, 0.08)), step(abs(g.x - 0.66), 0.014) * step(g.y, 0.55));
    if (pick < 0.37) return max(max(disc(g, vec2(0.36, 0.14), vec2(0.13, 0.13)), disc(g, vec2(0.36, 0.33), vec2(0.09, 0.10))), step(abs(g.x - 0.36), 0.018) * step(g.y, 0.66));
    return 0.0;
  }
`;

const ROOF = /* glsl */ `
  vec3 roofAlbedo(vec3 alb) {
    float st = brush(vP.xz * (0.45 + 0.5 * vSeed));
    vec3 tar = mix(vec3(0.115, 0.108, 0.125), vec3(0.20, 0.185, 0.19), step(0.55, fract(vSeed * 7.3)));
    alb = mix(alb * 0.6, tar, 0.72) * (0.55 + 0.95 * st);
    vec2 e = vSize.xz * 0.5 - abs(vLocal.xz);
    alb *= mix(0.55, 1.0, smoothstep(0.0, 1.8, min(e.x, e.y)));
    float across = fract(vSeed * 3.7) < 0.5 ? vP.x : vP.z, line = abs(fract(across / 1.15) - 0.5);
    float near = smoothstep(130.0, 30.0, length(vP - cameraPosition));
    alb *= 1.0 - 0.40 * smoothstep(0.455, 0.49, line) * near * step(0.35, fract(vSeed * 11.0));
    alb *= 1.0 - 0.35 * smoothstep(0.62, 0.80, vn(vP.xz * 0.22 + vSeed * 40.0));
    return alb;
  }
`;

/** Windows: frames, curtains, blinds, figures, lamps. Reads the shared locals of main(). */
const WINDOWS = /* glsl */ `
      float near = (1.0 - smoothstep(0.04, 0.16, max(w.x, w.y))) * (1.0 - uLite);
      vec2 g = (f - lo) / (hi - lo);
      float h = h21(id * 1.31 + vSeed * 211.0 + face * 31.0), h2 = h21(id * 2.17 + vSeed * 77.0 + face), h3 = h21(id * 3.7 + vSeed * 31.0 + face);
      float block = h21(vec2(id.y, floor(id.x / 4.0)) + vSeed * 19.0 + face);
      float amount = uLit * (0.45 + 1.1 * s2);
      float lit = mix(step(1.0 - amount, h * 0.72 + block * 0.28), amount * 0.72, far);
      if (vKind > 2.5) lit *= 0.15 + 1.1 * step(0.72, h21(floor(vec2(u, v) / 9.0) + vSeed * 13.0 + face)); // far windows gather into clusters
      vec3 room = mix(vec3(1.0, 0.50, 0.20), vec3(1.0, 0.80, 0.54), h2 * h2);
      room = mix(room, vec3(0.45, 0.78, 1.0), step(0.91, h2) * (1.0 - far));
      // frame: sash bars, and on the older fronts a fan of glazing bars at the top
      float deco = step(0.42, fract(vSeed * 17.0)) * (1.0 - glass);
      float edge = min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y));
      float bar = 1.0 - smoothstep(0.015, 0.05, edge);
      vec2 fan = vec2((g.x - 0.5) * 1.25, (g.y - 0.76) * 1.7);
      float ray = abs(fract(atan(fan.y, fan.x) / 3.14159 * 7.0) - 0.5), rad = length(fan);
      float fanBars = max(smoothstep(0.40, 0.47, ray) * step(0.10, rad), max(smoothstep(0.03, 0.015, abs(rad - 0.36)), smoothstep(0.03, 0.015, abs(rad - 0.13))));
      bar = max(bar, deco * step(0.76, g.y) * fanBars);
      bar = max(bar, deco * smoothstep(0.028, 0.014, abs(g.y - 0.76)));
      bar = max(bar, (1.0 - deco) * max(smoothstep(0.03, 0.015, abs(g.x - 0.5)), smoothstep(0.03, 0.015, abs(g.y - 0.52)) * (1.0 - glass)));
      // behind the glass, shifted with the eye: back wall, ceiling light, whoever is home
      float vu = xf ? -view.z * sign(n.x) : view.x * sign(n.z);
      vec2 par = g + vec2(vu, view.y) * 0.42 / max(dot(n, view), 0.25);
      float glowAt = exp(-9.0 * dot(par - vec2(0.5, 0.72), (par - vec2(0.5, 0.72)) * vec2(0.7, 1.0)));
      vec3 inside = room * (0.34 + 1.05 * glowAt) * (0.82 + 0.3 * brush(par * 3.0 + id * 3.0));
      inside *= 1.0 - 0.88 * figure(g + (par - g) * 0.35, h21(id * 5.1 + vSeed * 9.0));
      // curtains drawn back to an hourglass, or a blind pulled part way
      float gather = 0.14 + 0.20 * smoothstep(0.30, 0.95, abs(g.y - 0.36) * 2.2) + 0.05 * h3, drape = smoothstep(0.5 - gather - 0.015, 0.5 - gather + 0.015, abs(g.x - 0.5)) * step(h3, 0.62) * (1.0 - glass);
      float pick = fract(h3 * 9.7);
      vec3 cloth = pick < 0.35 ? vec3(0.72, 0.22, 0.34) : pick < 0.55 ? vec3(0.20, 0.48, 0.52) : pick < 0.8 ? vec3(0.78, 0.60, 0.38) : vec3(0.42, 0.24, 0.52);
      cloth *= 0.72 + 0.32 * sin(g.x * 46.0 + sin(g.y * 5.0) * 1.5);
      float blind = step(1.0 - h21(id + 3.3 + vSeed) * 0.75, g.y) * step(0.72, h3);
      vec3 shade = mix(inside, (cloth * 0.75 + 0.08) * room * 1.1, drape);
      shade = mix(shade, room * (0.46 + 0.10 * sin(g.y * 90.0)), blind);
      shade = mix(room * mix(0.45 + 0.75 * f.y, 0.85, far) * mix(0.55 + 0.9 * h2, 0.9, far), shade, near);
      emit = shade * lit * win * (1.0 - bar * near * 0.97) * mix(0.95, 1.9, uNight);
      alb = mix(alb, mix(trim * 0.55, vec3(0.05, 0.04, 0.05), 0.4), bar * near * win);
      // glass mirrors the sky, each pane a little out of true
      vec2 jit = (vec2(h21(id + 5.0), h21(id + 9.0)) - 0.5) * 0.05 * (1.0 - far);
      vec3 gn = normalize(n + vec3(xf ? 0.0 : jit.x, jit.y, xf ? jit.x : 0.0));
      vec3 r = reflect(-view, gn);
      float fres = 0.07 + 0.93 * pow(1.0 - max(dot(gn, view), 0.0), 5.0);
      fres = mix(fres, 0.30 + 0.7 * fres, glass);
      vec3 sk = r.y > 0.0 ? mix(uHazeAway * 0.45, skyTex(r).rgb, smoothstep(0.0, 0.14, r.y)) : uHazeAway * 0.32;
      float paned = win * (1.0 - bar * near);
      refl = min(sk, vec3(5.0)) * fres * paned * reveal;
      vec3 pane = mix(vec3(0.030, 0.022, 0.045), vec3(0.03, 0.05, 0.07), glass);
      pane = mix(pane, cloth * 0.16, max(drape, blind * 0.6) * near);
      alb = mix(alb, pane, paned * 0.94);
      spec = paned * pow(max(dot(gn, normalize(uSunDir + view)), 0.0), 420.0) * 22.0;
`;

const SHOPS = /* glsl */ `
      float sid = floor(su);
      float open = pulse(su, 0.06, 0.94, shopW) * street, sn = 1.0 - smoothstep(0.02, 0.10, shopW);
      float sh = h21(vec2(sid, face) + vSeed * 43.0), sh2 = h21(vec2(sid, vSeed * 5.0) + face);
      vec3 neon = sh < 0.45 ? vec3(1.0, 0.70, 0.36) : sh < 0.65 ? vec3(0.95, 0.92, 0.85) : sh < 0.82 ? vec3(0.25, 0.85, 0.95) : vec3(1.0, 0.26, 0.38);
      vec3 board = sh2 < 0.3 ? vec3(0.05, 0.05, 0.08) : sh2 < 0.5 ? vec3(0.20, 0.05, 0.07) : sh2 < 0.7 ? vec3(0.05, 0.13, 0.13) : sh2 < 0.85 ? vec3(0.34, 0.31, 0.33) : vec3(0.07, 0.07, 0.17);
      vec2 sp = vec2(fract(su), v);
      float named = step(0.16, sh);
      // name board
      float pickName = floor(h21(vec2(sid * 3.1, face) + vSeed * 71.0) * ${SHOP_COUNT.toFixed(1)});
      vec2 cell = vec2(mod(pickName, ${SIGN_GRID.cols.toFixed(1)}), floor(pickName / ${SIGN_GRID.cols.toFixed(1)}));
      vec2 in_ = vec2((sp.x - 0.08) / 0.84, (v - 3.32) / 0.80);
      vec2 tuv = vec2((cell.x + clamp(in_.x, 0.0, 1.0)) / ${SIGN_GRID.cols.toFixed(1)}, 1.0 - (cell.y + 1.0 - clamp(in_.y, 0.0, 1.0)) / ${SIGN_GRID.rows.toFixed(1)});
      vec2 grad = vec2(shopW / 0.84 / ${SIGN_GRID.cols.toFixed(1)}, shopH / 0.8 / ${SIGN_GRID.rows.toFixed(1)});
      float ink = textureGrad(tSigns, tuv, vec2(grad.x, 0.0), vec2(0.0, grad.y)).r * named;
      float onBoard = step(3.28, v) * open;
      // window: goods on two shelves, framed pictures, a counter and hanging lamps, sliding behind the glass
      vec2 in2 = vec2(sp.x * 5.5, v) + vec2(xf ? -view.z * sign(n.x) : view.x * sign(n.z), view.y) * vec2(1.0, 1.0) * 1.1 / max(dot(n, view), 0.25);
      float item = h21(vec2(floor(in2.x * 2.2), floor(in2.y * 1.15)) + sid * 7.0 + vSeed * 3.0);
      vec2 iq = vec2(fract(in2.x * 2.2), fract(in2.y * 1.15));
      float goods = step(iq.y, 0.25 + item * 0.5) * step(abs(iq.x - 0.5), 0.14 + 0.24 * fract(item * 5.0)) * step(in2.y, 2.6);
      float plank = smoothstep(0.10, 0.04, iq.y) * step(in2.y, 2.7);
      float globe = smoothstep(0.16, 0.05, length(vec2(fract(in2.x * 0.55) - 0.5, (in2.y - 2.75) * 0.55)));
      vec3 warm = mix(vec3(1.0, 0.64, 0.32), vec3(0.96, 0.88, 0.72), step(0.6, sh2));
      vec3 shop = warm * (0.20 + 0.42 * smoothstep(0.4, 2.8, v) + 0.16 * brush(in2 * 1.4));
      shop = mix(shop, (0.10 + 0.6 * vec3(item, fract(item * 7.0), fract(item * 13.0))) * warm * 0.55, goods * 0.85);
      shop = mix(shop, shop * 0.25, plank) + warm * globe * 1.6;
      float door = smoothstep(0.30, 0.32, abs(sp.x - 0.80) * 5.5) * step(abs(sp.x - 0.80) * 5.5, 0.52);
      float mull = max(max(smoothstep(0.016, 0.008, abs(sp.x - 0.36)), smoothstep(0.016, 0.008, abs(sp.x - 0.66))), max(door, smoothstep(0.05, 0.02, abs(v - 3.2))));
      mull = max(mull, 1.0 - smoothstep(0.55, 0.60, v));
      mull = max(mull, max(smoothstep(0.075, 0.06, sp.x), smoothstep(0.925, 0.94, sp.x)));
      float lightOn = (0.35 + 1.15 * uLamps) * mix(0.18, 1.0, named);
      shop *= (1.0 - mull * 0.96) * lightOn;
      float bulbs = smoothstep(0.35, 0.1, length(vec2(fract(sp.x * 30.0) - 0.5, (v - 3.30) * 8.0))) * step(0.5, sh2);
      vec3 signLight = neon * ink * (0.30 + 1.5 * uLamps) + vec3(1.0, 0.66, 0.30) * bulbs * uLamps * 1.6;
      vec3 farShop = warm * 0.34 * lightOn * step(v, 3.2) + neon * 0.10 * lightOn * step(3.2, v);
      alb = mix(alb, mix(mix(vec3(0.028, 0.024, 0.032), board * 0.5, mull), mix(board, vec3(0.8, 0.74, 0.66), ink), onBoard), open);
      emit = mix(emit, mix(farShop, mix(shop, signLight, onBoard), sn), open);
      vec3 sr = reflect(-view, n);
      float sf = 0.05 + 0.95 * pow(1.0 - max(dot(n, view), 0.0), 5.0);
      refl = mix(refl, mix(uHazeAway * 0.4, min(skyTex(vec3(sr.x, abs(sr.y), sr.z)).rgb, vec3(3.0)), smoothstep(0.0, 0.2, sr.y)) * sf * (1.0 - mull) * (1.0 - onBoard), open);
      spec *= 1.0 - open;
`;

const frag = /* glsl */ `
  ${ATMOS}
  uniform sampler2D tSigns; uniform float uLite;
  varying vec3 vP, vN, vTint, vLocal, vSize;
  varying float vSeed, vKind;
  ${HELPERS}
  ${ROOF}
  void main() {
    vec3 n = normalize(vN), view = normalize(cameraPosition - vP);
    vec3 alb = vTint * vTint * 1.3 + vTint * 0.05;
    alb = mix(vec3(dot(alb, vec3(0.3, 0.6, 0.1))), alb, 0.96);
    vec3 emit = vec3(0.0), refl = vec3(0.0), trim = trimOf(vSeed);
    float spec = 0.0, thin = 0.0;
    if (vKind > 1.5 && vKind < 2.5) {
      gl_FragColor = vec4(applyAtmos(vTint * 7.0 * (0.35 + 0.65 * smoothstep(-0.2, 0.9, sin(uTime * 2.2 + vSeed * 6.3))), vP), 1.0);
      return;
    }
    float dist = length(vP - cameraPosition), paint = smoothstep(420.0, 60.0, dist);
    if (vKind > 3.5) {
      float stripe = step(0.5, fract((abs(vN.x) > abs(vN.z) ? vP.z : vP.x) * 1.35));
      alb = mix(alb, vec3(0.62, 0.57, 0.50), stripe) * (0.8 + 0.4 * brush(vP.xz * 2.0 + vP.y));
      thin = 0.35;
    } else if (n.y > 0.5 && vKind < 0.5) {
      alb = roofAlbedo(alb);
    } else if (vKind < 0.5 || vKind > 2.5) {
      bool xf = abs(n.x) > 0.5;
      float wide = xf ? vSize.z : vSize.x;
      float u = (xf ? vLocal.z * sign(n.x) : -vLocal.x * sign(n.z)) + wide * 0.5, v = vLocal.y;
      float s1 = h21(vec2(vSeed * 91.7, 3.1)), s2 = h21(vec2(vSeed * 37.3, 7.7)), face = xf ? n.x * 3.0 + 5.0 : n.z + 1.0;
      float glass = step(0.84, s1), piers = step(0.40, s1) * (1.0 - glass);
      float bayW = mix(mix(2.7, 2.1, s2), 1.7, glass), flH = mix(3.3, 3.9, max(glass, s2 * 0.6));
      float bays = max(2.0, floor(wide / bayW)), floors = max(2.0, floor((vSize.y - 5.2) / flH));
      vec2 c = vec2(u / wide * bays, (v - 5.2) / (vSize.y - 5.2) * floors);
      vec2 w = fwidth(c), id = floor(c), f = fract(c);
      float far = smoothstep(0.35, 1.1, max(w.x, w.y));
      vec2 lo = mix(vec2(0.21, 0.16), vec2(0.05, 0.06), glass), hi = mix(vec2(0.79, 0.82), vec2(0.95, 0.94), glass);
      if (piers > 0.5) { lo = vec2(0.19, 0.10); hi = vec2(0.81, 0.86); }
      float body = step(5.2, v) * step(v, vSize.y - 1.6);
      float win = pulse(c.x, lo.x, hi.x, w.x) * pulse(c.y, lo.y, hi.y, w.y) * body;
      // masonry: paint strokes, panel tone, rain streaks, ribs and ledges catching light
      alb *= mix(1.0, 0.66 + 0.72 * brush(vec2(u * 0.8 + vSeed * 80.0, v * 0.55)), paint);
      alb *= 0.90 + 0.20 * mix(h21(id + face * 13.0 + vSeed * 57.0), 0.5, far);
      alb *= 1.0 - 0.34 * vn(vec2(u * 1.3 + vSeed * 80.0, v * 0.045)) * (1.0 - glass);
      float brick = (1.0 - glass) * (1.0 - piers) * smoothstep(0.35, 0.08, fwidth(v * 4.0));
      vec2 bq = vec2(u * 1.9 + 0.5 * mod(floor(v * 4.2), 2.0), v * 4.2);
      alb *= 1.0 - brick * (0.30 * max(smoothstep(0.43, 0.5, abs(fract(bq.y) - 0.5)), smoothstep(0.45, 0.5, abs(fract(bq.x) - 0.5))) - 0.16 * (h21(floor(bq)) - 0.5));
      float ledge = pulse(c.y, 0.0, 0.07, w.y) * body, rib = pulse(c.x, 0.0, 0.13, w.x) + pulse(c.x, 0.87, 1.0, w.x);
      alb = mix(alb, mix(alb * 1.35, trim, 0.30), ledge * (1.0 - glass) * 0.8);
      alb *= mix(1.0, 0.74 + 0.62 * rib, piers * body);
      alb *= 1.0 - 0.55 * pulse(c.y, 0.95, 1.0, w.y) * body * (1.0 - glass);           // shade under each ledge
      float corner = min(u, wide - u);
      alb *= 1.0 + 0.20 * (1.0 - smoothstep(0.35, 0.7, corner)) * (1.0 - glass);
      float crown = smoothstep(vSize.y - 1.7, vSize.y - 1.5, v), dent = step(0.5, fract(u * 1.6)) * step(vSize.y - 2.15, v) * step(v, vSize.y - 1.65);
      alb = mix(alb, trim * 1.15, crown * 0.75);
      alb *= 1.0 - 0.5 * dent * paint;
      alb *= mix(0.60, 1.0, smoothstep(0.0, 16.0, v));
      float reveal = mix(1.0, smoothstep(hi.y, hi.y - 0.16, f.y) * 0.7 + 0.3, 1.0 - far);
      if (win > 0.001) {
${WINDOWS}
      }
      float street = step(0.45, v) * step(v, 4.25) * step(vKind, 0.5), su = -u / 5.5, shopW = fwidth(su), shopH = fwidth(v);
      if (street > 0.5) {
${SHOPS}
      }
    } else {
      alb *= 0.62 + 0.75 * brush(vec2((vP.x + vP.z) * 0.9, vP.y * 1.1 + vSeed * 9.0));
      alb *= 0.90 + 0.14 * step(0.3, fract(vLocal.y * 2.4 + 0.5));
    }
    float ndl = max(dot(n, uSunDir), 0.0);
    float vis = vKind > 2.5 && vKind < 3.5 ? 1.0 : sunVis(vP, n);
    float ao = vKind > 2.5 && vKind < 3.5 ? 1.0 : cityAO(vP + n * 2.0);
    vec3 amb = uAmbient * (0.62 + 0.38 * n.y) * ao;
    amb += uHazeSun * 0.16 * max(dot(n, normalize(vec3(uSunDir.x, 0.25, uSunDir.z))), 0.0) * ao; // glow of the bright horizon
    amb += uSunCol * 0.030 * (1.0 - vis) * ao;                                                     // bounce off sunlit walls
    amb += vec3(1.0, 0.50, 0.20) * uLamps * (0.10 + 0.16 * min(lampPool(vP), 1.2)) * exp(-vP.y / 8.0); // street light climbing the walls
    vec3 col = alb * (uSunCol * (ndl + thin * max(-dot(n, uSunDir), 0.0)) * vis + amb) + emit + refl * mix(0.35, 1.0, ao) + uSunCol * spec * vis;
    gl_FragColor = vec4(applyAtmos(col, vP), 1.0);
  }
`;

export function createFacadeMaterial() {
  return new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: { ...U, tSigns: { value: makeSignAtlas() } } });
}
