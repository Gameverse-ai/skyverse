// Short opening film before the player takes over. Every shot is a pure function of its own time,
// and the last one lands exactly on the gameplay camera. Any key, click or tap skips it.
import * as THREE from 'three';
import { TOWER } from '../cityLayout.js';

const ease = (t) => t * t * (3 - 2 * t);
const HANDOVER = 0.9; // seconds to glide to the game camera after a skip
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function makeShots(ctx) {
  const { heading, layout } = ctx;
  const f = V(Math.sin(heading), 0, Math.cos(heading));
  const r = V(f.z, 0, -f.x);
  const top = V(0, TOWER.height, 0);
  const alongZ = Math.abs(f.z) > Math.abs(f.x);
  const s = Math.sign(alongZ ? f.z : f.x) || 1;
  const road = layout.pitch / 2;
  return {
    // long lens, skimming the roofs toward the tower with the sun behind it
    approach: {
      dur: 3.6,
      view: (t) => ({
        pos: top.clone().addScaledVector(f, -470 + t * 34).addScaledVector(r, 95 - t * 9).setY(212 - t * 4),
        look: top.clone().addScaledVector(f, 40).setY(TOWER.height - 34 + t * 3),
        fov: 30 - t * 0.7,
        dof: [0, 400, 0],
      }),
    },
    // street level, beams between the buildings
    canyon: {
      dur: 3.0,
      view: (t) => {
        const a = s * (-330 + t * 15);
        const at = (d, y, side) => (alongZ ? V(road + side, y, d) : V(d, y, road + side));
        return { pos: at(a, 5 + t * 1.5, 0.4), look: at(a + s * 90, 17 + t * 5, 0), fov: 38, dof: [26, 60, 5] };
      },
    },
    // round the hero from the front to the player's own camera
    hero: {
      dur: 4.6,
      handover: true,
      view: (t, u) => {
        const a = heading - 1.25 - ease(Math.min(1, u * 1.05)) * (Math.PI - 1.25);
        const d = 2.7 + u * 2.6;
        const look = top.clone().setY(TOWER.height + 1.45);
        return { pos: V(Math.sin(a) * d, TOWER.height + 0.75 + u * 1.3, Math.cos(a) * d), look, fov: 34 + u * 12, dof: [34 * (1 - u), d, 9] };
      },
    },
  };
}

export class Director {
  constructor(camera, onEnd) {
    this.camera = camera;
    this.onEnd = onEnd;
    this.shots = null;
    this.blend = 1;
    this.from = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 60 };
    ['pointerdown', 'keydown'].forEach((type) => window.addEventListener(type, () => this.skip(), true));
  }

  get active() {
    return !!this.shots;
  }

  play(names, ctx) {
    const all = makeShots(ctx);
    this.shots = names.map((n) => all[n]);
    this.i = 0;
    this.t = 0;
    this.blend = 1;
    document.body.classList.add('is-cine');
  }

  skip() {
    if (!this.active) return;
    this.hold();
    this.finish();
  }

  hold() {
    this.from.pos.copy(this.camera.position);
    this.from.quat.copy(this.camera.quaternion);
    this.from.fov = this.camera.fov;
    const near = this.shots[this.i].handover;
    this.blend = near ? 0 : 1; // from a distant shot, cut instead of racing across the city
    this.pendingCut = !near;
  }

  finish() {
    this.shots = null;
    document.body.classList.remove('is-cine');
    this.onEnd();
  }

  /** Call after the game camera has been placed. Returns { cut, dof }. */
  update(dt) {
    const cam = this.camera;
    if (!this.active) {
      const cut = !!this.pendingCut;
      this.pendingCut = false;
      if (this.blend < 1) {
        this.blend = Math.min(1, this.blend + dt / HANDOVER);
        this.mix(ease(this.blend));
      }
      return { cut, dof: null };
    }
    const cut = this.t === 0;
    this.t += dt;
    const shot = this.shots[this.i];
    const u = Math.min(1, this.t / shot.dur);
    const v = shot.view(Math.min(this.t, shot.dur), u);
    if (shot.handover) {
      // the closing third drifts onto the live game camera, so there is no visible hand-off
      const k = ease(THREE.MathUtils.clamp((u - 0.6) / 0.4, 0, 1));
      const game = { pos: cam.position.clone(), quat: cam.quaternion.clone(), fov: cam.fov };
      this.place(v);
      cam.position.lerp(game.pos, k);
      cam.quaternion.slerp(game.quat, k);
      cam.fov += (game.fov - cam.fov) * k;
    } else this.place(v);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    if (this.t >= shot.dur) {
      this.t = 0;
      this.i++;
      if (this.i >= this.shots.length) this.finish();
    }
    return { cut, dof: v.dof };
  }

  place(v) {
    this.camera.position.copy(v.pos);
    this.camera.lookAt(v.look);
    this.camera.fov = v.fov;
  }

  mix(k) {
    const cam = this.camera;
    cam.position.lerpVectors(this.from.pos, cam.position.clone(), k);
    cam.quaternion.slerpQuaternions(this.from.quat, cam.quaternion.clone(), k);
    cam.fov = this.from.fov + (cam.fov - this.from.fov) * k;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
