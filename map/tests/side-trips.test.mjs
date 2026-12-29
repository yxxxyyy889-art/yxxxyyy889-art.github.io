import assert from 'node:assert/strict';
import { test } from 'node:test';
import { passing } from '../js/on-the-way.js';
import { pathsQuery, pathsSql } from '../js/paths.js';
import { boxBeside, measureSides } from '../js/side-trips.js';

// Metres north and east of a corner. The route is a path 2 km straight east.
const at = (north, east) => ({ lat: 60 + north / 111195, lon: 24 + east / 55597 });
const path = (...line) => ({ tags: { highway: 'path' }, line });
const route = [at(0, 0), at(0, 2000)];
const crossing = at(0, 700);
const ways = [
  path(at(0, 0), crossing, at(0, 2000)),
  path(crossing, at(200, 700), at(200, 1000)), // leaves the route early and leads to the hut
  path(at(-280, 1500), at(-280, 1600)), // hangs together with nothing
];
const hut = { id: 'hut', ...at(200, 1000), at: 1000, distance: 200 };
const measure = (places, more) => measureSides(route, places, 'foot', async () => ({ ways, ...more }));

test('the way to a place is measured along the paths, from where it is best to leave the route', async () => {
  const [{ side }] = await measure([hut]);
  assert.ok(Math.abs(side.at - 700) < 20, `left at ${side.at}`);
  assert.ok(Math.abs(side.metres - 500) < 25, `${side.metres} m`);
  assert.ok(side.off < 5);
  assert.deepEqual(side.way.at(-1), { lat: hut.lat, lon: hut.lon });
  const [passed] = passing([{ ...hut, side }], { from: 100, start: 0, speed: 1 });
  assert.ok(Math.abs(passed.at - 800) < 20 && Math.abs(passed.detour - 1000) < 50 && Math.abs(passed.arrival - 1200000) < 40000);
});

test('no path, places without a known way, and those right beside the route', async () => {
  const island = { id: 'island', ...at(-600, 1550), at: 1550, distance: 600 };
  const spring = { id: 'spring', ...at(0, 700), at: 700, distance: 10 };
  const [noPath, beside] = await measure([island, spring]);
  assert.equal(noPath.side, null);
  assert.equal('side' in beside, false);
  // Only the paths close to the route were saved, so nothing can be said about this one.
  assert.equal('side' in (await measure([island], { reach: 500 }))[0], false);
  assert.ok(passing([noPath], { start: 0, speed: 1 })[0].detour > 1e6);
  // Nothing to ask when everything is beside the route.
  await measureSides(route, [spring], 'foot', async () => assert.fail('asked'));
});

test('a place in the woods: the last part has no path', async () => {
  const [{ side }] = await measure([{ id: 'rock', ...at(120, 1700), at: 1700, distance: 120 }]);
  assert.ok(Math.abs(side.at - 1700) < 20 && Math.abs(side.off - 120) < 5 && Math.abs(side.metres - 120) < 20);
});

test('one question for several boxes', () => {
  const boxes = [boxBeside(route, hut), boxBeside(route, { ...hut, at: 1500 })];
  assert.equal(pathsSql(boxes).match(/ST_MakeEnvelope/g).length, 2);
  assert.equal(pathsQuery(boxes).match(/way\[highway\]/g).length, 2);
  assert.equal(pathsSql(boxes[0]).match(/ST_MakeEnvelope/g).length, 1);
});
