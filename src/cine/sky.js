// The sky: volumetric clouds raymarched once per preset into a panorama, then shown for almost nothing.
import * as THREE from 'three';
import { U, Pass, makeTarget, SKY_LOOKUP } from './shared.js';
import { makeRng } from '../rng.js';

const W = 1792;
const H = 640;
// One small tile per frame: a long single draw can make Windows reset an integrated GPU.
const COLS = 16;
const ROWS = 5;
const TILES = COLS * ROWS;
const N = 64;

/** Tileable noise volume. r: soft billows, g: cellular detail. */
function makeNoise() {
  const rng = makeRng(4242);
  const data = new Uint8Array(N * N * N * 2);
  const lattice = (c) => Float32Array.from({ length: c * c * c }, () => rng.range(0, 1));
  const soft = [4, 8, 16, 32].map((c) => ({ c, v: lattice(c) }));
  const cells = [5, 10].map((c) => ({ c, x: lattice(c), y: lattice(c), z: lattice(c) }));
  const sm = (t) => t * t * (3 - 2 * t);
  const value = ({ c, v }, x, y, z) => {
    const px = (x / N) * c, py = (y / N) * c, pz = (z / N) * c;
    const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
    const fx = sm(px - ix), fy = sm(py - iy), fz = sm(pz - iz);
    const at = (a, b, d) => v[((iz + d) % c) * c * c + ((iy + b) % c) * c + ((ix + a) % c)];
    const row = (b, d) => at(0, b, d) + (at(1, b, d) - at(0, b, d)) * fx;
    const pl = (d) => row(0, d) + (row(1, d) - row(0, d)) * fy;
    return pl(0) + (pl(1) - pl(0)) * fz;
  };
  const worley = ({ c, x: X, y: Y, z: Z }, x, y, z) => {
    const px = (x / N) * c, py = (y / N) * c, pz = (z / N) * c;
    const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
    let best = 9;
    for (let d = -1; d <= 1; d++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const i = ((iz + d + c) % c) * c * c + ((iy + b + c) % c) * c + ((ix + a + c) % c);
      const dx = ix + a + X[i] - px, dy = iy + b + Y[i] - py, dz = iz + d + Z[i] - pz;
      best = Math.min(best, dx * dx + dy * dy + dz * dz);
    }
    return 1 - Math.min(1, Math.sqrt(best));
  };
  let o = 0;
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const s = soft.reduce((a, l, i) => a + value(l, x, y, z) * [0.5, 0.27, 0.15, 0.08][i], 0);
    data[o++] = Math.round(255 * Math.min(1, Math.max(0, (s - 0.22) / 0.56)));
    data[o++] = Math.round(255 * (worley(cells[0], x, y, z) * 0.65 + worley(cells[1], x, y, z) * 0.35));
  }
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.format = THREE.RGFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

const bakeFrag = /* glsl */ `
  precision highp sampler3D;
  uniform sampler3D tNoise;
  uniform vec3 uTop, uMid, uHorizon, uGlow, uCloudSun, uCloudAmb, uCloudBase;
  uniform float uEl, uCover, uCirrus;
  varying vec2 vUv;
  const float BASE = 950.0, TOP = 2500.0;
  // explicit LOD: plain texture() needs derivatives, which are undefined inside the branching march
  vec2 n3(vec3 p) { return textureLod(tNoise, p, 0.0).rg; }
  float density(vec3 p, bool fine) {
    float h = (p.y - BASE) / (TOP - BASE);
    if (h < 0.0 || h > 1.0) return 0.0;
    float big = n3(vec3(p.x, 900.0, p.z) / 21000.0 + vec3(0.31, 0.0, 0.17)).r;
    float cell = n3(vec3(p.x, p.y * 0.6, p.z) / 7800.0).r;
    float cov = cell * 0.62 + big * 0.5 + uCover;
    float prof = smoothstep(0.0, 0.10, h) * (1.0 - smoothstep(0.25, 1.0, h) * 0.62);
    float d = cov * prof - 0.40 - h * 0.12;
    if (d <= -0.04) return 0.0;
    vec2 b = n3(p / 2300.0);
    d -= (1.0 - b.g) * 0.17 * (0.4 + h);
    if (fine) d -= (1.0 - n3(p / 620.0 + 0.4).g) * 0.085 + (1.0 - n3(p / 210.0).g) * 0.03;
    return clamp(d * 3.2, 0.0, 1.0);
  }
  float hg(float c, float g) { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5) * 0.25; }
  float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec3 air(vec3 d, vec3 s) {
    float y = max(d.y, 0.0);
    vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.20, y));
    c = mix(c, uTop, smoothstep(0.10, 0.78, y));
    float sa = max(dot(d, s), 0.0), fl = max(dot(normalize(d.xz), normalize(s.xz)), 0.0);
    c += uGlow * (pow(sa, 5.0) * 0.28 + pow(sa, 28.0) * 0.45 + pow(sa, 220.0) * 1.1);
    c += uGlow * fl * fl * exp(-y * 9.0) * 0.42;
    return c;
  }
  void main() {
    float az = vUv.x * 6.2831853, el = vUv.y * vUv.y * 1.5707963;
    vec3 d = vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el));
    vec3 s = vec3(0.0, sin(uEl), cos(uEl));
    vec3 sky = air(d, s);
    float trans = 1.0, cosT = dot(d, s);
    // cirrus
    if (d.y > 0.01) {
      vec2 q = d.xz / (d.y + 0.06) * 0.9;
      vec2 w = q + (n3(vec3(q * 0.11, 0.3)).r - 0.5) * 1.6;
      float c = n3(vec3(w.x * 0.10, w.y * 0.45, 0.6)).r * 0.6 + n3(vec3(w.x * 0.27, w.y * 1.3, 0.2)).r * 0.4;
      c = smoothstep(0.52, 0.95, c) * smoothstep(0.01, 0.16, d.y) * uCirrus;
      sky = mix(sky, sky * 0.55 + uCloudSun * (0.22 + 0.9 * hg(cosT, 0.6)), c);
      trans *= 1.0 - c * 0.35;
    }
    // cumulus
    if (d.y > 0.004) {
      float t0 = BASE / d.y, t1 = min(TOP / d.y, t0 + 14000.0);
      if (t0 < 46000.0) {
        const int STEPS = 54;
        float dt = (t1 - t0) / float(STEPS), t = t0 + dt * h12(gl_FragCoord.xy), T = 1.0, far = 0.0, fw = 0.0;
        vec3 L = vec3(0.0);
        for (int i = 0; i < STEPS; i++) {
          vec3 p = d * t;
          float den = density(p, true);
          if (den > 0.003) {
            float tau = 0.0, ls = 70.0, lt = 0.0;
            for (int j = 0; j < 4; j++) { lt += ls; tau += density(p + s * lt, false) * ls; ls *= 2.2; }
            tau *= 0.0075;
            float ms = 0.0, a = 1.0, b = 1.0, g = 1.0;
            for (int k = 0; k < 4; k++) {
              float ph = mix(hg(cosT, 0.62 * g), hg(cosT, -0.22 * g), 0.42) + 0.03 * hg(cosT, 0.86 * g);
              ms += a * exp(-tau * b) * (0.30 + 1.3 * ph);
              a *= 0.52; b *= 0.38; g *= 0.55;
            }
            float hh = (p.y - BASE) / (TOP - BASE);
            vec3 li = uCloudSun * ms + mix(uCloudBase, uCloudAmb, smoothstep(0.0, 0.6, hh));
            float sT = exp(-den * dt * 0.0065);
            L += T * (1.0 - sT) * li;
            far += T * (1.0 - sT) * t; fw += T * (1.0 - sT);
            T *= sT;
            if (T < 0.01) break;
          }
          t += dt;
        }
        if (fw > 0.001) {
          // distant clouds sink into the haze
          float fx = far / (fw * 30000.0);
          float fade = exp(-fx * sqrt(fx));
          L = mix(sky * fw, L, fade);
          sky = sky * T + L;
          trans *= mix(1.0, T, 0.35 + 0.65 * fade);
        }
      }
    }
    gl_FragColor = vec4(clamp(sky, vec3(0.0), vec3(14.0)), trans);
  }
`;

const domeVert = `varying vec3 vDir; void main() { vDir = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }`;
const domeFrag = /* glsl */ `
  uniform vec3 uSunDir, uSunCol, uHazeAway, uHazeSun;
  uniform float uNight, uTime;
  varying vec3 vDir;
  ${SKY_LOOKUP}
  float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  void main() {
    vec3 d = normalize(vDir);
    vec4 s = skyTex(d);
    vec3 c = s.rgb;
    float ang = acos(clamp(dot(d, uSunDir), -1.0, 1.0));
    if (uNight > 0.5) {
      vec3 g = d * 190.0, id = floor(g);
      float st = step(0.9965, h13(id)) * smoothstep(0.42, 0.0, length(fract(g) - 0.5));
      c += vec3(0.75, 0.85, 1.0) * st * (1.1 + 0.6 * sin(uTime * 2.0 + h13(id + 7.0) * 40.0)) * s.a * smoothstep(0.02, 0.3, d.y);
      float r = ang / 0.021;
      vec3 side = normalize(cross(uSunDir, vec3(0, 1, 0))), up = cross(side, uSunDir);
      vec2 q = vec2(dot(d, side), dot(d, up)) * 90.0;
      float mare = 0.72 + 0.28 * sin(q.x * 2.1 + 1.0) * sin(q.y * 2.7 + q.x);
      c += vec3(2.6, 2.75, 3.0) * mare * smoothstep(1.0, 0.94, r) * s.a;
    } else {
      c += uSunCol * 9.0 * smoothstep(0.0135, 0.0105, ang) * s.a * s.a;
    }
    float sa = max(dot(normalize(d.xz), normalize(uSunDir.xz)), 0.0);
    vec3 hz = mix(uHazeAway, uHazeSun, sa * sa * (0.55 + 0.45 * sa));
    c = mix(c, hz, exp(-max(d.y, 0.0) * 26.0) * 0.82);
    gl_FragColor = vec4(min(c, vec3(14.0)), 1.0);
  }
`;

export class Sky {
  constructor(renderer) {
    this.renderer = renderer;
    const opts = { wrapS: THREE.RepeatWrapping };
    this.front = makeTarget(W, H, opts);
    this.back = makeTarget(W, H, opts);
    const v3 = () => ({ value: new THREE.Color() });
    this.noise = makeNoise();
    this.pass = new Pass(bakeFrag, {
      tNoise: { value: this.noise }, uEl: { value: 0.3 }, uCover: { value: 0 }, uCirrus: { value: 0.5 },
      uTop: v3(), uMid: v3(), uHorizon: v3(), uGlow: v3(), uCloudSun: v3(), uCloudAmb: v3(), uCloudBase: v3(),
    });
    this.tile = TILES;
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(4000, 48, 24),
      new THREE.ShaderMaterial({ vertexShader: domeVert, fragmentShader: domeFrag, side: THREE.BackSide, depthWrite: false, uniforms: U }),
    );
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 10; // after the city, so hidden sky costs nothing
  }

  /** Start baking a preset; tick() draws one tile per call, then onReady runs. */
  set(preset, onReady = null) {
    this.onReady = onReady;
    const u = this.pass.u;
    const c = preset.sky;
    u.uTop.value.setRGB(...c.top);
    u.uMid.value.setRGB(...c.mid);
    u.uHorizon.value.setRGB(...c.horizon);
    u.uGlow.value.setRGB(...c.glow);
    u.uCloudSun.value.setRGB(...c.cloudSun);
    u.uCloudAmb.value.setRGB(...c.cloudAmb);
    u.uCloudBase.value.setRGB(...c.cloudBase);
    u.uCover.value = c.cover;
    u.uCirrus.value = c.cirrus;
    u.uEl.value = preset.sunEl;
    this.tile = 0;
  }

  get progress() {
    return this.tile / TILES;
  }

  tick() {
    if (this.tile >= TILES) return false;
    const w = W / COLS;
    const h = H / ROWS;
    this.back.scissorTest = true;
    this.back.scissor.set((this.tile % COLS) * w, Math.floor(this.tile / COLS) * h, w, h);
    this.back.viewport.set(0, 0, W, H);
    const auto = this.renderer.autoClear;
    this.renderer.autoClear = false;
    this.pass.render(this.renderer, this.back);
    this.renderer.autoClear = auto;
    this.renderer.setRenderTarget(null);
    this.tile++;
    if (this.tile === TILES) {
      [this.front, this.back] = [this.back, this.front];
      U.tSky.value = this.front.texture;
      if (this.onReady) this.onReady();
      return true;
    }
    return false;
  }
}
