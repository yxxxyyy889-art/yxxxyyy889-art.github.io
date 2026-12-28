// Public transport stops and departures from Transitous, which gathers the open timetables of the world.
// Its rules: open source, not commercial, contact details on the page, and a link to its sources.
import { boxAround, distance, fetchJson } from './util.js';

const API = 'https://api.transitous.org/api';
const ROWS = 10;
/** Tried in turn, in metres, until enough departures turn up: a city block, a walk, a ride. */
const REACHES = [250, 1000, 5000, 15000];
const ENOUGH = 3;
const STOPS_REACH = 10000;

const MODES = { BUS: ['Bus', 'B'], COACH: ['Coach', 'B'], TRAM: ['Tram', 'Tr'], SUBWAY: ['Metro', 'M'], FERRY: ['Ferry', 'F'], AIRPLANE: ['Flight', 'A'], FUNICULAR: ['Funicular', 'L'], AERIAL_LIFT: ['Cable car', 'L'] };
export const modeOf = (mode) => MODES[mode] || (/RAIL|SUBURBAN|DISTANCE/.test(mode) ? ['Train', 'R'] : ['Line', 'S']);

/** Leaves out trips that end here, and the second copy of a train that two timetables both know. */
export function normalizeDepartures(data, center) {
  const seen = new Set();
  return (data.stopTimes || []).flatMap((trip) => {
    const { place } = trip;
    const planned = Date.parse(place.scheduledDeparture);
    const time = Date.parse(place.departure || place.scheduledDeparture);
    if (!Number.isFinite(time) || place.pickupType === 'NOT_ALLOWED') return [];
    const track = place.track || place.scheduledTrack || '';
    const copy = [trip.routeShortName, planned, modeOf(trip.mode)[0], track || place.stopId].join('|');
    if (seen.has(copy)) return [];
    seen.add(copy);
    return [{
      line: trip.routeShortName || trip.displayName || '', mode: modeOf(trip.mode)[0], to: trip.headsign || trip.tripTo?.name || '', time, zone: place.tz,
      late: trip.realTime ? Math.round((time - planned) / 60000) : null, cancelled: Boolean(trip.cancelled || place.cancelled || trip.tripCancelled),
      stop: place.name, stopId: place.stopId, track, lat: place.lat, lon: place.lon, distance: center ? distance(center, place) : null,
    }];
  });
}

export const askTransit = (path, query, signal) => fetchJson(`${API}/${path}?${new URLSearchParams(query)}`, { signal });

export async function fetchDepartures(center, radius, signal) {
  const reaches = REACHES.filter((reach, i) => !i || REACHES[i - 1] < radius);
  for (const reach of reaches) {
    const list = normalizeDepartures(await askTransit('v5/stoptimes', { center: `${center.lat.toFixed(4)},${center.lon.toFixed(4)}`, radius: reach, n: ROWS * 2 }, signal), center);
    // One bus tomorrow is no reason to stop looking further.
    const soon = list.filter((d) => d.time - Date.now() < 3 * 3600000);
    if (soon.length >= ENOUGH || reach === reaches.at(-1)) return { list: list.slice(0, ROWS), reach };
  }
}
export const fetchStopDepartures = async (stopId, signal) => normalizeDepartures(await askTransit('v5/stoptimes', { stopId, n: 8 }, signal), null).slice(0, 6);

/** Two timetables often know the same stop; one copy is enough, because either gives all its departures. */
export const normalizeStops = (list) => [...new Map(list.filter((stop) => stop.vertexType === 'TRANSIT' && stop.modes?.length)
  .map((stop) => [`${stop.name}|${stop.stopCode || `${stop.lat.toFixed(4)}|${stop.lon.toFixed(4)}`}`, stop])).values()]
  .map((stop) => ({ id: stop.stopId, name: stop.name, code: stop.stopCode || '', lat: stop.lat, lon: stop.lon, mode: modeOf(stop.modes[0]) }));
export async function fetchStops(center, radius, signal) {
  const { west, south, east, north } = boxAround(center, Math.min(radius, STOPS_REACH));
  return normalizeStops(await askTransit('v1/map/stops', { min: `${south.toFixed(4)},${west.toFixed(4)}`, max: `${north.toFixed(4)},${east.toFixed(4)}` }, signal));
}

/** "18:47", with the weekday when it is not today, in the time of the place. */
export function departureTime({ time, zone }, now = Date.now()) {
  const say = (options, at = time) => new Date(at).toLocaleString('en-GB', { timeZone: zone, ...options });
  const day = { day: 'numeric', month: 'numeric' };
  return `${say(day) === say(day, now) ? '' : `${say({ weekday: 'short' })} `}${say({ hour: '2-digit', minute: '2-digit' })}`;
}
export function lateness({ late, cancelled }) {
  if (cancelled) return 'cancelled';
  if (late === null) return 'timetable';
  return Math.abs(late) < 1 ? 'on time' : `${Math.abs(late)} min ${late > 0 ? 'late' : 'early'}`;
}
