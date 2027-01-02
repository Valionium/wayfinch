# Finch in Wayfinch

Tap Finch in the lower right to type a question or tap the microphone to speak and send. The microphone uses on-device recognition when available. Stop cancels a recording. In Finch settings, **Enable Finch** adds trip suggestions, model controls and **Dictate** for reviewing text before sending. The help works without a trip. A prepared trip adds the same readings that the planning and riding screens use. Closing Finch clears the conversation. The bird stays above the bottom navigation. At launch, the speech bubble slides away after five seconds. Swipe it right to dismiss it sooner. Under **Finch settings**, turn off **Show the speech bubble for 5 seconds at startup** to hide it on this device. The bird stays available, including in dialogs and the bag planner.

Choose **Dictation language** in Finch settings to speak German or English independently of the app language. If offered, choose **Install offline dictation** for a browser-managed language pack. On devices without built-in offline dictation, tap the microphone and choose **Download offline voice**. Both routes work independently of the optional 501 MB text model. Installing a pack never starts recording. The keyboard microphone can also enter a draft under the keyboard provider's privacy and network settings.

The optional voice pack is about 55 MB for both languages. It uses [Whisper Tiny](https://huggingface.co/Xenova/whisper-tiny) and [Transformers.js 2.17.2](https://www.npmjs.com/package/@xenova/transformers/v/2.17.2) with the single-threaded ONNX WebAssembly runtime. Only a download or resume contacts Hugging Face and jsDelivr. Completed files are verified individually and stored in Cache Storage. **Remove offline voice** removes the entire package, including partial downloads. Browser storage cleanup may remove it too.

Tap the microphone after installation and allow microphone access. Ask one question of up to 20 seconds. Pause briefly or tap **Finish speaking**. **Stop** cancels the recording or transcription. The microphone turns off before transcription starts. A worker reads only pinned files from the local cache, verifies them again and stops after the utterance. Recognition may take several seconds or fail on low-memory devices. Check names and numbers using **Dictate** before sending when accuracy matters.

## What happens to a question

Opening Finch loads the panel. A ride question such as “How far?” can use local trip facts immediately. An app question loads the reference on demand, a packing simulation loads the packing tools and a question about earlier rides loads the tour library. These files are part of the [offline precache](performance.md). The reference reuses the app’s translation file and checks its release fingerprint before resolving entries. If that check fails, Finch explains the problem and can still answer ride questions.

1. A local search compares the question with German and English headings, examples and synonyms. Character trigrams give distinctive words more weight and tolerate some misspellings. Longer passages are a fallback. The build assembles the reference from the existing component descriptions, lessons, maintenance tasks, roadside cards, bike types, GPX refusals and explanatory screen text. The offline worker stores the hashed catalogue.
2. The current view supplies a section identifier. A rejected GPX supplies one of the known error codes. The pressure explanation can also include the displayed wheel split. The assistant does not collect the contents of forms or journal entries.
3. Related questions can refer to the preceding topic. An ambiguous puncture or rubbing brake prompts a choice before any repair instructions. Equipment-specific steps and workshop procedures direct the rider to Bike care. Pressure, battery, arrival, water, stage and cost explanations describe the app’s assumptions. Dynamic bag explanations use the actual packing preview.
4. Ride questions use current local records. Finch can propose a change to tomorrow’s start, with separate confirmation and a fresh check of the plan. A question, a suggested follow-up or generated text cannot confirm a proposal.

After “How much rain on day three?” a short “And the wind?” keeps the travel day, including rest days. A riding stage counts riding days only. A complete question with a new date or time can change the scope. Relative dates use the route’s local calendar. A comparison followed by “And the weather there?” uses the displayed ranking. A tie or a pair brings up a choice. If the trip has changed since the comparison, Finch asks for a fresh selection. The dialogue never carries over permission to change a plan.

“Download” offers installation, offline trip data and the optional model. “Export” offers a GPX track or a backup. Choosing an answer opens the corresponding instructions. It does not start a download or export.

## Planning a route

In the main app, try “Bau mir eine Route von Heidelberg nach Mannheim” or “Plan a bike route from York to Leeds”. Choose a departure date for weather preparation and how you will return. For a quick route, an empty date means today. **Find places online** sends the two names to the usual place search. Pick matching towns, then choose **Plan the route** to share the two points with the bicycle router. A cycling return uses a second route in the opposite direction. Train, one-way and undecided returns include only the outward ride. Check your train and bike carriage separately.

You can include the day and return in the question. For example, “Ich möchte morgen von Heidelberg nach Mannheim und zurück fahren” suggests tomorrow and a cycling return. “Plan a ride from York to Leeds tomorrow, back by train” suggests a train return. Check or change both choices before searching. A new question starts with fresh choices. For an intermediate stop, start with the two endpoints.

If a route already exists, confirm the replacement in Trip. The Bags step shows the suggested kit and water included in that plan. Check water needs and refill opportunities separately. Open **Weather & offline data** to get to the normal preparation step. The date alone does not download a forecast.

### Planning a multi-day trip

Try “Plan a trip from York to Edinburgh in August for two weeks, camping on a budget, back by train” or “Ich möchte im August von Heidelberg nach Barcelona fahren. Ich habe zwei Wochen Zeit, möchte möglichst wenig Geld ausgeben und überwiegend zelten.” You can also select **Plan stages, nights and supplies** on a simple route request.

Choose an exact departure date and a return option. Leave riding days blank for a suggestion based on your pace, or choose 1–31 consecutive riding days. The preview lets you change the days, accommodation and train arrival. Compare the daily distances with Finch’s recommended duration, especially if the router supplied no heights.

**Find stays and supplies online** requests the place catalogue and map tiles along the route. Tile identifiers can reveal the approximate corridor. Coverage varies by region. The preview can move stage ends to suggested overnight stops and shows an alternative when available. It also looks for a mapped drinking water point and a shop near the middle of each stage. The distances in metres are offsets from the route. Check access, opening times, water availability and reservations separately.

The example budget uses €15 per riding day for food on a budget or €25 otherwise. Overnight allowances are €15 for camping, €35 for mixed stays and €55 for rooms. Add travel costs separately. These are planning assumptions. **Use this trip** saves the itinerary and budget together. You can edit the amounts in the trip budget. Prepare the saved route for offline place data and weather. Cancelling leaves the active trip unchanged.

Ask “Can I leave a bag at home?” to try a smaller set with the same gear. The suggestion leaves the plan unchanged. Use the packing list follow-up to review that trip. Ask “Where is the Bag Planner?” to open the standalone tool directly.

## Comparing planned stages

Open **All stages** in Finch or ask “Which stage takes the longest?” or “Vergleiche Etappe 1 und 2”. The comparison uses the full planned stages in riding order. Calendar dates include rest days when the tour has a start date. A line marked **2 − 1** shows how much distance, ascent and riding time the second stage adds or saves compared with the first.

Finch ranks distance, planned riding time and ascent separately. For “hardest” it shows the longest planned riding time. Weather, surface and personal fatigue can change how a ride feels. Tied stages share a result at the displayed precision. If any stage lacks elevation data, Finch avoids ranking ascent. Comparisons run offline from the current plan without an AI model and do not write to the trip.

## Travel profile

Open **You → Travel profile** or **Du → Reiseprofil**. Set a distance and climbing target per riding day, a preference for overnight stays and a daily spending limit in euros. Leave any of them blank. A zero-euro limit is a real choice. On a loaded trip, open **Trip details → Travel profile** to compare targets with the route. Saving the profile leaves the trip as it was.

**Learn from past trips** starts off. Switching it on reads local records for the comparison. Saving the profile remembers the switch and your own entries in this browser. The app recalculates the observations when you reopen the profile. It keeps them out of the language model and personal backups. Deleting the profile leaves the original riding times, library, budgets and gear reviews intact. Deleting app data also clears the profile.

- Use **Trip → Personal riding time** to log finished days. The last twelve days before today with the same luggage choice count. Average speed uses total distance divided by total moving time. The typical distance and ascent are medians. A proposed day count needs at least three matching days unless you specify a target.
- The suggestion divides route effort by the median effort per day and rounds up. Each 100 m of ascent adds the equivalent of 4 km. An explicit distance replaces that estimate. An explicit climbing target can add days. These are averages across the ride. Actual stages can differ. Missing elevations leave only distance and suppress the personal time estimate.
- For overnight stays and budgets, the profile uses up to twelve past dated multi-day plans. It excludes shared copies and proposals and counts a departure only once. A preference needs a majority across at least two plans. The median of at least two recorded EUR limits can suggest a daily limit. Per-day spending is shown separately only for EUR plans with entries on every day.
- An item needs two explicit leave-behind reviews on different days after its last recorded use or missing report. Check the suggestion against the new trip. The packing list stays unchanged.

In Finch's trip preview, open **Travel profile** to try these choices for this journey. You can adjust them temporarily. Days and overnight choices already specified in the request or edited in the preview take priority. You can remove the profile from the preview before accepting. Only **Use this trip** saves the proposed trip with its budget. The limit is compared with the example total across all days.

The independent profile editor is precached at `/tools/travel-profile/profile.js`. The current size report groups all tools under the Bag planner. Include this file when assessing the cost of the feature.

## Personal ride advice

Open a planned trip and ask “Can I manage the whole ride?” or “Schaffe ich die ganze Tour?” For one day, try “Is stage 2 realistic for me?” or follow up with “Und morgen?”. A numbered **day** includes rest days. A numbered **stage** counts only riding days.

Choose **With luggage** or **Without luggage** to compare this question with the last twelve matching days recorded under **Trip → Personal riding time** on this device. Today and future dates are excluded. Cancel to leave the records unread. Follow-ups require a fresh choice. Changing the trip or rolling into a new day invalidates a pending comparison. Finch performs the calculation locally and keeps personal records out of the optional language model.

The estimate uses the same effort profile as the planner. Every 100 m of climbing adds the equivalent of 4 flat kilometres. The median minutes per equivalent kilometre gives riding time. The stage estimate with breaks adds the planner's usual 15%. Four or more rides also show a range based on the middle recorded rates. This describes past variation. Weather, surface, long stops and fatigue can change the result.

For a whole trip, Finch highlights the longest estimated riding time. Ties use rounded minutes. With at least two matching rides, Finch compares the selected stage to the median effort of those days. For a demanding day it traces the elevation profile to find a shorter distance. It can suggest redistributing the existing days or allowing more riding days. The count assumes even effort and excludes rest days. With missing elevation Finch withholds the time estimate. One ride gives a rough reference only.

For a whole trip, **Review in Trip** can take the suggested stage length and extra riding days straight into the replanning preview. **Shorten** and **Split** offer separate alternatives. Preview times use the pace set in Trip. The personal estimate stays in Finch. Review later stages, overnight stops and weather before applying any change. The comparison itself leaves the trip, departure times and ride calculations untouched.

## Hints in this tab

With an active trip, enable the extra features in Finch settings and turn on **Show Finch hints in Trip and En route**. Open **Hint topics** to select weather, daylight, water, food and shops, packing or offline data. The selection stays in this tab. Turning off Finch clears it. An older tab with ride-only permission keeps its original scope until you choose topics or enable hints again.

En route can highlight one fresh warning on today's ride. Trip can point to a changed forecast, a shop that may be closed at arrival, a gap in saved places or a rain jacket still unchecked. A hidden jacket stays hidden. An equipment reminder counts only explicitly named USB-C chargers in the saved packing list. Check the power requirements yourself. Matching plugs alone cannot establish compatibility.

Hints reuse the open view and local plan review. They leave the ride cards, packing choices and trip unchanged. Dismissing a Trip hint hides the reminder for that trip and date while the page remains loaded. A reload starts a new view. No notifications run in the background.

## Optional model

In Finch settings enable the extra features, open **Offline AI** and choose **Download model**. On a device with enough memory and browser storage this installs [Qwen2.5 0.5B Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) and the [wllama](https://github.com/ngxson/wllama) WebAssembly runtime. The two downloads total about 501 MB. They use fixed versions, SHA-256 integrity checks, omitted credentials and no referrer. Only installation contacts the file providers. There is no AI service key or per-question API charge.

If a download stops, **Resume download** reuses the verified parts. **Remove partial download** clears them. The progress counter includes the runtime and 30 parts of the text model. The model is ready only when every part is present. Older verified whole-file installations still work.

For eligible app and component answers, **Explain with local AI** uses a generic question and the public reference text in a local worker. This can take time and use substantially more RAM than the file size. The original remains visible. A vocabulary and control-name check rejects some unsupported wording. It cannot verify meaning. The optional generator has no tools or access to app actions. Calculations, live trip records, repair instructions and diagnostic decisions stay out of its input.

**Remove model** deletes the dedicated model cache. Browser eviction, a storage limit, missing WebAssembly support or a failed download can leave the model unavailable. The local help remains usable. Offline use assumes the app has finished its initial installation. Fresh forecasts and map services still have their normal online requirements.

## Verification

The [offline quality benchmark](finch-quality.md) checks 4,000 cases in the built dialog. It reports the answers and misses by area and language. The separate 200-case wording check stays out of normal runs.

Run the following with the repository’s Node 24 setup.

```sh
npm run fast
npx vitest run tests/unit/core/screen/finch tests/unit/ui/finch-model.test.ts tests/unit/tools/app-build.test.ts
npx playwright test app-finch.spec app-finch-help.spec app-finch-knowledge.spec --project=app-laptop
```

The question sets in `finch-evaluation.test.ts` are regression cases. They do not measure accuracy on every possible phrasing. Tests for the downloaded artifacts use fixtures to avoid network access and a half-gigabyte download on every run. To verify the real model separately, install it, reload offline, ask where the bag planner is, request a local explanation and check the Tools destination. Ask for the pressure calculation and confirm that no generator is offered. Remove the model, reload and verify that the download option returns.
