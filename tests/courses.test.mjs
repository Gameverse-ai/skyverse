import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, generateLayout } from '../src/cityLayout.js';
import { MAIN_COURSES, SAMPLE_COURSES, checkpointsFor } from '../src/courses.js';
import { isFree } from '../src/world/solids.js';

test('every ring hangs in open air', () => {
  const blocked = [];
  for (const c of [...MAIN_COURSES, ...SAMPLE_COURSES]) {
    const layout = generateLayout(MAPS[c.map]);
    checkpointsFor(c, layout).forEach((p, i) => {
      if (!isFree(layout, p, 4)) blocked.push(`${c.id} ring ${i + 1}`);
    });
  }
  assert.deepEqual(blocked, []);
});
