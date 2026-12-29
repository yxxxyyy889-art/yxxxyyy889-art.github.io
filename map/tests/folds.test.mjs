import assert from 'node:assert/strict';
import test from 'node:test';
import { calm, createFolds } from '../js/folds.js';

const make = (saved = { closed: [], opened: [] }) => { const kept = []; return { folds: createFolds(saved, (now) => kept.push(now)), kept }; };

test('a quiet section stays folded while its heading says it all, and opens when there is more', () => {
  const { folds } = make();
  assert.equal(folds.say('lightning', '', false), 'loading…');
  assert.equal(folds.say('lightning', calm('none within 100 km'), false), 'none within 100 km');
  assert.equal(folds.isFolded('lightning'), true);
  folds.say('lightning', '12', false);
  assert.equal(folds.isFolded('lightning'), false);
  folds.say('lightning', calm('none within 100 km'), false);
  assert.equal(folds.isFolded('lightning'), false, 'nobody loses what they are reading');
});

test('what could not be read never looks quiet', () => {
  const { folds } = make();
  assert.equal(folds.say('radiation', '', true), 'did not load');
  assert.equal(folds.isFolded('radiation'), false);
});

test('a choice is kept, but folding a quiet section again is none', () => {
  const { folds, kept } = make();
  folds.turn('lightning');
  assert.deepEqual([folds.isFolded('lightning'), kept.at(-1)], [false, { closed: [], opened: ['lightning'] }]);
  folds.turn('lightning');
  assert.deepEqual([folds.isFolded('lightning'), kept.at(-1)], [true, { closed: [], opened: [] }]);
  folds.say('lightning', '3', false);
  assert.equal(folds.isFolded('lightning'), false);
  folds.turn('hazards');
  assert.deepEqual([folds.isFolded('hazards'), kept.at(-1)], [true, { closed: ['hazards'], opened: [] }]);
});

test('a link opens a folded section for this visit only', () => {
  const { folds, kept } = make({ closed: ['route'], opened: [] });
  folds.open('route');
  folds.open('about');
  assert.deepEqual([folds.isFolded('route'), folds.isFolded('about'), kept.length], [false, false, 0]);
  folds.turn('about');
  assert.equal(folds.isFolded('about'), true);
});
