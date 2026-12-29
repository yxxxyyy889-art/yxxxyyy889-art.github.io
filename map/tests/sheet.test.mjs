import assert from 'node:assert/strict';
import test from 'node:test';
import { restAt } from '../js/sheet.js';

test('a sheet that is let go rests at the nearest height', () => {
  assert.deepEqual([60, 350, 420, 640].map((height) => restAt(height, 0, 700)), ['map', 'half', 'half', 'full']);
});

test('a flick takes it to the next height that way, however short', () => {
  assert.deepEqual([restAt(400, 1, 700), restAt(380, -1, 700), restAt(60, 1, 700), restAt(690, -1, 700), restAt(700, 1, 700), restAt(48, -1, 700)], ['full', 'map', 'half', 'half', 'full', 'map']);
});
