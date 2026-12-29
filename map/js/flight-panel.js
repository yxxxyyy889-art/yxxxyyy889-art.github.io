// "Weather for flying" on the Drone tab: can one fly now, when is better, and what the air is like higher up.
import { ACTIVITIES } from './config.js';
import { hasAloft, isIcing, nextFlight } from './aloft.js';
import { LEVELS, assessHour, describeLimits } from './conditions.js';
import { localText } from './sources.js';
import { compassPoint, el, formatDistance, formatTemp, finePrint } from './util.js';

const HOUR = 3600000;
const AHEAD = 72; // hours looked through for a better time

export function createFlightSection(app, bodies, { hint, button, linkButton, outside, pending, allHours }) {
  const { limits } = ACTIVITIES.drone;
  let chosen = null; // ms, or null for now

  function flying() {
    const wait = pending('forecast');
    if (wait) return bodies.flying('', wait);
    const { offset, source } = app.sources.forecast.data;
    const { aloft } = app.sources;
    const hours = allHours().slice(0, AHEAD);
    const clock = (ms, than = Date.now()) => {
      const [day, time] = localText(ms, offset).split('T');
      return day === localText(than, offset).slice(0, 10) ? time : `${new Date(`${day}T12:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })} ${time}`;
    };
    const hour = hours.find((one) => one.t === chosen) || hours[0];
    const isNow = hour === hours[0];
    const { level, reasons } = assessHour(hour, limits);
    const next = nextFlight(hours, limits);
    const when = el('select', { id: 'flight-hour', onchange: () => { chosen = Number(when.value); flying(); document.getElementById('flight-hour').focus({ preventScroll: true }); } },
      hours.filter((one, i) => !i || one === hour || one.isLight).map((one) => el('option', { value: one.t, selected: one === hour }, one === hours[0] ? 'Now' : clock(one.t))));
    const row = (height, wind, from, temp, ice) => el('tr', {}, el('th', { scope: 'row' }, height),
      el('td', { class: ice || wind > limits.wind120 ? 'fit-2' : null }, Number.isFinite(wind) ? `${wind.toFixed(0)} m/s` : '–'),
      el('td', {}, Number.isFinite(from) ? compassPoint(from) : '–'), el('td', {}, formatTemp(temp), ice && ', icing'));
    const levels = hour.levels || [];
    const far = [
      Number.isFinite(hour.visibility) && `You can see about ${formatDistance(Math.min(hour.visibility, 50000))}`,
      hour.levels && (hour.cloudBase == null ? 'no clear cloud base' : `clouds from about ${formatDistance(Math.round(hour.cloudBase / 10) * 10)} up`),
      Number.isFinite(hour.gust) && `gusts ${hour.gust.toFixed(0)} m/s near the ground`,
    ].filter(Boolean).join(', ');
    const better = next && !(isNow && next.from <= hour.t && next.level === level);
    return bodies.flying(`${LEVELS[assessHour(hours[0], limits).level].toLowerCase()} now`,
      el('div', { class: 'start-row' }, el('label', { for: 'flight-hour' }, 'At'), when),
      el('p', { class: `verdict fit-${level}` }, [LEVELS[level], reasons.join(', ')].filter(Boolean).join(': ')),
      next ? better && next.from !== hour.t && el('p', { class: 'flight-next' }, `Longest ${next.level ? 'marginal' : 'good'} time in the next ${Math.round(hours.length / 24)} days: ${clock(next.from)} to ${clock(next.to, next.from)}. `, linkButton('Look at it', () => { chosen = next.from; flying(); }))
        : el('p', {}, `Poor all through the next ${hours.length} hours.`),
      el('div', { class: 'hours' }, el('table', {}, el('caption', { class: 'unseen' }, 'Wind and temperature by height above the ground'),
        el('thead', {}, el('tr', {}, ['Height', 'Wind', 'From', 'Temp'].map((name) => el('th', { scope: 'col' }, name)))),
        el('tbody', {}, levels.toReversed().map((one) => row(`${one.height} m`, one.wind, one.from, one.temp, isIcing(one))),
          !levels.length && Number.isFinite(hour.wind120) && row('120 m', hour.wind120, null, null), row('10 m', hour.wind, hour.from, hour.temp)))),
      far && el('p', {}, `${far[0].toUpperCase()}${far.slice(1)}.`),
      aloft.state === 'loading' && hint('Loading the air higher up…'),
      aloft.state === 'error' && el('p', { class: 'error' }, `The air higher up did not load: ${aloft.error}. `, button('Try again', () => app.load('aloft'))),
      aloft.state === 'ready' && !hasAloft(app.center) && hint('Wind by height is known for the Nordic countries only.'),
      el('div', { class: 'actions' }, button('Hour by hour', () => { app.setActivity('drone'); app.jump('weather', 'conditions'); })),
      hint('Your drone’s own limits come first.'),
      finePrint(`Rule of thumb: ${describeLimits(limits)}. Forecast: `, outside(source.url, source.name), levels.length > 0 && ', and higher up the Harmonie model of the Finnish Meteorological Institute', '. Buildings, trees and hills make gusts it does not know about.'));
  }
  return { renderers: { flying }, uses: { aloft: ['flying', 'conditions', 'outlook', 'glance'], forecast: ['flying'], kp: ['flying'] } };
}
