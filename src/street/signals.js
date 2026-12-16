// Traffic lights. One clock for the whole city, shifted by district, shared by cars, walkers and the lamp shader.
export const CYCLE = 18;
const GREEN = 7;
const AMBER = 1.6;

const phase = (time, kx, kz) => (time + 4.5 * (Math.floor(kx / 6) + Math.floor(kz / 6))) % CYCLE;

/** 2 = go, 1 = amber, 0 = stop, for traffic driving along `axis` through crossing (kx, kz). */
export function signal(time, axis, kx, kz) {
  const t = (phase(time, kx, kz) + (axis === 'x' ? 0 : CYCLE / 2)) % CYCLE;
  if (t < GREEN) return 2;
  return t < GREEN + AMBER ? 1 : 0;
}

export const SIGNAL_GLSL = /* glsl */ `
  vec3 signalColor(float time, float axis, vec2 k) {
    float t = mod(time + 4.5 * (floor(k.x / 6.0) + floor(k.y / 6.0)) + axis * ${(CYCLE / 2).toFixed(1)}, ${CYCLE.toFixed(1)});
    return t < ${GREEN.toFixed(1)} ? vec3(0.10, 3.2, 1.3) : t < ${(GREEN + AMBER).toFixed(1)} ? vec3(3.6, 1.7, 0.10) : vec3(4.2, 0.12, 0.08);
  }
`;
