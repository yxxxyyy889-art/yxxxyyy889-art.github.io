// Road accidents with injuries that the police know of, from Statistics Finland, and the places where they repeat.
import { boxAround, STATISTICS } from './people.js';
import { distance, fetchJson, validPoint } from './util.js';

/** The newest year with final figures; a new one comes every year, see README.md. */
export const LAST_YEAR = 2024;
export const YEARS = [4, 3, 2, 1, 0].map((n) => LAST_YEAR - n);
/** Cities have thousands, so a wide area is only asked about this far out. */
export const ACCIDENT_REACH = 15000;
const SAME_PLACE = 60; // metres, about the size of a junction

const HARM = { 1: 'death', 3: 'serious', 2: 'injury' };
export const HARM_TEXT = { death: 'Somebody died', serious: 'Somebody was seriously injured', injury: 'Somebody was injured' };
const PARTIES = { lkmjk: ['pedestrian', 'pedestrians'], lkmpp: ['bicycle', 'bicycles'], lkmmo: ['moped', 'mopeds'], lkmmp: ['motorcycle', 'motorcycles'], lkmhapa: ['car or van', 'cars or vans'], lkmlaka: ['bus or lorry', 'buses or lorries'], lkmmuukulk: ['other vehicle', 'other vehicles'] };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** What can be picked from the list: whom it happened to, or how badly it ended. */
export const ACCIDENT_KINDS = {
  walk: { label: 'With pedestrians', is: (a) => a.walk }, bike: { label: 'With cyclists', is: (a) => a.bike },
  moped: { label: 'With mopeds or motorcycles', is: (a) => a.moped }, bad: { label: 'With deaths or serious injuries', is: (a) => a.harm !== 'injury' },
};
export const ofAccidents = (all, kind) => (ACCIDENT_KINDS[kind] ? all.filter(ACCIDENT_KINDS[kind].is) : all);

/** years: [{features}], oldest first */
export function normalizeAccidents(years, center, reach) {
  return years.flatMap(({ features }, i) => {
    if (!Array.isArray(features)) throw new Error('the answer was not understood');
    return features.flatMap(({ id, geometry, properties: p }) => {
      const [lon, lat] = geometry?.coordinates || [];
      const away = validPoint(lat, lon) ? distance(center, { lat, lon }) : Infinity;
      if (away > reach || !HARM[p.vakav]) return [];
      const hour = /^(\d\d)\./.exec(p.kello || '');
      return [{
        id: `acc-${id || `${i}-${p.id}`}`, lat, lon, distance: away, harm: HARM[p.vakav], year: Number(p.vvonn), hour: hour ? Number(hour[1]) : null,
        when: [MONTHS[p.kkonn - 1], p.vvonn].filter(Boolean).join(' '), walk: p.lkmjk > 0, bike: p.lkmpp > 0, moped: p.lkmmo > 0 || p.lkmmp > 0,
        who: Object.entries(PARTIES).filter(([key]) => p[key] > 0).map(([key, [one, many]]) => (p[key] === 1 ? one : `${p[key]} ${many}`)).join(', '),
      }];
    });
  }).sort((a, b) => a.distance - b.distance);
}

/** Places where at least three happened, the worst first: {lat, lon, distance, count, bad, walk, bike} */
export function repeatedPlaces(accidents) {
  const cell = (n) => Math.floor(n / 0.0015);
  const squares = Map.groupBy(accidents, (a) => `${cell(a.lat)},${cell(a.lon / 2)}`);
  const near = (a) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => squares.get(`${cell(a.lat) + i},${cell(a.lon / 2) + j}`) || [])).filter((b) => distance(a, b) <= SAME_PLACE);
  const used = new Set();
  return accidents.map((a) => ({ a, all: near(a) })).filter(({ all }) => all.length > 2).sort((x, y) => y.all.length - x.all.length).flatMap(({ a, all }) => {
    const left = all.filter((b) => !used.has(b.id));
    if (left.length < 3) return [];
    left.forEach((b) => used.add(b.id));
    const count = (test) => left.filter(test).length;
    return [{ lat: a.lat, lon: a.lon, distance: a.distance, count: left.length, bad: count((b) => b.harm !== 'injury'), walk: count((b) => b.walk), bike: count((b) => b.bike) }];
  }).sort((x, y) => y.count + y.bad * 2 - x.count - x.bad * 2 || x.distance - y.distance);
}

/** {accidents, reach, missing: [years that did not load]} */
export async function fetchAccidents(center, radius, signal) {
  const reach = Math.min(radius, ACCIDENT_REACH);
  const missing = [];
  let problem;
  const years = await Promise.all(YEARS.map((year) => fetchJson(`${STATISTICS}tieliikenne:tieliikenne_${year}&bbox=${boxAround(center, reach)}`, { signal, timeout: 30000 }).catch((error) => {
    if (signal?.aborted) throw error;
    missing.push(year);
    problem = error;
    return { features: [] };
  })));
  if (missing.length === YEARS.length) throw problem;
  return { accidents: normalizeAccidents(years, center, reach), reach, missing: missing.sort() };
}
