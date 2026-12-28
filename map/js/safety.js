// What helps when something goes wrong, and what might: rescue and health points, lightning, radiation, earthquakes.
import { savedPlaces } from './packs.js';
import { FMI_WFS, PRIVATE_COFFEE, askMap, parseCoverage, readStations } from './sources.js';
import { boxAround, distance, fetchJson, fetchText, inFinland, safeUrl, store, validPoint } from './util.js';

const text = (value) => (value == null ? '' : String(value));

/** A place belongs to the first kind that matches its OpenStreetMap tags. */
export const RESCUE_KINDS = {
  aed: { label: 'Defibrillators', one: 'Defibrillator', badge: 'AE', is: (t) => t.emergency === 'defibrillator' },
  urgent: { label: 'Emergency departments', one: 'Emergency department', badge: 'ED', is: (t) => t.emergency === 'emergency_ward_entrance' || (t.amenity === 'hospital' && t.emergency === 'yes') },
  health: { label: 'Hospitals and health stations', one: 'Hospital or health station', badge: 'H', is: (t) => ['hospital', 'clinic'].includes(t.amenity) },
  pharmacy: { label: 'Pharmacies', one: 'Pharmacy', badge: 'Rx', is: (t) => t.amenity === 'pharmacy' },
  gear: { label: 'Life rings, ladders and first aid kits', one: 'Rescue equipment', badge: 'LR', is: (t) => ['life_ring', 'rescue_ladder', 'first_aid_kit'].includes(t.emergency) },
  station: { label: 'Police, fire and rescue stations', one: 'Station', badge: 'PF', is: (t) => ['police', 'fire_station'].includes(t.amenity) || ['water_rescue', 'mountain_rescue', 'lifeguard'].includes(t.emergency) },
  point: { label: 'Emergency phones and meeting points', one: 'Emergency point', badge: 'EP', is: (t) => ['phone', 'assembly_point', 'access_point'].includes(t.emergency) || t.highway === 'emergency_access_point' },
};
const EMERGENCY = ['defibrillator', 'emergency_ward_entrance', 'life_ring', 'rescue_ladder', 'first_aid_kit', 'water_rescue', 'mountain_rescue', 'lifeguard', 'phone', 'assembly_point', 'access_point'];
const AMENITY = ['hospital', 'clinic', 'pharmacy', 'police', 'fire_station'];
const KEYS = ['emergency', 'amenity', 'highway', 'name', 'name:fi', 'name:en', 'ref', 'opening_hours', 'phone', 'contact:phone', 'website', 'description', 'access', 'indoor', 'defibrillator:location', 'operator'];
const CAP = 3000;
const REUSE_MS = 12 * 3600000;
const TYPES = { N: 'node', W: 'way', R: 'relation' };

const quoted = (list) => list.map((word) => `'${word}'`).join(',');
export function rescueSql(center, radius) {
  const { west, south, east, north } = boxAround(center, radius);
  return `SELECT osm_type AS type, osm_id AS id, jsonb_strip_nulls(jsonb_build_object(${KEYS.map((key) => `'${key}', tags->>'${key}'`).join(', ')})) AS tags,
    round(ST_X(ST_PointOnSurface(geom))::numeric, 6) AS lon, round(ST_Y(ST_PointOnSurface(geom))::numeric, 6) AS lat FROM postpass_pointpolygon
    WHERE (tags->>'emergency' IN (${quoted(EMERGENCY)}) OR tags->>'amenity' IN (${quoted(AMENITY)}) OR tags->>'highway' = 'emergency_access_point')
    AND geom && ST_MakeEnvelope(${west},${south},${east},${north},4326) LIMIT ${CAP}`;
}
export function rescueQuery({ lat, lon }, radius) {
  const around = `(around:${radius},${lat.toFixed(5)},${lon.toFixed(5)})`;
  return `[out:json][timeout:30];(nwr["emergency"~"^(${EMERGENCY.join('|')})$"]${around};nwr["amenity"~"^(${AMENITY.join('|')})$"]${around};nwr["highway"="emergency_access_point"]${around};);out center tags ${CAP};`;
}

const sentence = (word) => text(word).replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
/** Rows of either server -> [{id, lat, lon, kind, name, about, hours, phone, website, url}], nearest kind first. */
export function normalizeRescue(rows) {
  const seen = new Set();
  return rows.flatMap((row) => {
    const tags = row.tags || {};
    const lat = Number(row.lat ?? row.center?.lat);
    const lon = Number(row.lon ?? row.center?.lon);
    const id = `${TYPES[row.type] || row.type}/${row.id}`;
    const kind = Object.keys(RESCUE_KINDS).find((key) => RESCUE_KINDS[key].is(tags));
    if (!kind || !validPoint(lat, lon) || seen.has(id)) return [];
    seen.add(id);
    const what = kind === 'aed' ? 'Defibrillator' : sentence(tags.emergency === 'yes' || tags.emergency === 'no' || !tags.emergency ? tags.amenity || RESCUE_KINDS[kind].one : tags.emergency);
    const about = [
      tags['defibrillator:location'] || tags.description, tags.ref && kind === 'point' && `number ${tags.ref}`,
      tags.indoor === 'yes' && 'indoors', ['private', 'no', 'customers'].includes(tags.access) && 'not open to everybody',
    ].filter(Boolean).map(text).join(', ');
    return [{ id, lat, lon, kind, what, name: text(tags['name:en'] || tags['name:fi'] || tags.name), about, hours: text(tags.opening_hours), phone: text(tags.phone || tags['contact:phone']), website: safeUrl(tags.website), url: `https://www.openstreetmap.org/${id}` }];
  });
}

/** {points, saved?: ms} From two servers in turn, then from what this browser has kept. */
export async function fetchRescue(center, radius, signal) {
  const kept = store.get('rescue', []);
  const earlier = kept.find((one) => one.radius === radius && distance(one.center, center) < 1);
  if (Date.now() - earlier?.time < REUSE_MS) return { points: earlier.points };
  let problem;
  for (const ask of [
    () => askMap(rescueSql(center, radius), signal),
    async () => (await fetchJson(PRIVATE_COFFEE, { method: 'POST', body: new URLSearchParams({ data: rescueQuery(center, radius) }), signal, timeout: 40000 })).elements,
  ]) {
    try {
      const points = normalizeRescue(await ask()).filter((point) => distance(point, center) <= radius);
      store.set('rescue', [{ center, radius, points, time: Date.now() }, ...kept.filter((one) => one !== earlier)].slice(0, 3));
      return { points };
    } catch (error) {
      if (signal?.aborted) throw error;
      problem = error;
    }
  }
  if (earlier) return { points: earlier.points, saved: earlier.time };
  const pack = await savedPlaces(center, radius);
  if (pack?.rescue) return { points: pack.rescue.points, saved: pack.time };
  throw problem;
}

// --- Lightning, from the Finnish Meteorological Institute --------------------------------------------

export const LIGHTNING = { reach: 100000, hours: 6 };
/** The detectors cover northern Europe. */
export const seesLightning = ({ lat, lon }) => lat > 54 && lat < 72 && lon > 3 && lon < 36;
/** [{lat, lon, time, cloud}], newest first. `cloud`: it did not reach the ground. */
export const normalizeLightning = (xml) => parseCoverage(xml, { cloud_indicator: 'cloud' })
  .filter((stroke) => validPoint(stroke.lat, stroke.lon) && stroke.time)
  .map(({ lat, lon, time, cloud }) => ({ lat, lon, time, cloud: cloud === 1 })).sort((a, b) => b.time - a.time);

export async function fetchLightning(center, signal) {
  if (!seesLightning(center)) return [];
  const { west, south, east, north } = boxAround(center, LIGHTNING.reach);
  const start = `${new Date(Date.now() - LIGHTNING.hours * 3600000).toISOString().slice(0, 19)}Z`;
  return normalizeLightning(await fetchText(`${FMI_WFS}fmi::observations::lightning::multipointcoverage&starttime=${start}&bbox=${[west, south, east, north].map((v) => v.toFixed(3))}`, { signal }));
}

// --- Radiation, from the Radiation and Nuclear Safety Authority (STUK) --------------------------------

/** Microsieverts an hour: what is usual in Finland, and when STUK's network raises an alarm by itself. */
export const DOSE = { usual: [0.05, 0.3], alarm: 0.4 };
export const normalizeRadiation = (xml) => readStations(xml, { DR_PT10M_avg: 'dose' }, 'Radiation station').filter((s) => Number.isFinite(s.dose));
export const fetchRadiation = async (signal) => normalizeRadiation(await fetchText(`${FMI_WFS}stuk::observations::external-radiation::latest::multipointcoverage`, { signal }));

// --- Earthquakes, from the U.S. Geological Survey, which covers the world ------------------------------

export const QUAKES = { km: 500, days: 365, most: 200 };
export const normalizeQuakes = (data, center) => data.features.flatMap(({ id, geometry, properties: p }) => {
  const [lon, lat, depth] = geometry?.coordinates || [];
  if (!validPoint(lat, lon) || !Number.isFinite(p.mag)) return [];
  return [{ id: text(id), lat, lon, depth, magnitude: p.mag, place: text(p.place), time: p.time, url: safeUrl(p.url), distance: distance(center, { lat, lon }) }];
}).sort((a, b) => b.time - a.time);
export async function fetchQuakes(center, signal) {
  const query = new URLSearchParams({ format: 'geojson', latitude: center.lat.toFixed(2), longitude: center.lon.toFixed(2), maxradiuskm: QUAKES.km, starttime: new Date(Date.now() - QUAKES.days * 86400000).toISOString().slice(0, 10), orderby: 'time', limit: QUAKES.most });
  return normalizeQuakes(await fetchJson(`https://earthquake.usgs.gov/fdsnws/event/1/query?${query}`, { signal }), center);
}

// --- What stands out right now ------------------------------------------------------------------------

/** Rules of thumb, for the next 24 hours. Edit freely. */
const LIMITS = { gust: 20, cold: -20, hot: 27, rain: 7, visibility: 500 };
const NEAR_STROKES = 50000;
/** [{id, kind, level, text}] from whatever has loaded. The levels are those of alerts.js. */
export function findHazards({ hours = [], strokes = [], radiation = [], quakes = [], center }, now = Date.now()) {
  const found = [];
  const coming = hours.filter((h) => h.t >= now - 3600000 && h.t < now + 86400000);
  const values = (key) => coming.map((h) => h[key]).filter(Number.isFinite);
  const most = (key) => Math.max(...values(key));
  const least = (key) => Math.min(...values(key));
  const add = (id, kind, level, text, first) => found.push({ id, kind, level, text, from: first && coming.find(first)?.t });
  if (most('gust') >= LIMITS.gust) add('gust', 'wind', 1, `Gusts up to ${Math.round(most('gust'))} m/s in the next 24 hours`, (h) => h.gust >= LIMITS.gust);
  if (least('temp') <= LIMITS.cold) add('cold', 'cold', 0, `Down to ${Math.round(least('temp'))} °C in the next 24 hours`, (h) => h.temp <= LIMITS.cold);
  if (most('temp') >= LIMITS.hot) add('hot', 'heat', 0, `Up to ${Math.round(most('temp'))} °C in the next 24 hours`, (h) => h.temp >= LIMITS.hot);
  if (most('rain') >= LIMITS.rain) add('rain', 'rain', 1, `Heavy rain, up to ${Math.round(most('rain'))} mm in an hour`, (h) => h.rain >= LIMITS.rain);
  if (least('visibility') <= LIMITS.visibility) add('fog', 'weather', 0, `Fog, visibility down to ${Math.round(least('visibility') / 50) * 50} m`, (h) => h.visibility != null && h.visibility <= LIMITS.visibility);
  const close = strokes.filter((s) => distance(center, s) <= NEAR_STROKES);
  if (close.length) add('lightning', 'lightning', close.some((s) => now - s.time < 3600000) ? 2 : 0, `${close.length} lightning ${close.length === 1 ? 'stroke' : 'strokes'} within ${NEAR_STROKES / 1000} km in the last ${LIGHTNING.hours} hours`);
  const high = radiation.filter((s) => s.dose >= DOSE.alarm && distance(center, s) <= 100000);
  if (high.length) add('radiation', 'radiation', 3, `Radiation above the alarm level at ${high[0].name}`);
  const shaken = quakes.find((q) => now - q.time < 7 * 86400000 && (q.distance < 100000 || q.magnitude >= 5.5));
  if (shaken) add(`quake-${shaken.id}`, 'quake', shaken.magnitude >= 5.5 && now - shaken.time < 86400000 ? 2 : 0, `Magnitude ${shaken.magnitude.toFixed(1)} earthquake, ${shaken.place}`);
  return found;
}

// --- Saying where you are -------------------------------------------------------------------------------

/** Degrees and minutes, the way the 112 Suomi app shows them: N 60° 17.65′, E 24° 33.40′ */
export function degreesMinutes({ lat, lon }) {
  const part = (value, letters) => {
    const hundredths = Math.round(Math.abs(value) * 6000);
    return `${letters[value < 0 ? 1 : 0]} ${Math.floor(hundredths / 6000)}° ${((hundredths % 6000) / 100).toFixed(2).padStart(5, '0')}′`;
  };
  return `${part(lat, 'NS')}, ${part(lon, 'EW')}`;
}
export function helpMessage({ lat, lon, accuracy, time }, clock) {
  const at = `${lat.toFixed(5)},${lon.toFixed(5)}`;
  return `I need help. I am at ${at.replace(',', ', ')}${accuracy ? ` (within ${accuracy} m)` : ''}, ${clock(time)}. Map: https://www.openstreetmap.org/?mlat=${lat.toFixed(5)}&mlon=${lon.toFixed(5)}#map=16/${at.replace(',', '/')}`;
}
/** The nearest street address or name, or an empty text. */
export async function addressAt({ lat, lon }, signal) {
  const { address: a = {} } = await fetchJson(`https://nominatim.openstreetmap.org/reverse?${new URLSearchParams({ format: 'jsonv2', zoom: 18, lat: lat.toFixed(5), lon: lon.toFixed(5) })}`, { signal, timeout: 12000 });
  return [[a.road, a.house_number].filter(Boolean).join(' '), a.city || a.town || a.municipality || a.village].filter(Boolean).map(text).join(', ');
}
