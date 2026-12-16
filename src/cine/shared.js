// Shared light + air for every material: one uniform object, one GLSL chunk, one patch().
// Technique and starting values follow the threejs-cinematic-scenes skill by Michael Heina (MIT).
import * as THREE from 'three';

const blank = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType);
blank.needsUpdate = true;

/** Bound by reference into every material, so setting a value here updates the whole world. */
export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color(1, 1, 1) },
  uAmbient: { value: new THREE.Color(0.3, 0.3, 0.4) },
  uHazeAway: { value: new THREE.Color(0.5, 0.5, 0.6) },
  uHazeSun: { value: new THREE.Color(1, 0.7, 0.5) },
  uHazeDensity: { value: 0.0009 },
  uHazeFall: { value: 0.006 },
  uNight: { value: 0 },
  uLamps: { value: 0 },
  uLit: { value: 0.2 },
  tSky: { value: blank },
  uSkyRot: { value: 0 },
  tCity: { value: blank },
  uCityExt: { value: 1 },
  tShN: { value: blank }, // sun depth of moving things: sharp map round the hero, wide map round the street
  tShF: { value: blank },
  uShN: { value: new THREE.Matrix4() },
  uShF: { value: new THREE.Matrix4() },
  uShSize: { value: new THREE.Vector2(1, 1) },
  uGrid: { value: new THREE.Vector4(1, 1, 1, 1) }, // half city, block pitch, street width, shoreline
  uLite: { value: 0 }, // 1 while drawing the mirror: leave out what blur would hide
  uWet: { value: 0.5 },
  uRipples: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, 0, 99, 0)) },
  tMirror: { value: blank },
  uMirVP: { value: new THREE.Matrix4() },
  uMirOn: { value: 0 },
};

/** Sky lookup: azimuth across, elevation up, squeezed so the horizon gets most of the texels. */
export const SKY_LOOKUP = /* glsl */ `
  uniform sampler2D tSky;
  uniform float uSkyRot;
  vec4 skyTex(vec3 d) {
    float az = atan(d.x, d.z) - uSkyRot;
    float el = asin(clamp(d.y, 0.0, 1.0));
    return textureLod(tSky, vec2(az / 6.2831853, sqrt(el / 1.5707963)), 0.0);
  }
`;

export const ATMOS = /* glsl */ `
  uniform vec3 uSunDir, uSunCol, uAmbient, uHazeAway, uHazeSun;
  uniform sampler2D tShN, tShF; uniform mat4 uShN, uShF; uniform vec2 uShSize; uniform vec4 uGrid;
  uniform float uHazeDensity, uHazeFall, uCityExt, uTime, uNight, uLamps, uLit;
  uniform sampler2D tCity; // r: height below which the sun is blocked, g: roof height
  ${SKY_LOOKUP}
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  // whole-number hash: the float one gives neighbouring cells different corners far from the origin
  float ih(ivec2 c) {
    uint n = uint(c.x) * 1597334677u ^ uint(c.y) * 3812015801u;
    n = (n ^ (n >> 15u)) * 2246822519u; n ^= n >> 13u;
    return float(n & 0xffffu) / 65535.0;
  }
  float vn(vec2 p) {
    vec2 b = floor(p), f = p - b; f = f * f * (3.0 - 2.0 * f);
    ivec2 i = ivec2(b);
    return mix(mix(ih(i), ih(i + ivec2(1, 0)), f.x), mix(ih(i + ivec2(0, 1)), ih(i + ivec2(1, 1)), f.x), f.y);
  }
  vec2 cityUv(vec3 p) { return p.xz / (2.0 * uCityExt) + 0.5; }
  float airVis(vec3 p) {
    vec2 uv = cityUv(p);
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 1.0;
    float s = textureLod(tCity, uv, 0.0).r;
    return smoothstep(s - 2.2, s - 0.5, p.y);
  }
  // paint strokes: long soft streaks with a finer dry-brush layer on top
  float brush(vec2 p) {
    p = vec2(p.x * 0.94 + p.y * 0.34, p.y * 0.94 - p.x * 0.34);
    float a = vn(vec2(p.x * 0.7 + vn(p * 0.4) * 2.0, p.y * 3.6)), b = vn(vec2(p.x * 2.1 + 7.0, p.y * 11.0));
    return a * 0.62 + b * 0.38;
  }
  float shTap(sampler2D t, vec2 uv, float z, float size) {
    vec2 st = uv * size - 0.5, b = floor(st), f = st - b;
    float s = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      float wx = x < 0 ? 1.0 - f.x : x > 0 ? f.x : 1.0, wy = y < 0 ? 1.0 - f.y : y > 0 ? f.y : 1.0;
      s += step(z, textureLod(t, (b + vec2(float(x), float(y)) + 0.5) / size, 0.0).r) * wx * wy;
    }
    return s * 0.25;
  }
  // shadows of the hero, cars and people
  float dynVis(vec3 p) {
    vec3 q = (uShN * vec4(p, 1.0)).xyz * 0.5 + 0.5;
    if (all(greaterThan(q, vec3(0.01))) && all(lessThan(q, vec3(0.99)))) return shTap(tShN, q.xy, q.z - 0.00012, uShSize.x);
    q = (uShF * vec4(p, 1.0)).xyz * 0.5 + 0.5;
    vec2 e = min(q.xy, 1.0 - q.xy);
    float in_ = smoothstep(0.0, 0.06, min(e.x, e.y));
    if (in_ <= 0.0 || q.z > 0.999) return 1.0;
    return mix(1.0, shTap(tShF, q.xy, q.z - 0.0006, uShSize.y), in_);
  }
  // light falling from the street lamps, which stand twice a block on every kerb
  float lampPool(vec3 p) {
    vec2 c = p.xz + uGrid.x, a = abs(c - floor(c / uGrid.y + 0.5) * uGrid.y);
    float at = uGrid.z * 0.5 + 0.2, cell = uGrid.y * 0.5;
    float lx = length(vec2(a.x - at, (fract(c.y / cell) - 0.5) * cell)) / 3.6;
    float lz = length(vec2(a.y - at, (fract(c.x / cell) - 0.5) * cell)) / 3.6;
    lx *= lx; lz *= lz;
    return 1.0 / (1.0 + lx * 1.6 + lx * lx * 0.07) + 1.0 / (1.0 + lz * 1.6 + lz * lz * 0.07);
  }
  float sunVis(vec3 p, vec3 n) {
    vec3 q = p + n * 1.3;
    float o = 0.45 + 0.0012 * length(p - cameraPosition);
    float v = airVis(q + vec3(o, 0, 0)) + airVis(q + vec3(-o, 0, o)) + airVis(q + vec3(0, 0, -o));
    return v / 3.0 * dynVis(p + n * 0.05);
  }
  // how much open sky a point sees, from the blurred roof heights around it
  float cityAO(vec3 p) {
    vec2 uv = cityUv(p);
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 1.0;
    float a = textureLod(tCity, uv, 3.5).g, b = textureLod(tCity, uv, 5.5).g;
    float oa = clamp((a - p.y) / 26.0, 0.0, 1.0), ob = clamp((b - p.y) / 48.0, 0.0, 1.0);
    return (1.0 - 0.45 * oa) * (1.0 - 0.45 * ob);
  }
  vec3 hazeCol(vec3 dir) {
    float sa = max(dot(normalize(dir.xz + 1e-5), normalize(uSunDir.xz + 1e-5)), 0.0);
    return mix(uHazeAway, uHazeSun, sa * sa * (0.55 + 0.45 * sa));
  }
  float hazeDepth(vec3 p) {
    vec3 v = p - cameraPosition;
    float dy = v.y * uHazeFall;
    float k = abs(dy) < 1e-3 ? 1.0 : (1.0 - exp(-dy)) / dy;
    return uHazeDensity * exp(-max(cameraPosition.y, 0.0) * uHazeFall) * k * length(v) + length(v) * 0.00009;
  }
  vec3 applyAtmos(vec3 c, vec3 p) {
    float t = exp(-hazeDepth(p));
    c = mix(hazeCol(normalize(p - cameraPosition)), c, t);
    float l = max(c.r, max(c.g, c.b));
    return c * min(1.0, 14.0 / max(l, 1e-4));
  }
`;

/**
 * Route a stock three.js material through the shared light and air.
 * opts: { rim, trans (backlit cloth), fabric (woven suit texture) }
 */
export function patch(mat, { rim = 0, trans = 0, fabric = 0 } = {}) {
  const key = `cine-${rim}-${trans}-${fabric}-${mat.type}`;
  mat.fog = false;
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vOPos;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 wp_ = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp_ = instanceMatrix * wp_;
        #endif
        vWPos = (modelMatrix * wp_).xyz; vOPos = position;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos; varying vec3 vOPos;\n${ATMOS}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${fabric ? 'vec2 wv = vec2(atan(vOPos.x, vOPos.z) * 14.0, vOPos.y * 70.0); diffuseColor.rgb *= 0.95 + 0.07 * smoothstep(0.1, 0.5, abs(fract(wv.x + 0.5 * mod(floor(wv.y), 2.0)) - 0.5)) * smoothstep(0.05, 0.4, abs(fract(wv.y) - 0.5));' : ''}`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        vec3 wn_ = inverseTransformDirection(normal, viewMatrix);
        vec3 wv_ = normalize(cameraPosition - vWPos);
        float sv_ = ${rim ? 'airVis(vWPos + vec3(0.0, 1.0, 0.0)) * dynVis(vWPos + wn_ * 0.035)' : 'sunVis(vWPos, wn_)'};
        reflectedLight.directDiffuse *= sv_;
        reflectedLight.directSpecular *= sv_;
        reflectedLight.indirectDiffuse *= cityAO(vWPos);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.55, 0.22) * uLamps * lampPool(vWPos) * exp(-max(vWPos.y, 0.0) * 0.16) * 0.9;
        ${trans ? `reflectedLight.directDiffuse += diffuseColor.rgb * uSunCol * sv_ * max(dot(-wn_, uSunDir), 0.0) * ${trans.toFixed(2)};` : ''}
        ${rim ? `float fr_ = pow(1.0 - clamp(dot(wn_, wv_), 0.0, 1.0), 3.0);
        reflectedLight.directSpecular += (uSunCol * sv_ * smoothstep(-0.35, 0.6, dot(wn_, uSunDir)) + uAmbient * 0.8) * fr_ * ${rim.toFixed(2)};` : ''}`,
      )
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = applyAtmos(gl_FragColor.rgb, vWPos);');
  };
  return mat;
}

/** Full-screen pass helper. */
const fsGeo = new THREE.BufferGeometry();
fsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

// Passes sample inside loops and branches, where implicit derivatives are undefined: always read LOD 0.
const LOD0 = '#undef texture2D\n#define texture2D(s, uv) textureLod(s, uv, 0.0)\n';

export class Pass {
  constructor(fragmentShader, uniforms = {}) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: LOD0 + fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
    });
    this.u = this.material.uniforms;
    this.mesh = new THREE.Mesh(fsGeo, this.material);
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.mesh);
  }

  render(renderer, target) {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, fsCam);
  }
}

export function makeTarget(w, h, opts = {}) {
  return new THREE.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    ...opts,
  });
}
