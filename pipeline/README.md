# The weekly place packs

The weekly job builds offline place data for fifteen countries. The published manifest records which countries actually have data and the date of each successful extract. The app downloads tiles along the rider's route. The optional [regional street build](../docs/offline-packs.md#build-and-check-regional-streets) runs separately.

## Checking the UK and neighbouring packs

The five additional jobs are `GB`, `IE`, `ES`, `PT` and `IT`. To test the UK first, set the manual country's input to `GB` and leave **Publish** unchecked. On Linux with Node 24 and osmium-tool, the local equivalent for the country archive is `node --max-old-space-size=12000 pipeline/country.ts GB --built-on YYYY-MM-DD`. Preserve the output's source date. Merge with `--no-state` for a completely local check.

Use the [United Kingdom extract](https://download.geofabrik.de/europe/united-kingdom.html) for England, Wales, Scotland and Northern Ireland. The [Ireland extract](https://download.geofabrik.de/europe/ireland-and-northern-ireland.html) includes both sides of the border. Membership in the national boundary decides which places enter each archive. The Isle of Man and the Channel Islands are outside these packs. Time zones distinguish the Canary Islands, Ceuta and Melilla, Madeira and the Azores. The verified emergency directory and the regional public holiday calendar have separate coverage. A place pack cannot extend either of them.

## What runs

- **Weekly (Tuesday, early morning UTC):** `Place packs` builds each country, merges them, publishes, and checks the published data from outside.
- **Twice a month:** `Keep alive` switches the weekly schedule back on if GitHub paused it. It makes no commits.
- **Needs only two secrets** in the repository settings: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

## If GitHub emails you: "Weekly place packs need a look"

One or more countries kept last week's data. Riders only see an older date; nothing is broken. Open the issue and read which country and since when. If the same country shows up three weeks in a row, ask a helper or tool to read the failed job's log (Actions → Place packs → the red run).

Country jobs stagger their retries for the address and checksum. If Geofabrik is unreachable, Germany tries GWDG. Austria, Czechia, France and Poland try [OpenStreetMap France](https://download.openstreetmap.fr/extracts/europe/). This also covers a network failure during the first five minutes when the address worked but the checksum or the data could not be downloaded. Each alternative starts a new download and uses its own publisher's checksum. An invalid checksum still fails the job. Only France uses all thirteen [metropolitan regions](https://www.insee.fr/fr/statistiques/fichier/8887940/pa_ind_16_4.pdf) for country membership and still checks the French sentinels and the three Alsace-Moselle holiday zones. The merge keeps the last good country pack if the replacement has an older source date.

## If the log says the token was rejected

Make a new token and paste it over the old secret. On `https://dash.cloudflare.com` go to My Profile → API Tokens → Create Token → Create Custom Token. Name it `wayfinch-github-actions`, give it one right only (Account · Cloudflare Pages · Edit), leave the time limit empty. Then in GitHub open Settings → Secrets and variables → Actions and replace `CLOUDFLARE_API_TOKEN`. Never paste the token into a chat, file or email.

## If the schedule is paused

The Actions tab shows "disabled" for Place packs. Open Actions → Place packs → **Enable workflow**. One click.

## Adding a country

Add dialling and clock information in `src/core/places/countries.ts`, then define an extract, boundary and inside/outside checks in `PACK_JOBS`. Verify national boundaries against an actual extract, update both the weekly and manual inputs, and test the offline route areas before publication. A manually selected country leaves the others on their last good data.

The additional route outlines are made with `node tools/build-pack-boundaries.mjs pipeline/work` after the five jobs have built their local boundary exports. For Spain the country job verifies and combines the [Spain](https://download.geofabrik.de/europe/spain.html) and [Canary Islands](https://download.geofabrik.de/africa/canary-islands.html) extracts only when the full replication timestamp agrees. Both sources must pass their own checksum.

The UK uses the four OSM level-four nations for the opening-hours library. Belfast uses `GB-NIR`, Cardiff uses `GB-WLS`, Edinburgh uses `GB-SCT` and London uses `GB-ENG`. A missing nation fails the checks. The Republic of Ireland uses `IE`.

The December 2026 extracts omit eight outer ways of [Spain](https://www.openstreetmap.org/relation/1311341) near Ceuta and in the Mediterranean. `spain-outer.opl` contains only the missing way and node geometry, with IDs, versions and timestamps. The builder only fills absent outer ways still named by the national relation. Existing objects take precedence. A new gap fails the country job.

To reproduce the supplement, compare the outer IDs in `osmium getid bounds.pbf r1311341 -f opl` with `osmium cat bounds.pbf -f ids`. Retrieve only missing ways and their nodes from the [OSM API](https://wiki.openstreetmap.org/wiki/API_v0.6) in small batches. Keep versions at or before the snapshot. Write sorted nodes then sorted ways in OPL, excluding user details and tags. Credit © OpenStreetMap contributors under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Verify the outline and inside/outside checks again before accepting a new snapshot.

## Importing a locally built country pack

After the local build passes its source checksum and boundary checks, compute the SHA-256 of `country-<CC>.json.gz`. Attach the file to the `pack-state` release as `country-<CC>-staged-<sha256>.json.gz`.

Run **Place packs** with `countries` set to that one country code and `staged_sha256` set to the lowercase hash. With **Publish** unchecked, GitHub verifies the archive and builds a test pack. The manifest must record the staged country as fresh and its source date must be newer than the last good source. Manual test runs leave the last-good files, the live pack and the weekly report untouched. You can test a feature branch and download its `place-pack-build` artifact for review.

To publish a reviewed result, run it again from `main` with **Publish** checked. Existing France runs can still use `france_sha256` with `countries=FR`.

## Commands

| Command | Does |
| --- | --- |
| `node pipeline/country.ts <CC> --built-on <date>` | classify one country (needs osmium) |
| `node pipeline/merge.ts --build-id <id> --built-at <time>` | merge the country files into one build |
| `node pipeline/publish-prepare.ts` | prepare the folder and store the archive |
| `node pipeline/check-live.ts <address> <build-id>` | read the published data back |
| `node pipeline/report.ts` | open or update the failure issue |

Data © OpenStreetMap contributors, under the ODbL licence.
