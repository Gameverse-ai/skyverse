// Course list (main + sample community courses + the player's own) and checkpoint generation.
import { makeRng, hashString } from './rng.js';
import { groundHeightAt, TOWER } from './cityLayout.js';
import { isFree } from './world/solids.js';

const RING_ROOM = 6; // open air wanted round the middle of every ring, metres
const STORE = 'skyverse.v1';

export const MAIN_COURSES = [
  { id: 'manhattan', name: 'Manhattan', by: 'Default', map: 'manhattan', count: 10 },
  { id: 'sunset', name: 'Gold Coast', by: 'Default', map: 'sunset', count: 10 },
];

// Sample courses so the list isn't empty; they are generated from their seed.
export const SAMPLE_COURSES = [
  { id: 's-rooftop', name: 'Rooftop Run', by: 'Sample', map: 'sunset', count: 6 },
  { id: 's-needle', name: 'Needle Thread', by: 'Sample', map: 'manhattan', count: 8 },
  { id: 's-harbor', name: 'Harbor Loop', by: 'Sample', map: 'sunset', count: 7 },
  { id: 's-spire', name: 'Spire Sprint', by: 'Sample', map: 'manhattan', count: 5 },
  { id: 's-lowpass', name: 'Low Pass', by: 'Sample', map: 'manhattan', count: 9, low: true },
  { id: 's-ladder', name: 'Sky Ladder', by: 'Sample', map: 'sunset', count: 8, high: true },
  { id: 's-canyon', name: 'Canyon Cut', by: 'Sample', map: 'sunset', count: 6, low: true },
  { id: 's-divebomb', name: 'Dive Bomb', by: 'Sample', map: 'manhattan', count: 5 },
  { id: 's-clock', name: 'Clockwork', by: 'Sample', map: 'manhattan', count: 12 },
  { id: 's-lastlight', name: 'Last Light', by: 'Sample', map: 'sunset', count: 10 },
];

function readStore() {
  try {
    const raw = localStorage.getItem(STORE);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    /* storage unavailable or corrupt: fall back to defaults */
  }
  return { best: {}, finished: {}, custom: [], suit: 'classic', sky: 'SUNSET', gfx: 'AUTO', sound: true };
}

let store = readStore();

export function getStore() {
  return store;
}

export function updateStore(patch) {
  store = { ...store, ...patch };
  try {
    localStorage.setItem(STORE, JSON.stringify(store));
  } catch {
    /* private mode: keep in memory only */
  }
  return store;
}

export function recordFinish(courseId, time) {
  const prev = store.best[courseId];
  const best = prev == null || time < prev ? time : prev;
  updateStore({
    best: { ...store.best, [courseId]: best },
    finished: { ...store.finished, [courseId]: (store.finished[courseId] || 0) + 1 },
  });
  return { best, isRecord: prev == null || time < prev };
}

export function customCourses() {
  return Array.isArray(store.custom) ? store.custom : [];
}

export function addCustomCourse(course) {
  updateStore({ custom: [course, ...customCourses()].slice(0, 20) });
}

export function allCourses() {
  return [...MAIN_COURSES, ...customCourses(), ...SAMPLE_COURSES];
}

export function findCourse(id) {
  return allCourses().find((c) => c.id === id) || MAIN_COURSES[0];
}

export function formatTime(t) {
  if (t == null || !isFinite(t)) return '–:––';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

/** Checkpoint positions [{x,y,z}] for a course on its city layout. */
export function checkpointsFor(course, layout) {
  if (Array.isArray(course.points) && course.points.length) return course.points.map((p) => ({ ...p }));
  const rng = makeRng(hashString(course.id));
  const lim = layout.half - 60;
  const pts = [];
  let x = 0;
  let z = 0;
  let dir = rng.range(0, Math.PI * 2);
  for (let i = 0; i < course.count; i++) {
    const step = i === 0 ? 200 : rng.range(150, 260);
    dir += rng.range(-1.1, 1.1);
    let nx = x + Math.sin(dir) * step;
    let nz = z + Math.cos(dir) * step;
    if (Math.abs(nx) > lim || Math.abs(nz) > lim) {
      dir += Math.PI * 0.8;
      nx = x + Math.sin(dir) * step;
      nz = z + Math.cos(dir) * step;
    }
    nx = Math.max(-lim, Math.min(lim, nx));
    nz = Math.max(-lim, Math.min(lim, nz));
    const floor = groundHeightAt(layout, nx, nz);
    let y = floor + rng.range(18, 45);
    if (course.low) y = floor + rng.range(13, 17);
    if (course.high) y = floor + rng.range(60, 140);
    if (i === 0) y = Math.max(floor + 18, Math.min(TOWER.height - 90, Math.max(y, 80)));
    while (!isFree(layout, { x: nx, y, z: nz }, RING_ROOM)) y += 2; // clear of walls, chimneys and crowns
    pts.push({ x: nx, y, z: nz });
    x = nx;
    z = nz;
  }
  return pts;
}
