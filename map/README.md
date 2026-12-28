# Area Research Map

Pick an area and an activity; the map gathers what is known about it. Static files, no build step.

| Data | Source | Coverage |
| --- | --- | --- |
| Road cameras, road weather, traffic notices | Fintraffic / digitraffic.fi | Finland |
| Forecast, temperature grid, elevation | Open-Meteo | World |
| Weather stations, rain radar, backup forecast | Finnish Meteorological Institute | Finland |
| Places, airfields | OpenStreetMap (Overpass) | World |
| Kp index | NOAA | World |
| Open drone and aerial imagery | OpenAerialMap, saved in `data/imagery.json` | Finland |
| Drone zones | A GeoJSON or ED-269 file the user imports | The file |

- Map modes, layers, place types and activity limits: `js/config.js`
- One function per data source: `js/sources.js`
- What each tab shows, and in which order: `LAYOUT` in `js/panel.js`
- Rain radar timeline: `js/radar.js`
- Route maths and GPX: `js/route.js`
- Refresh the imagery list: `node map/tools/update-imagery.mjs`
- The place servers lock out heavy users, so `fetchPlaces` remembers answers and waits when told to
- Tests: `node --test map/tests/*.mjs`
- Try it locally: `python3 -m http.server` in the repository root, then open `/map/`

Saved areas, the route and imported zones are kept in the browser's local storage only.

Leaflet 1.9.4 and Leaflet.markercluster 1.5.3 are bundled in `vendor/`.
