import assert from 'node:assert/strict';
import test from 'node:test';
import { hoursAfter, isFresh, normalizeNowcast, soonText, stepsAhead } from '../js/nowcast.js';

const T = Date.UTC(2026, 11, 29, 3, 35);
const clock = (ms) => new Date(ms + 7200000).toISOString().slice(11, 16);
const steps = (...rates) => rates.map((rate, i) => ({ t: T + i * 300000, rate }));
const say = (temp, ...rates) => soonText(steps(...rates), temp, clock);
const answer = (coverage, ...rates) => ({ properties: { meta: { radar_coverage: coverage }, timeseries: rates.map((rate, i) => ({ time: new Date(T + i * 300000).toISOString(), data: { instant: { details: { air_temperature: 2.3, apparent_air_temperature: -1.6, wind_speed: 4.3, precipitation_rate: rate } } } })) } });

test('when rain starts and stops', () => {
  assert.equal(say(5, 0, 0, 0, 0, 0, 0), 'dry until at least 06:00');
  assert.equal(say(5, 0, 0, 0.2, 0.4, 0, 0, 0, 0), 'light rain from about 05:45 to 05:55');
  assert.equal(say(5, 3, 0.4, 0, 0.5, 0, 0, 0), 'moderate rain until about 05:55', 'a short break is no end');
  assert.equal(say(-4, 0.4, 0.4, 0.4, 0.4), 'light snow until at least 05:50');
  assert.equal(say(1, 0, 12, 12, 12), 'heavy rain or snow from about 05:40');
  assert.equal(say(1, 0, 0), null);
});

test('no radar is not the same as no rain', () => {
  const far = normalizeNowcast(answer('no coverage', undefined));
  assert.deepEqual([far.steps, far.temp, far.feels], [[], 2.3, -1.6]);
  assert.equal(soonText(stepsAhead(far, T), 2, clock), null);
  const near = normalizeNowcast(answer('ok', 0, 0.2, 0, 0, 0));
  assert.equal(near.steps.length, 5);
  assert.deepEqual([stepsAhead(near, T + 6 * 60000).length, stepsAhead(near, T + 7200000).length, stepsAhead(null, T).length], [4, 0, 0]);
  assert.deepEqual([isFresh(near, T + 60000), isFresh(near, T + 7200000), isFresh(null, T)], [true, false, false]);
});

test('the forecast goes on where the radars stop', () => {
  const T = Date.UTC(2026, 11, 29, 16);
  const hours = [0, 1, 2, 3].map((i) => ({ t: T + i * 3600000 }));
  const steps = Array.from({ length: 19 }, (_, i) => ({ t: T + 600000 + i * 300000 })); // 16:10 to 17:40
  assert.deepEqual(hoursAfter(hours, steps).map((hour) => (hour.t - T) / 60000), [100, 120, 180]);
  assert.equal(hoursAfter(hours, []).length, 4);
});
