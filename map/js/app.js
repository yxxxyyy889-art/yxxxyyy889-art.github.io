// Ties state, sources, map layers and the panel together.
import { ACTIVITIES, BASEMAPS, DATA_OVERLAYS, DEFAULT_AREA, DEFAULT_LAYERS, LEGENDS, RADII_KM, STATION_METRICS, TILE_OVERLAYS } from './config.js';
import { createCameraViewer } from './camera.js';
import {
  createAirfieldLayer, createAreaLayer, createBasemap, createCameraLayer, createImageryLayer, createLabelLayer,
  createPlacesLayer, createRouteLayer, createTileOverlay, createTrafficLayer, createZoneLayer, gridLabels, stationLabels,
} from './layers.js';
import { createPanel } from './panel.js';
import { STEPS, createRadar } from './radar.js';
import { decodeRoute, encodeRoute, parseGpx, routeCircle, routeLength, sampleRoute, toGpx } from './route.js';
import { fetchCameras, fetchElevations, fetchForecast, fetchImagery, fetchKp, fetchObservations, fetchPlaces, fetchStations, fetchTemperatures, fetchTraffic, searchPlace } from './sources.js';
import { debounce, el, formatClock, formatDistance, parseCoordinates, store, validPoint } from './util.js';
import { parseZones } from './zones.js';

const $ = (id) => document.getElementById(id);
const MAX_LINK_POINTS = 200;
const REFRESH_MS = 5 * 60 * 1000;

// --- State: the address first, then what was used last, then defaults -----------------------------

function readState() {
  const saved = store.get('state', {});
  const hash = new URLSearchParams(location.hash.slice(1));
  const pick = (key) => hash.get(key) ?? saved[key];
  const oneOf = (value, options, fallback) => (Object.hasOwn(options, value) ? value : fallback);
  const area = parseCoordinates(pick('c') || '') || DEFAULT_AREA;
  const radiusKm = Number(pick('r'));
  const overlays = { ...DATA_OVERLAYS, ...TILE_OVERLAYS };
  const layers = pick('l') == null ? DEFAULT_LAYERS : pick('l').split(',').filter((key) => Object.hasOwn(overlays, key));
  return {
    center: area,
    radius: (RADII_KM.includes(radiusKm) ? radiusKm : 10) * 1000,
    activity: oneOf(pick('a'), ACTIVITIES, 'general'),
    base: oneOf(pick('b'), BASEMAPS, 'osm'),
    metric: oneOf(pick('m'), STATION_METRICS, 'air'),
    layers: new Set(layers),
  };
}

const NATIONAL = { cameras: fetchCameras, stations: fetchStations, observations: fetchObservations, traffic: fetchTraffic, imagery: fetchImagery, kp: fetchKp };
const LOCAL = {
  forecast: (signal) => fetchForecast(app.center, signal),
  places: (signal) => fetchPlaces(app.center, app.radius, signal),
};

// Read before the first saveState(), which rewrites the address.
const sharedRoute = decodeRoute(new URLSearchParams(location.hash.slice(1)).get('p') || '');
const savedZones = store.get('zones', null);
const app = {
  ...readState(),
  sources: Object.fromEntries(Object.keys({ ...NATIONAL, ...LOCAL }).map((key) => [key, { state: 'idle', data: null, error: null }])),
  zones: savedZones?.zones || [],
  zoneFile: savedZones?.file || null,
  zoneError: null,
  get shownImage() { return imagery.shownId; },
  saved: store.get('saved', []),
  comparison: { state: 'idle', forecasts: [] },
  placeName: null,
  route: { points: [], name: null, drawing: false, error: null, elevation: { state: 'idle' }, ...store.get('route', {}) },
  load, setArea, setActivity, openTab, focus, importZones, clearZones, toggleCategory,
  saveArea, openSaved, deleteSaved, compareSaved, areaToRoute,
  setDrawing, undoPoint, clearRoute, importGpx, exportGpx, loadElevation,
  fitRoute() {
    showMapOnPhone();
    routeLayer.fit();
  },
  async copySummary(text) {
    try {
      await navigator.clipboard.writeText(`${text}\n${shareLink()}`);
      flash('Summary copied, with a link to this view.');
    } catch {
      flash('Could not copy. Select the text instead.');
    }
  },
  showRoutePoint: (point) => routeLayer.showPoint(point),
  openCamera: createCameraViewer(),
  toggleImage(image) {
    imagery.toggle(image);
    panel.render('imagery');
  },
  showPlace(place) {
    setLayer('places', true);
    showMapOnPhone();
    places.show(place.id);
  },
};
app.categories = new Set(ACTIVITIES[app.activity].places);

function saveState() {
  const state = {
    c: `${app.center.lat.toFixed(4)},${app.center.lon.toFixed(4)}`, r: app.radius / 1000, a: app.activity, b: app.base, m: app.metric, l: [...app.layers].join(','),
  };
  store.set('state', state);
  history.replaceState(null, '', `#${Object.entries(state).map(([k, v]) => `${k}=${v}`).join('&')}`);
}

// --- Map ----------------------------------------------------------------------------------------

const map = L.map('map', { zoomControl: false, maxZoom: 20, worldCopyJump: true }).setView(app.center, 11);
L.control.zoom({ position: 'bottomright' }).addTo(map);
L.control.scale({ imperial: false }).addTo(map);
map.attributionControl.addAttribution('Roads and cameras: <a href="https://www.digitraffic.fi/en/">Fintraffic / digitraffic.fi</a>, stations: <a href="https://en.ilmatieteenlaitos.fi/open-data">FMI</a> (CC BY 4.0)');

const cameras = createCameraLayer((camera) => app.openCamera(camera));
const traffic = createTrafficLayer();
const stations = createLabelLayer(map);
const grid = createLabelLayer(map);
const places = createPlacesLayer();
const airfields = createAirfieldLayer();
const zones = createZoneLayer();
const imagery = createImageryLayer(map);
const radar = createRadar(map, ({ time, index, playing, state }) => {
  const ago = Math.round((Date.now() - time) / 60000);
  $('radar-time').value = String(index);
  $('radar-play').textContent = playing ? 'Pause' : 'Play';
  $('radar-label').textContent = `${formatClock(time)}, ${state === 'error' ? 'no image' : `${ago} min ago`}`;
});
const routeLayer = createRouteLayer(map, (points) => setRoute(points));
const area = createAreaLayer(map, (center) => setArea(center));

const overlayLayers = {
  cameras: cameras.layer, traffic: traffic.layer, stations: stations.layer, grid: grid.layer, radar: radar.layer, places: places.layer,
  airfields: airfields.layer, zones: zones.layer, imagery: imagery.layer,
  ...Object.fromEntries(Object.keys(TILE_OVERLAYS).map((key) => [key, createTileOverlay(key)])),
};

let basemap = null;
function setBasemap(key) {
  app.base = key;
  basemap?.remove();
  basemap = createBasemap(key).addTo(map);
  basemap.setZIndex(1);
  // One missing tile is normal; a map mode that draws nothing at all needs explaining.
  let drawn = false;
  let failed = 0;
  basemap.on('tileload', () => { drawn = true; setNotice('basemap', null); });
  basemap.on('tileerror', () => { if (++failed >= 4 && !drawn) setNotice('basemap', `The “${BASEMAPS[key].label}” map is not loading here. Try another map mode.`); });
  setNotice('basemap', null);
}

function setLayer(key, on) {
  app.layers[on ? 'add' : 'delete'](key);
  if (on) overlayLayers[key].addTo(map);
  else overlayLayers[key].remove();
  const box = $(`layer-${key}`);
  if (box) box.checked = on;
  if (key === 'grid' && on) updateGrid();
  // Both show rain, in different colours, so only one of them makes sense at a time.
  const other = { radar: 'rainDay', rainDay: 'radar' }[key];
  if (on && other && app.layers.has(other)) setLayer(other, false);
  if (key === 'radar') $('radar-bar').hidden = !on;
  if (key === 'rainDay') $('rain-legend').hidden = !on;
  saveState();
}

function focus(point) {
  showMapOnPhone();
  map.setView(point, Math.max(map.getZoom(), 14));
}

map.on('click', (event) => {
  const { lat, lng } = event.latlng.wrap();
  if (app.route.drawing) return setRoute([...app.route.points, { lat, lon: lng }]);
  const box = L.popup({ closeButton: false }).setLatLng(event.latlng);
  box.setContent(el('div', { class: 'popup' }, el('div', {}, `${lat.toFixed(5)}, ${lng.toFixed(5)}`),
    el('button', { type: 'button', class: 'btn', onclick: () => { box.remove(); setArea({ lat, lon: lng }); } }, 'Research this area'),
    !app.route.points.length && el('button', { type: 'button', class: 'btn', onclick: () => { box.remove(); setDrawing(true); setRoute([{ lat, lon: lng }]); } }, 'Start a route here')));
  return box.openOn(map);
});

// --- Loading ------------------------------------------------------------------------------------

const draw = {
  cameras: (data) => cameras.set(data),
  traffic: (data) => traffic.set(data),
  stations: () => drawStations(),
  observations: () => drawStations(),
  places: () => drawPlaces(),
  imagery: (data) => imagery.set(data.images),
};
// FMI's stations come first: there are fewer of them, so they would otherwise be crowded out.
const drawStations = () => stations.set(stationLabels(['observations', 'stations'].flatMap((key) => app.sources[key].data || []), app.metric));
const drawPlaces = () => {
  const data = app.sources.places.data;
  places.set((data?.places || []).filter((p) => app.categories.has(p.category)));
  airfields.set(data?.airfields || []);
};

const requests = {};
const loadLocalSoon = debounce(() => Object.keys(LOCAL).forEach((key) => load(key)), 500);
async function load(key, { quiet = false } = {}) {
  requests[key]?.abort();
  const request = requests[key] = new AbortController();
  const source = app.sources[key];
  if (!quiet) {
    Object.assign(source, { state: 'loading', error: null });
    panel.renderSource(key);
  }
  try {
    const data = await (NATIONAL[key] || LOCAL[key])(request.signal);
    if (request.signal.aborted) return;
    Object.assign(source, { state: 'ready', data, error: null });
    draw[key]?.(data);
  } catch (error) {
    if (request.signal.aborted) return;
    console.error(`Loading ${key} failed`, error);
    // A failed background refresh keeps what is on screen; every reading carries its own time.
    if (quiet && source.state === 'ready') return;
    Object.assign(source, { state: 'error', error: error.message });
  }
  panel.renderSource(key);
}

function setArea(center, radius = app.radius, name = null) {
  if (!validPoint(center.lat, center.lon)) return;
  app.center = { lat: center.lat, lon: center.lon };
  app.radius = radius;
  app.placeName = name;
  $('radius').value = String(radius / 1000);
  $('area-point').textContent = `${center.lat.toFixed(4)}, ${center.lon.toFixed(4)}`;
  area.set(app.center, radius);
  area.fit();
  saveState();
  // Drop the old area's places so they are never shown for the new one.
  app.sources.places.data = null;
  drawPlaces();
  // Marked as loading at once, but fetched after a moment, so that quick changes cause one request.
  Object.keys(LOCAL).forEach((key) => {
    requests[key]?.abort();
    app.sources[key].state = 'loading';
  });
  loadLocalSoon();
  panel.render();
}

let gridRequest;
const updateGrid = debounce(async () => {
  if (!app.layers.has('grid')) return;
  gridRequest?.abort();
  const { signal } = gridRequest = new AbortController();
  const size = map.getSize();
  const steps = [1, 3, 5, 7].map((n) => n / 8);
  const points = steps.flatMap((y) => steps.map((x) => {
    const { lat, lng } = map.containerPointToLatLng([size.x * x, size.y * y]).wrap();
    return { lat: Number(lat.toFixed(3)), lon: Number(lng.toFixed(3)) };
  })).filter((p) => validPoint(p.lat, p.lon));
  try {
    const temperatures = await fetchTemperatures(points, signal);
    if (signal.aborted) return;
    grid.set(gridLabels(temperatures));
    setNotice('grid', null);
  } catch (error) {
    if (!signal.aborted) setNotice('grid', `The temperature grid did not load: ${error.message}.`);
  }
}, 700);
map.on('moveend', updateGrid);

// --- Saved areas ----------------------------------------------------------------------------------

function keepSaved() {
  app.comparison = { state: 'idle', forecasts: [] };
  if (!store.set('saved', app.saved)) flash('This browser does not allow saving.');
  panel.render('saved');
}
function saveArea(name) {
  app.saved.push({ name: name || `${app.center.lat.toFixed(3)}, ${app.center.lon.toFixed(3)}`, ...app.center, radius: app.radius, activity: app.activity });
  keepSaved();
}
function deleteSaved(index) {
  app.saved.splice(index, 1);
  keepSaved();
}
async function compareSaved() {
  app.comparison = { state: 'loading', forecasts: [] };
  panel.render('saved');
  const areas = app.saved.slice();
  const results = await Promise.allSettled(areas.map((saved) => fetchForecast(saved)));
  app.comparison = { state: 'ready', forecasts: areas.map((saved, i) => ({ area: saved, forecast: results[i].value || null })) };
  panel.render('saved');
}
function openSaved(saved) {
  if (Object.hasOwn(ACTIVITIES, saved.activity)) setActivity(saved.activity);
  setArea(saved, saved.radius, saved.name);
}

// --- Route ----------------------------------------------------------------------------------------

function drawRoute() {
  const { points, drawing } = app.route;
  routeLayer.set(points);
  $('draw-bar').hidden = !drawing;
  $('draw-length').textContent = points.length > 1 ? formatDistance(routeLength(points)) : 'Click the map to add points';
  $('draw-undo').disabled = !points.length;
  $('draw').setAttribute('aria-pressed', String(drawing));
  $('map').classList.toggle('drawing', drawing);
  panel.render('route', 'along', 'summary');
}

function setRoute(points, name = app.route.name, keep = true) {
  Object.assign(app.route, { points, name, error: null, elevation: { state: points.length > 1 ? 'loading' : 'idle' } });
  if (keep) store.set('route', points.length ? { points, name } : null);
  drawRoute();
  elevationRequest?.abort();
  if (points.length > 1) loadElevationSoon();
}

let elevationRequest;
async function loadElevation() {
  elevationRequest?.abort();
  const { signal } = elevationRequest = new AbortController();
  const samples = sampleRoute(app.route.points, 100);
  if (!samples.length) return;
  app.route.elevation = { state: 'loading' };
  panel.render('route');
  try {
    const heights = await fetchElevations(samples, signal);
    if (signal.aborted) return;
    app.route.elevation = { state: 'ready', samples: samples.map((sample, i) => ({ ...sample, height: heights[i] })) };
  } catch (error) {
    if (signal.aborted) return;
    app.route.elevation = { state: 'error', error: error.message };
  }
  panel.render('route', 'summary');
}
const loadElevationSoon = debounce(() => loadElevation(), 900);

function setDrawing(on) {
  app.route.drawing = on;
  map.closePopup();
  if (on) showMapOnPhone();
  drawRoute();
}
function undoPoint() {
  setRoute(app.route.points.slice(0, -1));
}
/** Research the smallest circle that holds the whole route. */
function areaToRoute() {
  const { center, radius } = routeCircle(app.route.points);
  const km = RADII_KM.find((r) => r * 1000 >= radius);
  if (!km) flash(`The route is wider than the largest area, so only its middle ${2 * RADII_KM.at(-1)} km is covered.`);
  setArea(center, (km || RADII_KM.at(-1)) * 1000);
}
function clearRoute() {
  app.route.drawing = false;
  setRoute([], null);
}

async function importGpx(file) {
  try {
    const points = parseGpx(await file.text());
    app.route.drawing = false;
    setRoute(points, file.name.replace(/\.gpx$/i, ''));
    routeLayer.fit();
  } catch (error) {
    app.route.error = `Could not import ${file.name}: ${error.message}.`;
    panel.render('route');
  }
}

function exportGpx() {
  const name = app.route.name || 'Route';
  const url = URL.createObjectURL(new Blob([toGpx(app.route.points, name)], { type: 'application/gpx+xml' }));
  el('a', { href: url, download: `${name}.gpx` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// --- Drone zones ----------------------------------------------------------------------------------

async function importZones(file) {
  try {
    const parsed = parseZones(JSON.parse(await file.text()));
    app.zones = parsed;
    app.zoneFile = { name: file.name, time: Date.now() };
    app.zoneError = store.set('zones', { zones: parsed, file: app.zoneFile }) ? null : 'The zones are shown now, but the file is too big for this browser to remember. Import it again next time.';
    zones.set(parsed);
    setLayer('zones', true);
  } catch (error) {
    app.zoneError = `Could not import ${file.name}: ${error instanceof SyntaxError ? 'it is not a JSON file' : error.message}.`;
  }
  panel.render('drone');
}

function clearZones() {
  Object.assign(app, { zones: [], zoneFile: null, zoneError: null });
  store.set('zones', null);
  zones.set([]);
  panel.render('drone');
}

// --- Controls -------------------------------------------------------------------------------------

const notices = {};
function setNotice(key, message) {
  notices[key] = message;
  $('notice').replaceChildren(...Object.values(notices).filter(Boolean).map((text) => el('p', {}, text)));
}
let flashTimer;
function flash(message) {
  clearTimeout(flashTimer);
  setNotice('flash', message);
  flashTimer = setTimeout(() => setNotice('flash', null), 5000);
}

function toggleCategory(key) {
  app.categories[app.categories.has(key) ? 'delete' : 'add'](key);
  drawPlaces();
  panel.render('places', 'glance', 'along');
}

function setActivity(key) {
  const before = ACTIVITIES[app.activity].overlays;
  app.activity = key;
  $('activity').value = key;
  app.categories = new Set(ACTIVITIES[key].places);
  before.forEach((overlay) => setLayer(overlay, false));
  ACTIVITIES[key].overlays.forEach((overlay) => setLayer(overlay, true));
  saveState();
  drawPlaces();
  panel.render('glance', 'saved', 'outlook', 'conditions', 'places', 'drone', 'space', 'route', 'along', 'summary');
}

const option = (value, label, selected) => el('option', { value, selected }, label);

const tabs = [...document.querySelectorAll('[role="tab"]')];
function openTab(name, showPanel = true) {
  for (const tab of tabs) {
    const active = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    $(tab.getAttribute('aria-controls')).hidden = !active;
  }
  if (showPanel) setPanel(true);
}

function setLayerMenu(open) {
  $('layer-menu').hidden = !open;
  $('layers').setAttribute('aria-expanded', String(open));
}

function buildControls() {
  const activity = $('activity');
  activity.append(...Object.entries(ACTIVITIES).map(([key, a]) => option(key, a.label, key === app.activity)));
  activity.addEventListener('change', () => setActivity(activity.value));

  const radius = $('radius');
  radius.append(...RADII_KM.map((km) => option(String(km), `${km} km`, km * 1000 === app.radius)));
  radius.addEventListener('change', () => setArea(app.center, Number(radius.value) * 1000, app.placeName));

  $('basemaps').append(...Object.entries(BASEMAPS).map(([key, base]) => el('label', {},
    el('input', { type: 'radio', name: 'base', value: key, checked: key === app.base, onchange: () => { setBasemap(key); saveState(); } }), el('span', {}, base.label))));

  const groups = Object.groupBy(Object.entries({ ...DATA_OVERLAYS, ...TILE_OVERLAYS }), ([, layer]) => layer.group);
  for (const [name, layers] of Object.entries(groups)) {
    $('overlays').append(el('fieldset', {}, el('legend', {}, name), layers.map(([key, layer]) => el('label', { class: 'check' },
      el('input', { type: 'checkbox', id: `layer-${key}`, checked: app.layers.has(key), onchange: (e) => setLayer(key, e.target.checked) }), layer.label))));
  }

  const metric = $('metric');
  metric.append(...Object.entries(STATION_METRICS).map(([key, m]) => option(key, m.label, key === app.metric)));
  metric.addEventListener('change', () => {
    app.metric = metric.value;
    saveState();
    drawStations();
  });

  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => openTab(tab.dataset.tab));
    tab.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step) return;
      const next = tabs[(i + step + tabs.length) % tabs.length];
      openTab(next.dataset.tab);
      next.focus();
    });
  });

  $('radar-time').max = String(STEPS);
  $('radar-time').addEventListener('input', () => radar.seek(Number($('radar-time').value)));
  $('radar-play').addEventListener('click', radar.togglePlay);
  const swatch = (color) => el('i', { style: `background:${color}` });
  $('radar-legend').append(LEGENDS.radar.from, el('span', { class: 'ramp' }, LEGENDS.radar.colors.map(swatch)), LEGENDS.radar.to);
  $('rain-legend').append('Rain in 24 h', ...LEGENDS.rainDay.steps.map(([label, color]) => el('span', { class: 'legend' }, swatch(color), label)));

  $('layers').addEventListener('click', () => setLayerMenu($('layer-menu').hidden));
  $('layers-close').addEventListener('click', () => setLayerMenu(false));
  $('draw').addEventListener('click', () => {
    if (!app.route.drawing) openTab('plan', false);
    setDrawing(!app.route.drawing);
  });
  $('draw-undo').addEventListener('click', undoPoint);
  $('draw-done').addEventListener('click', () => {
    setDrawing(false);
    openTab('plan');
  });
  $('panel-toggle').addEventListener('click', () => setPanel(document.body.classList.contains('panel-hidden')));
  $('locate').addEventListener('click', () => {
    if (!navigator.geolocation) return flash('This browser cannot tell where you are.');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setArea({ lat: coords.latitude, lon: coords.longitude }),
      () => flash('Your location is not available. Allow it in the browser, or search for a place.'),
      { timeout: 15000 },
    );
  });
  $('share').addEventListener('click', async () => {
    try {
      const { points } = app.route;
      await navigator.clipboard.writeText(shareLink());
      flash(routeFitsLink() ? 'Link copied, with the route.' : points.length > 1 ? 'Link copied without the route, which is too long for a link. Export it as GPX instead.' : 'Link copied.');
    } catch {
      flash('Could not copy. The link is in the address bar.');
    }
  });

  const results = $('results');
  const choose = (place) => {
    results.replaceChildren();
    setArea(place, app.radius, place.name?.split(',')[0]);
  };
  $('search').addEventListener('submit', async (event) => {
    event.preventDefault();
    const query = $('query').value.trim();
    if (!query) return;
    const point = parseCoordinates(query);
    if (point) return choose(point);
    results.replaceChildren(el('p', {}, 'Searching…'));
    try {
      const found = await searchPlace(query);
      if (found.length) results.replaceChildren(...found.map((place) => el('button', { type: 'button', onclick: () => choose(place) }, place.name)));
      else results.replaceChildren(el('p', {}, 'Nothing found. Try another name, or coordinates such as 60.17, 24.94.'));
    } catch (error) {
      results.replaceChildren(el('p', {}, `The search did not work: ${error.message}.`));
    }
  });
  document.addEventListener('click', (event) => { if (!$('search').contains(event.target)) results.replaceChildren(); });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      results.replaceChildren();
      setLayerMenu(false);
      if (app.route.drawing) setDrawing(false);
    }
    if (event.key === '/' && !event.target.closest('input, select, textarea')) {
      event.preventDefault();
      $('query').focus();
    }
  });
}

const routeFitsLink = () => app.route.points.length > 1 && app.route.points.length <= MAX_LINK_POINTS;
const shareLink = () => location.href + (routeFitsLink() ? `&p=${encodeURIComponent(encodeRoute(app.route.points))}` : '');

function setPanel(open) {
  if (open !== document.body.classList.contains('panel-hidden')) return;
  document.body.classList.toggle('panel-hidden', !open);
  $('panel-toggle').setAttribute('aria-expanded', String(open));
  $('panel-toggle').textContent = open ? 'Hide panel' : 'Show panel';
  map.invalidateSize();
}
const showMapOnPhone = () => { if (matchMedia('(max-width: 760px)').matches) setPanel(false); };

// --- Start ----------------------------------------------------------------------------------------

const panel = createPanel(app);
buildControls();
setBasemap(app.base);
zones.set(app.zones);
[...app.layers].forEach((key) => setLayer(key, true));
Object.keys(NATIONAL).forEach((key) => load(key));
setArea(app.center);
if (sharedRoute.length) {
  const own = app.route.points.length > 1;
  setRoute(sharedRoute, null, !own);
  if (own) flash('This is the route from the link. Your own route comes back when you reload, unless you change this one.');
} else setRoute(app.route.points);

window.addEventListener('hashchange', () => location.reload());

let lastRefresh = Date.now();
function refresh() {
  if (!document.hidden) radar.refresh();
  if (document.hidden || Date.now() - lastRefresh < REFRESH_MS) return;
  lastRefresh = Date.now();
  ['stations', 'observations', 'traffic', 'forecast', 'kp'].forEach((key) => load(key, { quiet: true }));
  for (const [key, layer] of Object.entries(TILE_OVERLAYS)) if (layer.refresh && app.layers.has(key)) overlayLayers[key].setParams({ _t: lastRefresh });
}
setInterval(refresh, 30000);
document.addEventListener('visibilitychange', refresh);
