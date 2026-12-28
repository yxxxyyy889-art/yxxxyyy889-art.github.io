// The Plan tab's two sections about the way itself: what is underfoot, and the weather when you get there.
import { ACTIVITIES, DEFAULT_SPEED } from './config.js';
import { LEVELS } from './conditions.js';
import { SURFACES, bestStart, weatherOnWay } from './journey.js';
import { climb, formatHours, routeLength, travelHours } from './route.js';
import { localText } from './sources.js';
import { isSunUp, sunTimes } from './sun.js';
import { el, formatDistance, formatTemp } from './util.js';

const HOUR = 3600000;
const MIN_SHARE = 0.005; // smaller parts are drawing errors more often than real

export function createJourneySections(app, bodies, { hint, button, outside, limits }) {
  const NO_ROUTE = 'Draw or import a route first.';
  /** What to show while something is not there yet, or null. */
  const waiting = (part, reload) => {
    if (app.route.points.length < 2) return hint(NO_ROUTE);
    if (part.state === 'error') return el('p', { class: 'error' }, `Could not load this: ${part.error}. `, button('Try again', reload));
    return part.state === 'ready' ? null : hint('Loading…');
  };
  const percent = (share) => (share < 0.01 ? 'under 1 %' : `${Math.round(share * 100)} %`);
  /** [[key, metres, share]], in the fixed order of `keys` or longest first. */
  const parts = (list, total, keys) => (keys || Object.keys(list).sort((a, b) => list[b] - list[a])).filter((key) => list[key] / total > MIN_SHARE).map((key) => [key, list[key], list[key] / total]);

  function underfoot() {
    const wait = waiting(app.route.ground, () => app.loadJourney('ground'));
    if (wait) return bodies.underfoot('', wait);
    const { total, surfaces, kinds, lit, demanding } = app.route.ground.data;
    const shares = parts(surfaces, total, Object.keys(SURFACES));
    const { shown } = app.route.ground;
    return bodies.underfoot('',
      el('div', { class: 'share-bar', role: 'img', 'aria-label': shares.map(([key, , share]) => `${SURFACES[key].label} ${percent(share)}`).join(', ') }, shares.map(([key, metres]) => el('i', { style: `flex-grow:${metres};background:${SURFACES[key].color}`, title: `${SURFACES[key].label}, ${formatDistance(metres)}` }))),
      el('ul', { class: 'rows' }, shares.map(([key, metres, share]) => el('li', { class: 'split' },
        el('span', {}, el('i', { class: 'dot', style: `background:${SURFACES[key].color}` }), el('button', { type: 'button', class: 'link', 'aria-pressed': String(shown === key), title: 'Show or hide on the map', onclick: () => app.showSurface(shown === key ? null : key) }, SURFACES[key].label), shown === key && ' (on the map)'),
        el('span', { class: 'dim' }, `${formatDistance(metres)}, ${percent(share)}`)))),
      Object.keys(kinds).length > 0 && el('p', {}, `Ways: ${parts(kinds, total).map(([name, metres]) => `${name} ${formatDistance(metres)}`).join(', ')}.`),
      el('p', {}, lit / total > MIN_SHARE ? `Lit: ${formatDistance(lit)}, ${percent(lit / total)}. The rest is unlit or not recorded.` : 'No lighting is recorded on this route.'),
      demanding / total > MIN_SHARE && el('p', { class: 'error' }, `Demanding mountain path: ${formatDistance(demanding)}.`),
      hint('From OpenStreetMap, so it can be out of date. It does not know about snow, ice or mud. Choose a surface to see it on the map.'));
  }

  // --- Weather on the way ---

  const input = el('input', { type: 'datetime-local', id: 'route-start', step: '900' });
  const results = el('div');
  const frame = el('div', {}, el('div', { class: 'start-row' }, el('label', { for: 'route-start' }, 'Start'), input), results);
  input.addEventListener('change', () => {
    const { offset } = app.route.ahead.places[0].forecast;
    const start = Date.parse(`${input.value}Z`) - offset;
    if (Number.isFinite(start)) app.setRouteStart(start);
  });

  const tripHours = () => {
    const { points, elevation } = app.route;
    const up = elevation.state === 'ready' ? climb(elevation.samples.map((s) => s.height)).up : 0;
    return travelHours(routeLength(points), up, ACTIVITIES[app.activity].speed || DEFAULT_SPEED);
  };
  const nextHour = () => Math.ceil(Date.now() / HOUR) * HOUR;
  /** The chosen start, or the next hour. Never before the forecast begins. */
  const startTime = () => Math.max(app.route.start || nextHour(), app.route.ahead.places[0].forecast.hours[0].t);
  /** "15:40", or with the weekday when it is not the day of `than`. */
  function clock(ms, offset, than = Date.now()) {
    const [day, time] = localText(ms, offset).split('T');
    return day === localText(than, offset).slice(0, 10) ? time : `${new Date(`${day}T12:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })} ${time}`;
  }
  /** How long it is too dark to see without a lamp, in hours. */
  function darkHours(start, hours, point) {
    const count = 60;
    let dark = 0;
    for (let i = 0; i < count; i++) if (!isSunUp(start + ((i + 0.5) / count) * hours * HOUR, point, -6)) dark += hours / count;
    return dark;
  }

  function onway() {
    const wait = waiting(app.route.ahead, () => app.loadJourney('ahead'));
    if (wait) return bodies.onway('', wait);
    const { places } = app.route.ahead;
    const { offset, source, timezone } = places[0].forecast;
    const { points } = app.route;
    const { label } = ACTIVITIES[app.activity];
    const hours = tripHours();
    const start = startTime();
    const end = start + hours * HOUR;
    const rows = weatherOnWay(points, places, start, hours, limits());
    const best = bestStart(points, places, hours, limits());
    const dark = darkHours(start, hours, points[0]);
    const day = sunTimes(start, points[0]);
    const { ground } = app.route;
    if (document.activeElement !== input) input.value = localText(start, offset);
    input.min = localText(Date.now(), offset);
    input.max = localText(places[0].forecast.hours.at(-1).t, offset);
    results.replaceChildren(...[
      app.route.start && app.route.start < start && hint(`That time has passed. This is for ${clock(start, offset)}.`),
      el('p', { class: 'verdict' }, `Finish about ${clock(end, offset, start)}, after ${formatHours(hours)} without breaks`),
      el('p', {}, dark < 0.05 ? 'Light enough to see all the way.' : `${dark > hours - 0.05 ? 'Dark all the way' : `About ${formatHours(dark)} of it in the dark`}, so bring a lamp.${ground.state === 'ready' && ground.data.lit > 100 ? ` Lighting is recorded on ${formatDistance(ground.data.lit)}.` : ''}`,
        !day.always && ` Sunset ${clock(day.set, offset, start)}.`),
      best && el('p', {}, best.start === start ? `This is the best start in the next two days for ${label.toLowerCase()}. ` : [best.bad ? 'Least bad start in the next two days: ' : 'First good start in the next two days: ', button(clock(best.start, offset), () => app.setRouteStart(best.start))]),
      rows ? el('div', { class: 'hours', tabindex: '0', role: 'region', 'aria-label': 'Weather along the route' }, el('table', {},
        el('thead', {}, el('tr', {}, ['Time', 'At', 'Temp', 'Wind', 'Rain', label].map((h) => el('th', { scope: 'col' }, h)))),
        el('tbody', {}, rows.map(({ time, at, hour, wind, level, reasons, lat, lon }) => el('tr', { onpointerenter: () => app.showRoutePoint({ lat, lon }), onpointerleave: () => app.showRoutePoint(null) },
          el('th', { scope: 'row' }, clock(time, offset, start)), el('td', {}, at ? formatDistance(at) : 'Start'), el('td', {}, formatTemp(hour.temp)),
          el('td', {}, Number.isFinite(hour.wind) ? `${hour.wind.toFixed(0)} m/s${wind && hour.wind >= 3 ? `, ${wind}` : ''}` : '–'),
          el('td', {}, Number.isFinite(hour.rain) ? `${hour.rain.toFixed(1)} mm` : '–'), el('td', { class: `fit-${level}` }, [LEVELS[level], ...reasons].join(', ')))))))
        : hint('The hourly forecast does not reach that far. Choose an earlier start.'),
      hint(`Read at ${places.length === 1 ? 'the middle of the route' : `${places.length} places along the route`}. Times: ${timezone}. Forecast: `, outside(source.url, source.name), '.'),
    ].filter(Boolean));
    // The field stays in the page, so that typing in it is not cut short.
    if (!frame.isConnected) bodies.onway('', frame);
  }

  /** For the trip summary and the report: only what is already known. */
  function lines() {
    const { points, ground, ahead } = app.route;
    if (points.length < 2) return [];
    const list = [];
    if (ground.state === 'ready') list.push(`Underfoot: ${parts(ground.data.surfaces, ground.data.total).map(([key, , share]) => `${SURFACES[key].label.toLowerCase()} ${percent(share)}`).join(', ')}`);
    if (ahead.state === 'ready') {
      const hours = tripHours();
      const start = startTime();
      const { offset } = ahead.places[0].forecast;
      const rows = weatherOnWay(points, ahead.places, start, hours, limits());
      const range = (key) => rows.map(({ hour }) => hour[key]).filter(Number.isFinite);
      const temps = rows && [...new Set([Math.min(...range('temp')), Math.max(...range('temp'))].map((t) => (Math.round(t) + 0).toFixed(0)))].join(' to ');
      if (rows) list.push(`On the way: start ${clock(start, offset)}, finish about ${clock(start + hours * HOUR, offset)}, ${temps} °C, wind up to ${Math.max(...range('wind')).toFixed(0)} m/s`);
    }
    return list;
  }
  return { renderers: { underfoot, onway }, lines, tripHours: () => (app.route.points.length > 1 ? tripHours() : 0) };
}
