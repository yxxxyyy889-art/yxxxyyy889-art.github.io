// Finds the way along paths and roads, in the browser. The paths come from OpenStreetMap, one small box at a time.
import { decodeRoute, routeLength } from './route.js';
import { boxAround, distance, nearestOnSegment } from './util.js';

/** Longer steps would need too many paths at once. */
export const MAX_LEG = 8000;
const REACH = 300; // how far from a path a point may be
export const MAX_WAYS = 80000;
export const WAY_KEYS = ['highway', 'foot', 'bicycle', 'access', 'surface', 'oneway', 'oneway:bicycle', 'junction'];
const CLOSED = ['no', 'private', 'customers', 'delivery', 'agricultural', 'forestry'];
const ALLOWED = ['yes', 'designated', 'permissive', 'official'];
const ROUGH = /sand|mud|grass|ground|dirt|earth|rock|pebble|cobble|roots|unpaved/;

/** How much longer a metre feels on each kind of way. What is missing cannot be used. */
const FEEL = {
  foot: { path: 1, footway: 1, pedestrian: 1, track: 1, bridleway: 1, steps: 1.1, living_street: 1.1, cycleway: 1.05, residential: 1.25, service: 1.25, unclassified: 1.25, road: 1.4, tertiary: 1.8, tertiary_link: 1.8, secondary: 2.6, secondary_link: 2.6, primary: 4, primary_link: 4, trunk: 8, trunk_link: 8 },
  bike: { cycleway: 1, living_street: 1.1, residential: 1.15, service: 1.2, unclassified: 1.15, tertiary: 1.4, tertiary_link: 1.4, secondary: 2, secondary_link: 2, road: 1.4, track: 1.4, path: 2.2, pedestrian: 2.5, footway: 4, primary: 3.2, primary_link: 3.2, steps: 15 },
};

/** {forward, back}: the cost of a metre each way, 0 where it is not allowed. */
export function costOf(tags, mode) {
  const own = tags[mode === 'bike' ? 'bicycle' : 'foot'];
  let feel = FEEL[mode][tags.highway];
  if (!feel || CLOSED.includes(own) || (CLOSED.includes(tags.access) && !ALLOWED.includes(own))) return { forward: 0, back: 0 };
  if (own === 'use_sidepath') feel *= 3;
  if (mode === 'foot') return { forward: feel, back: feel };
  if (own === 'designated') feel = Math.min(feel, 1.05);
  else if (own === 'yes') feel = Math.min(feel, 1.6);
  if (ROUGH.test(tags.surface)) feel *= 1.3;
  const oneway = tags['oneway:bicycle'] || (tags.junction === 'roundabout' ? 'yes' : tags.oneway);
  return { forward: oneway === '-1' ? 0 : feel, back: oneway === 'yes' ? 0 : feel };
}

/** ways: [{tags, line: [{lat, lon}]}]. Ways meet where they share a point. */
export function buildNetwork(ways, mode) {
  const nodes = [];
  const links = [];
  const segments = [];
  const ids = new Map();
  const idOf = (point) => {
    const key = `${point.lat.toFixed(6)},${point.lon.toFixed(6)}`;
    if (!ids.has(key)) { ids.set(key, nodes.length); nodes.push(point); links.push([]); }
    return ids.get(key);
  };
  for (const { tags, line } of ways) {
    const { forward, back } = costOf(tags, mode);
    if (!forward && !back) continue;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [idOf(line[i - 1]), idOf(line[i])];
      const metres = distance(line[i - 1], line[i]);
      if (forward) links[a].push([b, metres * forward]);
      if (back) links[b].push([a, metres * back]);
      segments.push({ a, b, metres, forward, back });
    }
  }
  // Which nodes hang together, so that a point is not tied to a path that leads nowhere.
  const group = nodes.map((_, i) => i);
  const root = (i) => { while (group[i] !== i) i = group[i] = group[group[i]]; return i; };
  segments.forEach(({ a, b }) => { group[root(a)] = root(b); });
  return { nodes, links, segments, root };
}

/** The closest spot on each connected set of paths within reach. */
function nearby({ nodes, segments, root }, point, reach = REACH) {
  const best = new Map();
  const reachLat = reach / 111000;
  const reachLon = reachLat / Math.cos(point.lat * Math.PI / 180);
  for (const segment of segments) {
    const [a, b] = [nodes[segment.a], nodes[segment.b]];
    if (Math.min(a.lat, b.lat) > point.lat + reachLat || Math.max(a.lat, b.lat) < point.lat - reachLat || Math.min(a.lon, b.lon) > point.lon + reachLon || Math.max(a.lon, b.lon) < point.lon - reachLon) continue;
    const { t, distance: away } = nearestOnSegment(point, a, b);
    const key = root(segment.a);
    if (away <= reach && away < (best.get(key)?.away ?? Infinity)) best.set(key, { segment, t, away, lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t });
  }
  return best;
}

/** A small heap of [cost, node], cheapest first. */
export function createQueue() {
  const heap = [];
  const swap = (i, k) => { [heap[i], heap[k]] = [heap[k], heap[i]]; };
  return {
    push(item) {
      let i = heap.push(item) - 1;
      while (i && heap[(i - 1) >> 1][0] > heap[i][0]) { swap(i, (i - 1) >> 1); i = (i - 1) >> 1; }
    },
    pop() {
      const [top] = heap;
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) {
          const [left, right] = [2 * i + 1, 2 * i + 2];
          let least = i;
          if (left < heap.length && heap[left][0] < heap[least][0]) least = left;
          if (right < heap.length && heap[right][0] < heap[least][0]) least = right;
          if (least === i) break;
          swap(i, least);
          i = least;
        }
      }
      return top;
    },
  };
}

/** The easiest way from one point to another, as points along the paths, or null when there is none. */
export function findWay(network, from, to) {
  const [starts, ends] = [nearby(network, from), nearby(network, to)];
  const shared = [...starts].filter(([key]) => ends.has(key)).map(([key, start]) => ({ start, end: ends.get(key) }))
    .sort((a, b) => a.start.away + a.end.away - b.start.away - b.end.away);
  for (const { start, end } of shared) {
    const found = search(network, [start], end);
    if (found) return found.way;
  }
  return null;
}

/** From whichever of the starts is the easiest: {way, start}, or null. */
function search({ nodes, links }, starts, end) {
  const spot = ({ lat, lon }) => ({ lat, lon });
  const cost = new Map();
  const before = new Map();
  const done = new Set();
  const queue = createQueue();
  const guess = (id) => distance(nodes[id], end);
  const reach = (id, total, parent) => {
    if (total >= (cost.get(id) ?? Infinity)) return;
    cost.set(id, total);
    before.set(id, parent);
    queue.push([total + guess(id), id]);
  };
  const { segment: e } = end;
  let finish = { total: Infinity, id: -1 };
  const offer = (found) => { if (found.total < finish.total) finish = found; };
  // Nodes that come right after a start point back to it: -1 for the first start, -2 for the second.
  starts.forEach((start, i) => {
    const { segment: s, t } = start;
    const along = s === e && (end.t >= t ? s.forward : s.back);
    if (along) offer({ total: s.metres * Math.abs(end.t - t) * along, id: -1 - i, direct: true });
    if (s.forward) reach(s.b, s.metres * (1 - t) * s.forward, -1 - i);
    if (s.back) reach(s.a, s.metres * t * s.back, -1 - i);
  });
  for (let next = queue.pop(); next; next = queue.pop()) {
    const [estimate, id] = next;
    if (estimate >= finish.total) break;
    if (done.has(id)) continue;
    done.add(id);
    const total = cost.get(id);
    if (id === e.a && e.forward) offer({ total: total + e.metres * end.t * e.forward, id });
    if (id === e.b && e.back) offer({ total: total + e.metres * (1 - end.t) * e.back, id });
    for (const [other, step] of links[id]) if (!done.has(other)) reach(other, total + step, id);
  }
  if (finish.total === Infinity) return null;
  const way = [spot(end)];
  let { id } = finish;
  for (; id >= 0; id = before.get(id)) way.push(links[id].length > 2 ? { ...nodes[id], fork: true } : nodes[id]);
  const start = starts[-1 - id];
  way.push(spot(start));
  return { way: way.reverse(), start };
}

const ON_ROUTE = 25; // how far a path may run from the line of the route and still be the same
/**
 * The shortest side trip from a route to a place. line: spots of the route close to the place, [{lat, lon, at}].
 * Gives {at: where to leave the route, way: from there to the place, metres, off: how much of it has no path}, or null.
 */
export function findSide(network, line, place) {
  const starts = new Map();
  for (const { lat, lon, at } of line) for (const [key, start] of nearby(network, { lat, lon }, ON_ROUTE)) {
    if (!starts.has(key)) starts.set(key, []);
    starts.get(key).push({ ...start, at, from: { lat, lon } });
  }
  for (const [key, end] of [...nearby(network, place)].sort(([, a], [, b]) => a.away - b.away)) {
    const found = starts.has(key) && search(network, starts.get(key), end);
    if (!found) continue;
    const way = [found.start.from, ...found.way, { lat: place.lat, lon: place.lon }];
    return { at: found.start.at, way, metres: routeLength(way), off: end.away };
  }
  return null;
}

// --- Loading the paths -------------------------------------------------------------------------------

/** The box that a step between two points may wander in. `spare` leaves room for the next steps. */
function boxAroundLeg(a, b, spare = 0) {
  const margin = Math.max(400, distance(a, b) * 0.25) + spare;
  const [one, other] = [boxAround(a, margin), boxAround(b, margin)];
  return { west: Math.min(one.west, other.west), east: Math.max(one.east, other.east), south: Math.min(one.south, other.south), north: Math.max(one.north, other.north) };
}
const holds = (outer, inner) => outer.west <= inner.west && outer.east >= inner.east && outer.south <= inner.south && outer.north >= inner.north;

// For round trips, which need a much wider box: without the small ways that no round trip needs.
const FEWER = { foot: " AND coalesce(tags->>'service', '') NOT IN ('driveway', 'parking_aisle')" };
FEWER.bike = `${FEWER.foot} AND tags->>'highway' NOT IN ('footway', 'steps', 'pedestrian', 'corridor')`;
/** For one box or several. */
export const pathsSql = (boxes, fewer) => `SELECT ST_AsEncodedPolyline(ST_GeometryN(geom, 1), 6) AS p, array_to_string(ARRAY[${WAY_KEYS.map((key) => `tags->>'${key}'`).join(', ')}], '|', '') AS t FROM postpass_line WHERE tags ? 'highway'${FEWER[fewer] || ''} AND (${[].concat(boxes).map(({ west, south, east, north }) => `geom && ST_MakeEnvelope(${[west, south, east, north].map((n) => n.toFixed(5)).join(', ')}, 4326)`).join(' OR ')}) LIMIT ${MAX_WAYS}`;
export const pathsQuery = (boxes) => `[out:json][timeout:25];(${[].concat(boxes).map(({ west, south, east, north }) => `way[highway](${[south, west, north, east].map((n) => n.toFixed(5)).join(',')});`).join('')});out tags geom;`;

export const fromPostpassLines = (data) => data.result.map(({ p, t }) => {
  const values = t.split('|');
  return { tags: Object.fromEntries(WAY_KEYS.map((key, i) => [key, values[i] || undefined])), line: decodeRoute(p || '', 1e6) };
});
export const fromOverpassWays = (data) => data.elements.map(({ tags, geometry = [] }) => ({ tags, line: geometry.filter(Boolean).map(({ lat, lon }) => ({ lat, lon })) }));

/** fetchWays(box, signal) -> ways; isSaved(box): whether a long step costs no server anything. Remembers the last boxes, so that moving a point a little needs no new ones. */
export function createPathfinder(fetchWays, isSaved = async () => false) {
  const recent = []; // {box, ways: Promise, networks: {mode: network}}
  return async function between(from, to, mode, signal) {
    const box = boxAroundLeg(from, to);
    if (distance(from, to) > MAX_LEG && !await isSaved(box)) throw new Error(`the points are more than ${MAX_LEG / 1000} km apart. Add one in between`);
    let area = recent.find((known) => holds(known.box, box));
    if (!area) {
      const wide = boxAroundLeg(from, to, 400);
      area = { box: wide, networks: {}, ways: fetchWays(wide, signal) };
      recent.unshift(area);
      recent.length = Math.min(recent.length, 5);
      area.ways.catch(() => recent.splice(recent.indexOf(area), 1));
    }
    const ways = await area.ways;
    // Saved paths with gaps are only for now.
    if (ways.partial && recent.includes(area)) recent.splice(recent.indexOf(area), 1);
    if (ways.length >= MAX_WAYS) throw new Error('there are too many paths here. Add a point closer by');
    const way = findWay(area.networks[mode] ??= buildNetwork(ways, mode), from, to);
    if (!way) throw new Error(ways.partial ? 'there is no connection, and no saved path leads there' : 'no path was found between the points');
    return way;
  };
}
