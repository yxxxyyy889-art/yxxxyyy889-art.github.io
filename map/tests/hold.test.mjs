import assert from 'node:assert/strict';
import test from 'node:test';
import { HOLD_MS, createHolds, isWaiting } from '../js/hold.js';

test('a section keeps the room it had last time while it loads, but not for ever', () => {
  const holds = createHolds({ now: 312 }, () => {});
  assert.equal(holds.room('now', true, 1000), 312);
  assert.equal(holds.room('now', true, 1000 + HOLD_MS - 1), 312);
  assert.equal(holds.room('now', true, 1000 + HOLD_MS), 0);
  assert.equal(holds.room('now', false, 2000), 0);
  assert.equal(holds.room('now', true, 90000), 312, 'another area is another wait');
  assert.ok(createHolds({}, () => {}).room('roadsnow', true) > 0);
  assert.equal(createHolds({}, () => {}).room('kiosks', true), 0);
});

test('the first height of a visit is remembered', () => {
  const kept = [];
  const holds = createHolds({ now: 300 }, (saved) => kept.push(saved));
  holds.settled('now', 0); // folded or in another tab
  holds.settled('now', 341.6);
  holds.settled('now', 900); // somebody opened a list
  assert.deepEqual(kept, [{ now: 342 }]);
});

test('waiting is over when every asked source has answered', () => {
  assert.equal(isWaiting(['ready', 'loading']), true);
  assert.equal(isWaiting(['idle', 'idle']), true);
  assert.equal(isWaiting(['ready', 'idle', 'error']), false);
  assert.equal(isWaiting([]), false);
});
