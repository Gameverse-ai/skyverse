// City-wide sun shadows without a shadow map: draw the roofs from above into a height texture, then
// slide it along the sun so each texel knows the height below which the sun is blocked.
// One small texture then shadows every wall, street and cubic metre of air.
import * as THREE from 'three';
import { U, Pass, makeTarget } from './shared.js';

const SIZE = 1536;
const PASSES = 10; // doubling steps: reaches 2^10 texels
const MARGIN = 40;

export class CityLight {
  constructor(renderer) {
    this.renderer = renderer;
    const nearest = { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.height = makeTarget(SIZE, SIZE, { ...nearest, depthBuffer: true });
    this.ping = makeTarget(SIZE, SIZE, nearest);
    this.pong = makeTarget(SIZE, SIZE, nearest);
    this.out = makeTarget(SIZE, SIZE, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.heightMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uExt: { value: 1 } },
      vertexShader: `uniform float uExt; varying float vY;
        void main() {
          vec4 p = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            p = instanceMatrix * p;
          #endif
          p = modelMatrix * p; vY = p.y;
          gl_Position = vec4(p.xz / uExt, 0.98 - clamp(p.y, 0.0, 400.0) / 210.0, 1.0);
        }`,
      fragmentShader: 'varying float vY; void main() { gl_FragColor = vec4(max(vY, 0.0)); }',
    });
    this.slide = new Pass(
      `uniform sampler2D tIn; uniform vec2 uOff; uniform float uDrop; varying vec2 vUv;
       void main() {
         vec2 q = vUv + uOff;
         float far = (any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)))) ? 0.0 : texture2D(tIn, q).r - uDrop;
         gl_FragColor = vec4(max(texture2D(tIn, vUv).r, far));
       }`,
      { tIn: { value: null }, uOff: { value: new THREE.Vector2() }, uDrop: { value: 0 } },
    );
    this.pack = new Pass(
      'uniform sampler2D tS, tH; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tS, vUv).r, texture2D(tH, vUv).r, 0.0, 1.0); }',
      { tS: { value: null }, tH: { value: null } },
    );
    this.scene = new THREE.Scene();
    this.camera = new THREE.Camera();
  }

  /** meshes: solid city meshes (untransformed parents). Call when the city changes. */
  setCity(group, half) {
    const { renderer, scene } = this;
    this.ext = half + MARGIN;
    this.heightMat.uniforms.uExt.value = this.ext;
    const culled = [];
    group.traverse((o) => {
      if (!o.isMesh) return;
      culled.push([o, o.frustumCulled]);
      o.frustumCulled = false;
    });
    const parent = group.parent;
    scene.add(group);
    scene.overrideMaterial = this.heightMat;
    renderer.setRenderTarget(this.height);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, this.camera);
    renderer.setRenderTarget(null);
    scene.remove(group);
    if (parent) parent.add(group);
    culled.forEach(([o, f]) => {
      o.frustumCulled = f;
    });
  }

  bake(sunDir) {
    const { renderer, slide } = this;
    const flat = Math.hypot(sunDir.x, sunDir.z) || 1e-3;
    const tan = sunDir.y / flat;
    const texel = (2 * this.ext) / SIZE;
    let src = this.height;
    let dst = this.ping;
    for (let k = 0; k < PASSES; k++) {
      const n = 2 ** k;
      slide.u.tIn.value = src.texture;
      slide.u.uOff.value.set((sunDir.x / flat) * (n / SIZE), (sunDir.z / flat) * (n / SIZE));
      slide.u.uDrop.value = n * texel * tan;
      slide.render(renderer, dst);
      src = dst;
      dst = dst === this.ping ? this.pong : this.ping;
    }
    this.pack.u.tS.value = src.texture;
    this.pack.u.tH.value = this.height.texture;
    this.pack.render(renderer, this.out);
    renderer.setRenderTarget(null);
    U.tCity.value = this.out.texture;
    U.uCityExt.value = this.ext;
  }
}
