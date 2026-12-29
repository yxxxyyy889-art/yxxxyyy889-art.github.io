// The Directions section of the Plan tab.
import { TRAVEL, googleLink, legName, legTimes, turnArrow, turnText } from './directions.js';
import { PLACE_CATEGORIES } from './config.js';
import { stateThen } from './facts.js';
import { ON_THE_WAY } from './on-the-way.js';
import { formatHours } from './route.js';
import { departureTime, lateness } from './transit.js';
import { el, formatDistance } from './util.js';

const link = (href, words) => el('a', { href, target: '_blank', rel: 'noopener' }, words);

export function createDirectionsPanel({ app, bodies, button, hint }) {
  let when = 'now';
  let time = '';

  /** One leg: what it is, when, and the turns or stops on it. */
  function leg(part) {
    const track = part.from.track && `, track ${part.from.track}`;
    return el('li', {},
      el('b', {}, legName(part)), el('span', { class: 'dim' }, part.ride
        ? `${legTimes(part)}${part.cancelled || part.late !== null ? ` (${lateness(part)})` : ''}: ${part.from.name}${track || ''} to ${part.until.name}`
        : `${formatDistance(part.metres)}, ${formatHours((part.end - part.start) / 3600000)}`));
  }
  const turns = (part) => part.turns.length > 0 && el('details', { class: 'turns' }, el('summary', {}, `${part.turns.length} ${part.turns.length === 1 ? 'turn' : 'turns'}`),
    el('ol', {}, part.turns.map((turn) => el('li', {}, el('button', { type: 'button', class: 'link', onclick: () => app.focus(turn) }, `${turnArrow(turn)} ${turnText(turn)}`), el('span', { class: 'dim' }, `at ${formatDistance(turn.at)}`)))));

  /** What there is of a kind along the trip, with the time each stop adds. */
  function onTheWay() {
    const { onWay, mode } = app.trip;
    const { kinds, reach } = ON_THE_WAY[mode];
    const { kind, state, error, list = [], best = [], partial, rough } = onWay || {};
    const label = kind && PLACE_CATEGORIES[kind].label;
    const shown = onWay?.all ? list : best;
    return el('div', { class: 'on-way' },
      el('h3', {}, 'On the way'),
      el('div', { class: 'chips', role: 'group', 'aria-label': 'Find on the way' }, kinds.map((key) => el('button', { type: 'button', class: 'chip', 'data-kind': key, 'aria-pressed': String(key === kind), onclick() { app.findOnWay(key); } }, PLACE_CATEGORIES[key].label))),
      el('div', { role: 'status' },
        state === 'loading' && hint(`Looking for ${label.replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase())} along the way…`),
        state === 'ready' && !list.length && el('p', {}, `${label}: none found within ${formatDistance(reach)} of the way.`)),
      state === 'error' && el('p', { class: 'error', role: 'alert' }, `Could not look for stops: ${error}. `, button('Try again', () => app.findOnWay(kind))),
      list.length > 0 && [
        partial && hint('The map servers did not answer, so only places in the area you have open are here.'),
        el('ul', { class: 'rows stops' }, shown.map((place) => {
          const name = place.name || PLACE_CATEGORIES[kind].one;
          const then = stateThen(place, place.arrival + app.localOffset());
          return el('li', { class: 'split' },
            el('button', { type: 'button', class: 'link', onclick: () => app.showStop(place) }, name),
            button('Add', () => app.addVia({ ...place, name }), { 'aria-label': `Add ${name} as a stop` }),
            el('span', { class: 'dim' }, el('b', {}, place.detour < 60 ? 'No real detour' : `${rough ? 'about ' : ''}+${formatHours(place.detour / 3600)}`), `, ${place.at < 50 ? 'at the start' : `after ${formatDistance(place.at)}`}${place.kind && place.name ? `, ${place.kind.toLowerCase()}` : ''}`),
            place.warn && el('span', { class: 'warn' }, place.warn),
            then && el('span', { class: then.open ? 'open' : then.open === false ? 'warn' : 'dim' }, then.text));
        })),
        list.length > best.length && button(onWay.all ? 'Show fewer' : `Show all ${list.length}`, () => { onWay.all = !onWay.all; directions(); }),
        hint(`In the order you pass them, up to ${formatDistance(reach)} off the way. ${rough ? 'The trip planner did not answer, so the extra time is a guess from the distance.' : 'The extra time is for the way there and back on it, not for the stop itself.'}`),
      ]);
  }

  function directions() {
    const focused = document.activeElement?.dataset?.kind;
    const { to, via, adding, mode, from, state, list = [], picked, error, saved, known } = app.trip;
    const input = el('input', { type: 'search', id: 'trip-to', placeholder: adding ? 'Where to stop on the way' : 'Place or coordinates', 'aria-label': adding ? 'Stop on the way' : 'Where to', autocomplete: 'off', value: adding ? '' : to?.name || '' });
    const search = el('form', { class: 'trip-to', onsubmit(event) { event.preventDefault(); if (input.value.trim()) app.findTarget(input.value.trim()); } }, input, el('button', { type: 'submit', class: 'btn' }, 'Find'), adding && button('Cancel', () => app.addingStop(false)));
    const start = el('select', { 'aria-label': 'From', id: 'trip-from', onchange: () => app.planTrip({ from: start.value }) },
      [['me', 'From where I am'], ['center', 'From the centre of the area']].map(([value, label]) => el('option', { value, selected: value === from }, label)));
    const at = el('input', { type: 'datetime-local', 'aria-label': 'Time', id: 'trip-time', value: time, hidden: when === 'now', onchange: () => { time = at.value; ask(); } });
    const ask = () => app.planTrip({ when: when === 'now' || !time ? null : { time: new Date(time).getTime(), arrive: when === 'arrive' } });
    const choice = el('select', { 'aria-label': 'When', id: 'trip-when', onchange: () => { when = choice.value; at.hidden = when === 'now'; if (when === 'now' || time) ask(); } },
      [['now', 'Leave now'], ['leave', 'Leave at'], ['arrive', 'Be there by']].map(([value, label]) => el('option', { value, selected: value === when }, label)));
    const chosen = list[picked];

    bodies.directions(chosen ? formatHours(chosen.seconds / 3600) : '',
      search,
      app.trip.found && el('ul', { class: 'rows' }, app.trip.found.map((place) => el('li', {}, el('button', { type: 'button', class: 'link', onclick: () => app.chooseTarget(place) }, place.name)))),
      !to && !app.trip.found && hint('Search for a place, or tap any pin on the map and choose Directions.'),
      to && via.length > 0 && el('ol', { class: 'rows via', 'aria-label': 'Stops on the way' }, via.map((stop, i) => el('li', { class: 'split' },
        el('span', {}, el('b', {}, `${i + 1} `), stop.name),
        el('span', { class: 'via-buttons' },
          i > 0 && button('Earlier', () => app.planTrip({ via: via.with(i, via[i - 1]).with(i - 1, stop) }), { 'aria-label': `${stop.name}: earlier` }),
          button('Remove', () => app.planTrip({ via: via.toSpliced(i, 1) }), { 'aria-label': `Remove ${stop.name}` }))))),
      to && !adding && el('div', { class: 'actions' },
        button('Add a stop', () => app.addingStop()),
        via.length > 1 && button('Shortest order', () => app.sortVia())),
      adding && hint('Search, or tap a pin on the map and choose Add as a stop.'),
      adding && state === 'ready' && ON_THE_WAY[mode] && list.length > 0 && onTheWay(),
      to && [
        el('div', { class: 'modes', role: 'group', 'aria-label': 'How to get there' }, Object.entries(TRAVEL).map(([key, { label }]) => el('button', { type: 'button', class: 'chip', 'aria-pressed': String(key === mode), onclick: () => app.planTrip({ mode: key }) }, label))),
        el('div', { class: 'actions' }, start, choice, at),
      ],
      state === 'loading' && hint(from === 'me' && !app.trip.start ? 'Finding where you are…' : 'Looking for the way…'),
      state === 'error' && el('p', { class: 'error', role: 'alert' }, `${error} `, button('Try again', () => app.planTrip({}))),
      state === 'ready' && !list.length && el('p', {}, mode === 'transit' ? 'No bus or train found for this time.' : 'No way found. Try another way of travelling.'),
      state === 'ready' && list.length > 0 && [
        el('ul', { class: 'rows trips' }, list.map((trip, i) => el('li', { class: `split${i === picked ? ' picked' : ''}` },
          el('span', {}, el('b', {}, formatHours(trip.seconds / 3600)), mode === 'transit'
            ? ` ${departureTime({ time: trip.start, zone: trip.legs[0].zone })} to ${departureTime({ time: trip.end, zone: trip.legs[0].zone })}`
            : `, ${formatDistance(trip.metres)}`),
          mode === 'transit' && el('span', { class: 'dim' }, trip.legs.filter((part) => part.ride).map((part) => `${part.mode} ${part.line}`).join(', then ') || 'on foot'),
          list.length > 1 && i !== picked && button('Show', () => app.pickTrip(i), { 'aria-label': `Show trip ${i + 1}` })))),
        chosen && el('div', { class: 'trip' },
          (chosen.legs.length > 1 || chosen.legs[0].ride) && el('ul', { class: 'rows' }, chosen.legs.flatMap((part) => [leg(part), part.stop && el('li', {}, el('b', {}, `Stop: ${part.stop}`))]).filter(Boolean)),
          chosen.legs.length === 1 && turns(chosen.legs[0]),
          el('div', { class: 'actions' },
            ['foot', 'bike'].includes(mode) && button('Follow', () => app.followTrip(), { class: 'btn main' }),
            ['foot', 'bike'].includes(mode) && button('Use as my route', () => app.useTrip()),
            button('Show on the map', () => app.fitTrip()),
            button('Point the way', () => app.look(to)))),
      ],
      to && el('div', { class: 'actions' }, link(googleLink(to, mode, from === 'center' ? app.center : null, via), mode === 'car' ? 'Navigate in Google Maps' : 'Open in Google Maps'), button('Clear', () => app.clearTrip())),
      to && hint(saved ? 'From the paths of OpenStreetMap, because the trip planner did not answer.' : `${known === 'me' ? 'Your location and the place are' : 'The two places are'} sent to Transitous to find the way. It does not know about closures, ice or snow.`),
      to && via.length > 0 && mode === 'transit' && hint('No time is kept for the stops themselves.'),
      to && !saved && el('p', { class: 'hint' }, 'By ', link('https://transitous.org/sources/', 'Transitous and its sources'), ', with OpenStreetMap.'));
    if (focused) document.querySelector(`[data-kind="${focused}"]`)?.focus({ preventScroll: true });
  }

  return { renderers: { directions }, uses: {} };
}
