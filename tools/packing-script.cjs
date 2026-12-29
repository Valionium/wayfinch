/* eslint-disable @typescript-eslint/no-require-imports -- the classic planner and its Node QA harness load the same source. */
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

// Wrap only the module boundary. Compiling or reformatting function bodies
// would invalidate the planner's source fingerprint (LC-FREEZE-01).
function packingScript() {
  const source = readFileSync(join(__dirname, '../src/core/packing/engine.js'), 'utf8');
  const end = /\nexport (\{ [a-zA-Z, ]+ \});\s*$/.exec(source);
  if (!end) throw Error('Missing packing engine exports');
  return "globalThis.WayfinchPacking = (() => {\n'use strict';\n" +
    source.slice(0, end.index) + '\nreturn Object.freeze(' + end[1] + ');\n})();\n';
}
module.exports = { packingScript };
