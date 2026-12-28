# Area Research Map

Pick an area and an activity; the map gathers what is known about it. Static files, no build step.

| Data | Source | Coverage |
| --- | --- | --- |
| Road cameras, road weather, traffic notices and speeds, road conditions, ploughs, trains, ships | Fintraffic / digitraffic.fi | Finland |
| Forecast | Open-Meteo, then the Finnish Meteorological Institute (Nordic area), then MET Norway | World |
| Temperature grid | Open-Meteo | World |
| Elevation, line of sight | Mapterhorn (in Finland the National Land Survey's 2 m ground model), then Open-Meteo, then Terrain Tiles on AWS | World |
| Hill shading, steep slopes | Mapterhorn, painted in the browser by `js/terrain.js` | World |
| Weather stations, rain radar | Finnish Meteorological Institute | Finland |
| Air quality and pollen | Open-Meteo with CAMS data, and FMI's stations | World, Finland |
| Sea level, waves, water temperature | Finnish Meteorological Institute | Finnish coast |
| Defibrillators, hospitals, pharmacies, rescue points | OpenStreetMap (Postpass, then Overpass at Private.coffee) | World |
| Lightning, last 6 h | Finnish Meteorological Institute | Northern Europe |
| Radiation | STUK, through the Finnish Meteorological Institute's open data | Finland |
| Earthquakes | U.S. Geological Survey | World |
| Phone numbers | `EMERGENCY_NUMBERS` in `js/config.js`, checked on the official pages in December 2026 | Finland |
| Lake ice, surface water temperature, water levels | Finnish Environment Institute (Syke) | Finland |
| Places | OpenStreetMap (Postpass, then Overpass at Private.coffee) and LIPAS, merged | World, Finland |
| Departures and stops | Transitous. Its rules: open source, not commercial, contact details on the page (Area tab), a link to its sources | World |
| Airfields | OpenStreetMap (Postpass, then Overpass at Private.coffee) | World |
| Routes along paths | OpenStreetMap from the same servers; the way is found in the browser by `js/paths.js` | World |
| Underfoot and lighting on a route | OpenStreetMap from the same servers, only the ways next to the route; read in the browser by `js/journey.js` | World |
| Weather on the way | The same three forecast sources, read at up to five places on the route | World |
| Trails and tracks | LIPAS, Waymarked Trails | Finland, world |
| Place search and names | Nominatim, then Photon | World |
| News | GDELT, with links to news searches | World |
| Public posts, on request | Mastodon | World |
| Events | Linked Events | Helsinki region |
| Articles | Wikipedia, then Wikidata | World |
| Radio | Radio Browser | World |
| Pictures | Sentinel-2 (Earth Search), NASA GIBS, iNaturalist, Panoramax | World |
| Kp index | NOAA | World |
| Open drone and aerial imagery | OpenAerialMap, saved in `data/imagery.json` | Finland |
| Drone zones | A GeoJSON or ED-269 file the user imports | The file |

- Map modes, layers, place types and activity limits: `js/config.js`
- One function per data source: `js/sources.js`
- Things that move: `js/live.js`. News, radio, pictures and articles: `js/media.js`. Both load only while somebody looks at them, see `ON_DEMAND` in `js/app.js`
- Share link: `js/share.js` (what goes in and how it is checked), `js/share-dialog.js`. A camera, imagery or satellite picture in a link opens once its source has loaded, see `showShared` in `js/app.js`
- Satellite picture of the area: `js/scene.js` reads a piece of the Sentinel-2 file with geotiff.js
- Measuring: `js/measure.js`. The line of sight uses ground heights from the elevation sources
- Printable report: `js/report.js`, with the `.reporting` styles
- Search box: `js/find.js` finds the page's own sections, layers and map modes; extra search words are in `FEATURE_WORDS` in `js/config.js`
- Saved areas: `js/packs.js`, drawn by `js/saved-map.js`
- Road stations: `createReadings` in `js/sources.js` asks for the few in sight one by one, because the answer for all of them is 7 MB to unpack
- A new file in `js/` goes into both `sw.js` and the `modulepreload` list in `index.html`; the tests check both
- Comparing two maps or satellite dates: `js/compare.js`; the right side is a map pane that is cut off at the divider
- Pins from the keyboard: `js/pins.js`: one Tab stop, arrow keys between pins, Enter opens and Escape comes back
- Round trips: `js/loops.js`, on the same paths as drawn routes (`js/paths.js`)
- Recording tracks: `js/tracks.js`; they are kept in this browser and are part of the backup file
- Following a route on the move: `js/follow.js`, with the position from `js/position.js`, which team sharing uses too
- Height curves: `js/contours.js`, from the same heights as the hill shading in `js/terrain.js`
- Offline use: `sw.js` and `js/offline.js`. New files must be listed in `sw.js`; a test checks this
- What each tab shows, and in which order: `LAYOUT` in `js/panel.js`
- Rain radar timeline: `js/radar.js`
- Team: `js/net.js` (PeerJS connections), `js/secret.js` (encryption), `js/team.js` (who is here), `js/log.js` (what is shared), `js/teamwork.js` and `js/team-panel.js` (the app's side)
- Route maths and GPX: `js/route.js`
- What a route is like on the way (surfaces, arrival times): `js/journey.js`, shown by `js/journey-panel.js`
- Refresh the imagery list: `node map/tools/update-imagery.mjs`
- The place servers lock out heavy users, so `fetchPlaces` remembers answers and waits when told to
- Tests: `node --test map/tests/*.mjs`
- Try it locally: `python3 -m http.server` in the repository root, then open `/map/`

Offline, the map shows the parts looked at before and the last answer of each source. Map pictures are never downloaded ahead, because OpenStreetMap's tile rules forbid that. Instead, "Save this area" (Area tab) stores map data within 10 km: paths, water and names from Postpass, places, and ground heights from Mapterhorn, which allows it. The page then draws its own map from them and finds routes in them.

Saved areas, notes, the route, recorded tracks, imported zones, the last team and the map key are kept in the browser's local storage. The Area tab exports and imports areas, notes, the route and tracks.

## Team

One browser hosts and the others connect to it; when it goes, another takes over. The design follows `msgroom` in aleksiklasila.github.io. The secret in the invite link gives both the meeting point's name and the AES-GCM key, so PeerJS's public connection server never sees anything readable.

- Anyone with the link is fully trusted: they can read everything, and could pose as another member.
- There is no relay (TURN) server, so two strict networks may not reach each other. Add one to `ICE_SERVERS` in `js/config.js`.
- After any change to the messages, raise the number in `PREFIX` in `js/net.js`.

## Later: needs a scheduled job

These sources do not let web pages read them (no CORS header), or need a key that must stay secret. A scheduled GitHub Action could fetch them and save small JSON files in `data/`, which the page would then read. Nothing here is set up.

| What | Source | How often | Notes |
| --- | --- | --- | --- |
| Official weather warnings (Finland) | `alerts.fmi.fi` CAP feed | 15–30 min | Has areas, so they can be drawn on the map. CC BY 4.0. Now only a link on the Area tab |
| Weather warnings (Europe) | `feeds.meteoalarm.org` | 30 min | Same idea, by country |
| Local news in Finnish | Yle RSS, main and regional, for example `yle.fi/rss/t/18-146831/fi` | 15–30 min | Now only a search link. Check Yle's terms for republishing |
| Open drone imagery list | OpenAerialMap | Monthly | `tools/update-imagery.mjs` does this by hand now |
| Aircraft positions | adsb.fi (works, no CORS), airplanes.live (key) | - | Too live for saved files: would need a small server |
| Finnish photo and museum archives | Finna | - | Refused automated requests when tried |

## Aggregators looked at

| Aggregator | Verdict |
| --- | --- |
| Transitous, Postpass, Wikidata, Linked Events, Panoramax, Open-Meteo Air Quality, FMI open data, Syke hydrology | In use |
| CityBikes | Works. Worth adding in spring: the Helsinki stations were all empty in December |
| GBIF | Works, but its recent photos are mostly the iNaturalist ones that are already here |
| NASA EONET | Works, but slow (9 s) and mostly storms far away |
| QLever | Works. A possible third source of OpenStreetMap places, up to two weeks old |
| OpenAQ, WAQI, IQAir | Need a key, and add little to the above |

The code is under the MIT licence in the repository's `LICENSE`. Libraries in `vendor/` keep their own licences, and the data keeps the terms of its sources.

Leaflet 1.9.4 and Leaflet.markercluster 1.5.3, PeerJS 1.5.5, qrcode-generator 2.0.4 and geotiff.js 3.0.5 are bundled in `vendor/`.
