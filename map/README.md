# Area Research Map

Pick an area and an activity; the map gathers what is known about it. Static files, no build step.

| Data | Source | Coverage |
| --- | --- | --- |
| Road cameras, road weather, traffic notices | Fintraffic / digitraffic.fi | Finland |
| Forecast, temperature grid | Open-Meteo | World |
| Rain radar | Finnish Meteorological Institute | Finland |
| Places, airfields | OpenStreetMap (Overpass) | World |
| Open drone and aerial imagery | OpenAerialMap, saved in `data/imagery.json` | Finland |
| Drone zones | A GeoJSON or ED-269 file the user imports | The file |

- Map modes, layers, place types and activity limits: `js/config.js`
- One function per data source: `js/sources.js`
- Refresh the imagery list: `node map/tools/update-imagery.mjs`
- Tests: `node --test map/tests/*.mjs`
- Try it locally: `python3 -m http.server` in the repository root, then open `/map/`

Leaflet 1.9.4 and Leaflet.markercluster 1.5.3 are bundled in `vendor/`.
