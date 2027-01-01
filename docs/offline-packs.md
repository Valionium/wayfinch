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

Regional street packs are available for local testing. They are separate
from the published place packs. Building the app does not publish streets.
In **Trip → Route map**, choose a day, open **Offline streets** and tap
**Check availability**. A single-day track already has a stage selected.
This fetches a catalogue and small lists of available cells for the areas
along that day. Both checking and saving can reveal approximate areas to
the data host. The GPX stays on the device. Only saving or resuming fetches
the street geometry. The size on the button counts compressed payload bytes,
excluding indexes, transport headers and database overhead.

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

### Build and check regional streets

The local build uses OpenStreetMap ways from [Geofabrik](https://download.geofabrik.de/).
Keep the attribution and licence in `streets/v1/index.json` with the data.
The extracts and derived database are © OpenStreetMap contributors,
[Open Database Licence 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

| Input | Geofabrik extract | Coverage to check |
| --- | --- | --- |
| GB | europe/united-kingdom | England, Scotland, Wales, Northern Ireland |
| IE | europe/ireland-and-northern-ireland | Republic of Ireland and Northern Ireland |
| PT | europe/portugal | Portugal |
| ES | europe/spain | Spain |
| IC | africa/canary-islands | Canary Islands |
| IT | europe/italy | Italy |

Use a fresh staging directory outside the site. Download the matching
`.poly` and dated `.osm.pbf` for each input, verify the published file
checksums and name each pair after its input code. Use matching replication
dates. For a UK and Ireland build use only `GB IE` in the loop. Run in Bash
with osmium-tool and Node 24 from the repository root.

```sh
set -euo pipefail
stage=/path/to/staging
parts=()
for code in GB IE PT ES IC IT; do
  base="$stage/$code"
  stamp=$(osmium fileinfo -g header.option.osmosis_replication_timestamp "$base.osm.pbf")
  osmium tags-filter "$base.osm.pbf" w/highway w/waterway -o "$base-ways.osm.pbf"
  osmium export -i sparse_mem_array --geometry-types=linestring -f geojsonseq "$base-ways.osm.pbf" |
    node pipeline/street-regions.ts partition "$base-parts" "$code" "${stamp:0:10}" "$base.poly" -
  parts+=("$base-parts")
done
node pipeline/street-regions.ts pack "$stage/out" "${parts[@]}"
node pipeline/check-streets.ts "$stage/out"
node tools/street-pilot.mjs --source="$stage/out"
```

Discard the affected intermediate directory if either command in its pipe
fails. The builder keeps only cells fully within an extract outline.
The first source with roads wins overlaps. A roadless neighbour inside
the outline may be marked with a fifth entry field of zero. It can only
serve as a margin beside a track, for example along a coast. Every cell
on the track itself must have roads or paths. Missing cells, including
at an extract boundary, still block the download. The app requires the
whole corridor, at most 128 cells,
1 MB per compressed cell and 12 MB per stage. The verification command
checks every block, compressed cell, offset, digest and geometry.

Open the printed localhost address with a GPX. Save one day, stop the
server and reload to check the map offline. Keep the same origin to retain
the browser's saved data. Local preview serves the street files separately
so installing the app cannot prefetch them.

For a future release, serve `/streets/v1/index.json` with revalidation.
Each block of up to 8 × 8 cells has an immutable `<sha256>.json` index
and a `<sha256>.bin` archive. The app asks for individual gzip members
by HTTP byte range. The data host must allow cross-origin GETs, return
206 and exact bytes, and never apply HTTP content encoding to the binary.
Upload immutable files before switching the index. Retain older hashes
for interrupted downloads. The weekly place job does not publish or
preserve these files. Verify hosting, retention, privacy and real devices
before any public release.

### Build and check the small Rutland pilot

The original single-file-per-cell format still works without range support.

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
The same stage limits apply to both formats.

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
