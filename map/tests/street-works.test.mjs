import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noticeNow } from '../js/notices.js';
import { closuresText, pathsText, sortNotices } from '../js/roads-now.js';
import { finnishTime, normalizePathStations, normalizeStreetWorks, shortTitle, worksOnWay } from '../js/street-works.js';

const NOW = Date.parse('2026-12-29T12:00:00Z');
const FOOT = ['BICYCLE', 'PEDESTRIAN'];
const box = (lat, lon, d = 0.0005) => ({ features: [{ geometry: { type: 'Polygon', coordinates: [[[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]]] } }] });
const one = (title, codes, more = {}) => ({ announcementId: title, startTime: '2026-10-26T06:00:00', endTime: '2027-09-01T22:00:00', title: { fi: title }, description: { fi: `${title}. Kiertotie merkitty maastoon.` }, class: codes.map((subclass) => ({ class: 'X', subclass })), modesOfTransport: FOOT, geojson: box(65, 25.5), ...more });
const read = (...list) => normalizeStreetWorks({ trafficAnnouncements: list }, NOW);

test('clock times are Finnish, in winter and in summer', () => {
  assert.equal(finnishTime('2026-12-14T06:00:00'), Date.parse('2026-12-14T04:00:00Z'));
  assert.equal(finnishTime('2026-07-06T07:00:00'), Date.parse('2026-07-06T04:00:00Z'));
  assert.ok(Number.isNaN(finnishTime(null)));
});

test('the dates go from the end of a title, and nothing else does', () => {
  assert.equal(shortTitle('Oulun uimahallin rakennustyömaan takia pyörätie suljettu liikenteeltä 25.10.2026 alkaen'), 'Oulun uimahallin rakennustyömaan takia pyörätie suljettu liikenteeltä');
  assert.equal(shortTitle('Kiskopolun sillan korjaustyöt sulkevat sillan liikenteeltä 6.7.2026 - 31.10.2027 ajaksi'), 'Kiskopolun sillan korjaustyöt sulkevat sillan liikenteeltä');
  assert.equal(shortTitle('Viestipolku suljettu alikulun kohdalta liikenteeltä 2.-4.12.2026 välisen ajan'), 'Viestipolku suljettu alikulun kohdalta liikenteeltä');
  assert.equal(shortTitle('Oulun rautatieaseman ratapihan parantaminen alkaa 1.4.2026'), 'Oulun rautatieaseman ratapihan parantaminen alkaa');
  assert.equal(shortTitle('Työmaa Tien 22 kohdalla'), 'Työmaa Tien 22 kohdalla');
});

test('closed only when both the code and the title say so', () => {
  const said = (title, ...codes) => noticeNow(read(one(title, codes))[0].notice, NOW);
  assert.deepEqual([said('Pyörätie suljettu', 'RCD').words, said('Pyörätie suljettu', 'RCD').weight], ['path closed', 3]);
  assert.deepEqual([said('Työ haittaa', 'RCD').words, said('Työ haittaa', 'RCD').weight], ['path closed in part or at times', 1]);
  assert.equal(said('Työt sulkevat sillan', 'BRC', 'DO').words, 'bridge closed, detour marked');
  assert.equal(said('Työ haittaa', 'WBS').words, 'may slow you down');
  assert.deepEqual([said('Pyörätie suljettu', 'WBS').words, said('Pyörätie suljettu', 'WBS').weight], ['path closed in part or at times', 1]);
  assert.equal(said('Tie osittain suljettu', 'RCD').weight, 1);
});

test('what is over, has no title or no place is left out', () => {
  assert.equal(read(one('A', [], { endTime: '2026-12-14T00:00:00' }), one('', []), one('B', [], { geojson: null }), one('C', [], { startTime: null })).length, 0);
  const [works] = read(one('Pyörätie suljettu', ['RCD']));
  assert.ok(Math.abs(works.lat - 65) < 0.001 && works.foot);
  assert.equal(works.where, 'Kiertotie merkitty maastoon.');
});

test('a closed path is not a closed road for a driver', () => {
  const list = sortNotices(read(one('Pyörätie suljettu', ['RCD']), one('Työ haittaa', ['WBS'])).map((item, i) => ({ ...item, distance: 500 + i })), NOW);
  const metres = (m) => `${m} m`;
  assert.equal(closuresText(list, metres).text, 'No closures or accidents');
  assert.equal(pathsText(list, metres).text, '1 path closed, the nearest 500 m away. Works at 1 other place');
  assert.equal(pathsText(list.slice(1), metres).text, 'No closed paths. Works at 1 place');
  assert.equal(pathsText([], metres).level, 0);
  const street = sortNotices(read(one('Katu suljettu', ['RCD'], { modesOfTransport: ['CAR', ...FOOT] })).map((item) => ({ ...item, distance: 70 })), NOW);
  assert.match(closuresText(street, metres).text, /^Street closed: Katu suljettu, 70 m/);
});

test('works that a way runs into, in the order they are met', () => {
  const works = read(one('Far', [], { geojson: box(65, 25.52) }), one('Near', [], { geojson: box(65, 25.505) }), one('Beside', [], { geojson: box(65.003, 25.51) }), one('Cars', [], { modesOfTransport: ['CAR'], geojson: box(65, 25.51) }), one('Later', [], { startTime: '2027-01-07T06:00:00', geojson: box(65, 25.51) }));
  const way = [{ lat: 65, lon: 25.5 }, { lat: 65, lon: 25.53 }];
  const met = worksOnWay(way, works, 'bike', NOW);
  assert.deepEqual(met.map((item) => item.title), ['Near', 'Far']);
  assert.ok(met[0].at > 190 && met[0].at < 230);
  assert.deepEqual(worksOnWay(way, works, 'car', NOW).map((item) => item.title), ['Cars']);
  assert.deepEqual(worksOnWay(way, works, 'transit', NOW), []);
});

test('stations beside the cycleways, without old readings', () => {
  const value = (name, sensorValue, measuredTime = '2026-12-29T11:50:00.000Z') => ({ name, sensorValue, measuredTime });
  const stations = normalizePathStations({ cityWeatherStations: [
    { weatherStationId: '02', name: 'Kembaana', lat: 64.99, lon: 25.46, sensorValues: [value('AIR_TEMPERATURE', 0.8), value('ROAD_SURFACE_TEMPERATURE', -0.6), value('SNOW_DEPTH', 8), value('WIND_SPEED', 51.2)] },
    { weatherStationId: '03', name: 'Old', lat: 65, lon: 25.4, sensorValues: [value('AIR_TEMPERATURE', 1, '2026-12-01T00:00:00Z')] }] }, NOW);
  assert.deepEqual(stations, [{ id: 'oulu/02', city: true, name: 'Kembaana', lat: 64.99, lon: 25.46, air: 0.8, road: -0.6, onPath: 8, time: '2026-12-29T11:50:00.000Z' }]);
});
