import assert from 'node:assert/strict';
import test from 'node:test';
import { readBackup, writeBackup } from '../js/backup.js';
import { MOST_ROUTES, openRoute, packRoute, withRoute } from '../js/saved-routes.js';

const line = (n, lat = 65) => Array.from({ length: n }, (_, i) => ({ lat: lat + i / 1000, lon: 25.4 }));
const kept = (name, lat) => openRoute(packRoute({ name, points: line(5, lat), stops: [0, 2, 4] }));

test('a kept route comes back as it was', () => {
  const route = kept('Evening walk');
  assert.deepEqual([route.name, route.points, route.stops], ['Evening walk', line(5), [0, 2, 4]]);
  assert.ok(Math.abs(route.metres - 445) < 5, String(route.metres));
  assert.deepEqual(openRoute(JSON.parse(JSON.stringify(packRoute(route)))), route);
});

test('what cannot be a route is left out, and odd stops are put right', () => {
  for (const bad of [null, {}, { path: 5 }, { path: '' }, packRoute({ points: line(1), stops: [0] })]) assert.equal(openRoute(bad), null);
  const { path } = kept('x');
  assert.deepEqual(openRoute({ path, stops: [3, -1, 99, 'a', 3, 1.5] }), { ...kept('Route'), stops: [0, 3, 4] });
  assert.deepEqual(openRoute({ path }).stops, [0, 4]);
});

test('the newest stands first, the same line only once, and there is an end to it', () => {
  const list = withRoute(withRoute([], kept('A', 60)), kept('B', 61));
  assert.deepEqual(list.map((one) => one.name), ['B', 'A']);
  assert.deepEqual(withRoute(list, kept('A again', 60)).map((one) => one.name), ['A again', 'B']);
  let many = [];
  for (let i = 0; i < MOST_ROUTES + 5; i++) many = withRoute(many, kept(String(i), 30 + i));
  assert.deepEqual([many.length, many[0].name], [MOST_ROUTES, String(MOST_ROUTES + 4)]);
});

test('a backup takes them along', () => {
  const file = writeBackup({ saved: [], notes: [], route: { points: [] }, myRoutes: [kept('A')] });
  assert.deepEqual(readBackup(file).myRoutes, [kept('A')]);
});
