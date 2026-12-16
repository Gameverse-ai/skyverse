// Streets and river. Both reflect the real city (mirror.js): the road through wet patches, the river through waves.
import * as THREE from 'three';
import { U, ATMOS } from './shared.js';

const worldVert = /* glsl */ `
  varying vec3 vP;
  void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;

const REFLECT = /* glsl */ `
  uniform sampler2D tMirror; uniform mat4 uMirVP; uniform float uMirOn;
  // city from the mirror, sky where the mirror is empty. lod blurs, smear draws lights out toward the eye
  vec3 reflected(vec3 p, vec3 bend, vec3 r, float lod, float smear) {
    vec3 sky = min(skyTex(normalize(vec3(r.x, max(r.y, 0.01), r.z))).rgb, vec3(6.0));
    if (uMirOn < 0.5) return sky * mix(0.4, 1.0, smoothstep(0.1, 0.6, r.y));
    vec4 q = uMirVP * vec4(p + bend, 1.0);
    vec2 uv = q.xy / q.w * 0.5 + 0.5;
    vec4 m = vec4(0.0); float ws = 0.0;
    for (int i = -3; i <= 3; i++) {
      float k = exp(-float(i * i) * 0.16);
      vec4 s = textureLod(tMirror, clamp(uv + vec2(0.0, float(i) * smear), 0.002, 0.998), lod);
      m += vec4(min(s.rgb, vec3(8.0)), min(s.a, 1.0)) * k; ws += k;
    }
    m /= ws;
    return m.rgb + sky * (1.0 - m.a);
  }
`;

const streetFrag = /* glsl */ `
  ${ATMOS}
  ${REFLECT}
  uniform float uHalf, uPitch, uStreet, uWet;
  varying vec3 vP;
  float aa(float e, float x) { float w = fwidth(x) + 1e-4; return smoothstep(e - w, e + w, x); }
  void main() {
    vec2 p = vP.xz + uHalf;
    vec2 k = floor(p / uPitch + 0.5), q = p - k * uPitch, a = abs(q);  // offset from the nearest street centre, each way
    float hs = uStreet * 0.5 - 0.6, dist = length(vP - cameraPosition);
    float roadX = 1.0 - aa(hs, a.x), roadZ = 1.0 - aa(hs, a.y), road = max(roadX, roadZ), cross = roadX * roadZ;
    float detail = smoothstep(220.0, 40.0, dist);
    float along = roadX > roadZ ? vP.z : vP.x, side = roadX > roadZ ? a.x : a.y, off = roadX > roadZ ? a.y : a.x;
    float across = roadX > roadZ ? q.x : q.y;
    // paint strokes run with the traffic; tyres wear two dark tracks in each lane
    float st = brush(vec2(along * 0.55, across * 1.9)), big = vn(vP.xz * 0.12);
    vec3 asphalt = mix(vec3(0.030, 0.030, 0.042), vec3(0.062, 0.057, 0.066), big) * (0.45 + 1.05 * st);
    float track = exp(-pow((abs(side - uStreet * 0.22) - 0.72) * 3.2, 2.0));
    asphalt *= 1.0 - 0.30 * track * (1.0 - cross);
    vec2 pc = floor(vec2(along / 7.0, across / 1.9));
    asphalt *= mix(1.0, 0.70 + 0.2 * h21(pc), step(0.82, h21(pc + 3.0)) * detail);               // patched tar
    float crack = smoothstep(0.035, 0.0, abs(vn(vP.xz * 0.7 + vn(vP.xz * 2.0)) - 0.5)) * detail;
    asphalt *= 1.0 - 0.45 * crack;
    vec2 mh = vec2(mod(along, 19.0) - 9.5, side - uStreet * 0.22);
    float hole = smoothstep(0.42, 0.40, length(mh)) * (1.0 - cross) * step(0.4, h21(floor(vec2(along / 19.0, dot(k, vec2(3.0, 7.0))))));
    asphalt = mix(asphalt, vec3(0.05) * (0.6 + 0.8 * step(0.5, fract(mh.x * 7.0)) * step(0.5, fract(mh.y * 7.0))), hole);
    vec3 walk = mix(vec3(0.165, 0.150, 0.165), vec3(0.22, 0.195, 0.19), vn(vP.xz * 0.3)) * (0.50 + 0.95 * brush(vP.xz * 0.9));
    vec2 sl = abs(fract(vP.xz / 1.6) - 0.5);
    walk *= 0.92 + 0.16 * h21(floor(vP.xz / 1.6));
    walk *= 1.0 - 0.45 * smoothstep(0.47, 0.5, max(sl.x, sl.y)) * detail;
    vec3 alb = mix(walk, asphalt, road);
    // markings, worn by the same strokes: double yellow centre, white edges, zebra crossings, stop lines
    float worn = smoothstep(0.12, 0.45, st + 0.12), open = road * (1.0 - cross);
    float centre = (1.0 - aa(0.07, abs(side - 0.15))) * open * step(hs + 4.4, off);
    float edge = (1.0 - aa(0.06, abs(side - (hs - 0.38)))) * open * step(hs + 4.4, off);
    float stop = aa(hs + 3.7, off) * (1.0 - aa(hs + 4.1, off)) * open * step(0.2, side) * step(0.0, (roadX > roadZ ? -across : across) * (roadX > roadZ ? -q.y : -q.x));
    float zebra = aa(hs + 0.7, off) * (1.0 - aa(hs + 3.1, off)) * open * smoothstep(0.2, 0.26, abs(fract(side / 1.1) - 0.5));
    alb = mix(alb, vec3(0.60, 0.36, 0.06), centre * 0.85 * worn);
    alb = mix(alb, vec3(0.50, 0.48, 0.46), max(max(edge * 0.8, stop), zebra * 0.85) * worn * mix(0.5, 1.0, detail));
    float curb = (aa(hs, side) - aa(hs + 0.30, side)) * (1.0 - cross) * step(off, 1e5);
    alb = mix(alb, vec3(0.30, 0.27, 0.28) * (0.7 + 0.5 * st), curb * 0.8);
    alb *= 1.0 - 0.45 * (aa(hs - 0.35, side) - aa(hs, side)) * open;                             // gutter grime

    float puddle = smoothstep(0.50, 0.70, vn(vP.xz * 0.17 + 3.7) * 0.62 + vn(vP.xz * 0.63) * 0.38 + 0.10 * track);
    float wet = uWet * mix(0.22, 1.0, road) * (0.42 + 0.58 * puddle) * (1.0 - hole * 0.5);
    alb *= 1.0 - 0.42 * wet;

    vec3 n = vec3(0.0, 1.0, 0.0), view = normalize(cameraPosition - vP);
    float vis = sunVis(vP, n), ao = cityAO(vP + vec3(0.0, 1.5, 0.0)), pool = lampPool(vP);
    vec3 col = alb * (uSunCol * uSunDir.y * vis + uAmbient * ao + uSunCol * 0.02 * ao);
    col += alb * vec3(1.0, 0.55, 0.22) * uLamps * pool * 2.2 * (0.8 + 0.4 * st);
    if (dist < 900.0) {
      float rough = (1.0 - puddle) * 0.8 + 0.2;
      vec2 nz = (vec2(st, brush(vP.zx * 1.7)) - 0.5) * (0.5 + rough) * 0.9;
      vec3 r = reflect(-view, n); r.xz += nz * 0.25;
      float fres = 0.05 + 0.95 * pow(1.0 - max(view.y, 0.0), 4.0);
      vec3 m = reflected(vP, vec3(nz.x, 0.0, nz.y), r, mix(0.6, 3.2, rough), mix(0.004, 0.020, rough));
      col += m * wet * min(1.0, fres * 1.25 + 0.05) * mix(0.75, 1.0, puddle);
      col += uSunCol * vis * wet * pow(max(dot(normalize(vec3(nz.x * 0.15, 1.0, nz.y * 0.15)), normalize(uSunDir + view)), 0.0), 90.0) * 1.6;
    }
    gl_FragColor = vec4(applyAtmos(col, vP), 1.0);
  }
`;

export function createStreetMaterial(layout) {
  return new THREE.ShaderMaterial({
    vertexShader: worldVert,
    fragmentShader: streetFrag,
    uniforms: { ...U, uHalf: { value: layout.half }, uPitch: { value: layout.pitch }, uStreet: { value: layout.def.street } },
  });
}

const waterFrag = /* glsl */ `
  ${ATMOS}
  ${REFLECT}
  uniform vec4 uRipples[10];
  varying vec3 vP;
  // ten trains of waves, long to short, each bent by the ones before it; returns slope. Short ones fade with distance
  vec2 swell(vec2 p, float dist) {
    vec2 s = vec2(0.0); float a = 0.045, f = 0.085; vec2 d = vec2(0.8, 0.6);
    for (int i = 0; i < 10; i++) {
      float ph = dot(p + s * 2.5 / f, d) * f + uTime * sqrt(9.8 * f) * 0.6 + float(i) * 1.7;
      s += d * a * (exp(sin(ph) - 1.0) * cos(ph) * 1.6) * exp(-dist * f * 0.0022);
      d = vec2(d.x * 0.36 - d.y * 0.933, d.x * 0.933 + d.y * 0.36); f *= 1.55; a *= 0.93;
    }
    return s;
  }
  void main() {
    vec3 v = cameraPosition - vP; float dist = length(v); v /= dist;
    float calm = 1.0 / (1.0 + dist * 0.0035);
    vec2 slope = swell(vP.xz, dist);
    float foam = 0.0;
    for (int i = 0; i < 10; i++) {
      vec4 k = uRipples[i];
      if (k.z > 5.0) continue;
      vec2 d = vP.xz - k.xy; float l = length(d) + 1e-3, front = l - k.z * 5.5;
      float ring = exp(-front * front * 0.10) * exp(-k.z * 0.75) * k.w;
      slope += d / l * cos(front * 1.9) * ring * 0.22;
      foam += ring * smoothstep(0.35, 0.9, vn(vP.xz * 2.6 + uTime)) * 0.6 + 0.55 * k.w * exp(-l * l * 0.22 / (0.4 + k.z)) * exp(-k.z * 1.6) * smoothstep(0.25, 0.75, vn(vP.xz * 3.1 - uTime));
    }
    vec3 n = normalize(vec3(slope.x, 1.0, slope.y));
    // surf along the quay
    float edge = max(abs(vP.x), abs(vP.z)) - uGrid.w;
    foam += smoothstep(3.6, 0.0, edge + 1.5 * sin(uTime * 0.9 + vP.x * 0.12 + vP.z * 0.10)) * smoothstep(0.36, 0.66, vn(vP.xz * 0.9 + uTime * 0.3)) * 0.8;
    foam += smoothstep(0.10, 0.17, length(slope)) * smoothstep(0.62, 0.8, vn(vP.xz * 1.1 - uTime * 0.2)) * calm * 0.35;
    vec3 r = reflect(-v, n); r.y = abs(r.y);
    float fres = 0.025 + 0.975 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
    float vis = airVis(vP + vec3(0.0, 1.0, 0.0)) * dynVis(vP);
    // body colour: deep blue-green, lit from inside where a wave leans toward the sun
    float lean = max(dot(normalize(vec3(slope.x, 0.25, slope.y)), normalize(vec3(uSunDir.x, 0.1, uSunDir.z))), 0.0);
    vec3 body = mix(vec3(0.010, 0.030, 0.045), vec3(0.020, 0.085, 0.090), clamp(0.5 + 3.0 * slope.x + 0.5 * (vn(vP.xz * 0.045) - 0.5), 0.0, 1.0));
    vec3 col = body * (uAmbient * 2.2 + uSunCol * 0.30 * vis) + vec3(0.02, 0.10, 0.09) * uSunCol * vis * lean * length(slope) * 3.0;
    vec3 m = reflected(vP, vec3(n.x, 0.0, n.z) * (0.8 + min(dist, 600.0) * 0.07), r, mix(0.3, 1.6, smoothstep(20.0, 600.0, dist)), 0.004);
    col += m * fres * 0.95;
    vec3 hv = normalize(uSunDir + v);
    float tight = mix(420.0, 70.0, smoothstep(60.0, 2200.0, dist));
    col += uSunCol * vis * pow(max(dot(n, hv), 0.0), tight) * (0.7 + 2.2 * step(0.60, vn(vP.xz * 0.5 + uTime * 0.8))) * 1.1;
    col = mix(col, vec3(0.62, 0.66, 0.70) * (uSunCol * 0.30 * vis + uAmbient * 1.2), clamp(foam, 0.0, 0.85));
    gl_FragColor = vec4(applyAtmos(col, vP), 1.0);
  }
`;

export function createWaterMaterial() {
  return new THREE.ShaderMaterial({ vertexShader: worldVert, fragmentShader: waterFrag, uniforms: { ...U } });
}
