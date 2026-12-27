/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS, so the QA suites (plain Node scripts) can require it too */
// The bag planner's bike module, /tools/bags/bike.js (spec section 7.4): one entry for the build and for Load Check's QA suites, so
// both run the same code. A classic script that sets window.WayfinchBike.
const path=require('node:path');
const ROOT=path.join(__dirname,'..');
const options={
  stdin:{
    contents:"import { bagShape, bikeArt, casingFor, frameKept, labelOf, shapedArt, DEFAULT_COLOURS, FADES, colourName, forkColours, nearestSwatchName, normaliseBike, oklabMedian, PAINT_WORDS, PAIR_OFFSET, pairFor, PATTERN_LIST, resolveBikeSpec, SWATCHES } from './src/core/bike/planner.ts';\n"
      +'window.WayfinchBike = Object.freeze({ bikeArt, resolveBikeSpec, SWATCHES, nearestSwatchName, normaliseBike, oklabMedian, PATTERN_LIST, FADES, DEFAULT_COLOURS, PAINT_WORDS, forkColours, pairFor, colourName, bagShape, PAIR_OFFSET, shapedArt, frameKept, casingFor, labelOf });\n',
    resolveDir:ROOT,
    sourcefile:'bike-entry.ts',
    loader:'ts',
  },
  absWorkingDir:ROOT,
  bundle:true,
  write:false,
  format:'iife',
  target:'es2020',
  platform:'browser',
  charset:'utf8',
  legalComments:'none',
  minify:true,
  logLevel:'silent',
};
// The photo colour picker (spec 7.4, "Colour from a photo"): /tools/bags/bike-photo.js, loaded on demand; window.WayfinchBikePhoto.
const photoOptions={...options,stdin:{...options.stdin,
  contents:"import { openPicker } from './src/ui/bike-photo/picker.ts';\n"+'window.WayfinchBikePhoto = Object.freeze({ openPicker });\n',
  sourcefile:'bike-photo-entry.ts'}};
// The Gear advisor's search (sub-project 13): /tools/bags/advisor.js, loaded only when the advisor opens; window.WayfinchAdvisor.
const advisorOptions={...options,stdin:{...options.stdin,
  contents:"import { advise, adviseSteps, biggerOffered, biggerSteps } from './src/core/advisor/search.ts';\nimport { autoBalance, balance, frameRoom, handlingFirst, PAIR_UNEVEN } from './src/core/advisor/balance.ts';\nimport { DECIDED, MIN_GAIN_BACK_L, MIN_GAIN_SCORE, SIZE_RANGES, WEIGHTS } from './src/core/advisor/table.ts';\n"
    +'window.WayfinchAdvisor = Object.freeze({ adviseSteps, advise, biggerOffered, biggerSteps, balance, autoBalance, handlingFirst, frameRoom, PAIR_UNEVEN, WEIGHTS, SIZE_RANGES, MIN_GAIN_BACK_L, MIN_GAIN_SCORE, DECIDED });\n',
  sourcefile:'advisor-entry.ts'}};
// The weight map (design of 8 Nov 2026): /tools/bags/weightmap.js, loaded on the first press of Show weight map; window.WayfinchWeightMap.
const weightMapOptions={...options,stdin:{...options.stdin,
  contents:"import { render } from './src/ui/weight-map/view.ts';\n"+'window.WayfinchWeightMap = Object.freeze({ render });\n',
  sourcefile:'weightmap-entry.ts'}};
// Our own colour picker (wish 4, design of 14 Nov 2026): /tools/bags/colours.js, loaded on the first tap of More colours; window.WayfinchColours.
const coloursOptions={...options,stdin:{...options.stdin,
  contents:"import { openColours } from './src/ui/colour-picker/picker.ts';\n"+'window.WayfinchColours = Object.freeze({ openColours });\n',
  sourcefile:'colours-entry.ts'}};
let cached=null,cachedAdvisor=null,cachedMap=null;
/** weightmap.js's text, built once per process, for the QA suites' page VM. */
function weightMapScriptSync(){
  if(cachedMap===null)cachedMap=Buffer.from(require('esbuild').buildSync(weightMapOptions).outputFiles[0].contents).toString('utf8');
  return cachedMap;
}
/** The script's text, built once per process (the QA suites build many pages). */
function bikeScriptSync(){
  if(cached===null)cached=Buffer.from(require('esbuild').buildSync(options).outputFiles[0].contents).toString('utf8');
  return cached;
}
/** advisor.js's text, built once per process, for the QA suites' page VM (qa/app-vm.cjs). */
function advisorScriptSync(){
  if(cachedAdvisor===null)cachedAdvisor=Buffer.from(require('esbuild').buildSync(advisorOptions).outputFiles[0].contents).toString('utf8');
  return cachedAdvisor;
}
const gearOptions={...options,jsx:'automatic',jsxImportSource:'preact',stdin:{...options.stdin,
  contents:"import './src/ui/gear/library.tsx';\n",sourcefile:'gear-entry.ts'}};
module.exports={bikeScriptOptions:options,gearOptions,photoScriptOptions:photoOptions,coloursOptions,advisorScriptOptions:advisorOptions,weightMapOptions,bikeScriptSync,advisorScriptSync,weightMapScriptSync};
