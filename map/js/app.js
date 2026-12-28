// Ties state, sources, map layers and the panel together.
import { ACTIVITIES, BASEMAPS, DATA_OVERLAYS, DEFAULT_AREA, DEFAULT_LAYERS, RADII_KM, STATION_METRICS, TILE_OVERLAYS } from './config.js';
import { createCameraViewer } from './camera.js';
import {
  createAirfieldLayer, createAreaLayer, createBasemap, createCameraLayer, createImageryLayer, createLabelLayer,
  createPlacesLayer, createTileOverlay, createTrafficLayer, createZoneLayer, gridLabels, stationLabels,
} from './layers.js';
import { createPanel } from './panel.js';
import { fetchCameras, fetchForecast, fetchImagery, fetchPlaces, fetchStations, fetchTemperatures, fetchTraffic, searchPlace } from './sources.js';
import { debounce, el, parseCoordinates, store, validPoint } from './util.js';
import { parseZones } from './zones.js';

const $ = (id) => document.getElementById(id);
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

const NATIONAL = { cameras: fetchCameras, stations: fetchStations, traffic: fetchTraffic, imagery: fetchImagery };
const LOCAL = {
  forecast: (signal) => fetchForecast(app.center, signal),
  places: (signal) => fetchPlaces(app.center, app.radius, signal),
};

const savedZones = store.get('zones', null);
const app = {
  ...readState(),
  sources: Object.fromEntries(Object.keys({ ...NATIONAL, ...LOCAL }).map((key) => [key, { state: 'idle', data: null, error: null }])),
  zones: savedZones?.zones || [],
  zoneFile: savedZones?.file || null,
  zoneError: null,
  get shownImage() { return imagery.shownId; },
  load, setArea, focus, importZones, clearZones, toggleCategory,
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
map.attributionControl.addAttribution('Roads and cameras: <a href="https://www.digitraffic.fi/en/">Fintraffic / digitraffic.fi</a> (CC BY 4.0)');

const cameras = createCameraLayer((camera) => app.openCamera(camera));
const traffic = createTrafficLayer();
const stations = createLabelLayer(map);
const grid = createLabelLayer(map);
const places = createPlacesLayer();
const airfields = createAirfieldLayer();
const zones = createZoneLayer();
const imagery = createImageryLayer(map);
const area = createAreaLayer(map, (center) => setArea(center));

const overlayLayers = {
  cameras: cameras.layer, traffic: traffic.layer, stations: stations.layer, grid: grid.layer, places: places.layer,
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
  saveState();
}

function focus(point) {
  showMapOnPhone();
  map.setView(point, Math.max(map.getZoom(), 14));
}

map.on('click', (event) => {
  const { lat, lng } = event.latlng.wrap();
  const box = L.popup({ closeButton: false }).setLatLng(event.latlng);
  box.setContent(el('div', { class: 'popup' }, el('div', {}, `${lat.toFixed(5)}, ${lng.toFixed(5)}`),
    el('button', { type: 'button', class: 'btn', onclick: () => { box.remove(); setArea({ lat, lon: lng }); } }, 'Research this area')));
  box.openOn(map);
});

// --- Loading ------------------------------------------------------------------------------------

const draw = {
  cameras: (data) => cameras.set(data),
  traffic: (data) => traffic.set(data),
  stations: (data) => stations.set(stationLabels(data, app.metric)),
  places: () => drawPlaces(),
  imagery: (data) => imagery.set(data.images),
};
const drawPlaces = () => {
  const data = app.sources.places.data;
  places.set((data?.places || []).filter((p) => app.categories.has(p.category)));
  airfields.set(data?.airfields || []);
};

const requests = {};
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

function setArea(center, radius = app.radius) {
  if (!validPoint(center.lat, center.lon)) return;
  app.center = { lat: center.lat, lon: center.lon };
  app.radius = radius;
  $('area-point').textContent = `${center.lat.toFixed(4)}, ${center.lon.toFixed(4)}`;
  area.set(app.center, radius);
  area.fit();
  saveState();
  // Drop the old area's places so they are never shown for the new one.
  app.sources.places.data = null;
  drawPlaces();
  Object.keys(LOCAL).forEach((key) => load(key));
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
  panel.render('places');
}

function setActivity(key) {
  const before = ACTIVITIES[app.activity].overlays;
  app.activity = key;
  app.categories = new Set(ACTIVITIES[key].places);
  before.forEach((overlay) => setLayer(overlay, false));
  ACTIVITIES[key].overlays.forEach((overlay) => setLayer(overlay, true));
  saveState();
  drawPlaces();
  panel.render('conditions', 'places');
}

const option = (value, label, selected) => el('option', { value, selected }, label);

function buildControls() {
  const activity = $('activity');
  activity.append(...Object.entries(ACTIVITIES).map(([key, a]) => option(key, a.label, key === app.activity)));
  activity.addEventListener('change', () => setActivity(activity.value));

  const radius = $('radius');
  radius.append(...RADII_KM.map((km) => option(String(km), `${km} km`, km * 1000 === app.radius)));
  radius.addEventListener('change', () => setArea(app.center, Number(radius.value) * 1000));

  $('basemaps').append(...Object.entries(BASEMAPS).map(([key, base]) => el('label', { class: 'check' },
    el('input', { type: 'radio', name: 'base', value: key, checked: key === app.base, onchange: () => { setBasemap(key); saveState(); } }), base.label)));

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
    if (app.sources.stations.data) draw.stations(app.sources.stations.data);
  });

  const tabs = [...document.querySelectorAll('[role="tab"]')];
  const selectTab = (tab) => tabs.forEach((t) => {
    t.setAttribute('aria-selected', String(t === tab));
    t.tabIndex = t === tab ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = t !== tab;
  });
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const next = tabs[(i + 1) % tabs.length];
      selectTab(next);
      next.focus();
    });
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
      await navigator.clipboard.writeText(location.href);
      flash('Link to this view copied.');
    } catch {
      flash('Could not copy. The link is in the address bar.');
    }
  });

  const results = $('results');
  const choose = (place) => {
    results.replaceChildren();
    setArea(place);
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
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') results.replaceChildren(); });
}

function setPanel(open) {
  document.body.classList.toggle('panel-hidden', !open);
  $('panel-toggle').setAttribute('aria-expanded', String(open));
  $('panel-toggle').textContent = open ? 'Hide panel' : 'Show panel';
  map.invalidateSize();
}
const showMapOnPhone = () => { if (matchMedia('(max-width: 760px)').matches) setPanel(false); };

// --- Start ----------------------------------------------------------------------------------------

const panel = createPanel($('area-sections'), app);
buildControls();
setBasemap(app.base);
zones.set(app.zones);
[...app.layers].forEach((key) => setLayer(key, true));
Object.keys(NATIONAL).forEach((key) => load(key));
setArea(app.center);

window.addEventListener('hashchange', () => location.reload());

let lastRefresh = Date.now();
function refresh() {
  if (document.hidden || Date.now() - lastRefresh < REFRESH_MS) return;
  lastRefresh = Date.now();
  ['stations', 'traffic', 'forecast'].forEach((key) => load(key, { quiet: true }));
  for (const [key, layer] of Object.entries(TILE_OVERLAYS)) if (layer.refresh && app.layers.has(key)) overlayLayers[key].setParams({ _t: lastRefresh });
}
setInterval(refresh, 30000);
document.addEventListener('visibilitychange', refresh);
