import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bestOpen, closedEnds, openStops, passedOver, withWalks } from '../js/open-stop.js';

const NOW = Date.now();
const MIN = 60000;
const at = (name, north, east = 0) => ({ name, lat: 61.5 + north / 111320, lon: 23.76 + east / 53100 });
const notice = (stop) => ({ id: stop.name, feed: 'tampere', title: 'Closed', weight: 1, effect: 'not in use', lines: [], stops: [stop], start: NOW - 1000, end: null });
const bus = (stops, start, end, more = {}) => ({ ride: true, mode: 'Bus', line: '3', start, end, metres: 1000, points: stops, turns: [], stops, ...more });
const walk = (start, end) => ({ ride: false, mode: 'Walk', start, end, metres: 100, points: [at('', 0), at('', 100)], turns: [] });

test('only the first and the last stop can be changed for others', () => {
  const closed = (end) => ({ changes: { closed: [{ end }], notices: [] } });
  const stops = [at('A', 0), at('B', 500)];
  assert.equal(closedEnds({ legs: [walk(0, 1), bus(stops, 1, 2, closed('from'))] }).from.name, 'A');
  assert.deepEqual(closedEnds({ legs: [bus(stops, 1, 2, closed('until')), bus(stops, 3, 4, closed('from'))] }), { from: null, until: null });
  assert.equal(closedEnds({ legs: [bus(stops, 1, 2), bus(stops, 3, 4, closed('until'))] }).until.name, 'B');
});

test('open stops: near, not closed themselves, each place once, and the one on the line always', () => {
  const shut = at('Tori B', 0);
  const other = at('Koulu', 300);
  const line = at('Next', 1200);
  const list = openStops([shut, at('Tori A', 60, 0), at('Tori C', 90, 0), other, at('Puisto', -200), at('Lahde', 0, 400), at('Far', 1500)], shut, at('me', -100), [notice(shut), notice(other)], line);
  assert.deepEqual(list.map(({ name }) => name), ['Puisto', 'Tori A', 'Next']);
  assert.deepEqual(openStops([], shut, shut, null), []);
});

test('the first to arrive on foot as well, without closed stops or cancelled rides', () => {
  const [shut, a, b] = [at('Tori B', 0), at('A', 500), at('B', 5000)];
  const trip = (from, end, more) => ({ mode: 'transit', start: NOW, end, legs: [bus([from, b], NOW, end, more)] });
  const quick = trip(a, NOW + 20 * MIN);
  const best = bestOpen([{ trips: [trip(shut, NOW + 5 * MIN), trip(a, NOW + 6 * MIN, { cancelled: true }), quick], after: 0 }, { trips: [trip(a, NOW + 18 * MIN)], after: 10 * MIN }], [notice(shut)]);
  assert.equal(best, quick);
  assert.equal(bestOpen([{ trips: [trip(shut, NOW)], after: 0 }], [notice(shut)]), null);
  const changing = { ...trip(a, NOW + 19 * MIN), legs: [bus([a, b], NOW, NOW + 5 * MIN), bus([b, a], NOW + 6 * MIN, NOW + 19 * MIN)] };
  assert.equal(bestOpen([{ trips: [changing, quick], after: 0 }], []), quick, 'a minute is not worth a change');
  const late = { ...trip(a, NOW + 29 * MIN), start: NOW + 10 * MIN };
  assert.equal(bestOpen([{ trips: [quick, late], after: 0 }], []), quick);
  assert.equal(bestOpen([{ trips: [quick, late], before: 0, after: 0 }], [], true), late, 'to be there by a time, the last one to leave');
});

test('a much earlier trip that was passed over for its closed stop', () => {
  const stops = [at('A', 0), at('B', 500)];
  const trip = (end, closed = []) => ({ end: end * MIN, legs: [bus(stops, 0, end * MIN, { changes: { closed, notices: [] } })] });
  const [early, late, soon] = [trip(10, [{ end: 'until' }]), trip(35), trip(15)];
  assert.equal(passedOver([early, late], late), early);
  assert.equal(passedOver([early, soon], soon), null);
  assert.equal(passedOver([early, late], early), null);
  assert.equal(passedOver([trip(10), late], late), null);
});

test('the walks end and begin with the rides, in place of what the planner walked', () => {
  const stops = [at('A', 500), at('B', 5000)];
  const trip = { mode: 'transit', changes: 0, start: 10 * MIN, end: 40 * MIN, legs: [walk(10 * MIN, 12 * MIN), bus(stops, 12 * MIN, 35 * MIN), walk(35 * MIN, 40 * MIN)] };
  const foot = { mode: 'foot', changes: 0, seconds: 300, metres: 400, start: 0, end: 5 * MIN, legs: [walk(0, 5 * MIN)] };
  const before = withWalks(trip, foot, null);
  assert.deepEqual(before.legs.map((leg) => [leg.mode, leg.start / MIN, leg.end / MIN]), [['Walk', 7, 12], ['Bus', 12, 35], ['Walk', 35, 40]]);
  assert.deepEqual([before.start / MIN, before.end / MIN, before.seconds, before.metres], [7, 40, 33 * 60, 1200]);
  const after = withWalks(trip, null, foot);
  assert.deepEqual([after.legs.length, after.start / MIN, after.end / MIN], [3, 10, 40]);
});
