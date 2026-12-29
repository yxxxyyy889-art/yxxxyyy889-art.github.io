import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isHoliday, isKnown, nearestOfKinds, openState, passes, readFacts, readSeasons } from '../js/facts.js';

const at = (text) => Date.parse(`${text}Z`); // 2026-12-28 is a Monday

test('tags become facts, and what matters most becomes a warning', () => {
  assert.deepEqual(readFacts({ amenity: 'toilets', fee: 'no', access: 'yes', wheelchair: 'limited', 'toilets:disposal': 'pitlatrine', check_date: '2026-10-01' }, 'toilet'),
    { facts: ['Free', 'Dry toilet', 'Limited wheelchair access'], checked: '2026-10' });
  assert.equal(readFacts({ access: 'private' }, 'shelter').warn, 'Private');
  assert.deepEqual(readFacts({}, 'peak'), {});
  assert.deepEqual(readFacts({ ele: '718.5' }, 'peak').facts, ['719 m above sea level']);
  assert.deepEqual(readFacts({ fee: 'yes', charge: '5 EUR', wood_provided: 'no' }, 'fire').facts, ['Costs 5 EUR', 'Bring your own firewood']);
});

test('water is only called safe to drink when somebody says so', () => {
  assert.match(readFacts({ natural: 'spring' }, 'water').warn, /Not known/);
  assert.deepEqual(readFacts({ natural: 'spring', drinking_water: 'yes' }, 'water'), { facts: ['Drinking water'] });
  assert.equal(readFacts({ amenity: 'drinking_water', operational_status: 'broken' }, 'water').warn, 'Reported out of order');
  assert.equal(readFacts({ natural: 'spring', drinking_water: 'no' }, 'water').warn, 'Not drinking water');
});

test('seasons', () => {
  assert.deepEqual(readSeasons('spring;summer;autumn', 12), { text: 'Out of season: only in spring, summer and autumn', off: true });
  assert.deepEqual(readSeasons('winter', 1), { text: 'Only in winter', off: false });
  assert.equal(readSeasons('yes', 1).text, 'Only part of the year');
  assert.equal(readSeasons(undefined, 1), null);
});

test('open or closed now, and until when', () => {
  const now = at('2026-12-28T12:00');
  assert.deepEqual(openState('24/7', now), { open: true, text: 'Open all the time' });
  assert.deepEqual(openState('Mo-Fr 07:30-15:45', now), { open: true, text: 'Open now, closes 15:45' });
  assert.deepEqual(openState('Mo-Fr 07:30-10:00,13:00-15:45', now), { open: false, text: 'Closed now, opens 13:00' });
  assert.deepEqual(openState('Mo-Fr 07:30-15:45', at('2026-12-26T12:00')), { open: false, text: 'Closed now, opens Mon 07:30' });
  assert.deepEqual(openState('Mo-Su 06:00-23:00', at('2026-12-28T23:30')), { open: false, text: 'Closed now, opens tomorrow 06:00' });
  assert.deepEqual(openState('07:00-18:00', now), { open: true, text: 'Open now, closes 18:00' });
  assert.deepEqual(openState('Mo-Su 10:00-20:00; Mo off; PH off', now), { open: false, text: 'Closed now, opens tomorrow 10:00' });
});

test('hours over midnight and parts of the year', () => {
  assert.deepEqual(openState('Su 20:00-02:00', at('2026-12-28T01:00')), { open: true, text: 'Open now, closes 02:00' });
  assert.deepEqual(openState('Apr-Oct 08:00-20:00', at('2026-12-28T12:00')), { open: false, text: 'Closed now' });
  assert.equal(openState('Nov 15-Mar 31: 08:00-20:00', at('2026-12-28T12:00')).open, true);
  assert.equal(openState('May 1-Sep 15 Mo-Fr 09:00-17:00', at('2026-06-01T12:00')).open, true);
});

test('nothing is claimed about hours that are not understood', () => {
  for (const hours of ['"by appointment only"', 'sunrise-sunset', 'Mo[1] 10:00-12:00', 'week 10-20 Mo 10:00-12:00', 'Mo-Fr 10:00+', 'PH off', '', undefined, 'whenever', '99:99-10']) assert.equal(openState(hours, at('2026-12-28T12:00')), null, String(hours));
});

test('filters take away what is known to be closed, and keep only what says free or accessible', () => {
  const now = at('2026-12-28T12:00');
  const place = (tags, category = 'toilet') => ({ hours: tags.opening_hours, ...readFacts(tags, category) });
  const keeps = (key, tags) => passes(place(tags), new Set([key]), now);
  assert.equal(keeps('usable', {}), true);
  assert.equal(keeps('usable', { opening_hours: 'something odd' }), true);
  for (const tags of [{ access: 'private' }, { operational_status: 'broken' }, { seasonal: 'summer' }, { opening_hours: 'Tu 10:00-12:00' }]) assert.equal(keeps('usable', tags), false, JSON.stringify(tags));
  assert.equal(keeps('usable', { access: 'customers' }), true);
  assert.deepEqual([keeps('free', {}), keeps('free', { fee: 'no' }), keeps('free', { fee: 'yes' })], [false, true, false]);
  assert.deepEqual([keeps('wheelchair', { wheelchair: 'yes' }), keeps('wheelchair', { wheelchair: 'limited' })], [true, false]);
  assert.deepEqual([isKnown(place({}), 'free'), isKnown(place({ fee: 'yes' }), 'free'), isKnown(place({ wheelchair: 'no' }), 'wheelchair')], [false, true, true]);
  assert.equal(passes(place({ fee: 'no', access: 'private' }), new Set(['usable', 'free']), now), false);
});

test('public holidays in Finland', () => {
  const holidays = (year) => Array.from({ length: 366 }, (_, i) => new Date(Date.UTC(year, 0, 1 + i))).filter((day) => day.getUTCFullYear() === year && isHoliday(day)).map((day) => day.toISOString().slice(5, 10));
  assert.deepEqual(holidays(2026), ['01-01', '01-06', '04-03', '04-05', '04-06', '05-01', '05-14', '05-24', '06-20', '10-31', '12-06', '12-25', '12-26']);
  assert.deepEqual(holidays(2027), ['01-01', '01-06', '03-26', '03-28', '03-29', '05-01', '05-06', '05-16', '06-26', '11-06', '12-06', '12-25', '12-26']);
});

test('on a public holiday the usual hours are not taken for granted', () => {
  const now = at('2027-01-01T12:00'); // a Friday
  assert.deepEqual(openState('Mo-Fr 10:00-20:00', now, isHoliday), { open: null, text: 'Public holiday today: check the hours' });
  assert.deepEqual(openState('Mo-Fr 10:00-20:00; PH off', now, isHoliday), { open: false, text: 'Closed now, opens Mon 10:00' });
  assert.deepEqual(openState('Mo-Fr 10:00-20:00; PH 12:00-18:00', now, isHoliday), { open: true, text: 'Open now, closes 18:00' });
  assert.equal(openState('24/7', now, isHoliday).open, true);
  assert.equal(openState('Mo-Fr 10:00-20:00; PH off', now).open, true);
});

test('the nearest usable place of each kind', () => {
  const noon = Date.UTC(2026, 11, 29, 12);
  const place = (category, distance, more = {}) => ({ category, distance, ...more });
  const list = [place('toilet', 10, { shut: true }), place('toilet', 20), place('fire', 30), place('toilet', 40), place('hut', 50, { shut: true }), place('hut', 60, { shut: true })];
  assert.deepEqual(nearestOfKinds(list, noon).map(({ place: p, count, nearer }) => [p.category, p.distance, count, nearer]), [['toilet', 20, 3, 1], ['fire', 30, 1, 0], ['hut', 50, 2, 0]]);
  assert.deepEqual(nearestOfKinds([], noon), []);
});
