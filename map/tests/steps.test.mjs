import assert from 'node:assert/strict';
import test from 'node:test';
import { middleOf } from '../js/route.js';
import { createSteps } from '../js/steps.js';

test('undo goes back change by change, also over a moved point', () => {
  const steps = createSteps();
  steps.keep([]);
  steps.keep(['a']);
  steps.keep(['a', 'b'], 'moved');
  assert.deepEqual([steps.back(), steps.back()], [{ items: ['a', 'b'], more: 'moved' }, { items: ['a'], more: null }]);
  assert.equal(steps.size, 1);
  steps.clear();
  assert.equal(steps.back(), null);
});
test('only so many are kept', () => {
  const steps = createSteps();
  for (let i = 0; i < 80; i += 1) steps.keep([i]);
  assert.deepEqual([steps.size, steps.back().items], [50, [79]]);
});

test('the middle of a stretch lies halfway along its path and divides it', () => {
  const from = { lat: 60, lon: 24, leg: [{ lat: 59, lon: 24 }] };
  const [a, b] = [{ lat: 60.01, lon: 24 }, { lat: 60.04, lon: 24 }];
  const bent = middleOf(from, { lat: 60.05, lon: 24, leg: [a, b] });
  assert.ok(Math.abs(bent.lat - 60.025) < 1e-6);
  assert.deepEqual([bent.before, bent.after], [[a], [b]]);
  const straight = middleOf(from, { lat: 60.02, lon: 24.02 });
  assert.ok(Math.abs(straight.lat - 60.01) < 1e-6 && Math.abs(straight.lon - 24.01) < 1e-6);
  assert.deepEqual([straight.before, straight.after], [[], []]);
  assert.equal(middleOf(from, { lat: 60, lon: 24 }).lat, 60);
});
