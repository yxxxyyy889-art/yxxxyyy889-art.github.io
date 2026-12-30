// The names of places that the search box knows by itself: towns and villages of Finland, and larger cities elsewhere.
// Read from data/towns.json when somebody starts to type, so that a name needs no question to a server and works without a connection.
import { distance, fetchJson } from './util.js';

const plain = (text) => String(text).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ø/g, 'o').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const KINDS = { c: 'City', t: 'Town', v: 'Village', s: 'District', m: 'Municipality' };
const WEIGHT = { c: 4, m: 3, t: 3, v: 1, s: 0 };

/** The file -> [{name, names (to compare with), about, lat, lon, weight, foreign}] */
export function readTowns({ finland, abroad }) {
  const names = (name, more) => [name, ...more.split('|')].filter(Boolean).map(plain);
  return [
    ...Object.entries(finland).flatMap(([where, places]) => places.map(([name, more, lat, lon, kind]) => ({
      name, names: names(name, more), about: name === where ? KINDS[kind] : `${KINDS[kind]}, ${where}`, lat, lon, weight: WEIGHT[kind] + (name === where ? 1 : 0), foreign: false,
    }))),
    ...abroad.map(([name, more, lat, lon, thousands]) => ({ name, names: names(name, more), about: thousands >= 100 ? 'City' : 'Town', lat, lon, weight: thousands >= 1000 ? 4 : thousands >= 100 ? 2 : 0, foreign: true })),
  ];
}

/** Those whose name starts with the text, the most likely first. `exact`: the whole name was typed. */
export function findTowns(towns, query, limit = 3) {
  const text = plain(query);
  if (text.length < 2) return [];
  return towns.map((town) => {
    const exact = town.names.includes(text);
    const starts = exact || town.names.some((name) => name.startsWith(text));
    return starts && { ...town, exact, rank: town.weight + (exact ? 10 : 0) - (town.foreign ? 1.5 : 0) };
  }).filter(Boolean).sort((a, b) => b.rank - a.rank || a.name.length - b.name.length).slice(0, limit);
}

// "rovaniemellä", "helsingissä", "lappeenrannassa", "kempeleen": what the end of a name becomes without the ending for where or whose.
const BARE = [[/^/, ''], [/ee$/, 'e'], [/ng(\p{L})$/u, 'nk$1'], [/nna$/, 'nta'], [/joe$/, 'joki'], [/hde$/, 'hti'], [/turu$/, 'turku'], [/e$/, 'i']];
/** The town that is meant when somebody asks about something in it, or null. Only by its whole name. */
export function townNamed(towns, text) {
  const said = plain(text);
  const stem = said.replace(/[ls]{2}a$|(?<=\p{L}{2})n$/u, '');
  const names = [said, ...(stem === said ? [] : BARE.map(([end, bare]) => stem.replace(end, bare)))];
  for (const name of names) {
    const [town] = findTowns(towns, name, 1);
    if (town?.exact) return town;
  }
  return null;
}

/** What people would call this spot: the largest town or village within 3 km, or "Near" the closest within 25 km. */
export function townAt(towns, point) {
  // Cheap first: a degree of latitude is 111 km.
  const near = towns.filter(({ lat, lon }) => Math.abs(lat - point.lat) < 0.23 && Math.abs(lon - point.lon) * Math.cos(point.lat * Math.PI / 180) < 0.23)
    .map((town) => ({ town, away: distance(point, town) })).sort((a, b) => a.away - b.away);
  const [here] = near.filter(({ away }) => away <= 3000).sort((a, b) => b.town.weight - a.town.weight || a.away - b.away);
  if (here) return here.town.name;
  return near[0]?.away <= 25000 ? `Near ${near[0].town.name}` : null;
}

let reading = null;
export function loadTowns() {
  reading ??= fetchJson(new URL('../data/towns.json', import.meta.url).href).then(readTowns).catch((error) => { reading = null; throw error; });
  return reading;
}
