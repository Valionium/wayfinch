// The app's build (sub-project 5). tools/build.mjs runs it only with the launch switch on, into a folder of its own.
// `publicDir` is off on purpose: tools/build.mjs copies public/ itself, so nothing in it reaches a build by accident.
import { defineConfig, minify } from 'vite';
import { minify as terser } from 'terser';
import { importNames } from './tools/module-names.ts';
import { wordKeys } from './tools/word-keys.ts';
import { tripWords } from './tools/trip-words.ts';
import { screenWords } from './tools/screen-words.ts';
import { compactJsx, initialFrames } from './tools/compact-jsx.ts';
import { holidayAsset } from './tools/holiday-asset.ts';
import { projectionBuild } from './tools/projection-build.ts';

export default defineConfig({
  // The entry script holds the first frame until it has run (blocking="render"), so the bike is drawn, and named, when a page that
  // glides in from the bag planner is revealed (spec section 9.8; the owner's device check of 5 November). Before it runs the page is
  // an empty #app, so the hold keeps back nothing a rider could see; a script that fails ends it (LC-GLIDE-OFF). Vite drops the
  // attribute from index.html's own tag, so it is put back on the built one here.
  plugins: [projectionBuild, wordKeys(true), holidayAsset, tripWords(), screenWords(), compactJsx, initialFrames(), {
    // Vite still wraps dynamic imports for lazy styles when module preloads
    // are off. With one blocking stylesheet these lists are always empty.
    // Let import failures propagate to each screen's existing retry path.
    name: 'wf-native-imports', apply: 'build', enforce: 'pre',
    transform(_code, id) {
      const { modulePreload, cssCodeSplit } = this.environment.config.build;
      if (id === '\0vite/preload-helper.js' && modulePreload === false && !cssCodeSplit)
        return 'export const __vitePreload = load => load();';
    },
  }, {
    // Simplify linked modules after the text catalogues have been extracted.
    // Keep Terser last for stable quoting and the existing module contracts.
    name: 'wf-compact-modules', apply: 'build', enforce: 'post',
    async renderChunk(code, chunk) {
      const result = await minify(chunk.fileName, code, {
        module: true, compress: { target: 'es2022', joinVars: false }, mangle: true,
        codegen: { legalComments: 'inline' },
      });
      if (result.errors.length) throw new Error(result.errors.map(error => error.message).join('\n'));
      const output = await terser(result.code, {
        module: true, compress: { passes: 4 }, format: { wrap_func_args: false },
        nameCache: importNames(result.code),
      });
      if (!output.code) throw new Error('Empty chunk: ' + chunk.fileName);
      return output.code;
    },
  }, {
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
    // The chunk hook above runs Terser once with a fresh name cache per file.
    minify: false,
    cssMinify: 'lightningcss',
    assetsInlineLimit: 0, // fonts stay files, so the worker precaches them
    cssCodeSplit: false,
    sourcemap: false,
    reportCompressedSize: false,
    // Everything the first screen needs stays in one file, also when a lazy screen (You) shares modules with it: otherwise
    // the bundler splits shared wording and the JSX runtime into files of their own, which compress worse and cost requests.
    rolldownOptions: {
      output: {
        minify: false,
        codeSplitting: {
          groups: [
            // The same module runs on the page and in the offline writer. It must not import the UI.
            { name: 'offline-store', priority: 10, test: /[/\\](?:store[/\\](?:offline-batch|offline-fields|db)\.ts|node_modules[/\\]idb[/\\])/ },
            { name: 'shell', tags: ['$initial'] },
            // The Kit illustration also uses this renderer. Keep the optional
            // paint features separate from the planning and packing panels.
            { name: 'paint', test: /[/\\]core[/\\]bike[/\\]paint\.ts$/ },
            // The tools overview and bike picker share the saved bike choice and tyre settings.
            { name: 'tools', test: /[/\\](?:ui[/\\](?:back-bar[/\\]back-bar|tools[/\\](?:tools|bike-(?:choice|line|link))|trip[/\\]colour-dots|bike[/\\](?:fit-line|hint-seen))|tools[/\\]tyre[/\\](?:storage|choice)|core[/\\]wording[/\\]en-(?:care-link|tools))\.tsx?$/ },
            // Trip, You and En route share the bottle selector and numeric inputs without opening the ride forms.
            { name: 'tab-top', test: /[/\\](?:ui[/\\](?:tab-top\.tsx|page-return\.ts|theme-choice\.ts|moved-card\.tsx|trip[/\\]gpx-words\.ts|section-focus\.ts|carry-check\.tsx)|core[/\\](?:number|wording[/\\]de-stop-details)\.ts)$/ },
            // Reading public holidays already loads the opening-hours parser. Keep those downloads together.
            { name: 'opening-hours', test: /[/\\](?:core[/\\]hours[/\\](?:spans|holidays)|data[/\\]hours-code)\.ts$/ },
            // Load the editors only after a rider opens a form, including Share progress.
            { name: 'ride-forms', test: /[/\\](?:ui[/\\]ahead[/\\](?:manual-picker|progress-share|water-question)|core[/\\]wording[/\\]en-position-picker)\.tsx?$/ },
            // Calendar, changed stages, alternatives and route summary use the same trip records.
            { name: 'trip-route', test: /[/\\](?:ui[/\\](?:trip[/\\](?:run|getready|add-route|plan|read-gpx|route-edits|settings|summary|stops|personal-stops|tour-check|climb-check|stage-packing|review|plan-changes|alternatives|calendar|night|replan)|ahead[/\\]need-ready)\.tsx?|store[/\\](?:saved-routes|trip-library|trip-budget|variants|trip-stops)\.ts|core[/\\](?:engines[/\\]day-beds|route[/\\](?:stays|day-stops|trip-map|calendar-edit|journey))\.ts|data[/\\](?:heights|openmeteo-prep|replan)\.ts)$/ },
            // The gear library and ride history can also be opened independently.
            { name: 'gear-library', test: /[/\\]core[/\\]gear[/\\]library\.ts$/ },
            { name: 'ride-history', test: /[/\\](?:store[/\\](?:journal|ride-times)\.ts|ui[/\\]trip[/\\]journal\.css)$/ },
            // The diary, recap and pace views share private ride records.
            // Keep them out of the store chunk so opening a trip stays cheap.
            { name: 'tour-records', test: /[/\\]ui[/\\]trip[/\\](?:diary|journal|recap|personal-pace)\.tsx$/ },
            // The kit already reads the shared group plan. Keep both editors off the route import path.
            { name: 'tour-supplies', test: /[/\\]ui[/\\]trip[/\\](?:battery|meals|packing-list|trip-budget)\.tsx$/ },
            // Gear lookup uses the German kit names here. Keep this table off the cost, nights and maintenance paths.
            { name: 'tour-sharing', test: /(?:[/\\]ui[/\\]trip[/\\](?:library|group|proposals|plans|transfer|departure|kit|kit-request|manifest|packing-preview|pack-progress|pack-names)\.tsx?|[/\\]core[/\\]finch[/\\]gear\.ts)$/ },
          ],
        },
      },
    },
  },
});
