import assert from 'node:assert/strict';
import test from 'node:test';
import { fromDms, normalizeIce, normalizeLevels } from '../js/lakes.js';

const place = (id, kind) => ({ Paikka_Id: id, Suure_Id: kind, Nimi: `Lake ${id} `, KoordLat: '601453', KoordLong: '244511' });
const row = (id, day, value, flag) => ({ Paikka_Id: id, Aika: `2026-12-${day}T00:00:00`, Arvo: value, Lippu_Id: flag, Lippu_id: flag });

test('degrees, minutes and seconds', () => {
  assert.equal(fromDms('601453').toFixed(4), '60.2481');
  assert.ok(Number.isNaN(fromDms('')) && Number.isNaN(fromDms(null)));
});

test('ice: only the latest measurement, and weak ice is not zero ice', () => {
  const found = normalizeIce([place(1, 9), place(2, 9), place(3, 11), place(4, 9), { ...place(5, 9), KoordLat: null }], [
    row(1, 10, 0, 43), row(1, 20, 14, 41), row(1, 20, 6, 37), row(1, 20, 14, 113), row(1, 20, 3, 39),
    row(2, 10, 9, 41), row(2, 20, 0, 43), row(5, 20, 9, 41),
  ], [row(3, 26, '0.4'), row(3, 27, '0.7')]);
  assert.deepEqual(found.map((s) => [s.name, s.ice, s.water]), [['Lake 1', { total: 14, snow: 6, solid: 14 }, undefined], ['Lake 2', { total: null }, undefined], ['Lake 3', undefined, 0.7]]);
});

test('level: the change in a week, without the spare device', () => {
  const [level, ...rest] = normalizeLevels([place(1, 1), place(2, 1)], [row(1, 28, 115), row(1, 21, 119), row(1, 28, 300, 115), row(2, 28, 5)], { lat: 60.25, lon: 24.75 });
  assert.deepEqual([level.change, level.days, rest.length], [-4, 7, 0]);
});
