// Vapour trails: two ribbons that peel off the hero's hands at high speed and fade behind.
import * as THREE from 'three';
import { U, ATMOS } from './shared.js';

const POINTS = 64;
const LIFE = 1.5;

export class Trail {
  constructor(scene) {
    this.pts = [];
    this.pos = new Float32Array(POINTS * 2 * 3);
    this.alpha = new Float32Array(POINTS * 2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aA', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aS', new THREE.BufferAttribute(Float32Array.from({ length: POINTS * 2 }, (_, i) => (i % 2) * 2 - 1), 1));
    const idx = [];
    for (let i = 0; i < POINTS - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U },
      vertexShader: 'attribute float aA, aS; varying float vA, vS; varying vec3 vP; void main() { vA = aA; vS = aS; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${ATMOS} varying float vA, vS; varying vec3 vP;
        void main() { vec3 c = uSunCol * 0.38 * airVis(vP) + uAmbient * 1.3; gl_FragColor = vec4(applyAtmos(c, vP), vA * pow(max(1.0 - vS * vS, 0.0), 1.5) * smoothstep(7.0, 45.0, length(vP - cameraPosition))); }`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 30;
    scene.add(this.mesh);
  }

  clear() {
    this.pts = [];
  }

  update(dt, at, camera, strength) {
    const last = this.pts[0];
    const aged = this.pts.map((p) => ({ ...p, t: p.t + dt })).filter((p) => p.t < LIFE);
    const move = !last || last.p.distanceToSquared(at) > 0.4;
    this.pts = (move ? [{ p: at.clone(), t: 0, k: strength }, ...aged] : aged).slice(0, POINTS);
    this.mesh.visible = this.pts.length > 2 && this.pts.some((p) => p.k > 0.01);
    if (!this.mesh.visible) return;
    const dir = new THREE.Vector3();
    const side = new THREE.Vector3();
    for (let i = 0; i < POINTS; i++) {
      const p = this.pts[Math.min(i, this.pts.length - 1)];
      const n = this.pts[Math.min(i + 1, this.pts.length - 1)];
      if (n !== p) dir.subVectors(p.p, n.p);
      side.crossVectors(dir, p.p.clone().sub(camera.position)).normalize();
      const life = p.t / LIFE;
      const w = 0.02 + life * 0.2;
      const a = i >= this.pts.length - 1 ? 0 : p.k * (1 - life) ** 2 * 0.24;
      for (let s = 0; s < 2; s++) {
        const o = (i * 2 + s) * 3;
        const g = s * 2 - 1;
        this.pos[o] = p.p.x + side.x * w * g;
        this.pos[o + 1] = p.p.y + side.y * w * g;
        this.pos[o + 2] = p.p.z + side.z * w * g;
        this.alpha[i * 2 + s] = a;
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.aA.needsUpdate = true;
  }
}
