// Quarry: too heavy to fly. Holding jump throws the giant forward in one enormous leap after another; in the air
// a slab of rock forms underfoot to push off from.
import * as THREE from 'three';

const LEAP = { up: 34, ahead: 34, boost: 1.45, wait: 0.75 };
const POUND = 92;

export function leap(p, dt, input, wish) {
  p.leapWait = Math.max(0, (p.leapWait || 0) - dt);
  const ready = input.fly && p.leapWait <= 0 && !input.dive && (p.grounded || p.vel.y < 12);
  if (!ready) return false;
  const k = input.boost ? LEAP.boost : 1;
  const aim = THREE.MathUtils.clamp(input.aim || 0, -0.5, 1);
  p.vel.x = wish.x * LEAP.ahead * k;
  p.vel.z = wish.z * LEAP.ahead * k;
  p.vel.y = (LEAP.up + aim * 18 + (input.up ? 12 : 0)) * Math.sqrt(k);
  p.leapWait = LEAP.wait;
  p.events.push({ type: 'leap', air: !p.grounded });
  p.grounded = false;
  return true;
}

export function pound(p, input) {
  if (p.grounded || !input.dive) return;
  p.vel.x *= 0.9;
  p.vel.z *= 0.9;
  p.vel.y = Math.min(p.vel.y, -POUND * 0.5);
}

export const POUND_LIMIT = POUND;
