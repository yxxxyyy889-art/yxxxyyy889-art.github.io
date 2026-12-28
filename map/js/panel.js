// Renders the "Area" tab. Reads the app's data and calls back into its actions; keeps no data itself.
import { ACTIVITIES, PLACE_CATEGORIES } from './config.js';
import { LEVELS, assessHour, bestWindow, describeLimits } from './conditions.js';
import { AIRFIELD_RADIUS, cameraImage } from './sources.js';
import { el, formatDistance, formatTemp, formatTime, formatWind, store, within } from './util.js';
import { distanceToOutline, zonesInArea } from './zones.js';

const LIST_LIMIT = 12;
const hint = (...text) => el('p', { class: 'hint' }, ...text);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const outside = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text);

/** Placeholder for a source that has no data yet, or null when it is ready to show. */
function pending(source, retry) {
  if (source.state === 'loading') return hint('Loading…');
  if (source.state === 'error') return el('p', { class: 'error' }, `Could not load this: ${source.error}. `, el('button', { type: 'button', class: 'btn', onclick: retry }, 'Try again'));
  return source.state === 'ready' ? null : hint('Not loaded yet.');
}

export function createPanel(root, app) {
  const closed = new Set(store.get('closed', []));
  const sections = {};
  for (const [key, title] of [['conditions', 'Conditions'], ['measured', 'Measured nearby'], ['cameras', 'Road cameras'], ['places', 'Places'], ['drone', 'Drone'], ['imagery', 'Open aerial imagery'], ['traffic', 'Traffic notices']]) {
    const count = el('span', { class: 'count' });
    const body = el('div', { class: 'section-body' });
    const details = el('details', { open: !closed.has(key) }, el('summary', {}, title, count), body);
    details.addEventListener('toggle', () => {
      closed[details.open ? 'delete' : 'add'](key);
      store.set('closed', [...closed]);
    });
    root.append(details);
    sections[key] = (label, ...content) => {
      count.textContent = label;
      body.replaceChildren(...content.flat().filter(Boolean));
    };
  }

  const near = (source, radius = app.radius) => within(source.data, app.center, radius);

  function conditions() {
    const wait = pending(app.sources.forecast, () => app.load('forecast'));
    if (wait) return sections.conditions('', wait);
    const { now, hours, sunrise, sunset, timezone } = app.sources.forecast.data;
    const { label, limits } = ACTIVITIES[app.activity];
    const results = hours.map((hour) => assessHour(hour, limits));
    const best = bestWindow(results.map((r) => r.level));
    const clock = (time) => time.slice(11, 16);
    const endOf = (i) => (hours[i + 1] ? clock(hours[i + 1].time) : `${String((Number(hours[i].time.slice(11, 13)) + 1) % 24).padStart(2, '0')}:00`);
    const day = (time) => (time.slice(0, 10) === hours[0].time.slice(0, 10) ? 'today' : 'tomorrow');
    const verdict = best
      ? `Best time: ${day(hours[best.start].time)} ${clock(hours[best.start].time)} to ${endOf(best.end)}`
      : 'No good hours in the next 24 hours';

    return sections.conditions(formatTemp(now.temp),
      el('p', {}, `Now ${formatTemp(now.temp)}, feels like ${formatTemp(now.feels)}, wind ${formatWind(now.wind)}`),
      sunrise && sunset && hint(`Sunrise ${clock(sunrise)}, sunset ${clock(sunset)} (${timezone})`),
      el('p', { class: 'verdict' }, `${label}: ${verdict}`),
      el('div', { class: 'hours', tabindex: '0', role: 'region', 'aria-label': 'Next 24 hours' }, el('table', {},
        el('thead', {}, el('tr', {}, ['Time', 'Temp', 'Wind (gusts)', 'Rain', label].map((h) => el('th', { scope: 'col' }, h)))),
        el('tbody', {}, hours.map((hour, i) => el('tr', {},
          el('th', { scope: 'row' }, clock(hour.time)),
          el('td', {}, formatTemp(hour.temp)),
          el('td', {}, Number.isFinite(hour.wind) ? `${hour.wind.toFixed(0)} (${hour.gust?.toFixed(0) ?? '–'}) m/s` : '–'),
          el('td', {}, Number.isFinite(hour.rain) ? `${hour.rain.toFixed(1)} mm` : '–'),
          el('td', { class: `level-${results[i].level}` }, [LEVELS[results[i].level], ...results[i].reasons].join(', '))))))),
      hint(`Rule of thumb for ${label.toLowerCase()}: ${describeLimits(limits)}. Forecast: `, outside('https://open-meteo.com/', 'Open-Meteo'), ' (CC BY 4.0).'));
  }

  function measured() {
    const wait = pending(app.sources.stations, () => app.load('stations'));
    if (wait) return sections.measured('', wait);
    const inside = near(app.sources.stations);
    const list = inside.length ? inside : near(app.sources.stations, 100000).slice(0, 1);
    if (!list.length) return sections.measured('0', hint('No road weather station within 100 km. These cover Finland only.'));
    return sections.measured(String(inside.length),
      !inside.length && hint('None inside the area. The nearest one is:'),
      el('ul', { class: 'rows' }, list.slice(0, LIST_LIMIT).map((s) => el('li', {},
        el('button', { type: 'button', class: 'link', onclick: () => app.focus(s) }, s.name),
        el('span', {}, `air ${formatTemp(s.air)}, road ${formatTemp(s.road)}, wind ${formatWind(s.wind)}`),
        el('span', { class: 'dim' }, `${formatDistance(s.distance)}, ${formatTime(s.time)}`)))));
  }

  function cameras() {
    const wait = pending(app.sources.cameras, () => app.load('cameras'));
    if (wait) return sections.cameras('', wait);
    const inside = near(app.sources.cameras);
    if (!inside.length) return sections.cameras('0', hint('No road cameras in this area. These cover Finland only.'));
    return sections.cameras(String(inside.length),
      el('div', { class: 'thumbs' }, inside.slice(0, LIST_LIMIT).map((camera) => el('button', { type: 'button', class: 'thumb', onclick: () => app.openCamera(camera) },
        el('img', { src: cameraImage(camera.presets[0], true), alt: '', loading: 'lazy' }),
        el('span', {}, camera.name), el('span', { class: 'dim' }, formatDistance(camera.distance))))),
      inside.length > LIST_LIMIT && hint(`${inside.length - LIST_LIMIT} more on the map.`));
  }

  function places() {
    const wait = pending(app.sources.places, () => app.load('places'));
    if (wait) return sections.places('', wait);
    const { places: all, truncated } = app.sources.places.data;
    const inside = within(all, app.center, app.radius);
    const chosen = inside.filter((p) => app.categories.has(p.category));
    const totals = Object.groupBy(inside, (p) => p.category);
    return sections.places(String(chosen.length),
      el('div', { class: 'chips' }, Object.entries(PLACE_CATEGORIES).map(([key, category]) => el('button', {
        type: 'button', class: 'chip', 'aria-pressed': String(app.categories.has(key)), onclick: () => app.toggleCategory(key),
      }, el('b', {}, category.badge), ` ${category.label} (${totals[key]?.length || 0})`))),
      truncated && hint('There is more here than the search returns. Choose a smaller radius to see everything.'),
      chosen.length
        ? el('ul', { class: 'rows' }, chosen.slice(0, LIST_LIMIT * 2).map((p) => el('li', {},
          el('button', { type: 'button', class: 'link', onclick: () => app.showPlace(p) }, p.name || PLACE_CATEGORIES[p.category].label),
          el('span', { class: 'dim' }, `${p.name ? `${PLACE_CATEGORIES[p.category].label}, ` : ''}${formatDistance(p.distance)}`))))
        : hint('Nothing mapped here for the chosen types.'),
      chosen.length > LIST_LIMIT * 2 && hint(`${chosen.length - LIST_LIMIT * 2} more on the map.`));
  }

  function drone() {
    const wait = pending(app.sources.places, () => app.load('places'));
    const radius = Math.max(app.radius, AIRFIELD_RADIUS);
    const airfields = wait ? [] : within(app.sources.places.data.airfields, app.center, radius);
    const zones = zonesInArea(app.zones, app.center, app.radius);
    const file = el('input', { type: 'file', accept: '.json,.geojson,application/json', hidden: true, onchange: () => file.files[0] && app.importZones(file.files[0]) });
    return sections.drone('',
      el('p', { class: 'warning' }, 'This is not a flight clearance. Check the official map before every flight: ',
        outside('https://www.droneinfo.fi/', 'Droneinfo (Traficom)'), ' or ', outside('https://flyk.com/', 'Flyk'), '.'),
      el('h3', {}, `Airfields within ${radius / 1000} km`),
      wait || (airfields.length
        ? el('ul', { class: 'rows' }, airfields.slice(0, LIST_LIMIT).map((a) => el('li', {},
          el('button', { type: 'button', class: 'link', onclick: () => app.focus(a) }, a.name || a.kind),
          el('span', { class: 'dim' }, [a.kind, a.code, formatDistance(a.distance)].filter(Boolean).join(', ')))))
        : hint('None mapped in OpenStreetMap.')),
      el('h3', {}, 'Drone zones'),
      app.zones.length
        ? [
          hint(`${plural(app.zones.length, 'zone')} from ${app.zoneFile.name}, imported ${formatTime(app.zoneFile.time)}.`),
          zones.length
            ? el('ul', { class: 'rows' }, zones.map((z) => el('li', {}, el('span', {}, z.name),
              el('span', { class: 'dim' }, `${z.restriction}, ${z.lower || 'ground'} to ${z.upper || 'no stated limit'}, ${z.distance ? formatDistance(z.distance) : 'covers the centre'}`))))
            : hint('No zone in that file touches this area.'),
        ]
        : hint('No zones loaded, so none are shown. Download the current UAS zone file from Droneinfo (ED-269 or GeoJSON) and import it here. It stays in this browser.'),
      app.zoneError && el('p', { class: 'error', role: 'alert' }, app.zoneError),
      el('div', { class: 'actions' }, file, el('button', { type: 'button', class: 'btn', onclick: () => file.click() }, 'Import zone file'),
        app.zones.length > 0 && el('button', { type: 'button', class: 'btn', onclick: () => app.clearZones() }, 'Remove zones')));
  }

  function imagery() {
    const wait = pending(app.sources.imagery, () => app.load('imagery'));
    if (wait) return sections.imagery('', wait);
    const { images: all, updated } = app.sources.imagery.data;
    const images = all.filter((image) => distanceToOutline(app.center, image.outline) <= app.radius);
    const source = hint('From ', outside('https://openaerialmap.org/', 'OpenAerialMap'), ` (CC BY 4.0), Finland only, list saved ${formatTime(updated)}.`);
    if (!images.length) return sections.imagery('0', hint('No open imagery in this area.'), source);
    return sections.imagery(String(images.length),
      el('ul', { class: 'rows' }, images.slice(0, LIST_LIMIT).map((image) => el('li', {}, el('span', {}, image.title),
        el('span', { class: 'dim' }, [image.drone ? 'Drone' : image.platform, image.date, Number.isFinite(image.gsd) && `${Math.max(1, Math.round(image.gsd * 100))} cm per pixel`, image.provider].filter(Boolean).join(', ')),
        image.tiles && el('button', { type: 'button', class: 'btn', onclick: () => app.toggleImage(image) }, app.shownImage === image.id ? 'Hide from map' : 'Show on map')))),
      images.length > LIST_LIMIT && hint(`${images.length - LIST_LIMIT} more outlined on the map.`),
      source);
  }

  function traffic() {
    const wait = pending(app.sources.traffic, () => app.load('traffic'));
    if (wait) return sections.traffic('', wait);
    const inside = near(app.sources.traffic);
    if (!inside.length) return sections.traffic('0', hint('No notices in this area. These cover Finland only.'));
    return sections.traffic(String(inside.length),
      el('ul', { class: 'rows' }, inside.slice(0, LIST_LIMIT).map((n) => el('li', {},
        el('button', { type: 'button', class: 'link', onclick: () => app.focus(n) }, n.title || n.type),
        el('span', { class: 'dim' }, [n.type, formatDistance(n.distance), new Date(n.start) > new Date() && `from ${formatTime(n.start)}`, n.end && `until ${formatTime(n.end)}`].filter(Boolean).join(', '))))),
      inside.length > LIST_LIMIT && hint(`${inside.length - LIST_LIMIT} more on the map.`));
  }

  const renderers = { conditions, measured, cameras, places, drone, imagery, traffic };
  /** Which sections show which source. */
  const uses = { forecast: ['conditions'], stations: ['measured'], cameras: ['cameras'], places: ['places', 'drone'], imagery: ['imagery'], traffic: ['traffic'] };
  return {
    render: (...names) => (names.length ? names : Object.keys(renderers)).forEach((name) => renderers[name]()),
    renderSource: (source) => uses[source]?.forEach((name) => renderers[name]()),
  };
}
