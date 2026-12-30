// What somebody calls by its name: "Yliopiston apteekki", "Prisma Linnanmaa", "Raatin stadion". Everything with a name in
// OpenStreetMap counts, not only the kinds this page knows. One small question once the typing stops.
import { readFacts } from './facts.js';
import { findThings } from './find.js';
import { normalizeServices } from './services.js';
import { askMap, kindOf } from './sources.js';
import { boxAround, distance, safeUrl, validPoint } from './util.js';

/** How far around the centre, in metres. */
export const NAMED_WITHIN = 30000;
const MOST = 5;
const ROWS = 40;
const SHORTEST = 4; // letters: fewer fit half the town
const NAMES = ['name', 'name:en', 'name:fi', 'alt_name', 'brand'];
const WHERE = ['addr:street', 'addr:city']; // "Hesburger Kirkkokatu": more words, but no name on their own
const TYPES = { N: 'node', W: 'way', R: 'relation' };
/** The tags that tell what something is, the telling ones first. */
const SORTS = ['shop', 'amenity', 'tourism', 'leisure', 'office', 'craft', 'historic', 'healthcare', 'railway', 'aeroway', 'highway', 'public_transport', 'natural', 'man_made', 'place', 'landuse', 'building'];

/** The words to look for, or null when it is too short or no name. */
export function nameWords(query) {
  const words = String(query).replace(/[^\p{L}\p{N}\s'’&.-]/gu, ' ').split(/\s+/).filter(Boolean);
  return words.length <= 6 && words.join('').length >= SHORTEST && /\p{L}{3}/u.test(query) ? words : null;
}

export function namesSql(center, words, radius = NAMED_WITHIN) {
  const { west, south, east, north } = boxAround(center, radius);
  const all = (keys) => `concat_ws(' ', ${keys.map((key) => `tags->>'${key}'`).join(', ')})`;
  const like = (keys, some = words) => some.map((word) => `${all(keys)} ILIKE '%${word.replaceAll("'", "''")}%'`);
  return `SELECT type, id, tags, round(ST_X(spot)::numeric, 6) AS lon, round(ST_Y(spot)::numeric, 6) AS lat FROM (
    SELECT osm_type AS type, osm_id AS id, tags, ST_PointOnSurface(geom) AS spot FROM postpass_pointpolygon
    WHERE geom && ST_MakeEnvelope(${west},${south},${east},${north},4326) AND tags->>'name' IS NOT NULL
      AND ${like([...NAMES, ...WHERE]).join(' AND ')} AND (${like(NAMES, words.filter((word) => /\p{L}{2}/u.test(word))).join(' OR ')}) LIMIT 2000) AS found
    ORDER BY spot <-> ST_SetSRID(ST_MakePoint(${center.lon},${center.lat}),4326) LIMIT ${ROWS}`;
}

/** Rows -> places like those of services.js, also of kinds that have no list of their own. */
export function normalizeNamed(rows, query, center) {
  const known = new Map(normalizeServices(rows).map((place) => [place.id, place]));
  const places = rows.flatMap((row) => {
    const { tags = {} } = row;
    const [lat, lon] = [Number(row.lat), Number(row.lon)];
    const osm = `${TYPES[row.type] || row.type}/${row.id}`;
    if (!validPoint(lat, lon) || !tags.name) return [];
    const sort = SORTS.find((key) => tags[key] && tags[key] !== 'no');
    const kind = tags.public_transport === 'platform' && tags.bus === 'yes' ? 'bus stop' : sort ? kindOf(sort, tags[sort], tags[sort]) : 'place';
    const place = known.get(`service/${osm}`) || {
      id: `named/${osm}`, lat, lon, category: '', kind: kind.replace(/^./, (c) => c.toUpperCase()), name: String(tags['name:en'] || tags.name).slice(0, 120), hours: String(tags.opening_hours || '').slice(0, 120),
      website: safeUrl(tags.website || tags['contact:website']), url: `https://www.openstreetmap.org/${osm}`, ...readFacts(tags, ''),
    };
    return [{ ...place, distance: distance(center, place), words: [...NAMES, ...WHERE].map((key) => tags[key]).filter(Boolean).join(' ') }];
  });
  // Both sides of a bus stop, and a shop drawn as a point and as a building, are one answer.
  const plainly = ({ name }) => name.replace(/ [A-Z]$/, '');
  const near = (one, other) => plainly(one) === plainly(other) && one.kind === other.kind && distance(one, other) < 250;
  const found = findThings(query, places, ROWS);
  return found.filter((one, i) => !found.slice(0, i).some((other) => near(one, other))).slice(0, MOST);
}

/** The things with that name around the centre, the best first. */
export async function fetchNamed(query, center, signal = AbortSignal.timeout(12000)) {
  const words = nameWords(query);
  return words ? normalizeNamed(await askMap(namesSql(center, words), signal), query, center) : [];
}
