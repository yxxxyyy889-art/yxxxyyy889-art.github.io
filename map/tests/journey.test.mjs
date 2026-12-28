import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bestStart, forecastSpots, groundSql, readGround, surfaceOf, weatherOnWay, windOnRoute } from '../js/journey.js';

const at = (lat, lon) => ({ lat, lon });
const near = (value, wanted, spare) => assert.ok(Math.abs(value - wanted) <= spare, `${value} is not near ${wanted}`);
// A kilometre and a bit due north: first asphalt, then an unlit path, then nothing.
const route = [at(60, 24), at(60.012, 24)];
const ways = [
  { tags: { highway: 'residential', surface: 'asphalt', lit: 'yes' }, line: [at(60, 24), at(60.004, 24)] },
  { tags: { highway: 'path', surface: 'ground' }, line: [at(60.004, 24.0001), at(60.008, 24.0001)] },
  { tags: { highway: 'primary', surface: 'gravel' }, line: [at(60.006, 23.99), at(60.006, 24.01)] },
];

test('surfaces: tags, a track grade in place of a surface, boardwalks', () => {
  assert.deepEqual([{ surface: 'asphalt' }, { surface: 'fine_gravel' }, { surface: 'concrete:plates' }, { tracktype: 'grade4' }, { tracktype: 'grade1' }, { bridge: 'boardwalk' }, {}].map(surfaceOf),
    ['paved', 'gravel', 'paved', 'ground', 'unknown', 'boards', 'unknown']);
});

test('what is underfoot: lengths, lighting, and roads that only cross do not count', () => {
  const found = readGround(route, ways);
  near(found.surfaces.paved, 445, 30);
  near(found.surfaces.ground, 445, 40);
  near(found.surfaces.off, 445, 40);
  assert.equal(found.surfaces.gravel, undefined);
  near(found.lit, 445, 30);
  near(Object.values(found.surfaces).reduce((a, b) => a + b), found.total, 1);
  assert.equal(found.pieces.paved.length, 1);
  assert.deepEqual(Object.keys(readGround(route, []).surfaces), ['off']);
  assert.match(groundSql(route), /LINESTRING\(24\.00000 60\.00000,24\.00000 60\.01200\)/);
});

test('wind on the route', () => {
  assert.equal(windOnRoute(...route, 0), 'headwind');
  assert.equal(windOnRoute(...route, 190), 'tailwind');
  assert.equal(windOnRoute(...route, 270), 'side wind');
  assert.equal(windOnRoute(...route, null), null);
});

test('weather when you get there, from the closest forecast, and the best start', () => {
  const HOUR = 3600000;
  const forecast = (temp) => ({ hours: Array.from({ length: 30 }, (_, i) => ({ t: i * HOUR, temp, wind: i < 5 ? 20 : 2, from: 0 })) });
  const far = [at(60, 24), at(60.27, 24)];
  assert.equal(forecastSpots(route).length, 1);
  assert.equal(forecastSpots(far).length, 5);
  const places = [{ at: 0, forecast: forecast(1) }, { at: 30000, forecast: forecast(9) }];
  const rows = weatherOnWay(far, places, 4 * HOUR, 3, { wind: 8 });
  assert.deepEqual(rows.map((r) => r.hour.temp), [1, 1, 9, 9]);
  assert.deepEqual(rows.map((r) => r.level), [2, 0, 0, 0]);
  assert.deepEqual(rows.map((r) => r.time / HOUR), [4, 5, 6, 7]);
  assert.equal(weatherOnWay(far, places, 28 * HOUR, 3, { wind: 8 }), null);
  assert.deepEqual(bestStart(far, places, 3, { wind: 8 }, 0), { start: 5 * HOUR, bad: 0 });
});
