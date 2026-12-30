import assert from 'node:assert/strict';
import test from 'node:test';
import { closuresText, drivingText, poorTimes, roadsInShort, sortNotices, speedText } from '../js/roads-now.js';

const T = Date.UTC(2026, 11, 29, 4);
const clock = (ms) => new Date(ms).toISOString().slice(11, 16);
const N = 'NORMAL_CONDITION';
const P = 'POOR_CONDITION';
const X = 'EXTREMELY_POOR_CONDITION';
const steps = (...list) => list.map((condition, i) => ({ time: new Date(T + i * 7200000).toISOString(), observed: i === 0, condition, surface: condition === N ? 'dry' : 'snow' }));
const words = (...list) => poorTimes(steps(...list), clock)?.words;

test('when a road is poor', () => {
  assert.equal(poorTimes(steps(N, N), clock), null);
  assert.equal(words(N, P, N, N), 'from 06:00 to 08:00 (snow)');
  assert.equal(words(P, P, N), 'now, until 08:00 (snow)');
  assert.equal(words(P, X), 'now and until at least 06:00 (snow)');
  assert.equal(words(N, P), 'from 06:00 on (snow)');
  assert.equal(words(N, P, N, P), 'from 06:00 to 08:00 (snow), and again from 10:00');
});

test('the main roads in one line, the worst named', () => {
  const road = (name, ...list) => ({ name, steps: steps(...list) });
  assert.deepEqual(drivingText([road('A', N, N), road('B', N, N)], clock), { level: 0, quiet: true, text: 'Normal on all 2 main roads until 06:00' });
  assert.deepEqual(drivingText([road('A', N, P, N), road('B', N, X, N), road('C', N, N, N)], clock), { level: 2, text: 'Very poor on 2 of 3 main roads. B: from 06:00 to 08:00 (snow)' });
  assert.equal(drivingText([road('A', N, N, P), road('B', N, P, N)], clock).text, 'Poor on 2 of 2 main roads. B: from 06:00 to 08:00 (snow)', 'the earlier one');
  assert.equal(drivingText([], clock), null);
  const kept = (ids) => drivingText([{ ...road('A', N, N, N), id: 'a' }, { ...road('B', N, X, N), id: 'b' }], clock, 0, ids);
  assert.deepEqual(kept(['a']), { level: 0, text: '★ A: normal until 08:00. Poor on 1 other main road' }, 'a kept road is named also when it is fine');
  assert.deepEqual(kept(['b', 'gone']), { level: 2, text: '★ B: very poor from 06:00 to 08:00 (snow)' });
  assert.match(kept(['gone']).text, /^Very poor on 1 of 2/);
  assert.deepEqual(drivingText([road('A', N, N)], clock, T + 9 * 3600000), { text: 'The saved road forecast has run out' });
});

const notice = (type, weight, more = {}) => ({ type, name: `${type} ${weight}`, span: {}, phases: [], effects: weight ? [weight === 3 ? 'road closed' : 'x'] : [], other: [], weight, ...more });
test('closures and accidents come before nearer roadworks', () => {
  const list = [{ distance: 100, notice: notice('Roadworks', 1) }, { distance: 900, notice: notice('Roadworks', 2) }, { distance: 5000, notice: notice('Notice', 3) }, { distance: 9000, notice: notice('Accident', 0) },
    { distance: 10, notice: notice('Notice', 3, { span: { startTime: '2027-02-01T00:00:00Z' } }) }, { distance: 1, notice: null }];
  const sorted = sortNotices(list, T);
  assert.deepEqual(sorted.map((one) => one.distance), [5000, 9000, 900, 100, 1, 10], 'what is not in force is last');
  assert.equal(closuresText(sorted, (m) => `${m} m`).text, 'Road closed: Notice 3, 5000 m, and 1 more');
  assert.equal(closuresText(sortNotices(list.slice(0, 2), T), String).text, 'No closures or accidents. 1 place where you may have to wait');
  assert.equal(closuresText(sortNotices([{ distance: 1, notice: notice('Notice', 0, { other: ['Epäkunnossa'] }) }], T), String).text, 'No closures or accidents. 1 other notice');
  assert.equal(closuresText(sortNotices([{ distance: 1, notice: notice('Notice', 3, { effects: ['ferry not running'] }) }], T), String).text, 'Ferry not running: Notice 3, 1');
  assert.deepEqual(closuresText([], String), { level: 0, quiet: true, text: 'No closures or accidents' });
});

test('traffic speed', () => {
  assert.equal(speedText([]), null);
  assert.equal(speedText([{ free: 95, cars: 900, name: 'A' }]).text, 'Flows normally at the only counter');
  assert.equal(speedText([{ free: 70, cars: 900, name: 'A' }, { free: 50, cars: 900, name: 'B' }, { free: 20, cars: 5, name: 'C' }]).text, 'Slow at 2 of 3 counters, the most at B');
});

test('the roads in one line for the overview', () => {
  const road = (...list) => ({ steps: steps(...list) });
  const calm = { level: 0, text: 'No closures or accidents' };
  const shut = { level: 1, text: 'Road closed: Road 20, 3 km' };
  const said = (roads, closures = calm, count = 0) => roadsInShort(roads, closures, count, clock);
  assert.deepEqual(said([road(P, X, N), road(N, P), road(N, N)]), { level: 2, text: 'Very poor driving now on 1 of 3 main roads' });
  assert.deepEqual(said([road(N, P), road(N, N)]), { level: 1, text: 'Poor driving from 06:00 on 1 of 2 main roads' });
  assert.deepEqual(said([road(P, P)], shut, 4), { level: 1, text: 'Road closed: Road 20, 3 km. Poor driving now on the main road' });
  assert.deepEqual(said([road(N, N), road(N, N)], calm, 11), { level: 0, text: 'Normal driving on all 2 main roads. 11 traffic notices' });
  assert.deepEqual([said(null, calm, 1)?.text, said([], calm), said(null, shut, 1)?.text], ['1 traffic notice', null, shut.text]);
  assert.equal(roadsInShort([road(P, P)], calm, 0, clock, T + 9 * 3600000), null, 'a forecast that has run out says nothing');
});

test('a road forecast read long ago: what has passed goes', () => {
  const road = { name: 'A', steps: steps(P, N, N, X) };
  assert.equal(drivingText([road], clock, T + 60000).text, 'Poor on 1 of 1 main road. A: now, until 06:00 (snow), and again from 10:00');
  assert.equal(drivingText([road], clock, T + 3 * 3600000).text, 'Very poor on 1 of 1 main road. A: from 10:00 on (snow)', 'last night was poor, now is not');
  assert.equal(roadsInShort([road], { level: 0, text: '' }, 0, clock, T + 3 * 3600000).text, 'Very poor driving from 10:00 on the main road');
});
