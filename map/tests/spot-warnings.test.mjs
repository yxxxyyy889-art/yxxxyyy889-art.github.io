import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { headline, placeAlerts } from '../js/alerts.js';
import { asksSpot, fetchSpotWarnings, readAustria, readGermany } from '../js/spot-warnings.js';

const now = Date.parse('2026-12-29T10:00:00Z');
const BERLIN = { lat: 52.52, lon: 13.4 };
const MUNICH = { lat: 48.14, lon: 11.57 };
const NUUKSIO = { lat: 60.29, lon: 24.55 };
const location = { name: 'Stadt Wernigerode' };
const german = (more) => ({ alert_id: '1', effective: '2026-12-28T10:19:00+00:00', onset: '2026-12-28T23:00:00+00:00', expires: '2026-12-29T23:00:00+00:00', response_type: 'prepare', severity: 'moderate', event_code: 53, event_en: 'storm-force gusts',
  description_en: 'There is a risk of storm-force gusts (level 2 of 4).\nMax. gusts: ~ 85 km/h', instruction_en: 'Hazard(s) caused by: falling branches. \nRecommendations for what to do: \nSecure free-standing objects.', status: 'actual', ...more });
const austrian = (more) => ({ type: 'Feature', properties: { warnid: 7, verlaufid: 2, warntypid: 1, warnstufeid: 2, create: '2026-12-29 06:00:00+00', text: 'Storm on the ridges.', auswirkungen: 'Trees can fall.', empfehlungen: 'Avoid forests.', rawinfo: { start: '1798531200', end: '1798570800' }, ...more } });
const austria = (...warnings) => ({ properties: { location: { properties: { name: 'Innsbruck' } }, warnings } });
const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });
/** answers: {host: [status, body]} */
const serve = (answers) => { const asked = []; globalThis.fetch = async (url) => { const { host } = new URL(url); asked.push(host); const [status, body] = answers[host]; return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }); }; return asked; };

test('German warnings get the level their limits have in Finland, and official advice', () => {
  const { place, alerts } = readGermany({ alerts: [german()], location });
  assert.equal(place, 'Stadt Wernigerode');
  assert.deepEqual([alerts[0].kind, alerts[0].level, alerts[0].title, alerts[0].advice, alerts[0].gradeWords], ['wind', 1, 'Wind warning', undefined, 'level 2 of 4, storm-force gusts']);
  assert.match(alerts[0].text, /^There is a risk.*85 km\/h Secure free-standing objects\.$/);
  const level = (severity, event_code = 53) => readGermany({ alerts: [german({ severity, event_code })], location }).alerts[0].level;
  assert.deepEqual(['minor', 'moderate', 'severe', 'extreme', 'unheard of'].map((name) => level(name)), [0, 1, 3, 4, 3]);
  assert.deepEqual([level('minor', 22), level('moderate', 247), level('severe', 248)], [0, 0, 2]);
});

test('kinds by code, other ones by their own name, and no tests or all-clears', () => {
  const kind = (event_code, more) => readGermany({ alerts: [german({ event_code, ...more })], location }).alerts[0];
  assert.deepEqual([11, 22, 24, 31, 49, 56, 61, 66, 70, 78, 82, 87, 88, 95, 246, 248].map((code) => kind(code).kind), ['sea-wind', 'cold', 'traffic', 'thunder', 'thunder', 'wind', 'rain', 'rain', 'snow', 'snow', 'cold', 'traffic', 'flood', 'thunder', 'uv', 'heat']);
  assert.deepEqual([kind(59, { event_en: 'fog' }).title, kind(59).advice], ['Fog', 'Secure free-standing objects.']);
  assert.deepEqual(readGermany({ alerts: [german({ status: 'test' }), german({ response_type: 'allclear' })], location }).alerts, []);
});

test('Austrian warnings', () => {
  const [a] = readAustria(austria(austrian())).alerts;
  assert.deepEqual([a.kind, a.grade, a.level, a.text], ['wind', 2, 2, 'Storm on the ridges. Trees can fall. Avoid forests.']);
  assert.deepEqual([a.from, a.until, a.sent], [1798531200000, 1798570800000, Date.parse('2026-12-29T06:00:00Z')]);
});

test('an answer that is not understood is an error, never "no warnings"', () => {
  assert.throws(() => readGermany({}));
  assert.throws(() => readAustria({}));
  assert.throws(() => readAustria(austria({ properties: { stufe: 3 } })));
  assert.throws(() => readAustria(austria(austrian({ rawinfo: null }))));
});

test('only those are asked whose country can be there, and they say whether it is', async () => {
  const none = [404, { detail: 'not covered' }];
  let asked = serve({});
  assert.equal(asksSpot(NUUKSIO), false);
  assert.equal((await fetchSpotWarnings(NUUKSIO)).country, null);
  assert.deepEqual(asked, []);
  asked = serve({ 'api.brightsky.dev': [200, { alerts: [german()], location }], 'warnungen.zamg.at': none });
  const munich = await fetchSpotWarnings(MUNICH);
  assert.equal(asked.length, 2);
  assert.deepEqual([munich.country, munich.alerts[0].here, munich.alerts[0].area], ['Germany', true, 'Stadt Wernigerode, Germany']);
  serve({ 'api.brightsky.dev': none, 'warnungen.zamg.at': none });
  assert.equal((await fetchSpotWarnings(MUNICH)).country, null);
  // One of them says no, and the one that knows does not answer.
  serve({ 'api.brightsky.dev': [503, {}], 'warnungen.zamg.at': none });
  await assert.rejects(fetchSpotWarnings(MUNICH));
});

test('what the bar says', () => {
  const bar = (spot, alerts = []) => headline({ alerts: placeAlerts(alerts, BERLIN, 5000, new Map(), now), warnings: { parts: {} }, state: 'ready', center: BERLIN, known: new Map(), spot }, now);
  assert.match(bar({ asked: true, country: null }).text, /^This page has no official warnings for this country/);
  assert.equal(bar({ asked: true, loading: true }).text, 'Checking warnings…');
  assert.deepEqual([bar({ asked: true, error: true }).text, bar({ asked: true, error: true }).failed], ['Official warnings did not load', true]);
  assert.equal(bar({ asked: true, country: 'Germany' }).text, 'No official warnings here');
  const alerts = (severity) => readGermany({ alerts: [german({ severity })], location }).alerts.map((a) => ({ ...a, here: true, official: true, regions: [] }));
  assert.deepEqual([bar({ asked: true, country: 'Germany' }, alerts('severe')).level, bar({ asked: true, country: 'Germany' }, alerts('minor')).text], [3, 'Nothing serious here (wind warning)']);
});
