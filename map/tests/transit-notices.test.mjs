import assert from 'node:assert/strict';
import { test } from 'node:test';
import { busNoticesText, feedsNear, isFresh, lineChanged, normalizeBusNotices, noticesAtStop } from '../js/transit-notices.js';

const NOW = Date.parse('2026-12-29T13:00:00Z');
const DAY = 86400000;
const node = (id, more = {}) => ({ node: { id, alertHeaderText: `Notice ${id}`, alertDescriptionText: `Notice ${id}`, alertUrl: null, alertEffect: 'OTHER_EFFECT', alertSeverityLevel: 'INFO', effectiveStartDate: (NOW - DAY) / 1000, effectiveEndDate: (NOW + DAY) / 1000, feed: 'OULU', entities: [], ...more } });
const read = (...edges) => normalizeBusNotices({ alertsConnection: { edges } }, NOW);
const STOP = { __typename: 'Stop', name: 'Mestarinkatu E', lat: 62.9, lon: 27.7 };

test('the serious ones first, then the newest, without copies and what is over', () => {
  const list = read(node('a'), node('b', { alertEffect: 'DETOUR', effectiveStartDate: (NOW - 60 * DAY) / 1000 }), node('c', { alertSeverityLevel: 'SEVERE' }), node('d', { effectiveStartDate: (NOW - 1000) / 1000 }),
    node('a2', { alertHeaderText: 'Notice a', alertDescriptionText: 'Notice a' }), node('over', { effectiveEndDate: (NOW - 1000) / 1000 }), node('empty', { alertHeaderText: '', alertDescriptionText: null }));
  assert.deepEqual(list.map(({ id, weight }) => [id, weight]), [['c', 2], ['b', 1], ['d', 0], ['a', 0]]);
  assert.deepEqual([list[0].city, list[0].text, list[1].effect], ['Oulu', '', 'detour']);
  assert.deepEqual(list.map((one) => isFresh(one, NOW)), [true, false, true, true]);
  assert.deepEqual(busNoticesText(list, NOW), { level: 2, text: 'Notice c, and 2 more' });
  assert.deepEqual(busNoticesText([], NOW), { level: 0, text: 'Nothing new announced' });
});

test('an end far ahead is none, and the text is kept when it says more', () => {
  const [one] = read(node('a', { effectiveEndDate: (NOW + 500 * DAY) / 1000, alertDescriptionText: 'More ' }));
  assert.equal(one.end, null);
  assert.equal(one.text, 'More');
});

test('stops and lines that are hit now', () => {
  const [now, later] = [node('a', { alertEffect: 'NO_SERVICE', entities: [STOP, { __typename: 'Route', shortName: '3' }, { __typename: 'Route', shortName: '3' }, { __typename: 'Unknown' }] }), node('b', { alertEffect: 'NO_SERVICE', effectiveStartDate: (NOW + DAY) / 1000, entities: [STOP] })];
  const list = read(now, later);
  assert.deepEqual(list.find(({ id }) => id === 'a').lines, ['3']);
  assert.deepEqual(noticesAtStop(list, { name: 'Mestarinkatu E', lat: 62.9002, lon: 27.7 }, NOW).map(({ id }) => id), ['a']);
  assert.deepEqual(noticesAtStop(list, { name: 'Mestarinkatu P', lat: 62.9002, lon: 27.7 }, NOW), [], 'across the street');
  assert.equal(noticesAtStop(list, { name: 'Mestarinkatu', lat: 62.90002, lon: 27.7 }, NOW).length, 1);
  assert.deepEqual(noticesAtStop(list, { lat: 62.91, lon: 27.7 }, NOW), []);
  assert.deepEqual(noticesAtStop(null, STOP, NOW), []);
  assert.ok(lineChanged(list, '3', NOW));
  assert.ok(!lineChanged(list, '13', NOW));
  assert.ok(!lineChanged(read(node('x', { entities: [{ __typename: 'Route', shortName: '5' }] })), '5', NOW), 'extra departures do not hinder anybody');
});

test('which cities tell about a place', () => {
  assert.deepEqual(feedsNear({ lat: 65.01, lon: 25.47 }), ['OULU']);
  assert.deepEqual(feedsNear({ lat: 60.45, lon: 22.27 }), ['FOLI', 'FUNI']);
  assert.deepEqual(feedsNear({ lat: 60.17, lon: 24.94 }, 10000), []);
  assert.deepEqual(feedsNear({ lat: 48.86, lon: 2.35 }), []);
});
