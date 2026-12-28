import assert from 'node:assert/strict';
import { test } from 'node:test';
import { departureTime, lateness, normalizeDepartures, normalizeStops } from '../js/transit.js';

const place = { name: 'Haltia', stopId: 'fi-hsl_1', lat: 60.294, lon: 24.557, tz: 'Europe/Helsinki', scheduledDeparture: '2026-12-28T16:46:00Z', departure: '2026-12-28T16:49:00Z', pickupType: 'NORMAL' };
const trip = { place, mode: 'BUS', routeShortName: '245', headsign: 'Espoon keskus', realTime: true, cancelled: false };

test('departures: live times, copies, trips that end here', () => {
  const list = normalizeDepartures({ stopTimes: [trip, trip, { ...trip, place: { ...place, pickupType: 'NOT_ALLOWED' }, routeShortName: '9' }, { ...trip, routeShortName: '12', realTime: false, cancelled: true }] }, { lat: 60.294, lon: 24.557 });
  assert.deepEqual(list.map((d) => d.line), ['245', '12']);
  assert.equal(list[0].mode, 'Bus');
  assert.equal(list[0].distance, 0);
  assert.equal(lateness(list[0]), '3 min late');
  assert.equal(lateness(list[1]), 'cancelled');
  assert.equal(lateness({ late: null }), 'timetable');
  assert.equal(lateness({ late: -1 }), '1 min early');
  assert.deepEqual(normalizeDepartures({}), []);
});

test('departure times are local to the stop and name the day when it is not today', () => {
  const time = Date.parse('2026-12-28T16:49:00Z');
  assert.equal(departureTime({ time, zone: 'Europe/Helsinki' }, time - 60000), '18:49');
  assert.equal(departureTime({ time, zone: 'Europe/Helsinki' }, time - 86400000), 'Mon 18:49');
});

test('stops get a word and a letter for what stops there', () => {
  const stop = (modes, name = modes[0]) => ({ stopId: 'x', name, lat: 1, lon: 2, vertexType: 'TRANSIT', modes });
  assert.deepEqual(normalizeStops([stop(['TRAM']), stop(['LONG_DISTANCE', 'SUBURBAN']), stop([])]).map((s) => s.mode), [['Tram', 'Tr'], ['Train', 'R']]);
  assert.equal(normalizeStops([stop(['BUS'], 'A'), stop(['BUS'], 'A'), stop(['BUS'], 'B')]).length, 2);
});
