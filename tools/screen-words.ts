import { createHash } from 'node:crypto';
import { normalizePath, type Plugin } from 'vite';
import ts from 'typescript';
import { STEP_PARTS } from '../src/core/parts/links.ts';
import { GUIDE } from '../src/core/parts/guide.ts';
import { STEP_PICTURES } from '../src/core/care/pictures.ts';
import { phrases as tripPhrases } from './trip-words.ts';
import { book } from '../src/core/finch/book.ts';
import { FN_FIT } from '../src/core/wording/en-finder.ts';
import { POINTS } from '../src/core/finder/rank.ts';
import { CARE_TASK_INDEX } from '../src/core/wording/en-care.ts';
import { PATTERN_LIST } from '../src/core/bike/paint.ts';
import { readFileSync } from 'node:fs';
import { encode } from '../src/core/finch/catalogue.ts';

// A data table can join the same translation file. Accept only literals and
// reject computed properties or references instead of evaluating source code.
function literal(node: ts.Node): unknown {
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return literal(node.expression);
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isStringLiteral(node)) return node.text;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literal);
  if (node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword) return node.kind === ts.SyntaxKind.TrueKeyword;
  if (ts.isObjectLiteralExpression(node)) return Object.fromEntries(node.properties.map(p => {
    if (!ts.isPropertyAssignment(p) || !(ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))) throw Error('Expected a data field');
    return [p.name.text, literal(p.initializer)];
  }));
  throw Error('Expected static data in a screen table');
}

// Like the editor catalogue, only data goes in these immutable offline assets.
// Keep controls and short labels together with their code. Long descriptions
// are resolved once, when their owning screen is first loaded.
// Share progress and the position picker open with one ride-forms request.
// The day brief may still be mounting then. Keep its short labels in its script.
const patternNames = new Set(PATTERN_LIST.map(pattern => pattern.name));
const pages = ['care-link', 'tyre-warn', 'advisor',
  'you', 'care', 'tyre', 'tyre-calc', 'tyre-notes', 'trip', 'trip-fields', 'prep', 'climb', 'import', 'import-refuse', 'ride-refuse',
  'tyre-screen', 'tyre-fields', 'tyre-labels', 'finder', 'learn', 'paint', 'climb-gear', 'trip-summary', 'track',
  'prepare-steps', 'moved', 'care-pictures', 'beds', 'hint', 'remove', 'tyre-card', 'tools', 'handoff', 'route-file'];
// These dictionaries contain only literal data. Keep their aliased keys and
// values together, with the same cache and validation as the rest of the text.
const dictionaries: Record<string, string[]> = {
  works: ['BRAKE_LESSON'],
  parts: ['TAG_WORDS'],
  prep: ['PREP_CHECKS'], enroute: ['E'], subtitles: ['SUB'],
  trip: ['TR'], 'trip-fields': ['OFFLINE'], tools: ['TL'], 'care-pictures': ['KIND_WORDS', 'IF_WORDS'],
  'tyre-notes': ['TN'], 'tyre-screen': ['TS'], 'tyre-labels': ['TF'], tyre: ['T', 'TS'],
  'ride-refuse': ['YR'], 'import-refuse': ['IR'], import: ['IM'],
  care: ['ROAD_CARD_INDEX', 'CARRY', 'VALUE_WORDS', 'RIM_WORDS', 'FIELD_WORDS', 'PART_LABEL', 'SECTION_LABEL', 'PARTS', 'SECTIONS', 'WHO_LABEL'],
  learn: ['NAMES', 'GROUP_NAMES', 'STEP_NAMES', 'KIND_NAMES', 'MORE_TAGS'],
  finder: ['FN_QUESTIONS', 'FN_ANSWERS', 'FN_TYPES', 'FN_NEED', 'FN_LOOK_LABEL'],
};
export function screenWords(): Plugin {
  const phrases: string[] = [];
  const patterns: string[] = [];
  const pairs: [string, string][] = [];
  // All lazy catalogues use the same check. Keep its module out of the shell
  // and give it a content hash like the catalogues themselves.
  const reader = `export async function read(url,size,integrity){
    const response=await fetch(url,{integrity});
    if(!response.ok)throw Error('Screen text unavailable');
    const words=await response.json();
    if(!Array.isArray(words)||words.length!==size||words.some(w=>typeof w!=='string'))throw Error('Invalid screen text');
    return words;
  }`;
  const moduleName = 'catalogue-' + createHash('sha256').update(reader).digest('hex').slice(0, 12) + '.js';
  return {
    name: 'wf-screen-words', enforce: 'pre', apply: 'build',
    buildStart() {
      this.emitFile({ type: 'asset', source: reader, fileName: 'assets/' + moduleName });
    },
    transform(code, id) {
      const path = normalizePath(id);
      // Resolve this graph once on the build host. The optional panel receives
      // a data table, never another copy of the editors or their dependencies.
      if (path.endsWith('/src/core/finch/book.ts')) {
        const shared = ['en-learn-parts', 'de-learn', 'en-parts', 'en-care-steps', 'en-works-lessons', 'en-finder-details'];
        const sheets = shared.map(name => JSON.parse(readFileSync(path.replace('/finch/book.ts', '/wording/' + name + '.json'), 'utf8')));
        // Unlike the six hashed sheets, this URL is stable across releases.
        // Pin the minified release bytes before reading any positional references.
        const locale = JSON.parse(readFileSync(path.replace('/src/core/finch/book.ts', '/public/locales/de-gpx.json'), 'utf8'));
        const integrity = 'sha256-' + createHash('sha256').update(JSON.stringify(locale)).digest('base64');
        sheets.push(locale);
        const index = phrases.push(encode(book, sheets)) - 1;
        // Refer to the same assets directly so the bundler doesn't emit
        // a separate one-line JavaScript URL proxy for each shared sheet.
        const urls = shared.map(name => "new URL('../wording/" + name + ".json',import.meta.url)");
        return "import { decode } from './catalogue.ts';" +
          'export const book=decode(__screenText(' + index + '),__finchSheets([' +
          urls.join(',') + '].map(async url=>(await fetch(url)).json()).concat(' +
          'fetch("/locales/de-gpx.json",{integrity:' + JSON.stringify(integrity) + '}).then(r=>r.json()))));';
      }
      const match = /\/src\/core\/wording\/en-([a-z-]+)\.ts$/.exec(path);
      const panel = /\/src\/ui\/trip\/(summary|plan-changes|tour-check|stage-packing|personal-stops|add-route|stops|getready|offline-status|climb-check|settings|stage-supply-estimate|route-map|street-download)\.tsx$/.test(path)
        || path.endsWith('/src/ui/trip/gpx-words.ts')
        || /\/src\/tools\/(care\/service|tyre\/ui)\.tsx$/.test(path)
        || path.endsWith('/src/ui/carry-check.tsx');
      // The backup panel and its preview already load alongside the profile's offline text.
      const choices = /\/src\/ui\/(tab-top|legal\/links|you\/(?:data|services)|trip\/(?:summary|trip-budget|review|replan|stage-packing|stage-supply-estimate|route-map))\.tsx?$/.test(path);
      if (panel || /\/src\/ui\/you\/(data\.tsx|services\.ts)$/.test(path) ||
        /\/src\/core\/wording\/de-(weather-refresh|weather-headline|climbing-card)\.ts$/.test(path)) {
        for (const { start, end, text } of tripPhrases(id, code))
          code = code.slice(0, start) + '__screenText(' + (phrases.push(text) - 1) + ')' + code.slice(end);
        if (!choices) return code;
      }
      const table = match?.[1] === 'finder' ? { name: 'FN_FIT', data: FN_FIT } :
        path.endsWith('/core/finder/rank.ts') ? { name: 'POINTS', data: POINTS } :
        path.endsWith('/core/parts/links.ts') ? { name: 'STEP_PARTS', data: STEP_PARTS } :
        path.endsWith('/core/parts/guide.ts') ? { name: 'GUIDE', data: GUIDE } :
        path.endsWith('/core/care/pictures.ts') ? { name: 'STEP_PICTURES', data: STEP_PICTURES } : undefined;
      const bilingual = /\/src\/(ui\/trip\/(kit|plan|journey-preview|departure|transfer|example|diary)|tools\/care\/(passport|pass-editor))\.tsx$/.test(path)
        || /\/src\/(ui|core)\/finch\/.*\.tsx?$/.test(path);
      const tables = path.endsWith('/src/core/wording/de-kit.ts') ? ['kitNamesDE'] :
        path.endsWith('/src/core/packing/for-trip.ts') ? ['kitItems'] :
        path.endsWith('/src/core/route/meals.ts') ? ['groceries'] :
        path.endsWith('/src/core/prep/items.ts') ? ['EVERY_TRIP', 'LONGER_TRIP'] :
        path.endsWith('/src/core/parts/view.ts') ? ['TYPICAL'] :
        path.endsWith('/src/core/bike/part-points.ts') ? ['NEEDS', 'PART_PLACES'] :
        path.endsWith('/src/core/care/type-order.ts') ? ['TYPE_USUAL', 'KEYS'] :
        path.endsWith('/src/core/finder/rank.ts') ? ['QUESTIONS', 'ORDER', 'TYPES'] :
        path.endsWith('/src/ui/trip/bag-label.ts') ? ['positions', 'en', 'de'] :
        path.endsWith('/src/ui/finch/model.ts') ? ['files', 'prompts', 'connectors', 'blocks'] :
        path.endsWith('/src/core/finch/help.ts') ? ['guides', 'filler', 'related'] :
        path.endsWith('/src/core/finch/vocabulary.ts') ? ['words'] :
        path.endsWith('/src/core/finch/query.ts') ? ['patterns', 'grammar', 'months', 'continuations', 'nouns'] :
        path.endsWith('/src/core/finch/stages.ts') ? ['titles'] :
        path.endsWith('/src/core/finch/gear.ts') ? ['locations', 'synonyms'] :
        path.endsWith('/src/core/finch/talk.ts') ? ['bagNames'] :
        path.endsWith('/src/ui/trip/battery.tsx') ? ['names', 'modes'] :
        path.endsWith('/src/ui/trip/trip-budget.tsx') ? ['labels', 'kinds'] :
        path.endsWith('/src/ui/trip/stage-packing.tsx') ? ['FIELDS'] :
        path.endsWith('/src/ui/trip/stage-supply-estimate.tsx') ? ['fields'] :
        path.endsWith('/src/ui/trip/calendar.tsx') ? ['modes', 'kinds'] :
        path.endsWith('/src/ui/trip/route-map.tsx') ? ['kinds', 'supplies'] :
        path.endsWith('/src/ui/trip/map-view.ts') ? ['colours'] :
        path.endsWith('/src/ui/trip/example.tsx') ? ['circuit'] :
        path.endsWith('/src/ui/trip/now.tsx') ? ['shortcuts', 'actions'] :
        path.endsWith('/src/ui/trip/pack-names.ts') ? ['names'] :
        path.endsWith('/src/ui/trip/packing-list.tsx') ? ['stays', 'missing'] :
        path.endsWith('/src/ui/trip/departure.tsx') ? ['words'] :
        path.endsWith('/src/core/parts/learn.ts') ? ['EDGES', 'CLASS_STEP', 'TAGS', 'STEP_GROUPS', 'STEPS', 'GROUPS', 'NEW_PARTS', 'FILLED', 'BUILD_SKIP', 'KINDS'] :
        path.endsWith('/src/tools/learn/ui.tsx') ? ['PART_LESSON', 'MODES', 'MAIN'] :
        path.endsWith('/src/core/parts/works.ts') ? ['WORK_STEPS', 'TOPICS'] :
        path.endsWith('/src/ui/trip/alternatives.tsx') ? ['names', 'advice', 'weatherText'] :
        path.endsWith('/src/core/wording/en-part-names.ts') ? ['PART_SHORT'] : match ? dictionaries[match[1]!] : undefined;
      const tripText = path.endsWith('/src/ui/trip/handoff.ts');
      const notes = /\/src\/(data\/routing|tools\/tyre\/storage)\.ts$/.test(path);
      if (!choices && !notes && !table && !bilingual && !tables && !tripText && (!match || !pages.includes(match[1]!))) return;
      const file = ts.createSourceFile(id, code, ts.ScriptTarget.Latest, false, path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const language = /\/src\/(?:core\/finch\/(?:help|query|talk|delay|stages|vocabulary|gear|ride|outlook)|ui\/finch\/(?:model|panel|details)|data\/routing)\.tsx?$/.test(path);
      const uses: { start: number; end: number; text: string; pattern?: boolean; other?: string; template?: boolean; table?: boolean; spread?: boolean; titles?: string }[] = [];
      const templateText = (part: ts.TemplateLiteralLikeNode) => {
        if (part.text.length < 14 || !part.text.includes(' ')) return;
        const start = part.getStart(file) + 1;
        const end = part.end - (part.kind === ts.SyntaxKind.TemplateTail ? 1 : 2);
        uses.push({ start, end, text: part.text, template: true });
      };
      const visit = (node: ts.Node) => {
        // Only static language vocabulary. A reusable matcher must have no
        // per-call lastIndex state. Leave global and sticky patterns inline.
        if (language && ts.isRegularExpressionLiteral(node) && node.text.length >= 14 &&
          /^[iu]*$/.test(node.text.slice(node.text.lastIndexOf('/') + 1))) {
          uses.push({ start: node.getStart(file), end: node.end, text: node.text, pattern: true });
          return;
        }
        // Keep all warnings, critical tasks and the before/after-ride
        // checklists in the workshop module. Scheduled maintenance names
        // share the offline index with their filters.
        if (match?.[1] === 'care' && ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) &&
          node.name.text === 'CARE_TASK_INDEX' && node.initializer) {
          const names: unknown[] = [];
          const filters = CARE_TASK_INDEX.map(({ name, why, ...fields }) => {
            const immediate = fields.critical || fields.section === 'ride' || fields.section === 'wet' || fields.alsoWet;
            names.push(immediate ? { name, why } : { why });
            return immediate ? fields : { ...fields, name };
          });
          uses.push({ start: node.initializer.getStart(file), end: node.initializer.end,
            text: JSON.stringify(filters), table: true, titles: JSON.stringify(names) });
          return;
        }
        if ((choices || match?.[1] === 'you' || match?.[1] === 'learn') && ts.isConditionalExpression(node)) {
          for (const arm of [node.whenTrue, node.whenFalse]) if (ts.isStringLiteral(arm) && arm.text.length >= 16 && arm.text.includes(' '))
            uses.push({ start: arm.getStart(file), end: arm.end, text: arm.text });
        }
        // These screens mix static labels with formatters. Group consecutive
        // labels like a dictionary, preserving property order and leaving the
        // formatters and standalone installation instructions in the module.
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer &&
          ['you:Y', 'care:C', 'trip-fields:TF', 'tyre-calc:TC', 'advisor:GA', 'tyre-fields:TQ', 'paint:PT', 'parts:PG', 'care-link:CL',
            'learn:LN', 'finder:FN', 'prep:PR', 'climb:CC', 'remove:RT', 'beds:BD'].includes(match?.[1] + ':' + node.name.text)) {
          const fields = ts.isAsExpression(node.initializer) ? node.initializer.expression : node.initializer;
          if (!ts.isObjectLiteralExpression(fields)) throw Error('Expected a screen dictionary');
          let labels: ts.PropertyAssignment[] = [];
          const flush = () => {
            if (labels.length < 4) labels.forEach(visit);
            else uses.push({ start: labels[0]!.getStart(file), end: labels.at(-1)!.end, spread: true, table: true,
              text: JSON.stringify(literal(ts.factory.createObjectLiteralExpression(labels))) });
            labels = [];
          };
          for (const p of fields.properties) {
            if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && ts.isStringLiteral(p.initializer)
              && !p.name.text.startsWith('youInstall') && p.name.text !== 'intro'
              && !(match?.[1] === 'paint' && patternNames.has(p.initializer.text))) labels.push(p);
            else { flush(); visit(p); }
          }
          flush();
          return;
        }
        if (table && ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === table.name && node.initializer) {
          uses.push({ start: node.initializer.getStart(file), end: node.initializer.end, text: JSON.stringify(table.data), table: true });
          return;
        }
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && tables?.includes(node.name.text)) {
          uses.push({ start: node.initializer.getStart(file), end: node.initializer.end, text: JSON.stringify(literal(node.initializer)), table: true });
          return;
        }
        // Keep the primary ride explanations, parts guide and pressure advice with their modules.
        if (match?.[1] === 'finder' || match?.[1] === 'works' || match?.[1] === 'parts') {
          ts.forEachChild(node, visit);
          return;
        }
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) &&
          ((bilingual && node.expression.text === 't') || (match?.[1] === 'climb' && node.expression.text === 'say'))) {
          const [en, de] = node.arguments;
          if (node.expression.text === 't' && node.arguments.length === 2 && en && de && ts.isStringLiteral(en) && ts.isStringLiteral(de)) {
            uses.push({ start: node.getStart(file), end: node.end, text: en.text, other: de.text });
            return;
          }
          for (const arg of node.arguments) if (ts.isStringLiteral(arg))
            uses.push({ start: arg.getStart(file), end: arg.end, text: arg.text });
        }
        if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && ts.isStringLiteral(node.initializer)) {
          const key = node.name.text, { text } = node.initializer;
          // Frame pattern names belong with their drawing code in the lazy paint module.
          if (match?.[1] === 'paint' && patternNames.has(text)) return;
          // Installation help remains available without the data sheet.
          // Care task titles and critical warnings also stay in the module.
          if ((match?.[1] === 'trip-summary' || text.length >= 15) && text.includes(' ') && !key.startsWith('youInstall') && key !== 'name' && key !== 'why' && key !== 'intro') {
            uses.push({ start: node.initializer.getStart(file), end: node.initializer.end, text });
          }
        }
        if (ts.isVariableDeclaration(node) && node.initializer && ts.isStringLiteral(node.initializer)
          && node.initializer.text.length >= 15 && node.initializer.text.includes(' '))
          uses.push({ start: node.initializer.getStart(file), end: node.initializer.end, text: node.initializer.text });
        if (ts.isTemplateExpression(node)) {
          templateText(node.head);
          for (const span of node.templateSpans) templateText(span.literal);
        }
        ts.forEachChild(node, visit);
      };
      visit(file);
      if (!uses.length) return;
      for (const { start, end, text, pattern, other, template, table, spread, titles } of uses.sort((a,b) => b.start - a.start)) {
        if (pattern) {
          code = code.slice(0, start) + '__screenPattern(' + (patterns.push(text) - 1) + ')' + code.slice(end);
          continue;
        }
        if (other !== undefined) {
          code = code.slice(0, start) + '__wfSay(t,__screenPair(' + (pairs.push([text, other]) - 1) + '))' + code.slice(end);
          continue;
        }
        const expression = '__screenText(' + (phrases.push(text) - 1) + ')';
        code = code.slice(0, start) + (spread ? '...' : '') +
          (template ? '${' + expression + '}' : table ? 'JSON.parse(' + expression + ')' : expression) +
          (titles ? '.map(((labels)=>(row,i)=>({...row,...labels[i]}))(' + titles + '))' : '') + code.slice(end);
      }
      return code;
    },
    // Resolve only within the owning lazy chunk. Introducing a top-level await
    // before chunking makes the bundler emit a separate proxy for each import.
    renderChunk(code, chunk) {
      const forms = code.includes('__screenFrame(');
      if (!code.includes('__screenText(') && !code.includes('__screenPair(')) {
        if (forms || code.includes('__screenPattern(')) throw Error('Missing screen catalogue in ' + chunk.name);
        return;
      }
      if (chunk.isEntry || chunk.name === 'shell') throw Error('Unexpected text dependency on startup');
      const words: string[] = [];
      const offsets = new Map<string, number>();
      const offset = (word: string) => {
        if (!offsets.has(word)) offsets.set(word, words.push(word) - 1);
        return offsets.get(word)!;
      };
      const paired = code.includes('__screenPair(');
      // A minifier may format catalogue indices such as 1000 as 1e3.
      const script = code.replace('__finchSheets(', 'await Promise.all(').replace(/__screenText\((\d+(?:e\d+)?)\)/g, (_, id) => {
        const word = phrases[Number(id)]!;
        if (word === undefined) throw Error('Missing screen text');
        return '__wording[' + offset(word) + ']';
      }).replace(/__screenPair\((\d+(?:e\d+)?)\)/g, (_, id) => {
        const pair = pairs[Number(id)];
        if (!pair) throw Error('Missing translation pair');
        // Most pairs occupy adjacent slots. Identical strings, including
        // shared translations, reuse the first offset in this catalogue.
        const en = offset(pair[0]), de = offset(pair[1]);
        return en + 1 === de ? String(en) : en + ',' + de;
      });
      const language: string[] = [];
      const resolved = script.replace(/__screenPattern\((\d+(?:e\d+)?)\)/g, (_, id) => {
        const pattern = patterns[Number(id)];
        if (!pattern) throw Error('Missing language pattern');
        const existing = language.indexOf(pattern);
        return '__wfGrammar[' + (existing < 0 ? language.push(pattern) - 1 : existing) + ']';
      }).replace(/__screenFrame\(["']([\w ~=:|-]+)["']\)/g, (_, fields) => '__wording[' + offset(fields) + ']');
      if (/__screen(Text|Pair|Frame|Pattern)/.test(resolved)) throw Error('Unresolved screen text in ' + chunk.name);
      // Pattern text stays verbatim, including escaped slashes. The final
      // delimiter separates the flags. Compile once per lazy module.
      const grammar = language.length ? 'const __wfGrammar=JSON.parse(__wording[' + offset(JSON.stringify(language.map(s => {
        const i = s.lastIndexOf('/');
        return [s.slice(1, i), s.slice(i + 1)];
      }))) + ']).map(p=>new RegExp(...p));' : '';
      const source = JSON.stringify(words);
      // Templates describe intrinsic attributes. Bind those bytes to the
      // consumer even if a stale cache returns valid JSON of the same size.
      const guard = forms || grammar ? ',"sha256-' + createHash('sha256').update(source).digest('base64') + '"' : '';
      const hash = createHash('sha256').update(source).digest('hex').slice(0, 12);
      const fileName = 'assets/screen-' + hash + '.json';
      this.emitFile({ type: 'asset', source, fileName });
      return `import {read as __read} from './${moduleName}';
        const __wording=await __read('/${fileName}',${words.length}${guard});
        ` + grammar + (paired ? 'function __wfSay(t,i,j=i+1){return t(__wording[i],__wording[j])}\n' : '') + resolved;
    },
  };
}
