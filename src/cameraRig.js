// Third-person camera that follows the hero, with mouse/touch drag to look around.
import * as THREE from 'three';
import { rayHit } from './world/solids.js';

const PITCH_IDLE = 0.2;
const PITCH_WALK = 0.26;
export const PITCH_FLY = 0.2; // camera tilt that means 'fly level'
const TARGET_Y = 1.55; // just over the hero's shoulders
const MIN_DIST = 1.6;
const SKIN = 0.45; // gap kept between the lens and a wall
const MANUAL_HOLD = 2.5; // seconds a manual look stays before auto-follow resumes

export class CameraRig {
  constructor(camera, dom) {
    this.camera = camera;
    this.yaw = 0;
    this.pitch = PITCH_IDLE;
    this.dist = 5;
    this.reach = 5; // distance after walls are taken into account
    this.roll = 0;
    this.lastHeading = 0;
    this.turn = 0;
    this.time = 0;
    this.calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.manual = 0;
    this.shake = 0;
    this.load = 0; // 0..1, how much of the frame a carried car needs
    this.target = new THREE.Vector3();
    this.bindDrag(dom);
  }

  bindDrag(dom) {
    let last = null;
    dom.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && e.clientX < window.innerWidth * 0.45) return; // left side is the joystick
      last = { x: e.clientX, y: e.clientY, id: e.pointerId };
    });
    window.addEventListener('pointermove', (e) => {
      if (!last || e.pointerId !== last.id) return;
      this.look((e.clientX - last.x) * 0.005, (e.clientY - last.y) * 0.004);
      last = { ...last, x: e.clientX, y: e.clientY };
    });
    const end = (e) => {
      if (last && e.pointerId === last.id) last = null;
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  look(dYaw, dPitch) {
    this.yaw -= dYaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dPitch, -0.5, 1.45);
    this.manual = MANUAL_HOLD;
  }

  snapBehind(heading, pitch = PITCH_IDLE) {
    this.yaw = heading + Math.PI;
    this.pitch = pitch;
    this.manual = 0;
  }

  faceTowards(from, to) {
    this.yaw = Math.atan2(-(to.x - from.x), -(to.z - from.z));
    this.manual = MANUAL_HOLD;
  }

  /** How far the lens can pull back before it would enter a building. */
  clearDistance(layout, dir, want) {
    const hit = rayHit(layout, this.target, dir, want, SKIN);
    const best = hit ? hit.t : want;
    return Math.max(MIN_DIST, best);
  }

  update(dt, player, input, layout) {
    this.time += dt;
    this.manual = Math.max(0, this.manual - dt);
    if (input.lookX) this.look(input.lookX * dt * 2.2, 0);

    const speed = player.speed;
    const moving = speed > 2;
    if (this.manual <= 0 && moving && (player.flying || input.forward > 0.2)) {
      const want = player.heading + Math.PI;
      let d = want - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * (1 - Math.exp(-dt * (player.flying ? 1.6 : 1.1)));
    }
    if (this.manual <= 0) {
      const want = player.flying ? PITCH_FLY : moving || !player.grounded ? PITCH_WALK : PITCH_IDLE;
      this.pitch += (want - this.pitch) * (1 - Math.exp(-dt * 1.2));
    }
    this.load += ((player.load === 'car' ? 1 : 0) - this.load) * (1 - Math.exp(-dt * 3));
    const { back, up } = player.hero.camera;
    const wantDist = back + this.load * 6 + (player.line ? 2.4 : 0) + (player.flying ? 5.6 + Math.min(speed, 130) * 0.026 : 4.9 + Math.min(speed, 30) * 0.05);
    this.dist += (wantDist - this.dist) * (1 - Math.exp(-dt * 2));

    this.target.lerp(new THREE.Vector3(player.pos.x, player.pos.y + TARGET_Y + up + this.load * 0.7, player.pos.z), 1 - Math.exp(-dt * 30));
    const cp = Math.cos(this.pitch);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    const clear = layout ? this.clearDistance(layout, dir, this.dist) : this.dist;
    this.reach = clear < this.reach ? clear : this.reach + (clear - this.reach) * (1 - Math.exp(-dt * 4));
    const cam = this.camera;
    cam.position.copy(this.target).addScaledVector(dir, this.reach);
    const floor = player.grounded ? player.pos.y + 0.35 : 0.6;
    cam.position.y = Math.max(cam.position.y, floor);

    // turning rate drives the camera roll and the hero's lean
    let dh = player.heading - this.lastHeading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    this.lastHeading = player.heading;
    const rate = dt > 0 ? THREE.MathUtils.clamp(dh / dt, -3, 3) : 0;
    this.turn += (rate - this.turn) * (1 - Math.exp(-dt * 5));

    const rush = THREE.MathUtils.clamp((player.vel.length() - 45) / 80, 0, 1);
    const look = this.target.clone();
    if (!this.calm) {
      // operator's hand: slow unrelated sines, a little more nervous at speed
      const t = this.time;
      const hand = 0.02 + rush * 0.05;
      look.x += (Math.sin(t * 0.71) + 0.5 * Math.sin(t * 1.73 + 1)) * hand;
      look.y += (Math.sin(t * 0.83 + 2) + 0.4 * Math.sin(t * 2.1)) * hand;
      if (this.shake > 0) {
        const s = this.shake * this.shake * 0.45;
        cam.position.x += (Math.sin(t * 61) + Math.sin(t * 43 + 1)) * 0.25 * s;
        cam.position.y += (Math.sin(t * 53 + 2) + Math.sin(t * 71)) * 0.25 * s;
      }
    }
    this.shake = Math.max(0, this.shake - dt * 1.8);
    cam.lookAt(look);
    const roll = this.calm || !player.flying ? 0 : THREE.MathUtils.clamp(this.turn * -0.07, -0.16, 0.16);
    this.roll += (roll - this.roll) * (1 - Math.exp(-dt * 4));
    cam.rotateZ(this.roll);
    const fov = 52 + rush * 26;
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 3));
      cam.updateProjectionMatrix();
    }
  }
}
