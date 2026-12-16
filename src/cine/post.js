// Film and lens chain: light beams, depth of field, motion blur, bloom, streaks, print.
// Order and starting values follow the threejs-cinematic-scenes skill by Michael Heina (MIT).
import * as THREE from 'three';
import { U, Pass, makeTarget, ATMOS } from './shared.js';

const BLOOM_LEVELS = 6;

/** What each graphics setting pays for. maxMP caps the picture size in megapixels. */
export const QUALITY = {
  HIGH: { maxMP: 2.6, dpr: 2, msaa: 4, beams: 30, blur: 14, dof: true, mirror: 0.4 },
  AUTO: { maxMP: 1.5, dpr: 1.5, msaa: 4, beams: 20, blur: 10, dof: true, mirror: 0.33 },
  LOW: { maxMP: 0.65, dpr: 1, msaa: 0, beams: 0, blur: 0, dof: false, mirror: 0 },
};

const DEPTH = /* glsl */ `
  uniform sampler2D tDepth; uniform vec2 uNF;
  float linZ(float d) { return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }
`;

const beamsFrag = (steps) => /* glsl */ `
  uniform vec3 uCam;
  #define cameraPosition uCam
  ${ATMOS}
  ${DEPTH}
  uniform mat4 uInvVP; uniform float uDust; varying vec2 vUv;
  void main() {
    float z = texture2D(tDepth, vUv).r;
    vec4 w = uInvVP * vec4(vUv * 2.0 - 1.0, min(z, 0.99999) * 2.0 - 1.0, 1.0);
    vec3 ray = w.xyz / w.w - cameraPosition; float len = length(ray); ray /= len;
    float maxT = min(len, 1100.0), ca = dot(ray, uSunDir);
    float ph = 0.32 * (1.0 - 0.36) / pow(1.36 - 1.2 * ca, 1.5) + 0.06;
    float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float sum = 0.0, prev = 0.0;
    for (int i = 0; i < ${steps}; i++) {
      float u = (float(i) + j) / float(${steps}), t = maxT * u * u, dt = t - prev; prev = t;
      vec3 p = cameraPosition + ray * t;
      if (p.y < -2.0) break;
      float dens = exp(-max(p.y, 0.0) / 95.0) + 0.10;
      sum += airVis(p) * dens * dt * exp(-t * 0.0011);
    }
    gl_FragColor = vec4(uSunCol * sum * ph * uDust * 0.00115, linZ(z));
  }
`;

const beamsBlurFrag = /* glsl */ `
  uniform sampler2D tIn; uniform vec2 uDir; varying vec2 vUv;
  void main() {
    vec4 c = texture2D(tIn, vUv); vec3 a = c.rgb; float w = 1.0;
    for (int i = -3; i <= 3; i++) {
      if (i == 0) continue;
      vec4 s = texture2D(tIn, vUv + uDir * float(i) * 1.4);
      float k = exp(-float(i * i) * 0.12) * exp(-abs(s.a - c.a) / (0.06 * c.a + 0.4));
      a += s.rgb * k; w += k;
    }
    gl_FragColor = vec4(a / w, c.a);
  }
`;

const lensFrag = (blur) => /* glsl */ `
  ${DEPTH}
  uniform sampler2D tColor, tBeams; uniform mat4 uReproj, uInvVP; uniform vec3 uHero; uniform float uShutter, uBeams; uniform vec2 uRes; varying vec2 vUv;
  vec3 at(vec2 uv) { return texture2D(tColor, uv).rgb; }
  void main() {
    float d = texture2D(tDepth, vUv).r;
    vec3 c = at(vUv);
    #if ${blur} > 0
      vec4 ndc = vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      vec4 w = uInvVP * ndc; w /= w.w;
      vec4 q = uReproj * ndc;
      vec2 vel = (vUv - (q.xy / q.w * 0.5 + 0.5)) * uShutter;
      float l = length(vel * uRes);
      float own = length((w.xyz - uHero) * vec3(1.0, 0.9, 1.0));
      vel *= min(1.0, 54.0 / max(l, 1e-3)) * smoothstep(1.5, 2.4, own); // the hero travels with the camera: keep it sharp
      if (l > 0.6) {
        float zc = linZ(d), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 a = vec3(0.0); float ws = 0.0;
        for (int i = 0; i < ${Math.max(blur, 1)}; i++) {
          vec2 u2 = vUv + vel * ((float(i) + j) / float(${Math.max(blur, 1)}) - 0.5);
          float k = step(zc * 0.93, linZ(texture2D(tDepth, u2).r)); // nearer things never smear into what is behind them
          a += at(u2) * k; ws += k;
        }
        if (ws > 0.5) c = a / ws;
      }
    #endif
    // ink: darken the near side of every step in depth, close to the camera only (flat surfaces never trigger it)
    if (d < 0.99999) {
      vec2 px = 1.15 / uRes;
      float nx = texture2D(tDepth, vUv + vec2(px.x, 0.0)).r + texture2D(tDepth, vUv - vec2(px.x, 0.0)).r - 2.0 * d;
      float ny = texture2D(tDepth, vUv + vec2(0.0, px.y)).r + texture2D(tDepth, vUv - vec2(0.0, px.y)).r - 2.0 * d;
      float ink = smoothstep(0.05, 0.22, max(nx, ny) / max(1.0 - d, 1e-6));
      c *= 1.0 - 0.78 * ink * (1.0 - smoothstep(14.0, 75.0, linZ(d)));
    }
    c += texture2D(tBeams, vUv).rgb * uBeams;
    if (any(isnan(c))) c = vec3(0.0);
    gl_FragColor = vec4(min(c, vec3(14.0)), 1.0);
  }
`;

const dofFrag = /* glsl */ `
  ${DEPTH}
  uniform sampler2D tColor; uniform vec3 uDof; uniform vec2 uRes; varying vec2 vUv;
  float coc(float z) { return min(uDof.x * abs(1.0 / z - 1.0 / uDof.y), uDof.z); }
  void main() {
    float z0 = linZ(texture2D(tDepth, vUv).r), c0 = coc(z0);
    vec3 a = texture2D(tColor, vUv).rgb; float ws = 1.0;
    float ang = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.28, rad = 0.0;
    for (int i = 1; i <= 40; i++) {
      rad = sqrt(float(i) / 40.0) * uDof.z; ang += 2.39996;
      vec2 uv = vUv + vec2(cos(ang) * 0.62, sin(ang)) * rad / uRes; // oval, anamorphic
      float zs = linZ(texture2D(tDepth, uv).r), cs = coc(zs);
      if (zs > z0) cs = min(cs, c0 * 2.0);
      float k = smoothstep(rad - 1.0, rad + 1.0, cs);
      a += texture2D(tColor, uv).rgb * k; ws += k;
    }
    gl_FragColor = vec4(a / ws, 1.0);
  }
`;

const downFrag = /* glsl */ `
  uniform sampler2D tIn; uniform vec2 uPx; uniform float uFirst; varying vec2 vUv;
  vec4 s(float x, float y) { vec3 c = texture2D(tIn, vUv + vec2(x, y) * uPx).rgb; float w = mix(1.0, 1.0 / (1.0 + max(c.r, max(c.g, c.b))), uFirst); return vec4(c * w, w); }
  void main() {
    vec4 a = s(0., 0.) * 4.0 + (s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.)) * 2.0 + s(-2., 0.) + s(2., 0.) + s(0., -2.) + s(0., 2.);
    gl_FragColor = vec4(a.rgb / a.a, 1.0);
  }
`;
const upFrag = /* glsl */ `
  uniform sampler2D tIn, tBase; uniform vec2 uPx; uniform float uMix; varying vec2 vUv;
  void main() {
    vec3 a = vec3(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) a += texture2D(tIn, vUv + vec2(x, y) * uPx).rgb * float((2 - abs(x)) * (2 - abs(y)));
    gl_FragColor = vec4(mix(texture2D(tBase, vUv).rgb, a / 16.0, uMix), 1.0);
  }
`;
const streakFrag = /* glsl */ `
  uniform sampler2D tIn; uniform vec2 uPx; uniform float uTh, uStep; varying vec2 vUv;
  void main() {
    vec3 a = vec3(0.0); float ws = 0.0;
    for (int i = -8; i <= 8; i++) {
      float k = exp(-abs(float(i)) * 0.22);
      vec3 c = texture2D(tIn, vUv + vec2(float(i) * uStep * uPx.x, 0.0)).rgb;
      a += max(c - uTh, 0.0) * k; ws += k;
    }
    gl_FragColor = vec4(a / ws, 1.0);
  }
`;
const shaftFrag = /* glsl */ `
  uniform sampler2D tColor, tDepth; uniform vec2 uSun; uniform float uTh; varying vec2 vUv;
  void main() {
    vec2 st = (uSun - vUv) / 40.0 * 0.9; float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec2 uv = vUv + st * j; float dec = 1.0; vec3 a = vec3(0.0);
    for (int i = 0; i < 40; i++) {
      float sky = step(0.99999, texture2D(tDepth, uv).r);
      a += min(max(texture2D(tColor, uv).rgb - uTh, 0.0), vec3(5.0)) * sky * dec; dec *= 0.955; uv += st;
    }
    gl_FragColor = vec4(a / 40.0, 1.0);
  }
`;

const printFrag = /* glsl */ `
  uniform sampler2D tColor, tBloom, tStreak, tShaft; uniform vec2 uRes;
  uniform float uTime, uExposure, uShaft, uPunch, uGrain, uRush;
  uniform vec3 uWarm, uCool; varying vec2 vUv;
  float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float gn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  vec3 hable(vec3 x) { return ((x * (0.15 * x + 0.05) + 0.004) / (x * (0.15 * x + 0.50) + 0.06)) - 0.0666667; }
  void main() {
    vec2 p = vUv * 2.0 - 1.0; float r2 = p.x * p.x + p.y * p.y * 0.26;
    float k = 0.045 + uRush * 0.05;
    vec2 q = p * (1.0 + k * r2) / (1.0 + k * 1.26);
    vec2 ca = q * r2 * (0.0020 + uRush * 0.0010);
    vec3 col = vec3(texture2D(tColor, (q + ca) * 0.5 + 0.5).r, texture2D(tColor, q * 0.5 + 0.5).g, texture2D(tColor, (q - ca) * 0.5 + 0.5).b);
    vec2 uv = q * 0.5 + 0.5;
    vec3 bl = texture2D(tBloom, uv).rgb;
    col = mix(col, bl, 0.075);
    col += vec3(1.0, 0.33, 0.12) * max(bl - 1.0, 0.0) * 0.085;        // halation: red glow in the film base
    col += texture2D(tStreak, uv).rgb * vec3(0.75, 0.85, 1.1) * 0.10; // anamorphic streak
    col += texture2D(tShaft, uv).rgb * vec3(1.0, 0.88, 0.70) * uShaft;
    col *= uExposure;
    float pk = max(col.r, max(col.g, col.b));
    col = mix(col, vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), smoothstep(2.5, 12.0, pk) * 0.5);
    col = max(hable(col * 1.9 * 1.35) / hable(vec3(11.2)), 0.0);
    float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col *= mix(vec3(0.99, 1.0, 1.02), uWarm, smoothstep(0.12, 0.70, l));
    col = mix(col, col * uCool, (1.0 - smoothstep(0.0, 0.38, l)) * 0.65);
    col = pow(max(col, 0.0), vec3(1.0 / 2.2));
    col = mix(col, col * col * (3.0 - 2.0 * col), uPunch);
    col = max(mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 1.20), 0.0);
    col *= 1.0 - 0.24 * smoothstep(0.25, 1.25, r2);
    float f24 = floor(uTime * 24.0);
    vec2 gp = gl_FragCoord.xy * (1080.0 / uRes.y) / 1.35 + vec2(h21(vec2(f24, 2.3)), h21(vec2(f24, 7.9))) * 977.0;
    float g = (gn(gp) + gn(gp * 1.93 + 17.0) * 0.62 + gn(gp * 3.71 + 51.0) * 0.38 - 1.0) * 1.35;
    l = clamp(dot(col, vec3(0.333)), 0.0, 1.0);
    col += g * uGrain * mix(0.35, 1.0, 4.0 * l * (1.0 - l));
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

const val = (v) => ({ value: v });

export class Post {
  constructor(renderer, camera) {
    this.renderer = renderer;
    this.camera = camera;
    this.black = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    this.black.needsUpdate = true;
    this.shared = {
      tDepth: val(null), uNF: val(new THREE.Vector2(camera.near, camera.far)), uInvVP: val(new THREE.Matrix4()),
      uReproj: val(new THREE.Matrix4()), uRes: val(new THREE.Vector2()), uHero: val(new THREE.Vector3(0, -999, 0)),
    };
    this.look = { dust: val(1), exposure: val(1), warm: val(new THREE.Color()), cool: val(new THREE.Color()), rush: val(0) };
    this.dofSet = [0, 8, 0]; // strength, focus distance in metres, widest blur in px
    this.vp = new THREE.Matrix4();
    this.prevVP = new THREE.Matrix4();
    this.cut = true;
    this.dt = 1 / 60;
    const px = () => val(new THREE.Vector2());
    this.down = new Pass(downFrag, { tIn: val(null), uPx: px(), uFirst: val(0) });
    this.up = new Pass(upFrag, { tIn: val(null), tBase: val(null), uPx: px(), uMix: val(0.55) });
    this.streak = new Pass(streakFrag, { tIn: val(null), uPx: px(), uTh: val(0), uStep: val(1) });
    this.shaft = new Pass(shaftFrag, { tColor: val(null), tDepth: this.shared.tDepth, uSun: val(new THREE.Vector2()), uTh: val(0.9) });
    this.beamsBlur = new Pass(beamsBlurFrag, { tIn: val(null), uDir: px() });
    this.dof = new Pass(dofFrag, { tColor: val(null), tDepth: this.shared.tDepth, uNF: this.shared.uNF, uDof: val(new THREE.Vector3()), uRes: this.shared.uRes });
    const L = this.look;
    this.print = new Pass(printFrag, {
      tColor: val(null), tBloom: val(null), tStreak: val(null), tShaft: val(null), uRes: this.shared.uRes, uTime: U.uTime,
      uExposure: L.exposure, uWarm: L.warm, uCool: L.cool, uShaft: val(0), uPunch: val(0.58), uGrain: val(0.026), uRush: L.rush,
    });
    this.targets = [];
  }

  setQuality(q) {
    this.q = q;
    [this.beams, this.lens].forEach((p) => p && p.material.dispose());
    this.beams = q.beams ? new Pass(beamsFrag(q.beams), { ...U, ...this.shared, uDust: this.look.dust, uCam: val(new THREE.Vector3()) }) : null;
    this.lens = new Pass(lensFrag(q.blur), { ...this.shared, tColor: val(null), tBeams: val(null), uBeams: val(q.beams ? 1 : 0), uShutter: val(0) });
  }

  setSize(w, h) {
    this.targets.forEach((t) => {
      if (t.depthTexture) t.depthTexture.dispose();
      t.dispose();
    });
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.scene = makeTarget(w, h, { samples: this.q.msaa, depthBuffer: true, depthTexture });
    this.a = makeTarget(w, h);
    this.b = makeTarget(w, h);
    this.beamA = makeTarget(w / 2, h / 2);
    this.beamB = makeTarget(w / 2, h / 2);
    this.shaftT = makeTarget(w / 4, h / 4);
    this.mips = Array.from({ length: BLOOM_LEVELS }, (_, i) => makeTarget(w / 2 ** (i + 1), h / 2 ** (i + 1)));
    this.ups = this.mips.slice(0, -1).map((t) => makeTarget(t.width, t.height));
    this.stA = makeTarget(w / 4, h / 8);
    this.stB = makeTarget(w / 4, h / 8);
    this.targets = [this.scene, this.a, this.b, this.beamA, this.beamB, this.shaftT, ...this.mips, ...this.ups, this.stA, this.stB];
    this.shared.tDepth.value = depthTexture;
    this.shared.uRes.value.set(w, h);
    this.cut = true;
  }

  bloom(src) {
    const { renderer, down, up, mips, ups } = this;
    let s = src;
    mips.forEach((t, i) => {
      down.u.tIn.value = s.texture;
      down.u.uPx.value.set(1 / s.width, 1 / s.height);
      down.u.uFirst.value = i === 0 ? 1 : 0;
      down.render(renderer, t);
      s = t;
    });
    for (let i = ups.length - 1; i >= 0; i--) {
      up.u.tIn.value = s.texture;
      up.u.uPx.value.set(1 / s.width, 1 / s.height);
      up.u.tBase.value = mips[i].texture;
      up.render(renderer, ups[i]);
      s = ups[i];
    }
    return s;
  }

  drawStreak() {
    const { renderer, streak, stA, stB } = this;
    const run = (src, dst, th, step) => {
      streak.u.tIn.value = src.texture;
      streak.u.uPx.value.set(1 / src.width, 1 / src.height);
      streak.u.uTh.value = th;
      streak.u.uStep.value = step;
      streak.render(renderer, dst);
    };
    run(this.mips[1], stA, 1.9, 1.5);
    run(stA, stB, 0, 5);
    return stB;
  }

  drawShaft(src) {
    const s = new THREE.Vector3().copy(U.uSunDir.value).multiplyScalar(1000).add(this.camera.position).project(this.camera);
    const ahead = U.uSunDir.value.dot(this.camera.getWorldDirection(new THREE.Vector3()));
    const edge = Math.max(Math.abs(s.x), Math.abs(s.y));
    const k = ahead > 0 ? THREE.MathUtils.clamp((1.7 - edge) / 0.7, 0, 1) * (1 - U.uNight.value) : 0;
    this.print.u.uShaft.value = k * 0.55;
    if (k <= 0) return this.black;
    this.shaft.u.tColor.value = src.texture;
    this.shaft.u.uSun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5);
    this.shaft.render(this.renderer, this.shaftT);
    return this.shaftT.texture;
  }

  render(scene, dt) {
    const { renderer, camera, shared } = this;
    this.dt += (dt - this.dt) * 0.06; // smoothed: a browser hiccup must not change the blur length
    renderer.setRenderTarget(this.scene);
    renderer.clear();
    renderer.render(scene, camera);

    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    shared.uInvVP.value.copy(this.vp).invert();
    if (this.cut) this.prevVP.copy(this.vp);
    shared.uReproj.value.multiplyMatrices(this.prevVP, shared.uInvVP.value);
    this.prevVP.copy(this.vp);
    this.cut = false;

    if (this.beams) {
      // full-screen quads have their own camera, so hand over the real camera position
      this.beams.u.uCam.value.copy(camera.position);
      this.beams.render(renderer, this.beamA);
      this.beamsBlur.u.tIn.value = this.beamA.texture;
      this.beamsBlur.u.uDir.value.set(1 / this.beamA.width, 0);
      this.beamsBlur.render(renderer, this.beamB);
      this.beamsBlur.u.tIn.value = this.beamB.texture;
      this.beamsBlur.u.uDir.value.set(0, 1 / this.beamA.height);
      this.beamsBlur.render(renderer, this.beamA);
    }
    this.lens.u.tColor.value = this.scene.texture;
    this.lens.u.tBeams.value = this.beams ? this.beamA.texture : this.black;
    this.lens.u.uShutter.value = Math.min(3, 1 / 48 / Math.max(this.dt, 1 / 240));
    this.lens.render(renderer, this.a);

    let src = this.a;
    if (this.q.dof && this.dofSet[0] > 0.01) {
      const px = shared.uRes.value.y / 820;
      this.dof.u.tColor.value = src.texture;
      this.dof.u.uDof.value.set(this.dofSet[0] * px, this.dofSet[1], Math.max(0.5, this.dofSet[2] * px));
      this.dof.render(renderer, this.b);
      src = this.b;
    }
    const pu = this.print.u;
    pu.tShaft.value = this.drawShaft(src);
    pu.tBloom.value = this.bloom(src).texture;
    pu.tStreak.value = this.drawStreak().texture;
    pu.tColor.value = src.texture;
    this.print.render(renderer, null);
  }
}
