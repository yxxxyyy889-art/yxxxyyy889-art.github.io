// Reads drone zone files the user imports: plain GeoJSON or ED-269 (the EU format for UAS zones).
import { distance } from './util.js';

function circleRing([lon, lat], radius, steps = 64) {
  const dLat = radius / 111320;
  const dLon = dLat / Math.cos(lat * Math.PI / 180);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = ((i % steps) / steps) * 2 * Math.PI;
    return [lon + dLon * Math.sin(angle), lat + dLat * Math.cos(angle)];
  });
}

const limitText = (value, unit, reference) => (value == null ? null : `${value} ${(unit || 'm').toLowerCase()}${reference ? ` ${reference}` : ''}`);

function fromEd269(feature) {
  return (feature.geometry || []).flatMap((part) => {
    const shape = part.horizontalProjection;
    let coordinates = null;
    if (shape?.type === 'Polygon') coordinates = shape.coordinates;
    if (shape?.type === 'Circle' && Array.isArray(shape.center) && shape.radius > 0) coordinates = [circleRing(shape.center, shape.radius)];
    if (!coordinates) return [];
    const unit = part.uomDimensions;
    return [{
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates },
      properties: {
        name: String(feature.name || feature.identifier || 'Unnamed zone'),
        restriction: String(feature.restriction || 'not stated'),
        lower: limitText(part.lowerLimit, unit, part.lowerVerticalReference),
        upper: limitText(part.upperLimit, unit, part.upperVerticalReference),
        message: feature.message ? String(feature.message) : null,
      },
    }];
  });
}

function fromGeoJson(feature) {
  if (!['Polygon', 'MultiPolygon'].includes(feature?.geometry?.type)) return [];
  const p = feature.properties || {};
  return [{
    type: 'Feature',
    geometry: feature.geometry,
    properties: {
      name: String(p.name || p.identifier || p.id || feature.id || 'Unnamed zone'),
      restriction: String(p.restriction || p.type || 'not stated'),
      lower: p.lower != null ? String(p.lower) : limitText(p.lowerLimit, p.uomDimensions, p.lowerVerticalReference),
      upper: p.upper != null ? String(p.upper) : limitText(p.upperLimit, p.uomDimensions, p.upperVerticalReference),
      message: p.message ? String(p.message) : null,
    },
  }];
}

const isPosition = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
const rings = (geometry) => (geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat());

/** Parsed file content -> GeoJSON polygon features. Throws when there is nothing usable in it. */
export function parseZones(data) {
  // Some publishers wrap the feature list in one more object.
  const list = [data?.features, data?.UASZoneList, data?.zones].find(Array.isArray);
  if (!list) throw new Error('this is not a GeoJSON or ED-269 zone file');
  const zones = list
    .flatMap((f) => (Array.isArray(f?.geometry) ? fromEd269(f) : fromGeoJson(f)))
    .filter((f) => Array.isArray(f.geometry.coordinates) && rings(f.geometry).length > 0
      && rings(f.geometry).every((ring) => Array.isArray(ring) && ring.length >= 4 && ring.every(isPosition)));
  if (!zones.length) throw new Error('the file has no zones with an outline');
  return zones;
}

function insideRing({ lat, lon }, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function insideZone(point, geometry) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.some(([outer, ...holes]) => insideRing(point, outer) && !holes.some((hole) => insideRing(point, hole)));
}

/** Metres from the point to a line segment, on a flat plane: accurate enough at these distances. */
function toSegment(point, a, b) {
  const kx = Math.cos(point.lat * Math.PI / 180);
  const ax = (a[0] - point.lon) * kx, ay = a[1] - point.lat;
  const dx = (b[0] - a[0]) * kx, dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
  return distance(point, { lon: a[0] + (b[0] - a[0]) * t, lat: a[1] + (b[1] - a[1]) * t });
}

/** Metres from the point to the nearest edge of an outline, 0 inside it. */
export function distanceToOutline(point, geometry) {
  if (insideZone(point, geometry)) return 0;
  let nearest = Infinity;
  for (const ring of rings(geometry)) {
    for (let i = 1; i < ring.length; i++) nearest = Math.min(nearest, toSegment(point, ring[i - 1], ring[i]));
  }
  return nearest;
}

/** Zones that touch the circle, nearest first; distance 0 means the centre is inside. */
export function zonesInArea(zones, center, radius) {
  return zones
    .map((zone) => ({ ...zone.properties, distance: distanceToOutline(center, zone.geometry) }))
    .filter((zone) => zone.distance <= radius)
    .sort((a, b) => a.distance - b.distance);
}
