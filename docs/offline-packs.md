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
A candidate for a separate experiment is a self-hosted regional extract from
[Protomaps](https://docs.protomaps.com/basemaps/downloads). Check the licence
of each layer, attribution, update cost, offline renderer and storage before
offering a pack. The user's track should stay on their device.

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

Measure a real, licensed pack for one day first, show its exact download size
and require a separate choice. Include interrupted downloads and low-storage
recovery in that experiment.
