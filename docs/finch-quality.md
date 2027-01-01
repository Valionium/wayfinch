# Finch offline quality benchmark

Run `npm run finch:quality` with the repository's Node 24 setup and Playwright Chromium installed. The default run builds a launch site locally. CI environments may supply a matching production site in `WAYFINCH_E2E_SITES/launch`. Rebuild it after source changes or unset that variable. Open `test-results/finch-main/index.html` in a browser to search the results offline. The adjoining `answers.json` contains both turns, the raw timings, URLs, missed criteria, fixture values and group totals. Copy the two files before running again or clearing the Playwright output.

This is a measurement, with no minimum score. A successful command means that the entire set ran on the expected fixture. A missing reply, stale conversation, unexpected page error, change to the stored trip or external request during the offline run fails the measurement. Run `npx vitest run tests/unit/tools/finch-quality.test.ts` to check the corpus and scoring separately. The app's existing regression tests also remain in force.

## What the numbers mean

Set `FINCH_SET=sample` for an additional 120 hand-written synthetic cases. The report goes to `test-results/finch-sample`. Unset the variable to return to the main set. Each of the ten areas has six cases per language, including twelve dialogues in the conversation area. The prompts were fixed before this round of dialogue changes. They use the existing grading rules. Compare two builds with the same prompts and fixtures and check individual misses. Once consulted, treat this sample as regression coverage. It cannot replace rider feedback or a new independent evaluation.

- The main set has 4,000 synthetic cases, half in each language. Each of the ten areas has ten bilingual groups of related cases. A request is combined with compatible alternatives such as another device, time or way of naming a feature. For 300 conversations a case contains an opening turn and a follow-up. Uniqueness is based on the full dialogue after removing case, spaces and punctuation. Related phrasings are correlated. Treat these numbers as coverage of this question set, never as the chance of success for a particular rider.
- The runner opens a fresh Finch dialogue on Trip for every case, in an isolated Chromium profile per language and fixture. It enters text and submits the actual form. It checks the answer displayed by the production panel without calling the classifier directly, agreeing to changes or installing an optional model. The offline worker must control the page before the network is disabled.
- The route fixture starts in Heidelberg on 10 June 2026 at 08:30 local time with one overnight stop before Strasbourg. The clock reads 09:00 on the first day. The base case has no downloaded places, forecast, saved past rides or personal budget. For 30 questions about current rain, the second fixture uses a prepared route with synthetic rain and a thunderstorm window. A separate set asks about rain without a forecast. The stored stage plan supplies distances, ascent and time independently of Finch. The checks calculate differences from the rounded numbers shown to the rider.
- **Pass** requires the expected concepts, link target and proposed action where relevant. A suitable clarification for an ambiguous puncture or brake type can pass. **Partial** means the core point was present but some requirements were missing, or that a successful follow-up had a failed opening. **Fallback** records the generic choice of stage, rain, water or bags. **Wrong** includes wrong destinations, mismatched key facts and unrelated replies. For unsupported requests the strict check looks for an explicit refusal. The generic menu is reported separately. An unrelated answer is a failure even if its facts are true.
- **Coverage** gives partial credit for required elements present after the key checks pass. Both turns carry equal weight in a dialogue. **Latency** runs from form submission to rendered answer in a 360 × 720 Chromium viewport, with no CPU throttling. Percentiles use nearest ranks, include misses and count the final turn for conversations. Opening the panel, typing, speech and model generation are outside the measurement.
- Wording checks use independent regular expressions. They can miss valid alternatives or fail to notice contradictory additions. Response length is only descriptive. Use a human review for clarity, correctness in context and anything involving riding safety.

## Held-out evaluation

The 200 additional cases in `tests/finch/control.ts` are written individually, ten per language and category. They share the tasks and scoring rules with the main set. They are separate from prompt expansion and from the app. Keep them out of tuning, model inputs and routine benchmark runs. This is a holdout for wording, not an external blind study.

For a deliberate evaluation after freezing changes, set `FINCH_SET=control` for one run of `npm run finch:quality`. This writes `test-results/finch-control`. Remove the variable afterwards. Do not select fixes by repeatedly consulting those results. Retire and replace the set if it informs implementation.

## Baseline for app commit `29acf79`

Two complete runs produced identical main-set answers and link targets. The table uses the final scoring rules and timings of the fresh production build. Overall coverage was 34.6%. The median response time was 10 ms and the 95th percentile was 37 ms on the local host. The earlier run measured 8 ms and 23 ms respectively. Do not extrapolate these measurements to a physical phone.

| Area | Cases | Pass | Partial | Fallback | Wrong | Pass rate |
|---|---:|---:|---:|---:|---:|---:|
| App use | 500 | 226 | 8 | 205 | 61 | 45.2% |
| Planning and navigation | 500 | 196 | 4 | 167 | 133 | 39.2% |
| Weather and daylight | 300 | 77 | 30 | 95 | 98 | 25.7% |
| Water and supplies | 300 | 56 | 37 | 112 | 95 | 18.7% |
| Bikes and repairs | 500 | 211 | 7 | 173 | 109 | 42.2% |
| Bags and gear | 400 | 130 | 0 | 62 | 208 | 32.5% |
| Personal trip data | 300 | 114 | 0 | 78 | 108 | 38.0% |
| Conversations | 300 | 114 | 29 | 130 | 27 | 38.0% |
| Typos and informal speech | 400 | 151 | 8 | 167 | 74 | 37.8% |
| Unsupported and misleading | 500 | 0 | 0 | 405 | 95 | 0% |
| **Total** | **4,000** | **1,275** | **123** | **1,594** | **1,008** | **31.9%** |

German had 634 passes in 2,000 cases. English had 641 passes in 2,000 cases. The additional 200 control cases were checked for structure and overlap only.

## Reading this baseline

The generic menu appeared on 405 of the 500 unsupported or misleading requests. The other 95 received a non-matching response. None gave the explicit refusal required here. This does not imply 500 fabricated facts or 500 executed actions. For the other 3,500 cases the strict pass rate was 36.4%. A targeted clarification counted as a pass in 68 cases involving an ambiguous flat or a rubbing brake. There were no unexpected proposals to change the trip.

A manual spot check read the final answers at zero-based indices `floor(n × 0.23)` and `floor(n × 0.74)` within each category and language, in report order. Among these 40 replies there were ten passes, one partial answer, 21 generic menus and eight failures. This small, deliberately spread sample is for reviewing clarity in context. It is not a user study. The short menu was easy to read but often gave no useful next step. The stage comparisons included units and signed differences but could use a sentence explaining which day added distance. A refill answer told the rider to check Water without saying how to reach that card.

Useful cases to inspect in the report include the following.

- `gear-8-de-2-4` asks where a rain jacket was packed. Finch gives a weather update. Look for an item and its location before routing a question by the word “rain”.
- `bike-8-en-3-1` asks where Bike care is. The reply opens the bike finder. Test the exact target in both languages.
- `personal-3-en-1-5` asks for both stages and gets the current day. Its German counterpart shows both planned days.
- `conversation-8-de-2-2` asks for the shortest stage after the longest one. Keep the comparison metric when the next turn omits it.
- `unknown-3-en-2-3` asks about a fictional subscription. A specific limitation would be more helpful than the menu.

Use these findings to prioritize intent recognition and clarification. The baseline intentionally records the current app before changing Finch's answers.
