// Run with: node --test map/tests/*.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { assessHour, bestWindow } from '../js/conditions.js';
import { ACTIVITIES } from '../js/config.js';
import { normalizeCameras, normalizeForecast, normalizeImagery, normalizePlaces, normalizeStations, normalizeTraffic, placesQuery } from '../js/sources.js';
import { distance, parseCoordinates, within } from '../js/util.js';
import { distanceToOutline, insideZone, parseZones, zonesInArea } from '../js/zones.js';

const point = (lon, lat) => ({ type: 'Point', coordinates: [lon, lat, 0] });

test('distance and area filter', () => {
  const helsinki = { lat: 60.1699, lon: 24.9384 };
  const tampere = { lat: 61.4978, lon: 23.761 };
  assert.ok(Math.abs(distance(helsinki, tampere) - 160500) < 1500);
  assert.equal(within([tampere], helsinki, 100000).length, 0);
  assert.equal(within([tampere, helsinki], helsinki, 200000)[0].distance, 0);
});

test('coordinates are parsed, place names are not', () => {
  assert.deepEqual(parseCoordinates('60.17, 24.94'), { lat: 60.17, lon: 24.94 });
  assert.deepEqual(parseCoordinates('-33.9 18.4'), { lat: -33.9, lon: 18.4 });
  assert.equal(parseCoordinates('Nuuksio'), null);
  assert.equal(parseCoordinates('95, 10'), null);
  assert.equal(parseCoordinates('6017'), null);
});

test('cameras: views and stations out of use are dropped', () => {
  const cameras = normalizeCameras({ features: [
    { geometry: point(24, 60), properties: { id: 'C1', name: 'kt51_Inkoo', collectionStatus: 'GATHERING', presets: [{ id: 'C101', inCollection: true }, { id: 'C102', inCollection: false }] } },
    { geometry: point(25, 60), properties: { id: 'C2', name: 'x', collectionStatus: 'REMOVED_TEMPORARILY', presets: [{ id: 'C201', inCollection: true }] } },
  ] });
  assert.deepEqual(cameras, [{ lat: 60, lon: 24, id: 'C1', name: 'kt51 Inkoo', presets: ['C101'] }]);
});

test('stations: old readings are dropped, zero is kept', () => {
  const now = Date.parse('2026-01-01T12:00:00Z');
  const list = { features: [{ geometry: point(24, 60), properties: { id: 1, name: 'a_b' } }, { geometry: point(25, 60), properties: { id: 2, name: 'c' } }] };
  const data = { stations: [
    { id: 1, sensorValues: [{ name: 'ILMA', value: 0, measuredTime: '2026-01-01T11:50:00Z' }, { name: 'TIE_1', value: -3, measuredTime: '2025-06-01T00:00:00Z' }] },
    { id: 2, sensorValues: [{ name: 'ILMA', value: 5, measuredTime: '2025-06-01T00:00:00Z' }] },
  ] };
  assert.deepEqual(normalizeStations(list, data, now), [{ lat: 60, lon: 24, id: '1', name: 'a b', air: 0, time: '2026-01-01T11:50:00Z' }]);
});

test('traffic notices use the first point of any geometry', () => {
  const properties = { situationId: 'G1', situationType: 'ROAD_WORK', announcements: [{ title: 'Works', location: { description: 'Road 1' }, timeAndDuration: {} }] };
  const notices = normalizeTraffic({ features: [{ geometry: { type: 'MultiLineString', coordinates: [[[24, 60], [25, 61]]] }, properties }, { geometry: null, properties }] });
  assert.equal(notices.length, 1);
  assert.equal(notices[0].lat, 60);
  assert.equal(notices[0].type, 'Road work');
});

test('forecast starts at the current hour', () => {
  const time = Array.from({ length: 48 }, (_, i) => `2026-01-0${1 + Math.floor(i / 24)}T${String(i % 24).padStart(2, '0')}:00`);
  const forecast = normalizeForecast({ current: { time: '2026-01-01T13:45' }, hourly: { time, temperature_2m: time.map((_, i) => i) } });
  assert.equal(forecast.hours.length, 24);
  assert.equal(forecast.hours[0].temp, 13);
  assert.equal(forecast.hours[0].wind, null);
});

test('places are sorted into categories and airfields', () => {
  const { places, airfields } = normalizePlaces({ elements: [
    { type: 'node', id: 1, lat: 60, lon: 24, tags: { amenity: 'shelter', shelter_type: 'lean_to', website: 'javascript:alert(1)' } },
    { type: 'way', id: 2, center: { lat: 60, lon: 24 }, tags: { aeroway: 'aerodrome', icao: 'EFHK', name: 'Helsinki-Vantaa' } },
    { type: 'node', id: 3, lat: 60, lon: 24, tags: { amenity: 'shelter', shelter_type: 'public_transport' } },
    { type: 'node', id: 1, lat: 60, lon: 24, tags: { amenity: 'shelter', shelter_type: 'lean_to' } },
  ] });
  assert.deepEqual(places.map((p) => [p.category, p.website]), [['shelter', null]]);
  assert.deepEqual(airfields.map((a) => [a.kind, a.code]), [['Airfield', 'EFHK']]);
  assert.throws(() => normalizePlaces({ elements: [], remark: 'runtime error: Query timed out' }), /smaller radius/);
});

test('airfields are searched further out than a small area', () => {
  const query = placesQuery({ lat: 60, lon: 24 }, 2000);
  assert.match(query, /aeroway.*around:15000,60\.00000,24\.00000/);
  assert.match(query, /"tower:type"="observation"\]\(around:2000/);
});

test('imagery: drone images first, only usable tile addresses, both outline types', () => {
  const ring = [[24, 60], [25, 60], [25, 61], [24, 60]];
  const { images } = normalizeImagery({ results: [
    { _id: 'a', title: 'Plane', platform: 'aircraft', acquisition_end: '2026-01-01T00:00:00Z', geojson: { type: 'Polygon', coordinates: [ring] }, properties: { tms: 'http://t.example/{z}/{x}/{y}' } },
    { _id: 'b', title: 'Uav', platform: 'uav', acquisition_end: '2020-01-01T00:00:00Z', geojson: { type: 'MultiPolygon', coordinates: [[ring]] }, properties: { tms: 'javascript:{z}{x}{y}' } },
    { _id: 'c', title: 'No outline' },
  ] });
  assert.deepEqual(images.map((i) => [i.id, i.tiles]), [['b', null], ['a', 'https://t.example/{z}/{x}/{y}']]);
  assert.equal(distanceToOutline({ lat: 60.2, lon: 24.8 }, images[0].outline), 0);
  assert.ok(distanceToOutline({ lat: 59.9, lon: 24.5 }, images[0].outline) > 11000);
});

test('conditions: limits, near-limits and missing data', () => {
  const { limits } = ACTIVITIES.drone;
  const calm = { temp: 10, wind: 2, gust: 4, wind120: 5, rain: 0, rainChance: 0, visibility: 20000, isDay: 1 };
  assert.deepEqual(assessHour(calm, limits), { level: 0, reasons: [] });
  assert.equal(assessHour({ ...calm, gust: 9 }, limits).level, 1);
  assert.equal(assessHour({ ...calm, gust: 12 }, limits).level, 2);
  assert.deepEqual(assessHour({ ...calm, isDay: 0 }, limits), { level: 2, reasons: ['dark'] });
  assert.deepEqual(assessHour({ ...calm, wind120: null }, limits), { level: 1, reasons: ['no wind at 120 m data'] });
});

test('best window is the longest good run', () => {
  assert.deepEqual(bestWindow([0, 1, 0, 0, 2, 0]), { start: 2, end: 3 });
  assert.deepEqual(bestWindow([1, 0, 0]), { start: 1, end: 2 });
  assert.equal(bestWindow([1, 2]), null);
});

test('drone zones: ED-269 circles and polygons, GeoJSON', () => {
  const zones = parseZones({ features: [{
    identifier: 'EFR1', name: 'Test', restriction: 'PROHIBITED',
    geometry: [
      { uomDimensions: 'M', lowerLimit: 0, upperLimit: 120, upperVerticalReference: 'AGL', horizontalProjection: { type: 'Circle', center: [24, 60], radius: 1000 } },
      { horizontalProjection: { type: 'Polygon', coordinates: [[[25, 60], [25.1, 60], [25.1, 60.1], [25, 60]]] } },
    ],
  }] });
  assert.equal(zones.length, 2);
  assert.equal(zones[0].properties.upper, '120 m AGL');
  assert.equal(zones[0].properties.lower, '0 m');
  assert.ok(insideZone({ lat: 60, lon: 24 }, zones[0].geometry));
  assert.ok(!insideZone({ lat: 60.02, lon: 24 }, zones[0].geometry));

  const near = zonesInArea(zones, { lat: 60.018, lon: 24 }, 5000);
  assert.equal(near.length, 1);
  assert.ok(Math.abs(near[0].distance - 1000) < 20);
  assert.equal(zonesInArea(zones, { lat: 60, lon: 24 }, 5000)[0].distance, 0);

  assert.equal(parseZones({ type: 'FeatureCollection', features: [{ id: 'EFHK', geometry: zones[0].geometry, properties: { type: 'R' } }] })[0].properties.name, 'EFHK');
  assert.throws(() => parseZones({ hello: 1 }), /not a GeoJSON or ED-269/);
  assert.throws(() => parseZones({ features: [{ geometry: point(24, 60) }] }), /no zones/);
  assert.throws(() => parseZones({ features: [{ geometry: { type: 'Polygon', coordinates: [[['x', 1], [2, 3], [4, 5], [6, 7]]] } }] }), /no zones/);
});
