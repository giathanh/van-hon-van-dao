// Compare the five #411 effects in isolation. Same starter equipment and automation in each pair.
import assert from 'node:assert/strict';
import { SKILLS } from '../dist-server/rules.js';
import { hunt } from './mo-phong-tu-vi.ts';

for (const weapon of Object.keys(SKILLS)) {
  const run = (effects: boolean) => hunt(0, 1, 'village', 60, undefined, undefined, weapon, effects);
  const before = run(false), after = run(true);
  for (const metric of ['stonesPerHour', 'perHour'] as const) {
    console.log(weapon, metric, before[metric], after[metric]);
    assert.ok(before[metric] > 0 && after[metric] <= before[metric] * 1.2);
  }
}
