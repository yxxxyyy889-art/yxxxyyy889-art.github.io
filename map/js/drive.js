// What Finland's road network says about a planned drive: closures, roadworks and other notices on the
// road, how slippery the main roads are by the time you get there, slow traffic and the cameras on the way.
// All from Fintraffic's Digitraffic.
import { routeLength, sampleRoute } from './route.js';
import { CONDITIONS, fetchFlow, fetchRoads, isSlow } from './live.js';
import { roadJson } from './sources.js';
import { distance, formatDistance, inFinland, nearestOnSegment, validPoint, widen } from './util.js';

const ON_ROAD = 40; // metres; notices follow the road closely
// Of those, farther than this beside the way is another road next to it, or for one direction only the other carriageway.
const SAME_ROAD = 30;
const SAME_SIDE = 15;
const ON_SECTION = 300; // road condition sections are drawn with far fewer points
const BY_ROAD = 90; // cameras and counters stand beside the road
const BLOCK = 40;
const CURRENT_MS = 3600000; // how far ahead the speed of traffic now says anything

export const boxOf = (points) => points.reduce((box, { lat, lon }) => ({ west: Math.min(box.west, lon), east: Math.max(box.east, lon), south: Math.min(box.south, lat), north: Math.max(box.north, lat) }), { west: 180, east: -180, south: 90, north: -90 });
/** A line that can tell where on it a place is. nearest(point, reach) -> {at, away} in metres, or null. */
export function lineOf(points) {
  const starts = [0];
  for (let i = 1; i < points.length; i++) starts.push(starts[i - 1] + distance(points[i - 1], points[i]));
  // Looked at in blocks, as most of a long way is nowhere near.
  const blocks = [];
  for (let i = 1; i < points.length; i += BLOCK) {
    const some = points.slice(i - 1, i + BLOCK);
    blocks.push({ first: i, last: Math.min(i + BLOCK, points.length), ...boxOf(some) });
  }
  return {
    length: starts.at(-1),
    nearest(point, reach) {
      const box = widen({ west: point.lon, east: point.lon, south: point.lat, north: point.lat }, reach);
      let best = null;
      for (const { first, last, west, south, east, north } of blocks) if (west <= box.east && east >= box.west && south <= box.north && north >= box.south) for (let i = first; i < last; i++) {
        const [a, b] = [points[i - 1], points[i]];
        if ((a.lat < box.south && b.lat < box.south) || (a.lat > box.north && b.lat > box.north) || (a.lon < box.west && b.lon < box.west) || (a.lon > box.east && b.lon > box.east)) continue;
        const spot = nearestOnSegment(point, a, b);
        if (spot.distance <= (best?.away ?? reach)) best = { at: starts[i - 1] + (starts[i] - starts[i - 1]) * spot.t, away: spot.distance };
      }
      return best;
    },
  };
}

/**
 * The part of the way that runs along any of these lines: {from, to, along, away} in metres, or null. A road that
 * only crosses the way, or a bridge over it, does not count: moving along that one gets nowhere on the way.
 * `away`: how far beside the way the nearest of the lines is.
 */
export function shared(line, others, reach) {
  const lengths = others.map((other) => (other.length > 1 ? routeLength(other) : 0));
  const whole = Math.max(...lengths);
  if (whole < 60) {
    const spots = others.map((other) => line.nearest(other[0], reach)).filter(Boolean).sort((a, b) => a.away - b.away);
    return spots.length ? { from: spots[0].at, to: spots[0].at, along: 0, away: spots[0].away } : null;
  }
  let [from, to, along, away] = [Infinity, -Infinity, 0, Infinity];
  for (const [i, other] of others.entries()) {
    if (lengths[i] < 1) continue;
    const samples = sampleRoute(other, Math.min(120, Math.ceil(lengths[i] / 20) + 1));
    const step = lengths[i] / (samples.length - 1);
    const beside = [];
    let before = null;
    for (const sample of samples) {
      const spot = line.nearest(sample, reach);
      if (spot && before && Math.abs(spot.at - before.at) > step * 0.6) {
        along += step;
        from = Math.min(from, spot.at, before.at);
        to = Math.max(to, spot.at, before.at);
        beside.push(spot.away);
      }
      before = spot;
    }
    if (beside.length) away = Math.min(away, beside.sort((a, b) => a - b)[beside.length >> 1]);
  }
  return along > 0 && along >= Math.min(150, whole / 2) ? { from, to, along, away } : null;
}

// --- Notices ----------------------------------------------------------------------------------------

/** What a notice means for a driver, the worst first. [words, how much it matters: 3 closed, 2 expect to wait, 1 slow down] */
const EFFECTS = {
  'road closed': ['road closed', 3], 'single carriageway closed': ['one carriageway closed', 2], 'multiple lanes closed': ['several lanes closed', 2],
  'estimated delay': ['delay about', 2], 'estimated delay during rush hour': ['in rush hour about', 2], 'single alternate line traffic': ['one lane for both directions in turns', 2],
  'intermittent stops and closure effective': ['traffic stopped at times', 2], 'intermittent short term stops': ['traffic stopped at times', 2], 'traffic lights': ['temporary traffic lights', 2],
  'contra flow traffic': ['both directions on one carriageway', 1], 'single lane closed': ['one lane closed', 1], detour: ['detour in place', 1], 'narrow lanes': ['narrow lanes', 1],
  'speed limit': ['limit', 1], 'road surface gravel': ['gravel surface', 1], 'slow moving maintenance vehicle': ['slow machines on the road', 1],
  'vehicle height limit': ['height at most', 1], 'vehicle width limit': ['width at most', 1], 'vehicle gross weight limit': ['weight at most', 1],
};
/** The same from the Finnish phrases of notices that are not roadworks. */
const PHRASES = {
  'Tie on suljettu liikenteeltä': 'road closed', 'Toinen ajorata on suljettu liikenteeltä': 'single carriageway closed', 'Ajokaistoja suljettu liikenteeltä': 'multiple lanes closed',
  'Ajokaista suljettu liikenteeltä': 'single lane closed', 'Liikenne ohjataan vuorotellen tapahtumapaikan ohi': 'single alternate line traffic', 'Liikenne pysäytetään ajoittain': 'intermittent short term stops',
  'Paikalla tilapäinen liikennevalo-ohjaus': 'traffic lights', 'Liikenne ohjataan kaksisuuntaisena toiselle ajoradalle': 'contra flow traffic', 'Tapahtumapaikalla on käytössä kiertotie': 'detour',
  'Paikalla on kiertotieopastus': 'detour', 'Ajokaistoja on kavennettu': 'narrow lanes', Nopeusrajoitus: 'speed limit',
  'Ajoneuvon suurin sallittu korkeus': 'vehicle height limit', 'Ajoneuvon suurin sallittu leveys': 'vehicle width limit', 'Ajoneuvon suurin sallittu massa': 'vehicle gross weight limit',
};
const HEADINGS = { pohjoiseen: 'the north', etelään: 'the south', itään: 'the east', länteen: 'the west' };
const ORDER = Object.keys(EFFECTS);
const code = (value) => String(value ?? '').toLowerCase().replaceAll('_', ' ');

function effectsOf(list) {
  const known = list.filter(({ kind }) => Object.hasOwn(EFFECTS, kind)).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const words = known.map(({ kind, quantity, unit }) => `${EFFECTS[kind][0]}${Number.isFinite(quantity) ? ` ${quantity} ${unit || ''}`.trimEnd() : ''}`);
  return { effects: [...new Set(words)], weight: Math.max(0, ...known.map(({ kind }) => EFFECTS[kind][1])), other: [...new Set(list.filter(({ kind, name }) => !kind && name).map(({ name }) => name))] };
}

const linesOf = ({ type, coordinates = [] } = {}) => ({ Point: [[coordinates]], LineString: [coordinates], MultiLineString: coordinates }[type] || [])
  .map((line) => line.filter((spot) => Array.isArray(spot) && validPoint(spot[1], spot[0])).map(([lon, lat]) => ({ lat, lon }))).filter((line) => line.length);
const during = (span, time) => !(Date.parse(span?.startTime) > time) && !(Date.parse(span?.endTime) < time);

/** Notices of any kind: [{id, type, name, lines, start, end, phases, effects, weight, other}]. */
export function readNotices(data) {
  return data.features.flatMap(({ geometry, properties }) => {
    const notice = properties?.announcements?.[0];
    const lines = linesOf(geometry || {});
    if (!notice || !lines.length) return [];
    const spot = notice.locationDetails?.roadAddressLocation;
    const { roadAddress, roadName, municipality, alertCLocation } = spot?.primaryPoint || {};
    const work = code(properties.situationType) === 'road work';
    const type = work ? 'Roadworks' : code(properties.trafficAnnouncementType).includes('accident') ? 'Accident' : 'Notice';
    const road = roadAddress?.road ? `Road ${roadAddress.road}` : roadName || '';
    return [{
      id: String(properties.situationId), type, lines, title: String(notice.title || ''),
      name: [road, [alertCLocation?.name, municipality].filter(Boolean).join(', ')].filter(Boolean).join(', ') || String(notice.title || type),
      road, towards: HEADINGS[spot?.directionDescription] || spot?.directionDescription || '',
      span: notice.timeAndDuration || {},
      phases: (notice.roadWorkPhases || []).map((phase) => ({
        span: phase.timeAndDuration || {}, hours: phase.workingHours || [],
        ...effectsOf((phase.restrictions || []).map(({ type: kind, restriction }) => ({ kind: code(kind), quantity: restriction?.quantity, unit: restriction?.unit }))),
      })),
      ...effectsOf((notice.features || []).map(({ name, quantity, unit }) => ({ kind: PHRASES[name], name, quantity, unit }))),
    }];
  });
}

/** What a notice says at a time, or null when it is not in force then. `overdue`: it should have ended, but is still listed. */
export function noticeAt(notice, time) {
  if (!during(notice.span, time)) return null;
  const { phases } = notice;
  const shape = (some, span, hours = []) => ({ effects: [...new Set(some.flatMap((one) => one.effects))], weight: Math.max(0, ...some.map((one) => one.weight)), other: notice.other, end: span.endTime ? Date.parse(span.endTime) : null, hours });
  if (!phases.length) return shape([notice], notice.span);
  const now = phases.filter((phase) => during(phase.span, time));
  if (now.length) return shape(now, now[0].span, now[0].hours);
  if (phases.some((phase) => Date.parse(phase.span.startTime) > time)) return null;
  const last = phases.reduce((a, b) => (Date.parse(b.span.endTime) > Date.parse(a.span.endTime) ? b : a));
  return { ...shape([last], last.span), overdue: true };
}

const inHelsinki = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Helsinki', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Whether people are at work at a time: true, false, or null when no hours are given. A night shift belongs to the day it starts on. */
export function atWork(hours, time) {
  if (!hours.length) return null;
  const part = Object.fromEntries(inHelsinki.formatToParts(time).map(({ type, value }) => [type, value]));
  const today = DAYS.indexOf(part.weekday.toLowerCase());
  const clock = `${part.hour}:${part.minute}`;
  return hours.some(({ weekday, startTime, endTime }) => {
    const [day, start, end] = [DAYS.indexOf(code(weekday)), String(startTime).slice(0, 5), String(endTime).slice(0, 5)];
    if (start < end) return day === today && clock >= start && clock <= end;
    return (day === today && clock >= start) || ((day + 1) % 7 === today && clock <= end);
  });
}

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const dayName = (day) => DAYS[day][0].toUpperCase() + DAYS[day].slice(1, 3);
/** "Mon–Thu 06:00–18:00, Fri 06:00–15:00" */
export function hoursText(hours) {
  const shifts = new Map(); // time -> days
  for (const { weekday, startTime, endTime } of hours) {
    const [day, start, end] = [DAYS.indexOf(code(weekday)), String(startTime).slice(0, 5), String(endTime).slice(0, 5)];
    const time = start === '00:00' && ['23:59', '24:00', '00:00'].includes(end) ? 'all day' : `${start}–${end}`;
    if (day >= 0) shifts.set(time, [...new Set([...(shifts.get(time) || []), day])].sort());
  }
  return [...shifts].sort((a, b) => a[1][0] - b[1][0] || (a[0] < b[0] ? -1 : 1)).map(([time, days]) => {
    const runs = [];
    for (const day of days) if (runs.at(-1)?.at(-1) === day - 1) runs.at(-1).push(day); else runs.push([day]);
    return `${runs.map((run) => (run.length > 1 ? `${dayName(run[0])}–${dayName(run.at(-1))}` : dayName(run[0]))).join(', ')} ${time}`;
  }).join(', ');
}

// --- Putting it on the way ----------------------------------------------------------------------------

/** Sites next to each other on the same road, as one. */
function joinSites(notices) {
  const list = [];
  for (const notice of notices) {
    const same = list.find((one) => one.type === 'Roadworks' && notice.type === 'Roadworks' && one.road && one.road === notice.road && notice.at - one.at < 1000);
    if (!same) { list.push({ ...notice, sites: 1 }); continue; }
    Object.assign(same, {
      sites: same.sites + 1, to: Math.max(same.to, notice.to), lines: [...same.lines, ...notice.lines], weight: Math.max(same.weight, notice.weight), end: same.end && notice.end && Math.max(same.end, notice.end),
      effects: [...new Set([...same.effects, ...notice.effects])], other: [...new Set([...same.other, ...notice.other])],
      towards: same.towards === notice.towards ? same.towards : '', working: same.working === notice.working ? same.working : null, hours: hoursText(same.hours) === hoursText(notice.hours) ? same.hours : [], overdue: same.overdue && notice.overdue,
    });
  }
  return list;
}

/** points: the way; trip: {start, seconds, here}, `here` being how many metres of it are behind already, if it has begun. What was read: {notices, roads, flow, cameras}, each a list, or null when it could not be read. */
export function alongDrive(points, trip, { notices, roads, flow, cameras }, now = Date.now()) {
  const line = lineOf(points);
  const here = trip.here || 0;
  const start = here ? now : Math.max(trip.start, now);
  const passing = (at) => start + (Math.max(0, at - here) / (line.length || 1)) * trip.seconds * 1000;
  // What is behind is left out, and the rest says how far it still is.
  const ahead = (at) => (here ? { ahead: Math.max(0, at - here) } : {});
  const beside = (list) => list?.flatMap((item) => {
    const spot = line.nearest(item, BY_ROAD);
    return spot && spot.at >= here ? [{ ...item, at: spot.at, passing: passing(spot.at), ...ahead(spot.at) }] : [];
  }).sort((a, b) => a.at - b.at) ?? null;

  const seen = new Set();
  return {
    length: line.length,
    notices: notices && joinSites(notices.flatMap((notice) => {
      const part = !seen.has(notice.id) && shared(line, notice.lines, ON_ROAD);
      const state = part && part.to >= here && noticeAt(notice, passing(part.from));
      const [oneWay, crash] = [Boolean(notice.towards), notice.type === 'Accident'];
      if (!state || (!crash && part.away > (oneWay ? SAME_SIDE : SAME_ROAD))) return [];
      seen.add(notice.id);
      const working = atWork(state.hours, passing(part.from));
      const spot = notice.lines[0][0];
      return [{ id: notice.id, type: notice.type, name: notice.name, title: notice.title, road: notice.road, towards: notice.towards, lat: spot.lat, lon: spot.lon, lines: notice.lines, begins: Date.parse(notice.span.startTime) || null, to: part.to, ...ahead(part.from), at: part.from, passing: passing(part.from), across: oneWay && part.away > SAME_SIDE, ...state, working, weight: working === false && state.weight < 3 ? Math.min(1, state.weight) : state.weight }];
    }).sort((a, b) => a.at - b.at)),
    roads: roads?.flatMap((road) => {
      const part = shared(line, [road.line], ON_SECTION);
      if (!part || part.along < 1000 || part.to < here) return [];
      const time = passing((Math.max(here, part.from) + part.to) / 2);
      const step = road.steps.reduce((a, b) => (Math.abs(Date.parse(b.time) - time) < Math.abs(Date.parse(a.time) - time) ? b : a));
      // The forecast covers half a day.
      if (Math.abs(Date.parse(step.time) - time) > 2 * 3600000) return [{ name: road.name, ...part, ...ahead(part.from), at: part.from, passing: time, condition: null }];
      return [{ name: road.name, ...part, ...ahead(part.from), at: part.from, passing: time, condition: step.condition, level: CONDITIONS[step.condition].level, surface: step.surface, road: step.road }];
    }).sort((a, b) => a.at - b.at) ?? null,
    slow: beside(flow)?.filter((counter) => isSlow(counter) && counter.passing - now < CURRENT_MS) ?? null,
    cameras: beside(cameras),
  };
}

/** Asks for everything at once. One that fails is null, and named in `failed`. */
export async function fetchDrive(points, getCameras, signal) {
  const box = boxOf(points);
  const { west, south, east, north } = widen(box, 1000);
  const query = new URLSearchParams({ xMin: west.toFixed(3), yMin: south.toFixed(3), xMax: east.toFixed(3), yMax: north.toFixed(3) });
  const middle = { lat: (box.south + box.north) / 2, lon: (box.west + box.east) / 2 };
  const room = Math.max(1000, distance(middle, { lat: box.north, lon: box.east }), distance(middle, { lat: box.south, lon: box.east })) + 1000;
  const line = lineOf(points);
  const parts = {
    announcements: roadJson('/traffic-message/v2/traffic-announcements', { signal }).then(readNotices),
    roadworks: roadJson(`/traffic-message/v2/roadworks?${query}`, { signal }).then(readNotices),
    roads: fetchRoads(middle, room, signal),
    flow: fetchFlow((point) => Boolean(line.nearest(point, BY_ROAD)), signal),
    cameras: getCameras(),
  };
  const names = Object.keys(parts);
  const answers = await Promise.allSettled(Object.values(parts));
  signal?.throwIfAborted();
  const read = Object.fromEntries(names.map((name, i) => [name, answers[i].status === 'fulfilled' ? answers[i].value : null]));
  return { read, failed: names.filter((name) => read[name] === null) };
}
/** Whether there is anything to ask: a drive that is in Finland at least in part. */
export const drivesInFinland = (points) => points.some((point) => inFinland(point));
/** Both kinds of notices as one list, or null when neither could be read. */
export const allNotices = ({ announcements, roadworks }) => (announcements || roadworks ? [...(announcements || []), ...(roadworks || [])] : null);

/** What stops a drive, as alerts: a closed road or an accident on it. underway: it is being driven, or is about to be. */
export const driveAlerts = (view, underway) => (view?.notices || []).filter((one) => (one.weight === 3 || one.type === 'Accident') && !one.across).map((one) => ({
  id: `drive|${one.id}`, kind: one.type === 'Accident' ? 'accident' : 'closed', level: 2, title: `${one.type === 'Accident' ? 'Accident' : 'Road closed'} on your way`,
  text: `${one.name}${one.effects.length + one.other.length ? `: ${[...one.effects, ...one.other].join(', ')}` : ''}.`, area: one.ahead === undefined ? `after ${formatDistance(one.at)}` : `in ${formatDistance(one.ahead)}`,
  point: { lat: one.lat, lon: one.lon }, from: one.begins, until: one.overdue ? null : one.end, sent: one.begins, source: 'Fintraffic', url: 'https://liikennetilanne.fintraffic.fi/',
  places: ['your trip'], onRoute: true, onTrip: true, underway, regions: [], notice: one,
}));
