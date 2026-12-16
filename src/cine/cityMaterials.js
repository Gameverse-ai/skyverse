// Glowing points: street lamps, car lamps and traffic lights. Facades live in facade.js, streets and river in ground.js.
import * as THREE from 'three';
import { U } from './shared.js';
import { SIGNAL_GLSL } from '../street/signals.js';

/** Round glowing sprites (street lamps, car lights) that never shrink below a pixel or so. */
export function createGlowPoints(color, size, uniform, minPx = 1.1) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { ...U, uColor: { value: new THREE.Color(...color) }, uSize: { value: size }, uRes: { value: 900 }, uPower: uniform },
    vertexShader: /* glsl */ `
      uniform float uSize, uRes, uPower, uHazeDensity; varying float vA;
      void main() {
        vec4 m = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * m;
        float px = uSize * uRes * projectionMatrix[1][1] * 0.5 / max(-m.z, 0.1);
        gl_PointSize = clamp(px, ${minPx.toFixed(1)}, 60.0);
        vA = uPower * min(1.0, px * px / ${(minPx * minPx).toFixed(2)} * 3.0) * exp(m.z * uHazeDensity * 0.9);
        if (uPower < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; varying float vA;
      void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(uColor * vA * (smoothstep(1.0, 0.0, r) * 0.35 + smoothstep(0.45, 0.1, r)), 0.0); }`,
  });
}

/** Traffic lights: aLamp = (axis, crossing x, crossing z); the colour follows the same clock as the cars. */
export function createSignalPoints() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { ...U, uRes: { value: 900 } },
    vertexShader: /* glsl */ `
      ${SIGNAL_GLSL}
      attribute vec3 aLamp; uniform float uRes, uTime, uHazeDensity; varying vec3 vC;
      void main() {
        vec4 m = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * m;
        float px = 0.62 * uRes * projectionMatrix[1][1] * 0.5 / max(-m.z, 0.1);
        gl_PointSize = clamp(px, 1.0, 60.0);
        vC = signalColor(uTime, aLamp.x, aLamp.yz) * min(1.0, px * px) * exp(m.z * uHazeDensity);
        if (-m.z > 420.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: 'varying vec3 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * (smoothstep(1.0, 0.0, r) * 0.22 + smoothstep(0.50, 0.32, r)), 0.0); }',
  });
}
