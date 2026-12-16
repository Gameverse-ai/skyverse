// What a broken wall shows: papered rooms, plank floors, plaster ceilings and raw brick along the break.
import * as THREE from 'three';
import { U, ATMOS } from '../cine/shared.js';

export const SURF = { wall: 0, floor: 1, ceiling: 2, brick: 3 };

export function createInteriorMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...U },
    vertexShader: /* glsl */ `
      attribute vec4 aRoom; // surface, daylight, across, up
      attribute float aSeed;
      varying vec3 vP, vN; varying vec4 vRoom; varying float vSeed;
      void main() { vP = position; vN = normal; vRoom = aRoom; vSeed = aSeed; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${ATMOS}
      varying vec3 vP, vN; varying vec4 vRoom; varying float vSeed;
      void main() {
        vec3 view = normalize(cameraPosition - vP), n = normalize(vN);
        if (dot(n, view) < 0.0) n = -n;
        vec2 q = vRoom.zw;
        float kind = floor(vRoom.x + 0.5), day = vRoom.y, pick = h21(vec2(vSeed * 31.0, 4.0));
        vec3 alb;
        if (kind < 0.5) {
          vec3 paper = pick < 0.25 ? vec3(0.42, 0.20, 0.20) : pick < 0.5 ? vec3(0.16, 0.30, 0.30) : pick < 0.75 ? vec3(0.50, 0.40, 0.24) : vec3(0.28, 0.22, 0.38);
          float stripe = smoothstep(0.40, 0.46, abs(fract(q.x * 2.6) - 0.5));
          alb = paper * (0.85 + 0.35 * stripe);
          float panel = step(q.y, 1.0);
          alb = mix(alb, vec3(0.30, 0.22, 0.16) * (0.8 + 0.3 * smoothstep(0.36, 0.40, abs(fract(q.x * 1.3) - 0.5))), panel);
          alb = mix(alb, vec3(0.55, 0.48, 0.38), step(abs(q.y - 1.0), 0.05) + step(q.y, 0.14));
        } else if (kind < 1.5) {
          float row = floor(q.y * 5.0), joint = abs(fract(q.x * 0.45 + h21(vec2(row, 2.0))) - 0.5);
          alb = vec3(0.34, 0.20, 0.11) * (0.65 + 0.6 * h21(vec2(row, floor(q.x * 0.45 + h21(vec2(row, 2.0))))));
          alb *= 1.0 - 0.5 * max(smoothstep(0.44, 0.49, abs(fract(q.y * 5.0) - 0.5)), smoothstep(0.490, 0.497, joint));
        } else if (kind < 2.5) {
          alb = vec3(0.46, 0.43, 0.39);
        } else {
          vec2 b = vec2(q.x * 3.4 + 0.5 * mod(floor(q.y * 7.0), 2.0), q.y * 7.0);
          alb = mix(vec3(0.36, 0.15, 0.09), vec3(0.40, 0.35, 0.31), step(0.6, h21(floor(b) + vSeed * 9.0)));
          alb *= 1.0 - 0.4 * max(smoothstep(0.40, 0.48, abs(fract(b.y) - 0.5)), smoothstep(0.42, 0.48, abs(fract(b.x) - 0.5)));
        }
        alb *= 0.62 + 0.75 * brush(q * 1.5 + vSeed * 40.0);
        float corner = kind < 2.5 ? smoothstep(0.0, 0.7, q.y) * 0.3 + 0.7 : 1.0;
        vec3 amb = uAmbient * (0.16 + 0.75 * day) * (0.75 + 0.25 * n.y);
        amb += vec3(1.0, 0.56, 0.26) * (0.10 + 0.30 * uLit + 0.14 * uLamps);      // lamps still on inside
        amb += uHazeSun * 0.10 * day * max(dot(n, normalize(vec3(uSunDir.x, 0.2, uSunDir.z))), 0.0);
        vec3 col = alb * (amb * corner + uSunCol * max(dot(n, uSunDir), 0.0) * sunVis(vP, n));
        gl_FragColor = vec4(applyAtmos(col, vP), 1.0);
      }`,
  });
}

/** Collects quads and triangles for one building's insides. */
export class RoomMesh {
  constructor(seed) {
    this.seed = seed;
    this.pos = [];
    this.nor = [];
    this.room = [];
  }

  /** p: 4 corners going round; n: normal; uv: 4 pairs in metres. */
  quad(p, n, uv, surf, day) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.pos.push(...p[i]);
      this.nor.push(...n);
      this.room.push(surf, day, ...uv[i]);
    }
  }

  /** A loose block of masonry, turned by `yaw` and lying at a slant. */
  lump(x, y, z, w, h, d, yaw, day) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(yaw * 0.13, yaw, yaw * 0.09)).setPosition(x, y, z));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(g.attributes.normal.getX(i), g.attributes.normal.getY(i), g.attributes.normal.getZ(i));
      this.room.push(SURF.brick, day, p.getX(i) + p.getZ(i), p.getY(i));
    }
    g.dispose();
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aRoom', new THREE.Float32BufferAttribute(this.room, 4));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(new Float32Array(this.pos.length / 3).fill(this.seed), 1));
    return g;
  }
}
