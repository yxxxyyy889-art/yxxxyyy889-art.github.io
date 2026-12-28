// One function per outside source: fetch, then normalise to plain objects with lat/lon.
// The normalise* functions are pure and covered by the tests.
import { PLACE_CATEGORIES } from './config.js';
import { fetchJson, safeUrl, validPoint } from './util.js';

const ROAD = 'https://tie.digitraffic.fi/api';
const roadJson = (path, options) => fetchJson(ROAD + path, { ...options, headers: { 'Digitraffic-User': 'area-research-map' } });

const text = (value) => (value == null ? '' : String(value));
/** "vt1_Espoo_Nupuri" -> "vt1 Espoo Nupuri" */
const roadName = (value) => text(value).replaceAll('_', ' ');

function pointOf(feature) {
  const [lon, lat] = feature?.geometry?.type === 'Point' ? feature.geometry.coordinates : [];
  return validPoint(lat, lon) ? { lat, lon } : null;
}

// --- Road cameras -----------------------------------------------------------------------------

export function normalizeCameras(data) {
  return data.features.flatMap((feature) => {
    const point = pointOf(feature);
    const p = feature.properties;
    const presets = (p.presets || []).filter((preset) => preset.inCollection !== false).map((preset) => text(preset.id));
    if (!point || !presets.length || (p.collectionStatus && p.collectionStatus !== 'GATHERING')) return [];
    return [{ ...point, id: text(p.id ?? feature.id), name: roadName(p.name), presets }];
  });
}

export const fetchCameras = async () => normalizeCameras(await roadJson('/weathercam/v1/stations'));
export const cameraImage = (presetId, thumbnail) => `https://weathercam.digitraffic.fi/${encodeURIComponent(presetId)}.jpg${thumbnail ? '?thumbnail=true' : ''}`;

/** Names of the camera's views, by preset id. */
export async function fetchCameraViews(stationId, signal) {
  const data = await roadJson(`/weathercam/v1/stations/${encodeURIComponent(stationId)}`, { signal });
  return Object.fromEntries((data.properties?.presets || []).map((p) => [p.id, text(p.presentationName)]));
}

/** Last 24 h of images by preset id, oldest first: [{time, url}]. */
export async function fetchCameraHistory(stationId, signal) {
  const data = await roadJson(`/weathercam/v1/stations/${encodeURIComponent(stationId)}/history`, { signal });
  return Object.fromEntries((data.presets || []).map((preset) => [
    preset.id,
    (preset.history || [])
      .map((h) => ({ time: h.lastModified, url: safeUrl(h.imageUrl) }))
      .filter((h) => h.url)
      .sort((a, b) => new Date(a.time) - new Date(b.time)),
  ]));
}

// --- Road weather stations --------------------------------------------------------------------

const SENSORS = { ILMA: 'air', TIE_1: 'road', KESKITUULI: 'wind', MAKSIMITUULI: 'gust', ILMAN_KOSTEUS: 'humidity' };
const STALE_MS = 2 * 3600 * 1000;

export function normalizeStations(list, data, now = Date.now()) {
  const readings = new Map(data.stations.map((station) => {
    const values = {};
    for (const sensor of station.sensorValues || []) {
      const key = SENSORS[sensor.name];
      // Broken sensors keep reporting their last value for months, so old readings are dropped.
      if (!key || !Number.isFinite(sensor.value) || !(now - new Date(sensor.measuredTime) < STALE_MS)) continue;
      values[key] = sensor.value;
      if (!values.time || sensor.measuredTime > values.time) values.time = sensor.measuredTime;
    }
    return [String(station.id), values];
  }));
  return list.features.flatMap((feature) => {
    const point = pointOf(feature);
    const id = String(feature.properties.id ?? feature.id);
    const values = readings.get(id);
    return point && values?.time ? [{ ...point, id, name: roadName(feature.properties.name), ...values }] : [];
  });
}

let stationList;
export async function fetchStations() {
  stationList ??= roadJson('/weather/v1/stations').catch((error) => {
    stationList = undefined;
    throw error;
  });
  const [list, data] = await Promise.all([stationList, roadJson('/weather/v1/stations/data')]);
  return normalizeStations(list, data);
}

// --- Traffic notices --------------------------------------------------------------------------

/** First coordinate of any GeoJSON geometry. */
function firstPosition(coordinates) {
  while (Array.isArray(coordinates?.[0])) coordinates = coordinates[0];
  return coordinates || [];
}

export function normalizeTraffic(data) {
  return data.features.flatMap((feature) => {
    const [lon, lat] = firstPosition(feature.geometry?.coordinates);
    const notice = feature.properties?.announcements?.[0];
    if (!validPoint(lat, lon) || !notice) return [];
    return [{
      lat, lon,
      id: text(feature.properties.situationId),
      type: feature.properties.situationType === 'ROAD_WORK' ? 'Road work' : 'Traffic notice',
      title: text(notice.title),
      where: text(notice.location?.description),
      start: notice.timeAndDuration?.startTime,
      end: notice.timeAndDuration?.endTime,
    }];
  });
}

export const fetchTraffic = async () => normalizeTraffic(await roadJson(
  '/traffic-message/v1/messages?inactiveHours=0&includeAreaGeometry=false&situationType=TRAFFIC_ANNOUNCEMENT&situationType=ROAD_WORK',
));

// --- Forecast ---------------------------------------------------------------------------------

const HOURLY = {
  temp: 'temperature_2m', rain: 'precipitation', rainChance: 'precipitation_probability', wind: 'wind_speed_10m',
  gust: 'wind_gusts_10m', wind120: 'wind_speed_120m', cloud: 'cloud_cover', visibility: 'visibility', isDay: 'is_day',
};
const METEO = 'https://api.open-meteo.com/v1/forecast';

export function normalizeForecast(data, hours = 24) {
  // Times are local to the place and have no offset, so they are compared as text.
  const from = `${data.current.time.slice(0, 13)}:00`;
  const all = data.hourly.time.map((time, i) => ({
    time, ...Object.fromEntries(Object.entries(HOURLY).map(([key, name]) => [key, data.hourly[name]?.[i] ?? null])),
  }));
  return {
    now: {
      temp: data.current.temperature_2m, feels: data.current.apparent_temperature, wind: data.current.wind_speed_10m,
      windFrom: data.current.wind_direction_10m, rain: data.current.precipitation,
    },
    hours: all.filter((hour) => hour.time >= from).slice(0, hours),
    sunrise: data.daily?.sunrise?.[0] ?? null,
    sunset: data.daily?.sunset?.[0] ?? null,
    timezone: text(data.timezone),
    elevation: data.elevation,
  };
}

export async function fetchForecast({ lat, lon }, signal) {
  const query = new URLSearchParams({
    latitude: lat.toFixed(4), longitude: lon.toFixed(4), timezone: 'auto', forecast_days: 3, wind_speed_unit: 'ms',
    current: 'temperature_2m,apparent_temperature,wind_speed_10m,wind_direction_10m,precipitation',
    hourly: Object.values(HOURLY).join(','), daily: 'sunrise,sunset',
  });
  return normalizeForecast(await fetchJson(`${METEO}?${query}`, { signal }));
}

/** Current temperature at several points at once. */
export async function fetchTemperatures(points, signal) {
  const query = new URLSearchParams({
    latitude: points.map((p) => p.lat).join(','), longitude: points.map((p) => p.lon).join(','), current: 'temperature_2m',
  });
  const data = [await fetchJson(`${METEO}?${query}`, { signal })].flat();
  return points.map((point, i) => ({ ...point, temp: data[i]?.current?.temperature_2m }));
}

// --- OpenStreetMap places and airfields ---------------------------------------------------------

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const PLACE_CAP = 800;
const PARKING_CAP = 200;
/** Airfields matter for drones well outside a small area. */
export const AIRFIELD_RADIUS = 15000;

const selector = (tags) => Object.entries(tags).map(([k, v]) => `["${k}"="${v}"]`).join('');
const isAirfield = (tags) => ['aerodrome', 'heliport', 'helipad'].includes(tags.aeroway);
const matches = (tags, wanted) => Object.entries(wanted).every(([k, v]) => tags[k] === v);

export function placesQuery({ lat, lon }, radius) {
  const around = (r) => `(around:${Math.round(r)},${lat.toFixed(5)},${lon.toFixed(5)})`;
  const { parking, ...others } = PLACE_CATEGORIES;
  const lines = Object.values(others).flatMap((c) => c.match).map((tags) => `nwr${selector(tags)}${around(radius)};`);
  return `[out:json][timeout:25];
nwr["aeroway"~"^(aerodrome|heliport|helipad)$"]${around(Math.max(radius, AIRFIELD_RADIUS))};out center 200;
(${lines.join('\n')});out center ${PLACE_CAP};
nwr${selector(parking.match[0])}["access"!~"^(private|no|customers|permit)$"]${around(radius)};out center ${PARKING_CAP};`;
}

export function normalizePlaces(data) {
  // Overpass reports its own timeouts inside a successful answer.
  if (data.remark && /error|timed out/i.test(data.remark)) throw new Error('the place search ran out of time, try a smaller radius');
  const places = [];
  const airfields = [];
  const seen = new Set();
  for (const item of data.elements) {
    const tags = item.tags || {};
    const lat = item.lat ?? item.center?.lat;
    const lon = item.lon ?? item.center?.lon;
    const id = `${item.type}/${item.id}`;
    if (!validPoint(lat, lon) || seen.has(id)) continue;
    seen.add(id);
    const base = { lat, lon, id, name: text(tags['name:en'] || tags.name), url: `https://www.openstreetmap.org/${id}` };
    if (isAirfield(tags)) {
      airfields.push({ ...base, code: text(tags.icao), kind: tags.aeroway === 'aerodrome' ? 'Airfield' : 'Helipad' });
      continue;
    }
    const category = Object.keys(PLACE_CATEGORIES).find((key) => PLACE_CATEGORIES[key].match.some((wanted) => matches(tags, wanted)));
    if (category) places.push({ ...base, category, hours: text(tags.opening_hours), website: safeUrl(tags.website) });
  }
  const parking = places.filter((p) => p.category === 'parking').length;
  return { places, airfields, truncated: places.length - parking >= PLACE_CAP || parking >= PARKING_CAP };
}

export async function fetchPlaces(center, radius, signal) {
  const body = new URLSearchParams({ data: placesQuery(center, radius) });
  let lastError;
  for (const url of OVERPASS) {
    try {
      return normalizePlaces(await fetchJson(url, { method: 'POST', body, signal, timeout: 40000 }));
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

// --- OpenAerialMap: openly licensed drone and other aerial imagery --------------------------------

/** Reads the saved catalogue; see tools/update-imagery.mjs for why it is saved. */
export function normalizeImagery(data) {
  const images = data.results.flatMap((item) => {
    if (!['Polygon', 'MultiPolygon'].includes(item.geojson?.type)) return [];
    const tiles = text(item.properties?.tms).replace(/^http:/, 'https:');
    return [{
      id: text(item._id), title: text(item.title) || 'Untitled',
      outline: { type: item.geojson.type, coordinates: item.geojson.coordinates },
      drone: item.platform === 'uav', platform: text(item.platform), provider: text(item.provider),
      date: text(item.acquisition_end).slice(0, 10), gsd: item.gsd,
      tiles: safeUrl(tiles) && ['{z}', '{x}', '{y}'].every((part) => tiles.includes(part)) ? tiles : null,
    }];
  });
  return { updated: data.updated, images: images.sort((a, b) => b.drone - a.drone || b.date.localeCompare(a.date)) };
}

export const fetchImagery = async () => normalizeImagery(await fetchJson(new URL('../data/imagery.json', import.meta.url).href));

// --- Place search -----------------------------------------------------------------------------

export async function searchPlace(query) {
  const params = new URLSearchParams({ format: 'jsonv2', limit: 5, q: query });
  const results = await fetchJson(`https://nominatim.openstreetmap.org/search?${params}`);
  return results.map((r) => ({ lat: Number(r.lat), lon: Number(r.lon), name: text(r.display_name) }));
}
