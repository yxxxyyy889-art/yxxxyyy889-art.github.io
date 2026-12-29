// The quick switches on the map: one tap turns the cameras, the temperatures, the rain and so on on or off.
// The usual ones come first. What somebody turns on in the menu joins them, so it can be turned off as easily.
import { DATA_OVERLAYS, STATION_METRICS, TILE_OVERLAYS } from './config.js';
import { hasLayer } from './coverage.js';
import { el } from './util.js';

export const OVERLAYS = { ...DATA_OVERLAYS, ...TILE_OVERLAYS };
/** Names short enough for a switch, where the label without what is in brackets is not. */
const SHORT = {
  cameras: 'Cameras', traffic: 'Road notices', flow: 'Traffic speed', signs: 'Road signs', maintenance: 'Ploughs', paths: 'Cleared walkways', stops: 'Stops', rentals: 'Bikes and scooters', sports: 'Ski, skate, swim',
  boating: 'Boating warnings', radar: 'Rain', rainWorld: 'Rain, worldwide', rainDay: 'Rain, 24 h', winds: 'Wind', clouds: 'Clouds', daily: 'Satellite, yesterday', places: 'Places', articles: 'Wikipedia', accidents: 'Accidents',
  heritage: 'Old places', warnings: 'Warnings', military: 'Military', rescue: 'Rescue points', lightning: 'Lightning', team: 'Team', airfields: 'Airfields', zones: 'Drone zones', imagery: 'Drone pictures', fires: 'Fires', fireRisk: 'Fire danger',
};
/** Several in one place: the first that knows this area. */
const USUAL = [['cameras'], ['stations', 'grid'], ['radar', 'rainWorld'], ['places'], ['traffic'], ['flow'], ['stops'], ['events'], ['winds'], ['warnings']];
/** On from the start, but often with nothing to show, so they are not offered for that alone. */
const QUIET = ['notes', 'team', 'zones', 'imagery'];
const MOST_USED = 5;

export const shortName = (key, metric = 'air') => (key === 'stations' ? STATION_METRICS[metric].short : SHORT[key] || OVERLAYS[key].label.replace(/ \(.*\)$/, ''));

/** The keys to offer: only what is known in this area. on: a Set of layers, used: those somebody turned on beside the usual ones. */
export function offered(on, used, center, radius) {
  const here = (key) => hasLayer(key, center, radius);
  const usual = USUAL.map((keys) => keys.find(here)).filter(Boolean);
  const others = [...used.filter((key) => OVERLAYS[key]), ...[...on].filter((key) => !QUIET.includes(key))].filter(here);
  return [...new Set([...usual, ...others])];
}
/** The list of those used, with one more. The oldest makes room. */
export const keepUsed = (used, key) => (USUAL.flat().includes(key) || used.includes(key) ? used : [...used, key].slice(-MOST_USED));

/** hooks: {layers, used, center, radius, metric, isBusy(key), hidden: how many can be shown again, toggle(key), hideAll(), drawn(any on, any hidden)} */
export function createSwitches(root, hooks) {
  let drawn = '';
  const button = (key, props) => el('button', { type: 'button', class: 'switch', 'data-layer': key, ...props });
  return function update() {
    const keys = offered(hooks.layers(), hooks.used(), hooks.center(), hooks.radius());
    if (keys.join() !== drawn) {
      drawn = keys.join();
      const [left, focused] = [root.scrollLeft, root.contains(document.activeElement) && document.activeElement.dataset.layer];
      root.replaceChildren(...keys.map((key) => button(key, { onclick: () => hooks.toggle(key) })), button('all', { class: 'switch all', onclick: () => hooks.hideAll() }));
      root.scrollLeft = left;
      if (focused) root.querySelector(`[data-layer="${focused}"]`)?.focus({ preventScroll: true });
    }
    hooks.drawn(hooks.layers().size > 0, hooks.hidden());
    for (const one of root.children) {
      const key = one.dataset.layer;
      if (key === 'all') {
        one.textContent = hooks.layers().size ? 'Hide all' : 'Show again';
        one.hidden = !hooks.layers().size && !hooks.hidden();
      } else {
        const on = hooks.layers().has(key);
        // Outside Finland the worldwide ones stand in for the Finnish ones, under the same name.
        const plain = { grid: 'Temperature', rainWorld: 'Rain' }[key];
        one.textContent = plain && !keys.includes(key === 'grid' ? 'stations' : 'radar') ? plain : shortName(key, hooks.metric());
        one.setAttribute('aria-pressed', String(on));
        one.classList.toggle('busy', on && hooks.isBusy(key));
      }
    }
  };
}
