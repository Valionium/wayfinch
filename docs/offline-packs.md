# Preparing a ride by stage

Open **Trip → Get ready offline → Places by stage**. Each button names a gap in
route kilometres. A download uses the same verified place packs as full preparation.
A pack can cover more than one day. The next request skips packs already saved,
even when the two days overlap. For hours Wayfinch runs the local calculation
again. A patch does not change the date of the last full update, move a stage
finish, send weather coordinates or fetch elevation.

The full route manifest stays with the trip. Only gaps inside the chosen
stretch's 20 km search corridor cause new tile requests. A missing country,
an unavailable pack or a damaged local record can leave a gap even after a
retry. If a pack version has been retired, use the full update. Wayfinch
keeps the previous data until the replacement is complete.

The byte count sums the manifest's uncompressed file sizes once per active
pack. It excludes any replacement being staged, generated opening hours and
the browser's database overhead. The browser gives an estimate for the whole
site. Space used by other data on the same origin can affect that estimate.

## Test before leaving

1. Open the route and check the end date of the weather and any partial rows.
2. Disable mobile data and Wi-Fi, then use **Check again without downloading**.
   Wayfinch reads local records and asks the current worker whether the files
   of this build are present. The browser reports network status. This screen
   cannot change the device's flight mode or guarantee that storage will persist.
3. While still offline, close and reopen the app. Open the planned day, map,
   packing list and En route. Check the stage you will use first.
4. Reconnect for any missing downloads. A saved track and place markers
   work without the optional street background.

## Street backgrounds

The current Leaflet layer requests visible street tiles only after the rider
chooses it. The [OSMF tile policy](https://operations.osmfoundation.org/policies/tiles/)
forbids prefetching areas from the standard service. The [OSM data licence](https://www.openstreetmap.org/copyright)
covers reuse of the underlying data with attribution and licensing duties.

### Optional offline streets for one stage

The local trial covers a small area around Oakham in Rutland, England.
In **Trip → Route map**, choose a day, open **Offline streets** and tap
**Check availability**. A single-day track already has a stage selected.
The check requests one index for the pilot, without coordinates. The GPX
stays on this device. Saving requests files for areas of roughly 2.7 by
2.2 km, revealing an approximate corridor to the data host. The figure on
the button counts compressed payload bytes, excluding the small index,
transport headers and database overhead.

The stage downloads only on **Save** or **Resume**. Cancel or close the
map to interrupt it. Reopen the day to see the remaining bytes or delete
just that day's map. Each day has independent copies. The app verifies the
length, SHA-256 digest and geometry of each saved file, including after a
restart. An incomplete map stays hidden. Free up space if needed, then
resume. A retired archive or changed stage may require deleting the
affected map and checking again. Replacing the route clears its maps.

The simple street diagram uses the map's existing Leaflet renderer. Orange
marks main roads, grey marks local roads, brown marks paths and blue marks
waterways. It includes no street labels or access instructions. Road
geometry alone cannot establish that a path is open or suitable for cycling.
Choosing the online layer temporarily covers the diagram. The existing
track, markers and profile remain usable independently.

### Build and check the local pilot

Use the [Geofabrik Rutland extract](https://download.geofabrik.de/europe/united-kingdom/england/rutland.html)
and verify its published checksum. Its underlying and derived data are
© OpenStreetMap contributors, available under the
[Open Database Licence 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
Keep the index, credits and licence with the files. Check that the selected
rectangle is fully inside the source polygon before generating the archive.
The builder groups existing ways and omits cells with no roads. It cannot
infer missing source coverage from the presence of a road.

Run these commands from the repository with Node 24 and osmium-tool.
Replace the example date with the day of the source replication timestamp.

```sh
osmium fileinfo -g header.option.osmosis_replication_timestamp pipeline/in/rutland.osm.pbf
osmium tags-filter pipeline/in/rutland.osm.pbf w/highway w/waterway -o pipeline/in/rutland-ways.osm.pbf
osmium export pipeline/in/rutland-ways.osm.pbf -f geojsonseq -o pipeline/in/rutland.geojsonseq
node pipeline/streets.ts pipeline/in/rutland.geojsonseq pipeline/out/uk-pilot 2026-12-31 -0.76 52.64 -0.6 52.70
node tools/street-pilot.mjs
```

Open the printed localhost address with a GPX in the pilot area. This copy
uses the local server as its data host. The server serves the street files
separately so installing the app cannot prefetch them. After saving, stop
the server and reload the page to check the map offline. For another session
use a fresh origin or the same server to retain the browser's saved data.

The trial on the 31 December 2026 extract uses 12 cells. The 3.3 km
Stamford Road track needs eight (62,505 bytes). The 0.7 km Alsthorpe Road
track needs four (47,395 bytes). Coverage stops at the edge of the pilot.
The client rejects incomplete corridors, more than 128 cells, individual
files over 1 MB and stages over 12 MB. The regular app expects the index
at `/streets/v1/index.json` and immutable `<sha256>.bin` files on its
configured data host. Serve the gzip files as binary without HTTP content
encoding. The weekly place build does not publish this trial. Verify data
hosting, preservation during each weekly update and privacy wording before
public rollout.

### Local sizing exercise

The following estimates use only the two repository tracks. No street tiles
were downloaded. The model covers a 2 km radius on each side of the line.
Project the points onto a Web Mercator tile grid for each zoom from 8 to the
given maximum. Sample each segment at most 0.1 tile apart. Count each cell
that meets a sample disc once per zoom. For a conservative approximation
use the larger local scale at the two ends of the segment, plus 0.05 tile of
padding. The two assumed payload sizes show sensitivity to compression and
detail. Actual vector archives, indexes, fonts and styles will differ.

| Test track | Max zoom | Distinct cells | At 20 KiB per cell | At 50 KiB per cell |
|---|---:|---:|---:|---:|
| Heidelberg–Strasbourg | 14 | 608 | 11.9 MiB | 29.7 MiB |
| Heidelberg–Strasbourg | 15 | 1,901 | 37.1 MiB | 92.8 MiB |
| Heidelberg–Strasbourg | 16 | 6,548 | 127.9 MiB | 319.7 MiB |
| Multi-day 800 | 14 | 2,807 | 54.8 MiB | 137.1 MiB |
| Multi-day 800 | 15 | 8,787 | 171.6 MiB | 429.1 MiB |
| Multi-day 800 | 16 | 30,029 | 586.5 MiB | 1,466.3 MiB |

These estimates describe a different, multizoom format. The street pilot
stores each line once and renders it at any zoom.
