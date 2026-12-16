// Draws Kite's line of light, from the wrist to wherever it caught, and the little drone that holds it in mid-air.
import * as THREE from 'three';
import { patch } from '../cine/shared.js';

const UP = new THREE.Vector3(0, 1, 0);

export class LineView {
  constructor(scene) {
    const glow = patch(new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 3.0, 1.3) }));
    this.cord = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1, 6, 1, true).translate(0, 0.5, 0), glow);
    this.cord.frustumCulled = false;
    this.drone = new THREE.Group();
    const shell = patch(new THREE.MeshStandardMaterial({ color: '#e9e2d2', roughness: 0.4 }), { rim: 0.4 });
    this.drone.add(new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 10).scale(1, 0.55, 1), shell), new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05, 8, 24).rotateX(Math.PI / 2), shell), new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8).translate(0, -0.13, 0), glow));
    this.cord.visible = false;
    this.drone.visible = false;
    scene.add(this.cord, this.drone);
    this.shoot = 0;
  }

  update(dt, player, hero) {
    const { line } = player;
    this.cord.visible = !!line;
    this.drone.visible = !!(line && line.drone);
    if (!line) {
      this.shoot = 0;
      return;
    }
    this.shoot = Math.min(1, this.shoot + dt * 9);
    const from = hero.handWorld(new THREE.Vector3());
    const d = line.at.clone().sub(from);
    const len = d.length();
    this.cord.position.copy(from);
    this.cord.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / Math.max(len, 0.01)));
    this.cord.scale.set(1, len * this.shoot, 1);
    this.drone.position.copy(line.at).setY(line.at.y + 0.15);
    this.drone.rotation.y += dt * 6;
  }
}
