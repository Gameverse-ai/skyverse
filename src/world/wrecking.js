// Ties a blow to its consequences: cells go from the building, rubble flies, dust, noise, shaking, people run.
import * as THREE from 'three';
import { Damage } from './damage.js';
import { Debris } from './debris.js';
import { solidsIn } from './solids.js';

const MAX_BURST = 70; // chunks per blow

export class Wrecking {
  constructor(game) {
    this.game = game;
    this.debris = new Debris(game.scene);
    this.damage = null;
  }

  setCity(layout, ruins) {
    this.layout = layout;
    this.debris.clear();
    this.damage = new Damage(layout, { changed: (b) => ruins.refresh(b) });
  }

  reset() {
    this.damage.repairAll();
    this.debris.clear();
  }

  /** Break b where region r is, `depth` metres on along dir. Returns true when something gave way. */
  blow({ b, r, dir, depth, speed }) {
    const gone = this.damage.smash(b, r, dir, depth);
    if (!gone.length) return false;
    const each = Math.ceil(Math.min(MAX_BURST, 16 + gone.length * 9) / gone.length);
    const { game } = this;
    for (const at of gone) {
      this.debris.burst(at, dir, Math.min(26, 6 + speed * 0.3), each, b.color);
      game.particles.emit('dust', new THREE.Vector3(at.x, at.y, at.z), 9, 7, { spread: 1.6, along: dir.clone().multiplyScalar(5) });
    }
    const at = new THREE.Vector3(gone[0].x, gone[0].y, gone[0].z);
    const near = game.loudness(at, 160);
    game.audio.rubble(near);
    game.rig.shake = Math.max(game.rig.shake, near * 0.8);
    game.traffic.people.scare(at.clone().setY(0), 26);
    return true;
  }

  /** The hero runs or flies into a wall hard enough. */
  heroBlow(player, { b, dir, depth, speed }) {
    return this.blow({ b, r: this.outline(player), dir, depth, speed });
  }

  /** Box round the hero and whatever sticks out of them or is being carried. */
  outline(p) {
    const { radius, height } = p.hero;
    const pad = 0.5;
    const r = { x0: p.pos.x - radius - pad, x1: p.pos.x + radius + pad, y0: p.pos.y + 0.1, y1: p.pos.y + height + 0.5, z0: p.pos.z - radius - pad, z1: p.pos.z + radius + pad };
    for (const b of p.balls) {
      r.x0 = Math.min(r.x0, p.pos.x + b.x - b.r - pad);
      r.x1 = Math.max(r.x1, p.pos.x + b.x + b.r + pad);
      r.y0 = Math.min(r.y0, p.pos.y + b.y - b.r - 0.2);
      r.y1 = Math.max(r.y1, p.pos.y + b.y + b.r + 0.4);
      r.z0 = Math.min(r.z0, p.pos.z + b.z - b.r - pad);
      r.z1 = Math.max(r.z1, p.pos.z + b.z + b.r + pad);
    }
    return r;
  }

  /** A thrown car goes through a wall. */
  carBlow({ b, at, dir, speed }) {
    const r = { x0: at.x - 1.7, x1: at.x + 1.7, y0: Math.max(0, at.y - 1.5), y1: at.y + 1.7, z0: at.z - 1.7, z1: at.z + 1.7 };
    return this.blow({ b, r, dir, depth: 3.2, speed });
  }

  /** X: one punch straight ahead. Returns where the fist landed, and whether a wall broke. */
  punch(player) {
    const { hero, pos, heading } = player;
    const dir = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
    const at = pos.clone().addScaledVector(dir, hero.radius + 1);
    const w = hero.radius + 0.35;
    const r = { x0: at.x - w, x1: at.x + w, y0: pos.y + 0.1, y1: pos.y + hero.height + 0.4, z0: at.z - w, z1: at.z + w };
    const hit = solidsIn(this.layout, r).find((s) => s.b);
    const broke = !!hit && this.blow({ b: hit.b, r, dir, depth: hero.smash.punch, speed: 40 });
    return { at: at.setY(pos.y + 1.2), dir, broke };
  }

  update(dt, eye) {
    this.debris.update(dt, this.layout);
    this.damage.tick(eye);
  }
}
