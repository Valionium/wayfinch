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

The existing nights setting continues through `planStages`. Group proposals already use explicit riding-day counts. The rider-facing calendar editor and changes to downstream recommendations are later steps.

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

The launch build precaches 190 files, down from 199. Related editors share compressed chunks. Opening an individual editor can load more code for that task. The first screen, journal and personal pace do not need either editor group. The route splitter now loads separately from the effort profile. The earlier route-summary draft (#295) overlaps with summary wording and bike-care data already on main. Its older view was left out.

Use the 165 km and 800 km browser fixtures together with the CPU control in `app-budgets.spec.ts`. The control must pass for the phone emulation to be meaningful. Check stop selection separately in `app-trip-stops.spec.ts`. The deterministic work test in `trip-work.test.ts` checks how often a 30-night plan reads its input lists, independently of machine speed.
