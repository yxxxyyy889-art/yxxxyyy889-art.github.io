import test from 'node:test';
import assert from 'node:assert/strict';
import { googleLink, joinTrips } from '../js/directions.js';
import { bestOrder, clockValue, joinRoute, limitText, nextTime, rejoinSpot, timeLimit } from '../js/reroute.js';
import { routeLength } from '../js/route.js';
import { distance } from '../js/util.js';

const at = (east, north) => ({ lat: 60 + north / 111320, lon: 24 + east / 55660 });
const near = (a, b, by = 6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const HOUR = 3600000;

test('back to the route: ahead of where it was left, and never far ahead', () => {
  const line = [at(0, 0), at(1000, 0), at(2000, 0)];
  near(rejoinSpot(line, at(600, 200), 400).at, 600, 60);
  // Behind the place where it was left there is nothing to go back for.
  near(rejoinSpot(line, at(100, 50), 400).at, 400);
  assert.equal(rejoinSpot(line, at(1500, 10), 400).segment, 1);
  // A round trip ends where it starts, but the start is what comes first.
  const loop = [at(0, 0), at(1500, 0), at(1500, 1500), at(0, 1500), at(0, 0)];
  near(rejoinSpot(loop, at(-100, 40)).at, 0);
  near(rejoinSpot([at(0, 0), at(500, 0)], at(900, 0), 100).at, 500);
});

test('a new beginning: length, stops, names and turns move along', () => {
  const points = [at(0, 0), at(1000, 0), at(1000, 1000), at(2000, 1000)];
  const turns = [{ at: 1000, angle: -90, name: 'A' }, { at: 2000, angle: 90, name: 'B' }];
  const spot = rejoinSpot(points, at(1200, 500), 1000);
  const lead = [at(1200, 500), { lat: spot.lat, lon: spot.lon }];
  const joined = joinRoute(lead, spot, { points, indexes: [0, 2, 3], turns, named: [{ name: 'Hut', at: 2000 }, { name: 'Past', at: 500 }] });
  const shift = distance(...lead) - spot.at;
  near(routeLength(joined.points), 3000 + shift);
  assert.deepEqual(joined.indexes, [0, 1, 2, 3]);
  assert.deepEqual(joined.named.map((stop) => stop.name), ['Hut']);
  near(joined.named[0].at, 2000 + shift);
  assert.equal(joined.turns.at(-1).name, 'B');
  near(joined.turns.at(-1).at, 2000 + shift);
  assert.equal(joined.turns.length, 2); // onto the route, and then B
  const end = joinRoute([at(1900, 900), at(2000, 1000)], { ...points[3], segment: 2, at: 3000 }, { points });
  assert.equal(end.points.length, 2);
  assert.deepEqual(end.indexes, [0, 1]);
  assert.equal(end.turns, null);
});

test('time limits: in time, when to turn, too late', () => {
  const now = Date.UTC(2026, 11, 29, 10);
  const limit = (hours, more) => timeLimit({ goal: 'start', deadline: now + hours * HOUR, now, left: 2, back: 1, whole: 3, ...more });
  assert.equal(limit(6).state, 'ok');
  const turn = limit(3);
  assert.equal(turn.state, 'turn');
  near(turn.turn, now + (3 - 1 / 6 - 1) / 2 * HOUR, 1000);
  // Walking on until then really leaves just enough time.
  assert.equal(timeLimit({ goal: 'start', deadline: now + 3 * HOUR, now: turn.turn + 1000, left: 1, back: 1 + (turn.turn - now) / HOUR, whole: 3 }).state, 'now');
  assert.equal(limit(1.1).state, 'now');
  assert.equal(limit(0.5).state, 'late');
  assert.deepEqual([3, 2.1, 1].map((hours) => limit(hours, { goal: 'end' }).state), ['ok', 'tight', 'late']);
  assert.match(limitText(limit(1, { goal: 'end' })), /^About 60 min too late/);
  assert.match(limitText(limit(1.1)), /^Turn back now/);
});

test('clock times are the next ones', () => {
  const now = new Date(2026, 11, 29, 15, 0).getTime();
  assert.equal(nextTime('16:30', now) - now, 1.5 * HOUR);
  assert.equal(new Date(nextTime('02:00', now)).getDate(), 30);
  assert.equal(clockValue(new Date(2026, 0, 1, 7, 5)), '07:05');
});

test('stops in the order that is shortest', () => {
  const [a, b, c] = [at(100, 0), at(200, 0), at(300, 0)];
  assert.deepEqual(bestOrder(at(0, 0), [c, a, b], at(400, 0)), [a, b, c]);
  assert.deepEqual(bestOrder(at(0, 0), [a, b], at(400, 0)), [a, b]);
});

test('trips with stops become one', () => {
  const trip = (points, mode = 'foot') => ({ mode, start: 0, end: 600000, seconds: 600, metres: routeLength(points), changes: 0, legs: [{ ride: mode === 'transit', mode: 'Walk', points, start: 0, end: 600000, metres: routeLength(points), until: {}, turns: [{ at: 50, angle: 90 }] }] });
  const parts = [[at(0, 0), at(100, 0)], [at(100, 0), at(100, 300), at(0, 300)]];
  const walk = joinTrips(parts.map((points) => trip(points)), [{ name: 'Shop' }]);
  assert.equal(walk.legs.length, 1);
  assert.equal(walk.legs[0].points.length, 4);
  assert.deepEqual([walk.legs[0].named[0].name, walk.legs[0].named[0].index, walk.seconds], ['Shop', 1, 1200]);
  near(walk.legs[0].turns[1].at, 150);
  const ride = joinTrips(parts.map((points) => trip(points, 'transit')), [{ name: 'Shop' }]);
  assert.deepEqual(ride.legs.map((leg) => leg.stop || null), ['Shop', null]);
  assert.match(decodeURIComponent(googleLink(at(0, 0), 'foot', null, [at(0, 0), at(0, 0)])), /waypoints=60\.00000,24\.00000\|60/);
});
