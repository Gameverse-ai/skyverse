// Real reflections: the city drawn once more from below the ground, small, then blurred by the
// wet road and the river. Colour is premultiplied, so empty pixels fall through to the sky.
import * as THREE from 'three';
import { U } from './shared.js';

export class Mirror {
  constructor(renderer) {
    this.renderer = renderer;
    this.cam = new THREE.PerspectiveCamera();
    this.target = null;
    this.hidden = [];
  }

  setSize(w, h, scale) {
    if (this.target) this.target.dispose();
    this.target = null;
    U.uMirOn.value = scale > 0 ? 1 : 0;
    if (!scale) return;
    this.target = new THREE.WebGLRenderTarget(Math.round(w * scale), Math.round(h * scale), {
      type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true,
    });
    U.tMirror.value = this.target.texture;
  }

  /** hidden: objects that are the mirror itself or make no sense in it. level: height of the mirror. */
  render(scene, camera, hidden, level) {
    if (!this.target) return;
    const { cam, renderer } = this;
    const flip = (v) => v.setY(-v.y);
    cam.position.copy(camera.position).setY(2 * level - camera.position.y);
    cam.up.copy(flip(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion)));
    cam.lookAt(flip(camera.getWorldDirection(new THREE.Vector3())).add(cam.position));
    cam.near = camera.near;
    cam.far = camera.far;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    const was = hidden.map((o) => o.visible);
    hidden.forEach((o) => {
      o.visible = false;
    });
    U.uLite.value = 1;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(null);
    U.uLite.value = 0;
    hidden.forEach((o, i) => {
      o.visible = was[i];
    });
    U.uMirVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  }
}
