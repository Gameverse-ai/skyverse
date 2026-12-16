// Kite: throws lines of light from a wrist reel. They catch on walls and roofs, or, where there is nothing to
// catch, on a small drone that flies ahead. Swinging, zipping, reeling in, and climbing walls by hand.
import * as THREE from 'three';
import { rayHit } from '../world/solids.js';

const REACH = 62; // longest line, metres
const TOP_SPEED = 64;
const REEL = 26;
const ZIP_SPEED = 74;
const LAUNCH = 24; // a fresh line always starts with at least this much way on
const STRAIGHTEN = 0.85; // share of the sideways pull taken out, so a street is swung along, not across
const CLIMB = { walk: 9, run: 17, side: 7 };
const FAN = [0, 0.4, -0.4, 0.8, -0.8]; // directions tried for a catch, radians off the way ahead
const RISES = [0.75, 0.5, 1.0];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

const chest = (p) => p.pos.clone().setY(p.pos.y + 1.3);

/** Something ahead and overhead to swing from. */
function findCatch(p, layout, yaw, aim) {
  const from = chest(p);
  for (const rise of RISES) {
    for (const turn of FAN) {
      const a = yaw + turn;
      const dir = V(-Math.sin(a) * Math.cos(rise), Math.sin(rise), -Math.cos(a) * Math.cos(rise));
      const hit = rayHit(layout, from, dir, REACH);
      if (hit && hit.t > 18 && hit.t * Math.sin(rise) > 13) return { at: from.addScaledVector(dir, hit.t), drone: false };
    }
  }
  const up = 20 + 16 * THREE.MathUtils.clamp(aim, -0.6, 0.9);
  return { at: V(p.pos.x - Math.sin(yaw) * 26, p.pos.y + up, p.pos.z - Math.cos(yaw) * 26), drone: true };
}

function catchLine(p, layout, yaw, aim, moving) {
  const c = findCatch(p, layout, yaw, aim);
  // the pivot sits nearly straight ahead of the swing, whichever side of the street the line caught
  const side = V(Math.cos(yaw), 0, -Math.sin(yaw));
  const ahead = V(-Math.sin(yaw), 0, -Math.cos(yaw));
  const off = c.at.clone().sub(p.pos).dot(side);
  const pivot = c.at.clone().addScaledVector(side, -off * STRAIGHTEN);
  const len = chest(p).distanceTo(pivot);
  p.line = { ...c, pivot, len: Math.min(len, Math.max(9, c.at.y - 4)), age: 0, zip: false };
  const way = p.vel.dot(ahead);
  if (moving && way < LAUNCH) p.vel.addScaledVector(ahead, LAUNCH - way);
  p.events.push({ type: 'line' });
}

export function dropLine(p, spring = false) {
  if (!p.line) return;
  p.line = null;
  p.lineWait = 0.16;
  if (!spring) return;
  p.vel.multiplyScalar(1.06);
  p.vel.y += 7;
}

/** X: straight along the view to whatever is there. */
function startZip(p, layout, yaw, aim) {
  const from = chest(p);
  const dir = V(-Math.sin(yaw) * Math.cos(aim), Math.sin(aim), -Math.cos(yaw) * Math.cos(aim));
  const hit = rayHit(layout, from, dir, 95);
  const at = from.clone().addScaledVector(dir, hit ? hit.t : 48);
  at.y = Math.max(at.y, 1.5);
  p.line = { at, len: from.distanceTo(at), drone: !hit, age: 0, zip: true };
  p.cling = null;
  p.events.push({ type: 'line' });
}

function zip(p, dt) {
  const d = p.line.at.clone().sub(chest(p));
  const left = d.length();
  p.vel.lerp(d.multiplyScalar(ZIP_SPEED / Math.max(left, 0.01)), 1 - Math.exp(-dt * 9));
  if (left > 2.4 && p.line.age < 1.8) return;
  p.vel.multiplyScalar(0.45);
  p.vel.y = Math.max(p.vel.y, 9);
  dropLine(p);
}

function swing(p, dt, input, wish) {
  const { line, vel } = p;
  vel.y -= p.hero.gravity * dt;
  vel.addScaledVector(wish, 24 * dt);
  line.len = Math.max(9, line.len - dt * (input.up ? REEL : 3.5));
  const d = chest(p).sub(line.pivot);
  const dist = d.length();
  if (dist > line.len) {
    d.multiplyScalar(1 / dist);
    const out = vel.dot(d);
    if (out > 0) vel.addScaledVector(d, -out);
    vel.addScaledVector(d, -Math.min(REEL, (dist - line.len) * 5) * (1 - Math.exp(-dt * 12)));
  }
  if (input.up) vel.addScaledVector(line.pivot.clone().sub(p.pos).normalize(), 46 * dt);
  if (vel.length() > TOP_SPEED) vel.setLength(TOP_SPEED);
  // past the top of the arc: let go, so holding the button keeps the swings coming
  const ahead = (p.pos.x - line.pivot.x) * vel.x + (p.pos.z - line.pivot.z) * vel.z;
  const risen = p.pos.y > line.at.y - line.len * 0.75;
  if ((line.age > 0.5 && ahead > 0 && risen) || p.pos.y > line.at.y - 2 || line.age > 3.5) dropLine(p, true);
}

/** Hands and feet on the wall. Returns false once there is no wall to hold. */
export function climb(p, dt, input, wish) {
  const n = p.cling;
  const fast = input.boost ? CLIMB.run : CLIMB.walk;
  const across = V(-n.z, 0, n.x);
  p.vel.set(0, 0, 0).addScaledVector(across, wish.dot(across) * CLIMB.side).addScaledVector(n, -4);
  p.vel.y = input.forward * fast;
  if (input.jumpPressed) {
    p.vel.copy(n).multiplyScalar(13).setY(15);
    p.cling = null;
    p.events.push({ type: 'jump' });
  } else if (input.dive) p.cling = null;
}

/** After the move: hold on to a wall that was touched, or climb over the edge where it ended. */
export function afterMove(p, hit, input, wish) {
  const wall = hit.wall;
  if (p.cling) {
    const same = wall && wall.n[0] * p.cling.x + wall.n[2] * p.cling.z > 0.6;
    p.slip = same ? 0 : (p.slip || 0) + 1;
    if (hit.grounded && input.forward <= 0) p.cling = null;
    else if (p.slip > 2) {
      if (input.forward > 0) p.vel.copy(p.cling).multiplyScalar(-6).setY(7); // over the top
      p.cling = null;
    }
    return;
  }
  if (!wall || p.load || input.forward <= 0.2 || hit.wet || Math.abs(wall.n[1]) > 0.3) return;
  const faced = -(wish.x * wall.n[0] + wish.z * wall.n[2]);
  if (faced < 0.6 || (hit.grounded && wall.speed < 2)) return; // brushing past a wall is not grabbing it
  p.cling = V(wall.n[0], 0, wall.n[2]).normalize();
  p.slip = 0;
  dropLine(p);
}

/** Everything Kite does off the ground. Returns true when it handled the frame. */
export function ride(p, dt, input, wish, layout, yaw) {
  p.lineWait = Math.max(0, (p.lineWait || 0) - dt);
  if (input.punch) startZip(p, layout, yaw, input.aim || 0);
  if (p.line) p.line.age += dt;
  if (p.line && p.line.zip) {
    zip(p, dt);
    return true;
  }
  if (p.cling) {
    climb(p, dt, input, wish);
    return true;
  }
  if (p.grounded) {
    if (p.line) dropLine(p);
    if (!input.fly || input.forward < 0.3) return false;
    p.vel.y = p.hero.jump; // still holding swing: spring straight back into the air
    p.grounded = false;
    return true;
  }
  const wants = input.fly || input.up;
  if (p.line && (!wants || input.dive)) dropLine(p, !input.dive);
  if (!p.line && wants && !input.dive && p.lineWait <= 0) catchLine(p, layout, yaw, input.aim || 0, input.forward > 0.3);
  if (!p.line) return false;
  swing(p, dt, input, wish);
  return true;
}
