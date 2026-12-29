// The app's build (sub-project 5). tools/build.mjs runs it only with the launch switch on, into a folder of its own.
// `publicDir` is off on purpose: tools/build.mjs copies public/ itself, so nothing in it reaches a build by accident.
import { defineConfig } from 'vite';
import { wordKeys } from './tools/word-keys.ts';
import { tripWords } from './tools/trip-words.ts';
import { screenWords } from './tools/screen-words.ts';
import { holidayAsset } from './tools/holiday-asset.ts';

export default defineConfig({
  // The entry script holds the first frame until it has run (blocking="render"), so the bike is drawn, and named, when a page that
  // glides in from the bag planner is revealed (spec section 9.8; the owner's device check of 5 November). Before it runs the page is
  // an empty #app, so the hold keeps back nothing a rider could see; a script that fails ends it (LC-GLIDE-OFF). Vite drops the
  // attribute from index.html's own tag, so it is put back on the built one here.
  plugins: [wordKeys(), holidayAsset, tripWords(), screenWords(), {
    name: 'preact-classic', enforce: 'pre',
    transform(code, id) {
      if (id.endsWith('.tsx')) return `/** @jsxRuntime classic */
/** @jsx wfH */
/** @jsxFrag wfFragment */
import { h as wfH, Fragment as wfFragment } from 'preact';
` + code;
    },
  }, {
    name: 'wf-render-blocking-entry',
    transformIndexHtml: { order: 'post', handler: (html: string) => html.replace(/<script type="module"( crossorigin)? src="\/assets\//, (m) => m.replace('<script type="module"', '<script type="module" blocking="render"')) },
  }, {
    name: 'wf-trip-stops-retry-url',
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle }) {
        if (!bundle) return [];
        const stops = Object.values(bundle).find((file) => file.type === 'chunk' && file.facadeModuleId?.endsWith('/src/data/day-stops.ts'));
        if (!stops) throw new Error('The Trip stops chunk is missing from the app build.');
        return [{ tag: 'meta', attrs: { name: 'wf-trip-stops', content: `/${stops.fileName}` } }];
      },
    },
  }],
  base: '/',
  publicDir: false,
  // development: false always: a NODE_ENV of "test" would otherwise build the dev JSX, with file paths in it.
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact', development: false } },
  // tools/build.mjs sets it true for --test-hooks builds only; false drops the hook's code from the build.
  define: { __WF_TEST_HOOKS__: 'false' },
  build: {
    target: 'es2022',
    // The worker precaches all chunks and CSS is a single file. Native imports can load
    // a tool on demand without shipping a second dependency map and preload polyfill.
    modulePreload: false,
    // Leave room for translated flows within the existing startup and lazy JavaScript budgets.
    minify: 'terser',
    terserOptions: { compress: { passes: 3 } },
    assetsInlineLimit: 0, // fonts stay files, so the worker precaches them
    cssCodeSplit: false,
    sourcemap: false,
    reportCompressedSize: false,
    // Everything the first screen needs stays in one file, also when a lazy screen (You) shares modules with it: otherwise
    // the bundler splits shared wording and the JSX runtime into files of their own, which compress worse and cost requests.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'shell', tags: ['$initial'] },
            // The Kit illustration also uses this renderer. Keep the optional
            // paint features separate from the planning and packing panels.
            { name: 'paint', test: /[/\\]core[/\\]bike[/\\]paint\.ts$/ },
            // The tools overview and bike picker share the saved bike choice and tyre settings.
            { name: 'tools', test: /[/\\](?:ui[/\\](?:tools[/\\](?:tools|bike-(?:choice|line|link))|trip[/\\]colour-dots|bike[/\\](?:fit-line|hint-seen))|tools[/\\]tyre[/\\](?:storage|choice)|core[/\\]wording[/\\]en-(?:care-link|tools))\.tsx?$/ },
            // Trip, You and En route share the bottle selector and numeric inputs without opening the ride forms.
            { name: 'tab-top', test: /[/\\](?:ui[/\\](?:tab-top\.tsx|page-return\.ts|theme-choice\.ts|moved-card\.tsx|trip[/\\]gpx-words\.ts|section-focus\.ts|carry-check\.tsx)|core[/\\](?:number|wording[/\\]de-stop-details)\.ts)$/ },
            // Reading public holidays already loads the opening-hours parser. Keep those downloads together.
            { name: 'opening-hours', test: /[/\\]core[/\\]hours[/\\](?:spans|holidays)\.ts$/ },
            // Load the editors only after a rider opens a form, including Share progress.
            { name: 'ride-forms', test: /[/\\](?:ui[/\\]ahead[/\\](?:manual-picker|progress-share|water-question)|core[/\\]wording[/\\]en-position-picker)\.tsx?$/ },
            // Trip always shows the tour check, climbs and packing with the route summary.
            { name: 'trip-route', test: /[/\\](?:ui[/\\](?:trip[/\\](?:run|getready|add-route|plan|read-gpx|route-edits|settings|summary|stops|personal-stops|tour-check|climb-check|stage-packing)|ahead[/\\]need-ready)\.tsx?|store[/\\]saved-routes\.ts|data[/\\](?:heights|openmeteo-prep)\.ts)$/ },
            // Backup reads trip records without opening any editor. Keep gear and ride history
            // independent too, so checking kit or opening a journal doesn't pull in other forms.
            { name: 'gear-library', test: /[/\\]core[/\\]gear[/\\]library\.ts$/ },
            { name: 'ride-history', test: /[/\\](?:store[/\\](?:journal|ride-times)\.ts|ui[/\\]trip[/\\]journal\.css)$/ },
            { name: 'tour-records', test: /[/\\](?:store[/\\](?:trip-library|trip-budget|variants|trip-stops)|core[/\\](?:engines[/\\]day-beds|route[/\\](?:stays|day-stops)))\.ts$/ },
            // The journal reads equipment reviews and the map reads route stops independently of packing.
            { name: 'review', test: /[/\\]ui[/\\]trip[/\\]review\.tsx$/ },
            { name: 'trip-map', test: /[/\\]core[/\\]route[/\\]trip-map\.ts$/ },
            // Share editor code and compression within a task. Neither group is part of route import.
            { name: 'tour-supplies', test: /[/\\]ui[/\\]trip[/\\](?:battery|meals|packing-list|trip-budget)\.tsx$/ },
            { name: 'tour-sharing', test: /[/\\]ui[/\\]trip[/\\](?:library|group|proposals|plans|transfer)\.tsx?$/ },
            // The same lookup and packing calculation serve the preview and the physical check.
            { name: 'tour-kit', test: /[/\\]ui[/\\]trip[/\\](?:departure|kit|kit-request|manifest|packing-preview|pack-progress|pack-names)\.tsx?$/ },
            // Both the calendar and stage changes preview the same plan and undo through the variant store.
            { name: 'tour-calendar', test: /[/\\](?:ui[/\\]trip[/\\](?:calendar|night|replan)\.tsx|data[/\\]replan\.ts|core[/\\]route[/\\](?:calendar-edit|journey)\.ts)$/ },
          ],
        },
      },
    },
  },
});
