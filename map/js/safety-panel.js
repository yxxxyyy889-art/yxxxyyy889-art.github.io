// The sections of the Safety tab.
import { numberList } from './emergency.js';
import { DOSE, LIGHTNING, QUAKES, RESCUE_KINDS, findHazards, seesLightning } from './safety.js';
import { direction, distance, el, formatAgo, formatDay, formatDistance, formatTime, inFinland } from './util.js';

const NEAR_RADIATION = 100000;

export function createSafetySections(app, bodies, { pending, near, hint, button, linkButton, row, outside, shortList }) {
  const onMap = (layer) => button(app.layers.has(layer) ? 'Hide from the map' : 'Show on the map', () => app.toggleLayer(layer), { 'aria-pressed': String(app.layers.has(layer)) });
  const ready = (key) => app.sources[key].state === 'ready';

  function emergency() {
    bodies.emergency('', el('button', { type: 'button', class: 'call', onclick: () => app.openEmergency() }, 'Emergency: call 112, find where you are'), numberList(app.center));
  }

  function hazards() {
    const parts = { forecast: 'the forecast', lightning: 'lightning', radiation: 'radiation', quakes: 'earthquakes' };
    const data = (key) => (ready(key) ? app.sources[key].data : null);
    const found = findHazards({ hours: data('forecast')?.hours, strokes: data('lightning') || [], radiation: data('radiation') || [], quakes: data('quakes') || [], center: app.center });
    const failed = Object.keys(parts).filter((key) => app.sources[key].state === 'error').map((key) => parts[key]);
    const loading = Object.keys(parts).some((key) => !['ready', 'error'].includes(app.sources[key].state));
    bodies.hazards(found.length ? String(found.length) : '',
      failed.length > 0 && el('p', { class: 'error' }, `Not checked, because it did not load: ${failed.join(', ')}.`),
      found.length > 0 && el('ul', { class: 'rows hazards' }, found.map((hazard) => row(linkButton(hazard.text, () => app.jump(hazard.section === 'conditions' ? 'weather' : 'safety', hazard.section))))),
      loading ? hint('Loading…') : !found.length && failed.length < 4 && el('p', {}, failed.length ? 'Nothing stands out in the rest.' : 'Nothing stands out in the data this page reads.'),
      hint('This is this page’s own rule of thumb from the forecast, lightning, radiation and earthquakes. It does not include official warnings, so look at those too:'),
      el('ul', { class: 'links' }, [
        ...(inFinland(app.center) ? [['https://en.ilmatieteenlaitos.fi/warnings', 'Weather, sea and forest fire warnings (Finnish Meteorological Institute)'], ['https://112.fi/en/emergency-warnings', 'Emergency warnings (112.fi)']] : []),
        ['https://meteoalarm.org/', 'Weather warnings in Europe (Meteoalarm)'],
      ].map(([href, label]) => el('li', {}, outside(href, label)))));
  }

  function rescue() {
    const wait = pending('rescue');
    if (wait) return bodies.rescue('', wait);
    const { points, saved } = app.sources.rescue.data;
    const inside = near(points);
    const groups = Object.entries(RESCUE_KINDS).map(([kind, { label }]) => [kind, label, inside.filter((r) => r.kind === kind)]).filter(([, , list]) => list.length);
    bodies.rescue(String(inside.length),
      saved && hint(`The servers did not answer. This is what was saved ${formatDay(saved)}.`),
      inside.length > 0 && el('div', { class: 'actions' }, onMap('rescue')),
      groups.flatMap(([kind, label, list]) => [el('h3', {}, `${label} (${list.length})`), ...shortList('rescue', list, (r) => row(linkButton(r.name || r.what, () => app.showMoving('rescue', r)),
        [`${formatDistance(r.distance)} ${direction(app.center, r)}`, r.name && r.name !== r.what && r.what.toLowerCase(), r.about, r.hours].filter(Boolean).join(', ')), { limit: 2, id: `rescue-${kind}` })]),
      !inside.length && hint('OpenStreetMap has no rescue or health points in this area. Try a larger radius.'),
      hint('Distances are from the centre of the area. The data is from OpenStreetMap: many defibrillators are missing, and some are behind locked doors.'));
  }

  function lightning() {
    if (!seesLightning(app.center)) return bodies.lightning('', hint('Lightning is shown for northern Europe only.'));
    const wait = pending('lightning');
    if (wait) return bodies.lightning('', wait);
    const strokes = app.sources.lightning.data.map((s) => ({ ...s, distance: distance(app.center, s) })).filter((s) => s.distance <= LIGHTNING.reach);
    if (!strokes.length) return bodies.lightning('0', el('p', {}, `None within ${LIGHTNING.reach / 1000} km in the last ${LIGHTNING.hours} hours.`));
    const closest = strokes.reduce((a, b) => (b.distance < a.distance ? b : a));
    const hour = strokes.filter((s) => Date.now() - s.time < 3600000);
    return bodies.lightning(String(strokes.length),
      el('ul', { class: 'rows' },
        row(`Last one ${formatAgo(strokes[0].time)}`, `${formatDistance(strokes[0].distance)} ${direction(app.center, strokes[0])}`),
        row(linkButton(`Closest one ${formatDistance(closest.distance)} ${direction(app.center, closest)}`, () => app.focus(closest)), formatTime(closest.time)),
        row(`${hour.length} in the last hour`, `${strokes.length} in ${LIGHTNING.hours} hours, ${strokes.filter((s) => !s.cloud).length} of them down to the ground`)),
      el('div', { class: 'actions' }, onMap('lightning')),
      hint('Within 100 km, updated every 5 minutes. If you hear thunder, you are close enough to be struck: go into a building or a car.'));
  }

  function radiation() {
    if (!inFinland(app.center)) return bodies.radiation('', hint('Radiation is shown for Finland only.'));
    const wait = pending('radiation');
    if (wait) return bodies.radiation('', wait);
    const [first, ...rest] = near(app.sources.radiation.data, NEAR_RADIATION).slice(0, 3);
    if (!first) return bodies.radiation('', hint('No radiation station within 100 km.'));
    const all = [first, ...rest];
    const level = all.some((s) => s.dose >= DOSE.alarm) ? 'above the alarm level' : all.every((s) => s.dose <= DOSE.usual[1]) ? 'usual' : 'higher than usual';
    return bodies.radiation(level,
      el('ul', { class: 'rows' }, all.map((s) => row(linkButton(s.name, () => app.focus(s)), el('span', {}, `${s.dose.toFixed(2)} µSv/h`), `${formatDistance(s.distance)}, ${formatTime(s.time)}`))),
      el('div', { class: 'actions' }, onMap('radiation')),
      hint(`In Finland ${DOSE.usual[0]} to ${DOSE.usual[1].toFixed(2)} µSv/h is usual, and the network raises an alarm at ${DOSE.alarm}. Rain and snow can lift it for a while. Measured by the Radiation and Nuclear Safety Authority: `, outside('https://stuk.fi/en/', 'stuk.fi'), '.'));
  }

  function quakes() {
    const wait = pending('quakes');
    if (wait) return bodies.quakes('', wait);
    const list = app.sources.quakes.data;
    return bodies.quakes(list.length < QUAKES.most ? String(list.length) : `latest ${list.length}`,
      list.length ? shortList('quakes', list, (q) => row(q.url ? outside(q.url, `Magnitude ${q.magnitude.toFixed(1)}, ${q.place}`) : `Magnitude ${q.magnitude.toFixed(1)}, ${q.place}`, `${formatTime(q.time)}, ${formatDistance(q.distance)} away`), { limit: 4 })
        : el('p', {}, `None listed within ${QUAKES.km} km in the past year.`),
      hint(`Within ${QUAKES.km} km in the past year, from the `, outside('https://earthquake.usgs.gov/earthquakes/map/', 'U.S. Geological Survey'), '. Outside the United States it lists mostly those above magnitude 4.'));
  }

  return {
    renderers: { emergency, hazards, rescue, lightning, radiation, quakes },
    uses: { rescue: ['rescue'], lightning: ['lightning', 'hazards'], radiation: ['radiation', 'hazards'], quakes: ['quakes', 'hazards'], forecast: ['hazards'] },
  };
}
