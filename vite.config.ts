// The app's build (sub-project 5). tools/build.mjs runs it only with the launch switch on, into a folder of its own.
// `publicDir` is off on purpose: tools/build.mjs copies public/ itself, so nothing in it reaches a build by accident.
import { defineConfig } from 'vite';

export default defineConfig({
  // The entry script holds the first frame until it has run (blocking="render"), so the bike is drawn, and named, when a page that
  // glides in from the bag planner is revealed (spec section 9.8; the owner's device check of 5 November). Before it runs the page is
  // an empty #app, so the hold keeps back nothing a rider could see; a script that fails ends it (LC-GLIDE-OFF). Vite drops the
  // attribute from index.html's own tag, so it is put back on the built one here.
  plugins: [{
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
            // The tools share the bike picker and its hints. Bundle their small modules together to avoid separate downloads.
            { name: 'bike-picker', test: /[/\\](?:ui[/\\](?:tools[/\\]bike-(?:choice|line|link)|trip[/\\]colour-dots|bike[/\\](?:fit-line|hint-seen))|tools[/\\]tyre[/\\]choice|core[/\\]wording[/\\]en-(?:care-link|tools))\.tsx?$/ },
            // The tab heading and page-return listeners both follow the shared theme after the shell renders.
            { name: 'tab-top', test: /[/\\]ui[/\\](?:tab-top\.tsx|page-return\.ts|theme-choice\.ts|moved-card\.tsx)$/ },
            // Keep offline preparation, its forecast requests and the shared wording loader together.
            { name: 'offline-progress', test: /[/\\]data[/\\]openmeteo-prep\.ts$|[/\\]ui[/\\](?:trip[/\\](?:run\.tsx|getready\.tsx|gpx-words\.ts)|ahead[/\\]need-ready\.tsx|section-focus\.ts)$|[/\\]core[/\\]wording[/\\]de-stop-details\.ts$/ },
            // Route summary checks are only used inside the route summary.
            { name: 'route-summary-tools', test: /[/\\]ui[/\\]trip[/\\](?:climb-check|stage-packing)\.tsx$/ },
            // Reading public holidays already loads the opening-hours parser. Keep those downloads together.
            { name: 'opening-hours', test: /[/\\]core[/\\]hours[/\\](?:spans|holidays)\.ts$/ },
            // Position, water and progress sharing are forms opened from the already visible En route controls.
            { name: 'ride-forms', test: /[/\\](?:ui[/\\]ahead[/\\](?:manual-picker|progress-share|water-question)|core[/\\]wording[/\\]en-position-picker)\.tsx?$/ },
            // The route summary and the stop planner both use the overnight search and stage boundaries.
            { name: 'trip-stages', test: /[/\\]core[/\\](?:engines[/\\]day-beds|route[/\\]day-stops)\.ts$/ },
            // Share the route editor, waypoints, summary and settings in one offline script.
            { name: 'trip-route', test: /[/\\](?:ui[/\\]trip[/\\](?:add-route\.tsx|plan\.tsx|read-gpx\.ts|route-edits\.ts|settings\.tsx|summary\.tsx|stops\.ts|personal-stops\.tsx)|store[/\\]saved-routes\.ts|data[/\\]heights\.ts)$/ },
          ],
        },
      },
    },
  },
});
