// Sun shadows for everything that moves. Two depth pictures from the sun: a sharp one round the hero,
// a wide one over the street. The still city keeps its own baked shadows (cityLight.js).
import * as THREE from 'three';
import { U } from './shared.js';

export const SHADOW_LAYER = 1;
const REACH = 260; // metres in front of and behind the centre, along the sun
const NEAR = { half: 13, size: 1280 };
const FAR = { half: 78, size: 2048 };

const DEPTH_FRAG = 'void main() { gl_FragColor = vec4(gl_FragCoord.z); }';
export const depthMaterial = (vertexShader, uniforms = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide, uniforms });
const plainDepth = depthMaterial('void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }');

export class DynShadow {
  constructor(renderer) {
    this.renderer = renderer;
    this.casters = [];
    const target = (n) =>
      new THREE.WebGLRenderTarget(n, n, { type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
    this.maps = [NEAR, FAR].map(({ half, size }) => {
      const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0, REACH * 2);
      cam.layers.set(SHADOW_LAYER);
      return { half, size, cam, target: target(size) };
    });
    U.tShN.value = this.maps[0].target.texture;
    U.tShF.value = this.maps[1].target.texture;
    U.uShSize.value.set(NEAR.size, FAR.size);
  }

  /** Register meshes that cast. A mesh may bring its own depth material in userData.depth. */
  add(root) {
    root.traverse((o) => {
      if (!o.isMesh || this.casters.includes(o)) return;
      o.layers.enable(SHADOW_LAYER);
      this.casters.push(o);
    });
  }

  drop(root) {
    const gone = new Set();
    root.traverse((o) => gone.add(o));
    this.casters = this.casters.filter((o) => !gone.has(o));
  }

  aim(map, at) {
    const { cam, half, size } = map;
    cam.up.set(0, 1, 0);
    cam.position.copy(at).addScaledVector(U.uSunDir.value, REACH);
    cam.lookAt(at);
    cam.updateMatrixWorld();
    // move in whole texels only, so edges never crawl
    const t = (half * 2) / size;
    const v = at.clone().applyQuaternion(cam.quaternion.clone().invert());
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    cam.position.addScaledVector(right, Math.round(v.x / t) * t - v.x).addScaledVector(up, Math.round(v.y / t) * t - v.y);
    cam.updateMatrixWorld();
  }

  render(scene, hero, camera) {
    const { renderer } = this;
    const ahead = camera.getWorldDirection(new THREE.Vector3()).setY(0).multiplyScalar(this.maps[1].half * 0.55);
    this.aim(this.maps[0], hero.clone().setY(hero.y + 0.8));
    this.aim(this.maps[1], camera.position.clone().add(ahead).setY(Math.max(0, hero.y - 12)));
    const kept = this.casters.map((o) => o.material);
    this.casters.forEach((o) => {
      o.material = o.userData.depth || plainDepth;
    });
    renderer.setClearColor(0xffffff, 1);
    this.maps.forEach((m) => {
      renderer.setRenderTarget(m.target);
      renderer.clear();
      renderer.render(scene, m.cam);
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(null);
    this.casters.forEach((o, i) => {
      o.material = kept[i];
    });
    U.uShN.value.multiplyMatrices(this.maps[0].cam.projectionMatrix, this.maps[0].cam.matrixWorldInverse);
    U.uShF.value.multiplyMatrices(this.maps[1].cam.projectionMatrix, this.maps[1].cam.matrixWorldInverse);
  }
}
