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
- Team: `js/net.js` (PeerJS connections), `js/secret.js` (encryption), `js/team.js` (who is here), `js/log.js` (what is shared), `js/teamwork.js` and `js/team-panel.js` (the app's side)
- Route maths and GPX: `js/route.js`
- Refresh the imagery list: `node map/tools/update-imagery.mjs`
- The place servers lock out heavy users, so `fetchPlaces` remembers answers and waits when told to
- Tests: `node --test map/tests/*.mjs`
- Try it locally: `python3 -m http.server` in the repository root, then open `/map/`

Saved areas, notes, the route, imported zones, the last team and the map key are kept in the browser's local storage. The Area tab exports and imports areas, notes and the route.

## Team

One browser hosts and the others connect to it; when it goes, another takes over. The design follows `msgroom` in aleksiklasila.github.io. The secret in the invite link gives both the meeting point's name and the AES-GCM key, so PeerJS's public connection server never sees anything readable.

- Anyone with the link is fully trusted: they can read everything, and could pose as another member.
- There is no relay (TURN) server, so two strict networks may not reach each other. Add one to `ICE_SERVERS` in `js/config.js`.
- After any change to the messages, raise the number in `PREFIX` in `js/net.js`.

Leaflet 1.9.4 and Leaflet.markercluster 1.5.3, PeerJS 1.5.5 and qrcode-generator 2.0.4 are bundled in `vendor/`.
