import assert from 'node:assert/strict';
import test from 'node:test';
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
