// Shaders for cars, people and the patches of shade and light they put on the road.
import * as THREE from 'three';
import { U, ATMOS } from '../cine/shared.js';
import { depthMaterial } from '../cine/dynShadow.js';
import { makeSignAtlas } from './signs.js';

const LIT = /* glsl */ `
  vec3 litBy(vec3 alb, vec3 p, vec3 n, float vis, float ao) {
    float ndl = max(dot(n, uSunDir), 0.0);
    vec3 amb = uAmbient * (0.62 + 0.38 * n.y) * ao + uHazeSun * 0.14 * max(dot(n, normalize(vec3(uSunDir.x, 0.25, uSunDir.z))), 0.0) * ao;
    amb += vec3(1.0, 0.55, 0.22) * uLamps * lampPool(p) * (0.35 + 0.65 * max(n.y, 0.0)) * exp(-max(p.y, 0.0) * 0.16) * 0.75;
    return alb * (uSunCol * ndl * vis + amb);
  }
`;

// ---------------------------------------------------------------- cars
const carVert = /* glsl */ `
  attribute vec2 aPart; attribute vec3 iColor; attribute vec4 iLight;
  varying vec3 vP, vN, vL, vCol; varying vec2 vPart, vUvS; varying vec4 vLight;
  void main() {
    vec4 w = instanceMatrix * vec4(position, 1.0);
    vP = w.xyz; vL = position; vN = mat3(instanceMatrix) * normal; vCol = iColor; vPart = aPart; vLight = iLight; vUvS = uv;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const carFrag = /* glsl */ `
  ${ATMOS}
  ${LIT}
  uniform sampler2D tSigns;
  varying vec3 vP, vN, vL, vCol; varying vec2 vPart, vUvS; varying vec4 vLight; // brake, lamps, highlight, blink
  void main() {
    vec3 n = normalize(vN), view = normalize(cameraPosition - vP);
    float part = floor(vPart.x + 0.5), dist = length(cameraPosition - vP);
    float near = 1.0 - smoothstep(25.0, 60.0, dist);
    vec3 alb = vCol, emit = vec3(0.0);
    float gloss = 0.05, sharp = 180.0, mirrorK = 1.0;
    float stroke = brush(vec2(vL.z * 1.6, vL.y * 2.2 + vL.x));
    if (part < 0.5) {
      alb *= 0.82 + 0.36 * stroke;
      float side = smoothstep(0.55, 0.8, abs(normalize(vL * vec3(1.0, 0.0, 0.0) + vec3(0.0, 0.001, 0.0)).x) * step(0.8, abs(vL.x)));
      float seam = min(min(abs(vL.z - 0.86), abs(vL.z + 0.2)), abs(vL.z + 1.12));
      alb *= 1.0 - 0.65 * side * near * smoothstep(0.018, 0.006, seam) * step(0.36, vL.y);
      alb *= mix(0.55, 1.0, smoothstep(0.22, 0.6, vL.y));                        // road dirt
      alb *= 1.0 - 0.45 * near * smoothstep(0.02, 0.008, abs(vL.z - 1.02)) * step(0.0, vL.y - 0.8); // bonnet gap
    } else if (part < 1.5) { alb = vec3(0.018, 0.022, 0.032); gloss = 0.10; sharp = 400.0; }
    else if (part < 2.5) { alb = vec3(0.022) * (0.8 + 0.5 * stroke); mirrorK = 0.25; sharp = 30.0; }
    else if (part < 3.5) { alb = vec3(0.30); gloss = 0.55; }
    else if (part < 4.5) { alb = vec3(0.55); emit = vec3(1.0, 0.88, 0.66) * (0.10 + vLight.y * 5.0); }
    else if (part < 5.5) {
      float cell = 0.75 + 0.25 * step(0.2, fract(vL.x * 9.0));
      alb = vec3(0.42, 0.012, 0.015) * cell;
      emit = vec3(3.2, 0.10, 0.07) * cell * (0.05 + vLight.y * 0.45 + vLight.x * 1.5) + vec3(3.0, 1.1, 0.1) * vLight.w;
    } else if (part < 6.5) {
      float m = texture2D(tSigns, vUvS).r;
      bool ad = vUvS.x > 0.5;
      vec3 back = ad ? mix(vec3(0.75, 0.10, 0.22), vec3(0.10, 0.06, 0.28), smoothstep(0.0, 0.0625, vUvS.y)) : vec3(0.02);
      vec3 ink = ad ? vec3(1.0, 0.86, 0.55) : vec3(1.0, 0.66, 0.16);
      alb = mix(back, ink, m) * 0.7; emit = mix(back, ink, m) * (0.12 + 0.9 * uLamps); mirrorK = 0.3;
    } else { alb = vec3(0.45, 0.46, 0.42) * (0.65 + 0.35 * step(0.35, abs(fract(vL.x * 14.0) - 0.5) + step(0.04, abs(fract(vL.y * 7.0) - 0.5)) * 0.2)); }
    float vis = sunVis(vP, n), ao = cityAO(vP + vec3(0.0, 1.5, 0.0)) * mix(0.45, 1.0, smoothstep(0.1, 0.9, vL.y));
    vec3 col = litBy(alb, vP, n, vis, ao) + emit;
    vec3 r = reflect(-view, n);
    float fres = gloss + (1.0 - gloss) * 0.8 * pow(1.0 - max(dot(n, view), 0.0), 5.0);
    vec3 env = mix(uHazeAway * 0.25, min(skyTex(vec3(r.x, abs(r.y), r.z)).rgb, vec3(4.0)), smoothstep(-0.08, 0.16, r.y)) * mix(0.35, 1.0, ao);
    env += vec3(1.0, 0.55, 0.22) * uLamps * lampPool(vP) * 0.35 * smoothstep(0.2, 0.9, r.y);
    col += env * fres * mirrorK * (part > 2.5 && part < 3.5 ? vec3(1.0) : vec3(0.9));
    col += uSunCol * vis * pow(max(dot(n, normalize(uSunDir + view)), 0.0), sharp) * (part < 1.5 ? 5.0 : 1.0) * mirrorK;
    col += vec3(0.16, 1.0, 0.85) * vLight.z * (0.012 + pow(1.0 - max(dot(n, view), 0.0), 4.0) * 0.14);
    gl_FragColor = vec4(applyAtmos(col, vP), 1.0);
  }
`;

// ---------------------------------------------------------------- people
const POSE = /* glsl */ `
  attribute vec2 aPart; attribute vec4 iAnim; // phase, gait, arms up, curled
  void turn(inout vec3 p, inout vec3 n, vec2 at, float a) {
    float c = cos(a), s = sin(a); vec2 q = p.yz - at;
    p.yz = at + vec2(q.x * c - q.y * s, q.x * s + q.y * c); n.yz = vec2(n.y * c - n.z * s, n.y * s + n.z * c);
  }
  void pose(inout vec3 p, inout vec3 n) {
    float limb = floor(aPart.y + 0.5), ph = iAnim.x, g = iAnim.y;
    float side = (limb == 1.0 || limb == 3.0) ? 0.0 : 3.14159;
    if (limb > 0.5 && limb < 2.5) {
      float y = p.y;
      turn(p, n, vec2(0.5, 0.0), smoothstep(0.56, 0.44, y) * (max(0.0, sin(ph + side + 1.9)) * 1.05 * g + iAnim.w * 1.35 + iAnim.z * 0.5 * (0.5 + 0.5 * sin(ph * 2.0 + side))));
      turn(p, n, vec2(0.92, 0.0), -sin(ph + side) * 0.52 * g - iAnim.w * 1.15 + iAnim.z * 0.45 * sin(ph * 2.0 + side));
    } else if (limb > 2.5) {
      float y = p.y;
      turn(p, n, vec2(1.13, 0.0), -smoothstep(1.18, 1.06, y) * (0.22 + 0.75 * max(0.0, g - 0.5) * 1.3 + iAnim.w * 1.3 + iAnim.z * 0.35));
      turn(p, n, vec2(1.42, 0.0), sin(ph + side) * 0.5 * g * (1.0 - iAnim.z) - iAnim.w * 0.7 - iAnim.z * (2.7 + 0.3 * sin(ph * 3.0 + side)));
    }
    if (limb < 0.5 && p.y < 0.98) p.z += sin(ph) * 0.03 * g * (0.98 - p.y) * 4.0;
    p.y += abs(cos(ph)) * 0.045 * g;
  }
`;
const personVert = /* glsl */ `
  ${POSE}
  attribute vec3 iTop, iLow, iSkin, iHair;
  varying vec3 vP, vN, vL, vCol; varying float vPart, vGlow;
  attribute float iGlow;
  void main() {
    vec3 p = position, n = normal;
    pose(p, n);
    vec4 w = instanceMatrix * vec4(p, 1.0);
    vP = w.xyz; vL = position; vN = mat3(instanceMatrix) * n; vPart = aPart.x; vGlow = iGlow;
    vCol = aPart.x < 0.5 ? iSkin : aPart.x < 1.5 ? iTop : aPart.x < 2.5 ? iLow : aPart.x < 3.5 ? vec3(0.42, 0.36, 0.34) : aPart.x < 4.5 ? iHair : iLow.bgr * 0.6 + iTop * 0.35;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const personFrag = /* glsl */ `
  ${ATMOS}
  ${LIT}
  varying vec3 vP, vN, vL, vCol; varying float vPart, vGlow;
  void main() {
    vec3 n = normalize(vN), view = normalize(cameraPosition - vP), alb = vCol;
    alb *= 0.80 + 0.38 * brush(vec2(vL.x * 5.0 + vL.z * 4.0, vL.y * 2.6));
    if (vPart < 0.5 && vL.y > 1.5) {
      vec2 e = vec2(abs(vL.x) - 0.034, (vL.y - 1.675) * 1.3);
      float face = step(0.07, vL.z);
      alb = mix(alb, vec3(0.02, 0.015, 0.02), face * smoothstep(0.014, 0.010, length(e)));
      alb = mix(alb, alb * 0.25, face * smoothstep(0.004, 0.002, abs(vL.y - 1.705)) * smoothstep(0.024, 0.018, abs(abs(vL.x) - 0.034)));
      alb = mix(alb, alb * vec3(0.55, 0.28, 0.28), face * smoothstep(0.005, 0.002, abs(vL.y - 1.608)) * smoothstep(0.026, 0.018, abs(vL.x)));
    }
    float vis = sunVis(vP, n), ao = cityAO(vP + vec3(0.0, 1.0, 0.0)) * mix(0.6, 1.0, smoothstep(0.0, 0.7, vL.y));
    vec3 col = litBy(alb, vP, n, vis, ao);
    float fr = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 3.0);
    col += (uSunCol * vis * smoothstep(-0.35, 0.6, dot(n, uSunDir)) + uAmbient * 0.8 * ao) * fr * 0.28;
    col += vec3(0.16, 1.0, 0.85) * vGlow * (0.015 + fr * 0.45);
    gl_FragColor = vec4(applyAtmos(col, vP), 1.0);
  }
`;

// ---------------------------------------------------------------- shade under, light in front and behind
const decalVert = /* glsl */ `
  attribute vec4 iShade; // half width, half length, head lamps, tail glow
  varying vec2 vQ; varying vec4 vShade; varying vec3 vP;
  void main() {
    vQ = position.xz; vShade = iShade;
    vec4 w = instanceMatrix * vec4(position, 1.0); vP = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
    gl_Position.z -= 0.0004 * gl_Position.w / max(gl_Position.w, 1.0);
  }
`;
const decalFrag = /* glsl */ `
  ${ATMOS}
  varying vec2 vQ; varying vec4 vShade; varying vec3 vP;
  void main() {
    vec2 d = abs(vQ) - vShade.xy * 0.82;
    float gap = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
    float shade = 0.80 * (1.0 - smoothstep(-0.12, vShade.x * 0.75, gap));
    vec3 light = vec3(0.0);
    if (vShade.z + vShade.w > 0.001) {
      float f = vQ.y - vShade.y, w = 0.55 + max(f, 0.0) * 0.20;
      float cone = exp(-pow((abs(vQ.x) - 0.5) / w, 2.0)) * smoothstep(0.0, 1.8, f) * exp(-max(f, 0.0) * 0.26);
      light += vec3(1.0, 0.80, 0.52) * cone * vShade.z * 0.20;
      float b = -vQ.y - vShade.y;
      light += vec3(1.0, 0.05, 0.04) * exp(-vQ.x * vQ.x * 0.9) * smoothstep(-0.4, 0.5, b) * exp(-max(b, 0.0) * 0.75) * vShade.w * 0.16;
      light *= 0.7 + 0.6 * brush(vP.xz * 1.3);
    }
    float haze = exp(-hazeDepth(vP));
    gl_FragColor = vec4(light * haze, 1.0 - shade * haze);
  }
`;

const canopyFrag = /* glsl */ `
  ${ATMOS}
  ${LIT}
  varying vec3 vP, vN, vL, vCol;
  void main() {
    vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
    float a = atan(vL.x, vL.z) / 6.2831853 * 8.0;
    vec3 alb = mix(vCol, vec3(0.85, 0.80, 0.70), step(0.5, fract(a * 0.5)));
    float vis = sunVis(vP, n);
    gl_FragColor = vec4(applyAtmos(litBy(alb, vP, n, vis, 1.0) + alb * uSunCol * vis * 0.15, vP), 1.0);
  }
`;
const canopyVert = /* glsl */ `
  attribute vec3 iColor; varying vec3 vP, vN, vL, vCol;
  void main() { vec4 w = instanceMatrix * vec4(position, 1.0); vP = w.xyz; vL = position; vN = mat3(instanceMatrix) * normal; vCol = iColor; gl_Position = projectionMatrix * viewMatrix * w; }
`;

const mat = (vertexShader, fragmentShader, extra = {}, opts = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...U, ...extra }, ...opts });

export function createStreetLifeMaterials() {
  const signs = makeSignAtlas();
  return {
    car: mat(carVert, carFrag, { tSigns: { value: signs } }),
    carDepth: depthMaterial('void main() { gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }'),
    person: mat(personVert, personFrag),
    personDepth: depthMaterial(`${POSE} void main() { vec3 p = position, n = normal; pose(p, n); gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(p, 1.0); }`),
    decal: mat(decalVert, decalFrag, {}, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }),
    canopy: mat(canopyVert, canopyFrag, {}, { side: THREE.DoubleSide }),
    signs,
  };
}
