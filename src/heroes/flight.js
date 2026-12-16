// Sky Guard in the air: hold to fly where you look, boost, dive.
import * as THREE from 'three';

export const FLIGHT = { speed: 42, boost: 125, climb: 30, descend: 48, accel: 2.6 };

export function fly(p, dt, input, wish) {
  const v = p.vel;
  const speed = (p.boosting ? FLIGHT.boost : FLIGHT.speed) * p.pace;
  // Flying forward follows where you look: aim up to climb, aim down to swoop.
  const aim = THREE.MathUtils.clamp(input.aim || 0, -1.2, 1.2);
  const ahead = Math.max(0, input.forward);
  const boostMul = p.boosting ? 2 : 1;
  let vertical = ahead * Math.sin(aim) * speed;
  if (input.up) vertical = FLIGHT.climb * boostMul;
  else if (input.dive) vertical = -FLIGHT.descend * boostMul;
  const flat = ahead > 0 ? Math.cos(aim) : 1;
  const k = 1 - Math.exp(-dt * FLIGHT.accel * p.pace);
  v.x += (wish.x * speed * flat - v.x) * k;
  v.z += (wish.z * speed * flat - v.z) * k;
  v.y += (vertical - v.y) * (1 - Math.exp(-dt * 3.5));
  p.climb = THREE.MathUtils.clamp(v.y / 60, -1, 1);
  p.diving = input.dive && wish.lengthSq() < 0.01;
  if (p.boosting && v.length() > FLIGHT.boost * 0.8 && !p.sonic) {
    p.sonic = true;
    p.events.push({ type: 'sonic' });
  }
  if (!p.boosting) p.sonic = false;
  if (p.grounded) v.y = Math.max(v.y, 12); // lift off the ground
}
