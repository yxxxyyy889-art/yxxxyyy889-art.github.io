// Route maths and GPX. No map code in here, so the tests can use it.
import { distance, validPoint } from './util.js';

export const routeLength = (points) => points.slice(1).reduce((sum, point, i) => sum + distance(points[i], point), 0);

/** Evenly spaced points along the route, ends included, each with its distance from the start. */
export function sampleRoute(points, count) {
  const total = routeLength(points);
  if (points.length < 2 || !total) return [];
  const samples = [];
  let leg = 0;
  let before = 0;
  let length = distance(points[0], points[1]);
  for (let i = 0; i < count; i++) {
    const at = (total * i) / (count - 1);
    while (leg < points.length - 2 && at > before + length) {
      before += length;
      leg += 1;
      length = distance(points[leg], points[leg + 1]);
    }
    const t = length ? Math.min(1, (at - before) / length) : 0;
    const [a, b] = [points[leg], points[leg + 1]];
    samples.push({ lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t, at });
  }
  return samples;
}

/** Metres up and down. Changes under `noise` are ignored, or every small error in the model would add up. */
export function climb(heights, noise = 5) {
  let up = 0;
  let down = 0;
  let level = heights[0];
  for (const height of heights) {
    const change = height - level;
    if (Math.abs(change) < noise) continue;
    if (change > 0) up += change;
    else down -= change;
    level = height;
  }
  return { up, down };
}

/** Naismith's rule: the flat pace plus an hour for every 600 m of climbing. */
export const travelHours = (metres, up, speed) => metres / 1000 / speed + up / 600;

export function formatHours(hours) {
  const minutes = Math.max(1, Math.round(hours * 60));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

const escapeXml = (text) => text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function toGpx(points, name) {
  const lines = points.map((p) => `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"/>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Area Research Map" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${escapeXml(name)}</name>
    <trkseg>
${lines.join('\n')}
    </trkseg>
  </trk>
</gpx>
`;
}

/** Track points of a GPX file, or its route points when it has no track. Browser only. */
export function parseGpx(text) {
  const xml = new DOMParser().parseFromString(text, 'application/xml');
  if (xml.querySelector('parsererror')) throw new Error('it is not a GPX file');
  const read = (tag) => [...xml.getElementsByTagNameNS('*', tag)]
    .map((node) => ({ lat: parseFloat(node.getAttribute('lat')), lon: parseFloat(node.getAttribute('lon')) }))
    .filter((p) => validPoint(p.lat, p.lon));
  const track = read('trkpt');
  const points = track.length ? track : read('rtept');
  if (points.length < 2) throw new Error('it has no track or route in it');
  return points;
}
