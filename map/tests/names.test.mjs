import test from 'node:test';
import assert from 'node:assert/strict';
import { nameWords, namesSql, normalizeNamed } from '../js/names.js';

const center = { lat: 65, lon: 25.5 };

test('what is long enough to be a name', () => {
  assert.deepEqual(nameWords('Yliopiston apteekki'), ['Yliopiston', 'apteekki']);
  assert.deepEqual(nameWords("L'As du Fallafel; --"), ["L'As", 'du', 'Fallafel', '--']);
  for (const text of ['K', 'S-m', '12 34', '65.01, 25.47', '']) assert.equal(nameWords(text), null, text);
});

test('the question to the database', () => {
  const sql = namesSql(center, nameWords("L'As Fallafel 100%_x"));
  assert.match(sql, /ILIKE '%L''As%'/, 'a quote stays inside its string');
  const last = sql.slice(sql.lastIndexOf('AND ('));
  assert.ok(last.includes('Fallafel') && !last.includes('100'), 'a number alone is no name');
  assert.doesNotMatch(sql, /100%_/, 'no wildcards of somebody else');
});

test('one answer for each thing with the name', () => {
  const row = (id, north, tags) => ({ type: 'N', id, lat: 65 + north / 111320, lon: 25.5, tags });
  const found = normalizeNamed([
    row(1, 100, { name: 'Raatti E', highway: 'bus_stop', public_transport: 'platform' }), row(2, 150, { name: 'Raatti P', public_transport: 'platform', bus: 'yes' }),
    row(3, 900, { name: 'Raatti', shop: 'department_store', opening_hours: 'Mo-Fr 10:00-20:00' }), row(4, 500, { name: 'Raatin apteekki', amenity: 'pharmacy', 'name:en': 'Raatti Pharmacy' }), row(5, 1, {}), row(6, 910, { name: 'Raatti', amenity: 'bicycle_rental' }),
  ], 'raatti', center);
  assert.deepEqual(found.map(({ name, kind }) => [name, kind]), [['Raatti', 'Department store'], ['Raatti', 'Bicycle rental'], ['Raatti E', 'Bus stop'], ['Raatti Pharmacy', 'Pharmacy']]);
  assert.equal(found[0].hours, 'Mo-Fr 10:00-20:00');
  assert.deepEqual([found[3].category, found[3].id], ['health', 'service/node/4'], 'a kind the page knows is the same place as in its lists');
});
