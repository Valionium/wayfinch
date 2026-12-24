# Weekly trip checks

Use Node 24, run `npm ci` and install the matching Chromium with `npx playwright install chromium`. From the repository root, run `npm run weekly` for one round per layout and 100 simulation cases. Use `npm run weekly -- --full` for 20 rounds per layout and 10,000 cases. Add `--plan` after the separator to print the plan without launching a browser.

The runner builds isolated temporary sites, captures the start, failed upload and successful retry at 320 and 1280 pixels, then runs the existing browser tests serially. These include slow responses, repeated actions, offline preparation and navigation. The performance budgets run once, separately. Keep the computer free for timing. The simulator seed is 20261030. A failed stage leaves a failing exit code.

See `test-results/weekly-*/` for images and Playwright JSON reports. Compare the images manually. The first round also attaches an offline overview screenshot to each layout's report. Simulation failures save a reproduction under `tests/regressions/`.

Once the workflow reaches the default branch and Actions is enabled, GitHub schedules the full run on Tuesdays at 03:17 UTC. The workflow retains artifacts for seven days and can also be started manually. It uses local fixtures and has no deployment step.
