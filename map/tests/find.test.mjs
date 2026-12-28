import assert from 'node:assert/strict';
import test from 'node:test';
import { FEATURE_WORDS } from '../js/config.js';
import { findFeatures } from '../js/find.js';

const items = [{ label: 'Road cameras', words: FEATURE_WORDS.cameras }, { label: 'Road conditions', words: FEATURE_WORDS.roadcond }, { label: 'Radio', words: FEATURE_WORDS.radio }, { label: 'Lakes and rivers', words: FEATURE_WORDS.lakes }, { label: 'Broad view' }];
const find = (text) => findFeatures(text, items).map((item) => item.label);

test('features are found by name, keyword and in Finnish', () => {
  assert.deepEqual(find('road'), ['Road cameras', 'Road conditions', 'Broad view']);
  assert.deepEqual(find('kelikam'), ['Road cameras']);
  assert.deepEqual(find('JÄÄ'), ['Lakes and rivers']);
  assert.deepEqual(find('rivers'), ['Lakes and rivers']);
  assert.deepEqual([find('r'), find('  '), find('zzz')], [[], [], []]);
});
