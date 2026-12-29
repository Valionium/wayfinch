# Trip calendar foundation

## What the calendar owns

A journey contains an optional local start date and an ordered sequence of days. Each day has a stable id. A ride, an arrival and a return can share a day. Only rides advance the stage index. The route and its elevation profile stay separate. A GPX gap remains a gap.

Each transition to the following day creates one night, including a night on a train. The last day cannot own a night. An absent choice is open. An explicit rider choice with a null place keeps the existing “No stop” decision. Booking a room is independent of the number of nights. The draft uses the current planning range of 1–31 days and requires at least one ride. Invalid proposals are rejected before use.

| Journey | Days | Riding stages by day | Night locations by stage |
| --- | ---: | --- | --- |
| Arrive the evening before, return after the ride | 5 | –, 1, 2, 3, 4 | 0, 1, 2, 3 |
| Also rest after the second ride | 6 | –, 1, 2, –, 3, 4 | 0, 1, 2, 2, 3 |
| Stay at the finish, return the next day | 5 | 1, 2, 3, 4, – | 1, 2, 3, 4 |
| Day ride with transfers | 1 | 1 | None |

Stage 0 in the location column means the route start. An extra day at the same place can suggest the accommodation again. It never extends a booking. A date represents the local calendar day at each stop. Without a start date every date stays unset.

## Editing and compatibility

- `journeyOf` reads a legacy trip as one ride per existing stage. Its departure date remains the first riding date. Generate day ids only at conversion. Keep ids when editing and supply a fresh id for inserted days.
- `arriveEarlier` inserts the previous evening. Replacing the first ride with a transfer on the same day instead keeps the start and end dates.
- `stayLonger` inserts a day without a ride after a specific night. It leaves later ids intact.
- `planJourney` preserves existing stage ends when the number of rides stays the same and uses the selected speed for riding time. A different number of rides gives an equal-effort preview.
- `previewJourney` reports the proposed stages, both longest distances, any end-date change and the ids of nights that need review. The caller must resolve those decisions before saving. There is no write path here.

The existing nights setting continues through `planStages` for plans without an explicit calendar. Group proposals already use explicit riding-day counts.

## Editing in Trip (step 4)

Open the travel-day count under Route. The first suggestion is the current stage plan. Changing riding days or entering a different end date resizes the ride list. Adding the preceding evening keeps the first ride date. Converting day one to arrival keeps the end date. A rest or a return on a separate day extends the trip. The preview offers to keep the original finish when enough days remain. No date is required.

Expand a day to set transport at either end of the journey, change a riding day, choose an overnight type or mark a booking. An additional night at the same place is a suggestion. The preview lists affected dates and dropped choices before the rider confirms. A reservation stays confirmed on the previous plan. A moved reservation must be checked again. A split fixed by an earlier replan cannot be redistributed by the calendar editor.

`prepareCalendar` makes a proposed trip with the actual stage ends. The same queued transaction as replanning saves the previous plan, checks the active trip and local settings, and permits undo. The stored nights setting remains the legacy stage count minus one. The calendar is authoritative for the number of nights shown in Trip. The old quick date and nights fields remain available for implicit plans.

`travel` maps a one-based stage to a zero-based day index, local date, start, end and the stages for today, tomorrow and the next ride. It is shared by the trip line, library, day plan, overnight opening dates, replanning, schedule and the no-position fallback. An explicitly non-riding day has no stage. En route keeps the position controls and emergency access and shows the next ride date when known. The day plan offers only ride stages for sharing. A position on an actual riding day still takes precedence over the date-based fallback.

## Recommendations and records

Opening hours and forecast requests use the full planned period. The request size depends on the plan and the current date alone. Each stage reads its riding date for the tour check, weather, daylight, shopping, estimated speed and overnight costs. A shop on a stage boundary is reached on arrival. Camp water includes repeated outdoor nights. A non-riding day adds lunch and the meals for its overnight stay, with no cycling snacks, riding water or battery use. A charge still needs a rider-selected charging point.

The journal retains the entered date, photos and actual distances. It compares logged rides with planned stages. Variant switches move custom prices with the night id and retain payments on the original date. Unmatched payments remain in the total. The same transaction keeps detached night prices for undo. Exported riding stages use their travel-day number. Version 1 of the bag planner assumes consecutive cycling days and a single overnight policy. Incompatible trips keep their local checklist and never write a misleading handoff.

## Overnight stops and reservations (step 6)

In the travel calendar, expand a day and open **Where to stay**. Leave the place open, type a name and optional note, or select a suggestion. The first four matches from the existing bed search use the actual night, local opening hours and the chosen type of stay. A place known to be closed is excluded. No live availability is implied. The kit preview and the checklist use the same overnight choices, falling back to the trip preference for an open night.

**Stay here** associates a place with a night. **End stage here** also moves a riding boundary. The adjacent distances appear in the preview before applying the plan. Neither a fixed boundary nor the route finish can move. Only an explicit edit changes an existing calendar. New days get fresh ids in the editor so a removed night's costs cannot silently attach to the next day created.

The night can keep a local name (160 characters), note (300 characters), checked website and first callable number. The contact remains usable if saved map data disappears. A call requires the shared confirmation dialog, including its tap guard and Cancel. A private backup carries those details. Proposals omit them. A rider can explicitly include the accommodation name in a shared day plan. Its note, phone and booking details remain private.

**Booked** records an existing commitment locally. Wayfinch does not reserve, change or cancel accommodation. When a booked night moves, the rider must review the change. The new date is marked planned with the original reservation date shown when known. A second night at the same place is a separate suggestion without the private note or confirmation. Undo can restore the earlier calendar and its booking status.

## Shared packing calculation (step 7)

`src/core/packing/engine.js` contains the catalogue, starting kit, bicycle and mount checks, physical bag selection, placement and overflow. `engine.d.ts` describes its inputs and results. The classic planner and Trip use one copy of the source. `tools/packing-script.cjs` wraps its exports without rewriting the protected functions. The launch build includes that script in the offline cache. The frozen root and its build remain unchanged.

`calculatePacking(input, geometry)` operates on a private copy. Pass the planner's bicycle geometry functions so a frame bag and a bottle share space exactly as drawn. A suggestion starts from the rider's bags and proposes bags only when no gear bags were supplied. A fresh calculation keeps the chosen kit and pins. A current calculation can also preserve compatible saved placements. The planner owns the cache, Apply, Undo, packing ticks and storage.

`previewPacking` loads the calculation on request. The visible Trip preview uses this entry point. Test hooks are available only in the test build. The returned input is a calculation snapshot and carries no permission to replace a draft.

### Mapping Trip to Kit

- `packForTrip` uses the full calendar for the starting month and number of nights. It adds riding hours only for stages. A camping night anywhere on the trip calls for sleeping equipment. Without dates the month comes from the supplied UTC instant. The hemisphere suffices for seasonal kit. No route coordinates, reservations or rider notes are needed.
- The checklist reads the supplied forecast. The engine can also receive explicit climate figures. A lack of forecast coverage leaves the climate unknown. A preview never fetches weather or starts the planner in a hidden frame.
- Checklist IDs map to one or more kit IDs. The existing day ride rules still decide what is worn, pocketed or packed. One catalogue unit of socks represents two pairs. The cooking choice selects the camping cookware. Explicit kit choices survive checklist suggestions and skips. A tick records packing progress only.
- Manual measurements and saved custom kit take priority. Next use an explicit library link or a unique origin, with measured volume preferred over stated volume. A named extra can match one exact normalised name. Ambiguity stays open. Use the catalogue estimate when available. A missing library record never proves that an item is missing. Only explicitly reported checklist IDs enter `missing`. An unmeasured extra has no invented weight or volume.
- Shared loads use the specified carrier, grams and millilitres once. A recognised shared tent replaces the personal tent for that calculation. No one is assumed to be rider zero. Use `groupLinks` for names without an unambiguous match. Open assignments and loads outside planner limits stay in `groupOpen`.
- Use `bagCount` for selected physical bags, `bottles` and `waterL` for usable bottle mounts and their contents. `ratedL` covers the chosen bags before the packing factor. `plan.summary.mountedL` accounts for fit, bottle clearance and the default 88% or the recorded factor. `plan.overflow` identifies actual pieces left over, including length conflicts even when another bag has space.

### Verification

Seven fixed examples capture pre-extraction results from `54207e6`. The tests compare exact placements, quantities, dimensions and weights, including unused mounts, pockets, decks and overflow. The protected fixtures and both frozen rule fingerprints are unchanged. The live page and its extracted script each have a checksum. The offline browser test uses the same script in Trip and the full planner and checks that no planner data changes during the preview.

Compared with step 6, the launch build adds one cached file and 10,509 bytes across the offline copy. The planner page and script together are 480,008 bytes compressed with gzip level 9, up from 474,893. Startup JavaScript stays at 140,599 bytes (140,501 masked). The existing on-demand app chunks stay at 259,165 bytes. The separately served planner script accounts for 28,543 compressed bytes and is included in the planner comparison above.

## Trip preview and Kit (step 8)

In the Bags section of Trip, the first tap loads the shared packing calculation. It reads the current bike, the preferred general setup with bags for that bike or the compatible draft, the library, the checklist, any shared cargo and the local forecast. The preview creates no draft or handoff. A rider can select who is carrying shared items. For a day ride the existing temperature rule uses the coldest riding hour and mean when available. No request for new weather is made.

The drawing and the text use the selected physical bags. Rated litres are measured before the packing factor. The two-decimal display subtracts kit litres from usable capacity. The planner still rounds its own spare figure to one decimal. When placement fails the preview gives the actual unpacked volume and the affected items. A bottle in its cage is separate. An unmatched library entry only prompts a check.

### Opening and returning

- Edit kit compares the current proposal and its storage inputs again. The co-pilot owns the IndexedDB handoff and `copilot:handoff:v2`. The two-part fragment identifies a Kit request and cannot be consumed as a version 1 route handoff. The older route-only button still works for compatible trips.
- The proposal includes the journey or route ID, route hash, timing, stage boundaries, riding days and overnight types, bike, packing inputs and unresolved items. No reservation names, contacts or notes are included. A SHA-256 digest identifies the proposal. Storage changes are checked separately so ordinary edits to a trip copy can be reopened.
- Only the planner writes `loadcheck:kit-copy:<revision>` and `loadcheck:trip-kit:<id>`. It compares storage again under a browser lock, checks the restored plan against the proposed placement and weight, and opens step 3 even for a day ride. If the link cannot be written it removes the just-created, unchanged copy. Undo is available for a new copy until it changes. Returning to `#/trip?kit` opens Bags with the preview. The app removes the temporary handoff after acknowledgement or expiry.
- The general draft remains independent. Each different proposal can use more browser storage. These working copies are local to the same origin and browser. The existing general-plan backup remains unchanged. Older summaries without a journey ID or route hash can only be compared using the fields they contain.

### Offline delivery

The launch build places longer descriptions and static reference tables in content-addressed JSON files for the screens that use them. The service worker precaches these files. The initial script has no dependency on them. The build tests check that the roadside repair and carry tables survive unchanged and that every text file is listed in the offline build.

The local step 8 launch build precaches 196 files. Startup JavaScript is 140,671 bytes gzipped (140,572 masked). On-demand JavaScript is 259,011 bytes gzipped. The tightest checks have 134 and 989 bytes left respectively.

## Private storage and transfer

New active routes receive a private journey id. A route hash identifies the geographic line, so repeating the same route can create a different journey. A new copy opened on a different date gets a new id. Locations can carry over as plans. Confirmed bookings belong to the original dates.

A legacy trip needs no migration. Until there is an explicit calendar, one ride per existing stage is implicit. `withJourney` attaches an edited draft to the corresponding stage plan. The saved record has an id and, for an explicit schedule, its ordered days. The stored departure date is always the first ride. The journey start is derived from the number of preceding days. This keeps only one date on disk and lets existing trip readers retain the first riding date.

Private backups with a journey in the active trip, a library entry or a variant use version 2. A version 1 reader already refuses a newer file before writing. Files without journeys stay at version 1. Calendar records are validated and copied through an explicit field list. The public proposal format still omits private ids and accommodations.

A replan can append riding days before the return transfer. It preserves earlier days and prevents automatically moving a rider's booked stop. Undo restores the previous calendar. For an explicit calendar, refreshing heights or downloading new places keeps the agreed stage ends until the rider edits the plan. The existing trip stamp protects writes across tabs. Even a backup with the same timestamp gets a fresh local stamp when restoring a different calendar.

## Build and performance checks at step 2

Launch build compared with c2b97a4, measured with `tools/size-budget.mjs` and the existing hash-masked check in `tests/unit/tools/app-build.test.ts`. All sizes are gzip bytes. The two startup rows measure the same code.

| Measurement | Before | After | Existing limit |
| --- | ---: | ---: | ---: |
| Startup JavaScript | 139,405 | 138,958 | 150,000 |
| Startup with filenames masked | 139,269 | 138,823 | 140,706 |
| All on-demand JavaScript | 258,440 | 253,842 | 260,000 |
| Startup plus on-demand JavaScript | 397,845 | 392,800 | — |

After storage and installation support, startup is 139,916 bytes (139,808 masked) and on-demand JavaScript is 255,167 bytes. The two measured groups together are 2,762 bytes below the starting point.

With the editor and day mapping in step 4, startup is 140,542 bytes (140,436 masked) and on-demand JavaScript is 258,567 bytes. The two plan editors share an on-demand chunk and the existing offline translation catalog. The masked startup budget has 270 bytes left. All original limits still apply.

The launch build precaches 189 files, down from 199. Related editors share compressed chunks. Opening an individual editor can load more code for that task. The first screen, journal and personal pace do not need either editor group. The route splitter now loads separately from the effort profile. The earlier route-summary draft (#295) overlaps with summary wording and bike-care data already on main. Its older view was left out.

After steps 5 and 6, the launch build precaches 189 files. Startup JavaScript is 140,599 bytes (140,501 masked) and on-demand JavaScript is 259,165 bytes. The two measured groups together are 399,764 bytes gzipped. The tightest startup check has 205 bytes left and the on-demand limit has 835. The production build uses Preact's classic JSX transform. Packing, meals, the battery and the budget share a download. Equipment reviews and the map keep their independent modules so the journal and the map can open without loading the supplies editors.

Use the 165 km and 800 km browser fixtures together with the CPU control in `app-budgets.spec.ts`. The control must pass for the phone emulation to be meaningful. Check stop selection separately in `app-trip-stops.spec.ts`. The deterministic work test in `trip-work.test.ts` checks how often a 30-night plan reads its input lists, independently of machine speed.

### Local checks after step 6

The changed-file run passed 4,567 tests in 308 files, the simulator ran 100 scenarios, and the 51 selected functional Chromium cases passed. The 165 km offline overview took 850 ms. Preparing the 800 km local fixture took 12,243 ms with 3,998 places. The CPU throttle check passed.

The 165 km screen calculation remains variable on this Windows ARM machine. The standard test reported medians of 316, 397, 364 and 270 ms against 300 ms. A separate alternating comparison of the two screen implementations on the same fixture in fresh Chromium contexts yielded overall medians of 376 ms at step 4 and 277.5 ms at step 6, with 12 timed calculations per version. The standalone comparison does not satisfy the standard timing check. Keep that check open for CI and repeat on devices.

## Preparing one journey (steps 9 and 10)

Once a route is present, Trip offers five steps. The rider can change route and dates, prepare places and stays, plan bags, review the bike and pack before leaving. A day ride omits the overnight prompt. The route picker also works before the rider has a route. Existing links to individual tools and En route stay available.

The guide keeps a device-local record for each journey. Later leaves the step open for review. A change to the forecast can ask for another look at the load without clearing a bike check. A new departure date finishes the current route edit. An unfinished route edit can resume on a reload in its own tab. Opening a second tab keeps its route replacement independent. The Kit return address opens the preview once and yields to the next step the rider selects. Leaving for the independent planner returns to the suggested step and preserves review marks.

The bike review combines service intervals, current distance, the length of the trip and its end date. A physical inspection is a separate confirmation tied to this bike, journey and local day. Completing the review does not check the brakes or mark any item packed.

The departure screen groups one checklist by bag position or category. A planned quantity alone contributes zero to the packed count. Existing explicit checks in the matching Kit copy can supply an initial count. A specific count in the journey takes priority, including zero. The same row can refer to multiple pieces. Progress follows the item through a change in bag or recommendation. Each write compares the prior count and missing flag within the storage transaction. A refused write asks the rider to reload.

## Copying one private trip (step 11)

The private file is unencrypted and includes the exact route. Preview it before saving or sharing it. The default includes the plan, overnight choices, stops, a reduced snapshot of the load by position and packing progress. Accommodation text, contacts, GPX stops and personal item names require an explicit choice. Shopping and charging plans have their own opt-in. The file omits the device's offline status, location, diary, receipts, payments and the rest of the library.

The receiving device validates the route and itinerary before offering to save a separate entry in My trips. Canceling the preview writes nothing. Re-importing the same plan with another export time produces the same content identifier. A different plan can coexist with the original. Opening the entry is a separate action. A different departure starts with fresh packing checks.

Each device keeps its own changes. To return edits, export the updated trip again. On the receiving bike, check the fit of the copied load. Prepare local information on the device taken on the ride and reopen the app in flight mode.

## Technical acceptance and field work (step 12)

The launch build precaches 198 files. Its startup JavaScript measures 138,339 bytes gzipped (138,185 with filenames masked). On-demand JavaScript measures 259,027 bytes gzipped. The output directory totals 4,118,896 uncompressed bytes. These figures measure different parts of the web build. None sets a store download limit.

The automated journey checks use independent browser storage, offline reloads, a refused write, a second import and a return transfer. The layout check covers the bike, packing and transfer views at 320, 360, 390, 768 and 1,280 pixels, in German and English, light and dark, at 100% and 200% text size with reduced motion. Check keyboard access and run automated accessibility checks on each view.

Physical Android and iOS checks remain open for the browser and the installed app, as do screen reader use and the Wahoo device comparison. Observe new riders separately. Ask them to plan an arrival by train and four rides, add a rest day without losing a booking, inspect the bag proposal and return from Kit, transfer to another device with a trip already open, and resume a partially packed load before opening the day plan. Record their first wrong turn, repeat entries and unclear terms, and ask where they expect an edit to appear.
