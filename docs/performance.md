# Wayfinch performance and offline size

The first screen, opening a feature and installing offline files have different costs. For example, the worker stores the Finch reference during installation. A rider can open Finch offline without parsing the manuals or building their search index.

## Reproduce the report

Use the project's Node 24 version and a launch build without test hooks. The pull request budgets job prints the same report.

```sh
npm run build -- --launch=on
node tools/size-budget.mjs dist
node tools/size-budget.mjs dist --json
```

- **First screen** follows the entry scripts, module preloads and static imports or re-exports from the app HTML. The separate JavaScript limits are 150,000 gzip bytes on startup and 260,000 for the remaining app scripts. The Trip prep check also limits startup to 141,425 bytes. The bike finder check uses 140,706 bytes after masking bundle hashes. Check all four margins before planning an increase.
- **Opening a feature** shows a script's own gzip size and the combined size of its static imports with the first screen already loaded. Each row starts from that same point. Rows overlap. Dynamic imports, JSON requests and user data depend on what the rider does next. Use a browser trace to check the actual requests.
- **Offline precache** counts each installed URL once. This includes the Bag planner, third-party scripts, fonts, translations and boundary data. The build manifest, Android association file and worker itself are outside this sum. The report shows the worker separately. The build checks the 2 MiB limit per precached file. The boundary data also has a 150,000-byte gzip budget.
- **Raw bytes** count file contents. **Gzip bytes** estimate transfer by compressing each file separately at level 9. On-device storage can also include cache metadata, trips, photos, downloaded place packs and optional models. A standalone Vite directory without a release manifest yields only the JavaScript measurements.

The Android Trusted Web Activity opens the same site, so these web costs apply to both entry points. Measure the signed Android package separately from the site's offline files.

## What to check when changing the build

- Each linked module gets a fresh Terser name cache. Short import and export names can be reused where the module has no conflicting binding or global reference. Public properties, saved data and exports keep their original names.
- Nested layouts used on the first screen are inert JSON in the HTML, bound to the JavaScript by a content hash. Include the HTML in comparisons. A first visit should require no separate layout request.
- Check the rows for `panel`, `advice` and `details` in the report. Personal ride comparisons should use the existing panel and ride records. Looking up individual gear can open the packing module. A question about trip costs should leave that module unloaded.

## Check the time a rider waits

Run `npx playwright test --project=app-budgets --workers=1 --no-deps` on an otherwise idle machine. The phone stand-in uses Chromium at 360 × 640 with fourfold CPU throttling for the timed checks. Compare the medians on the same host. Verify changes to a feature with its offline browser tests too. Fewer static imports alone cannot predict a start time on a real phone.
