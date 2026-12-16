// Dust, sparks, chips of glass and water drops: one small pool of soft points.
import * as THREE from 'three';
import { U, ATMOS } from './shared.js';

const MAX = 700;
const KINDS = {
  dust: { color: [0.42, 0.36, 0.33], alpha: 0.4, size: [0.5, 2.6], life: 1.3, gravity: -0.6, drag: 2.4, lit: 1 },
  spark: { color: [9, 4.2, 1.1], alpha: 0, size: [0.09, 0.03], life: 0.7, gravity: 22, drag: 0.4, lit: 0 },
  chip: { color: [0.5, 0.56, 0.62], alpha: 1, size: [0.1, 0.06], life: 1.1, gravity: 26, drag: 0.3, lit: 1 },
  drop: { color: [0.62, 0.72, 0.8], alpha: 0.7, size: [0.2, 0.1], life: 1.3, gravity: 22, drag: 0.35, lit: 1 },
  mist: { color: [0.6, 0.68, 0.76], alpha: 0.16, size: [0.8, 4.2], life: 1.5, gravity: 1.2, drag: 1.6, lit: 1 },
};
const rand = (a, b) => a + Math.random() * (b - a);

export class Particles {
  constructor(scene) {
    this.list = [];
    const geo = new THREE.BufferGeometry();
    const attr = (name, size) => geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(MAX * size), size).setUsage(THREE.DynamicDrawUsage));
    attr('position', 3);
    attr('aColor', 4);
    attr('aInfo', 2); // size, lit
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...U, uRes: { value: 900 } },
      vertexShader: `attribute vec4 aColor; attribute vec2 aInfo; uniform float uRes; varying vec4 vC; varying vec3 vP; varying float vLit;
        void main() { vP = position; vC = aColor; vLit = aInfo.y; vec4 m = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * m;
          gl_PointSize = clamp(aInfo.x * uRes * projectionMatrix[1][1] * 0.5 / max(-m.z, 0.1), 1.0, 220.0); }`,
      fragmentShader: `${ATMOS} varying vec4 vC; varying vec3 vP; varying float vLit;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard;
          float soft = mix(smoothstep(1.0, 0.5, r), smoothstep(1.0, 0.0, r), step(vC.a, 0.5));
          vec3 c = vC.rgb;
          if (vLit > 0.5) c *= uSunCol * 0.4 * airVis(vP) + uAmbient * 1.6 + vec3(1.0, 0.55, 0.22) * uLamps * 0.25;
          gl_FragColor = vec4(applyAtmos(c, vP) * (vLit > 0.5 ? vC.a : 1.0), vC.a) * soft;
        }`,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 25;
    scene.add(this.points);
  }

  emit(kind, at, count, speed, { up = 0.6, along = null, spread = 0.3 } = {}) {
    const k = KINDS[kind];
    const room = Math.min(count, MAX - this.list.length);
    for (let i = 0; i < room; i++) {
      const a = rand(0, Math.PI * 2);
      const s = speed * rand(0.25, 1);
      const v = new THREE.Vector3(Math.cos(a) * s, rand(0.2, 1) * speed * up, Math.sin(a) * s);
      if (along) v.add(along);
      const p = at.clone().add(new THREE.Vector3(rand(-spread, spread), rand(0, spread), rand(-spread, spread)));
      this.list.push({ k, p, v, t: 0, life: k.life * rand(0.6, 1.2), grow: rand(0.7, 1.3) });
    }
  }

  update(dt) {
    this.list = this.list.filter((q) => q.t + dt < q.life);
    const { position, aColor, aInfo } = this.points.geometry.attributes;
    this.list.forEach((q, i) => {
      q.t += dt;
      q.v.y -= q.k.gravity * dt;
      q.v.multiplyScalar(Math.exp(-dt * q.k.drag));
      q.p.addScaledVector(q.v, dt);
      const u = q.t / q.life;
      const fade = 1 - u * u;
      const [r, g, b] = q.k.color;
      position.setXYZ(i, q.p.x, q.p.y, q.p.z);
      aColor.setXYZW(i, r * (q.k.lit ? 1 : fade), g * (q.k.lit ? 1 : fade), b * (q.k.lit ? 1 : fade), q.k.alpha * fade);
      aInfo.setXY(i, (q.k.size[0] + (q.k.size[1] - q.k.size[0]) * Math.sqrt(u)) * q.grow, q.k.lit);
    });
    this.points.geometry.setDrawRange(0, this.list.length);
    this.points.visible = this.list.length > 0;
    position.needsUpdate = true;
    aColor.needsUpdate = true;
    aInfo.needsUpdate = true;
  }
}

const SLOTS = 10;

/** Rings spreading on the river. The water shader reads U.uRipples: x, z, age, strength. */
export class Ripples {
  constructor() {
    this.next = 0;
  }

  add(at, strength) {
    U.uRipples.value[this.next].set(at.x, at.z, 0, strength);
    this.next = (this.next + 1) % SLOTS;
  }

  update(dt) {
    U.uRipples.value.forEach((r) => {
      r.z += dt;
    });
  }
}
