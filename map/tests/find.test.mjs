import assert from 'node:assert/strict';
import test from 'node:test';
import { FEATURE_WORDS } from '../js/config.js';
import { findFeatures } from '../js/find.js';
import { coordinates } from '../js/report.js';
import { direction } from '../js/util.js';

const items = [{ label: 'Road cameras', words: FEATURE_WORDS.cameras }, { label: 'Road conditions', words: FEATURE_WORDS.roadcond }, { label: 'Radio', words: FEATURE_WORDS.radio }, { label: 'Lakes and rivers', words: FEATURE_WORDS.lakes }, { label: 'Broad view' }];
const find = (text) => findFeatures(text, items).map((item) => item.label);

test('features are found by name, keyword and in Finnish', () => {
  assert.deepEqual(find('road'), ['Road cameras', 'Road conditions', 'Broad view']);
  assert.deepEqual(find('kelikam'), ['Road cameras']);
  assert.deepEqual(find('JÄÄ'), ['Lakes and rivers']);
  assert.deepEqual(find('rivers'), ['Lakes and rivers']);
  assert.deepEqual([find('r'), find('  '), find('zzz')], [[], [], []]);
});

test('directions, and coordinates as paper maps have them', () => {
  const center = { lat: 60.29, lon: 24.56 };
  assert.deepEqual([[60.4, 24.56], [60.29, 24.7], [60.2, 24.56], [60.29, 24.4], [60.34, 24.66]].map(([lat, lon]) => direction(center, { lat, lon })), ['north', 'east', 'south', 'west', 'north-east']);
  assert.match(coordinates(center), /^60\.29000, 24\.56000 \(ETRS-TM35FIN N 66\d{5}, E 36\d{4}\)$/);
  assert.equal(coordinates({ lat: 52.5, lon: 13.4 }), '52.50000, 13.40000');
});
