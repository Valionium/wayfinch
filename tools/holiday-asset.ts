import { createHash } from 'node:crypto';
import { parseAst, type ESTree, type Plugin } from 'vite';

// The pinned opening_hours module embeds all its calendars as literal data. Store each
// set of field names and each holiday name only once, in the offline dictionary.
// A negative first number marks a packed row. Reject unknown data instead of guessing.
function literal(node: ESTree.Node | null): unknown {
  if (node?.type === 'Literal') return node.value;
  if (node?.type === 'ArrayExpression') return node.elements.map(literal);
  if (node?.type === 'UnaryExpression' && node.operator === '-' && node.argument.type === 'Literal'
    && typeof node.argument.value === 'number') return -node.argument.value;
  if (node?.type === 'ObjectExpression') return Object.fromEntries(node.properties.map((p) => {
    if (p.type !== 'Property' || p.computed || p.kind !== 'init') throw new Error('Unsupported calendar key');
    return [p.key.type === 'Identifier' ? p.key.name : literal(p.key), literal(p.value)];
  }));
  throw new Error('Unsupported calendar entry');
}

// The same parser embeds thousands of spellings of the 19 weekdays and months.
// Group spellings with identical ordered readings. Only the pinned data is packed,
// never a rider's input. Each token gets its own objects, just as in the source.
type Dictionary = (rows: string) => string;
function packSpellings(code: string, dictionary?: (rows: string, meanings: [string, string][]) => string, hydrate = ''): string {
  const start = code.indexOf('var crossLocale =');
  const end = code.indexOf('var regionLangs =');
  if (start < 0 || end <= start) throw new Error('Missing opening_hours spellings');
  const statement = parseAst(code.slice(start, end)).body[0];
  if (statement?.type !== 'VariableDeclaration') throw new Error('Unexpected opening_hours spellings');
  const table = literal(statement.declarations[0]!.init) as Record<string, { lang: string; meaning: string; type: string }[]>;
  const meanings: [string, string][] = [];
  const groups = new Map<string, string[]>();
  for (const [word, readings] of Object.entries(table)) {
    if (/[~|]/.test(word)) throw new Error('Reserved spelling separator');
    const key = readings.map(({ lang, meaning, type }) => {
      if (!/^[a-z]+$/i.test(lang)) throw new Error('Unexpected opening_hours language');
      const index = meanings.findIndex(([m, t]) => m === meaning && type === t);
      return lang + (index < 0 ? meanings.push([meaning, type]) - 1 : index).toString(36);
    }).join(',');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(word);
  }
  if (meanings.length > 36) throw new Error('Too many calendar meanings');
  const rows = [...groups].map(([key, words]) => [key, ...words].join('|')).sort().join('~');
  const unpack = `Object.fromEntries(${dictionary ? 'rows' : JSON.stringify(rows)}.split('~').flatMap(row => {
    const [key,...words]=row.split('|');
    return words.map(word => [word,key.split(',').map(code => {
      const [meaning,type]=${dictionary ? 'meanings' : JSON.stringify(meanings)}[parseInt(code.slice(-1),36)];
      return { lang:code.slice(0,-1), meaning, type };
    })]);
  }))`;
  // The parser keeps a reference to this table. Fill it in place once the
  // data loader has the dictionary. No network work during module evaluation.
  const data = dictionary
    ? `var crossLocale = {}; index.spellings = {url:${JSON.stringify(dictionary(rows, meanings))},fill:text=>{
        const [rows,dates,columns,names,extra,meanings]=JSON.parse(text);
        const tokens=${unpack};
        ${hydrate}
        Object.assign(crossLocale,tokens);
      }};`
    : `var crossLocale = ${unpack};`;
  return code.slice(0, start) + data + '\n' + code.slice(end);
}

type Messages = Record<string, Record<string, string>>;
export function packCalendar(code: string, dictionary?: Dictionary, extra?: {
  messages: unknown; corrections: unknown; regions: unknown; presets: string[]; canonical: unknown; universal: unknown;
}): string {
  const end = code.indexOf('var holiday_definitions =');
  if (end < 0) throw new Error('Missing opening_hours calendar');
  const entries = parseAst(code.slice(0, end)).body.filter((s) => s.type !== 'ImportDeclaration');
  const calendars = Object.fromEntries(entries.map((s) => {
    if (s.type !== 'VariableDeclaration' || s.declarations.length !== 1) throw new Error('Unexpected opening_hours declaration');
    const d = s.declarations[0]!;
    if (d.id.type !== 'Identifier' || !/^[a-z]{2}$/.test(d.id.name)) throw new Error('Unexpected calendar id');
    return [d.id.name, literal(d.init)];
  }));
  const columns: string[][] = [];
  const shapes = new Map<string, number>();
  const names = new Map<string, number>();
  // Many regions use the same long "if Sunday then next Monday" rules.
  // Share the name pool and use a disjoint range below every packed date.
  const repeats = new Map<string, number>();
  JSON.stringify(calendars, (key, value: unknown) => {
    if (key !== 'name' && typeof value === 'string' && value.length > 10)
      repeats.set(value, (repeats.get(value) ?? 0) + 1);
    return value;
  });
  const rows = JSON.stringify(calendars, (_, value: unknown) => {
    if (typeof value === 'string' && (repeats.get(value) ?? 0) > 10) {
      if (!names.has(value)) names.set(value, names.size);
      return -1000000 - names.get(value)!;
    }
    // A break [month, day, month, day] needs just two 9-bit positions.
    // Store the duration first. Most breaks are short even late in the year,
    // so the common case fits in five digits. Keep the reserved range.
    if (typeof value === 'number' && value <= -32000) throw new Error('Reserved calendar range');
    if (Array.isArray(value) && value[0] < 0) throw new Error('Reserved calendar row');
    if (Array.isArray(value) && value.length === 4 &&
      value.every((n, i) => Number.isInteger(n) && n >= 1 && n <= (i % 2 ? 31 : 12))) {
      const start = value[0] * 32 + value[1];
      const end = value[2] * 32 + value[3];
      return -(32000 + (end + 512 - start) % 512 * 1000 + start);
    }
    if (!value || typeof value !== 'object' || Array.isArray(value) || !('name' in value)) return value;
    if (typeof value.name !== 'string') throw new Error('Unexpected holiday name');
    if (!names.has(value.name)) names.set(value.name, names.size);
    const keys = Object.keys(value);
    const shape = JSON.stringify(keys);
    if (!shapes.has(shape)) shapes.set(shape, columns.push(keys) - 1);
    return [~shapes.get(shape)!, ...Object.values({ ...value, name: names.get(value.name) })];
  });
  const revive = `(_,v)=>{
      if (typeof v==='number' && v<=-1000000) return names[-v-1000000];
      if (typeof v==='number' && v<=-32000) {
        const start=-v%1000,end=(start+Math.floor((-v-32000)/1000))%512;
        return [start>>5,start%32,end>>5,end%32];
      }
      return Array.isArray(v) && v[0]<0 ? Object.fromEntries(columns[~v[0]].map((k,i)=>[k,k==='name'?names[v[i+1]]:v[i+1]])) : v;
    }`;
  if (dictionary) {
    // Keep the country references held by the frozen table. Both datasets are
    // ready before hoursCode() exposes the parser, including on an offline retry.
    const countries = Object.keys(calendars).map((id) => id + '={}').join(',');
    const restoreMessages = extra ? `index.presets=extra.presets;
    Object.assign(canonical,extra.canonical);
    Object.assign(universal,extra.universal);
    Object.assign(data$1,extra.corrections);
    Object.assign(regionLangs,extra.regions);
    for (const [section,rows] of Object.entries(extra.messages)) {
      for (const [i,lang] of ['en','de'].entries())
        (data[lang]??={})[section]=Object.fromEntries(rows.map(row=>[row[0], row[i+1]]));
    }` : '';
    const hydrate = `const calendar=JSON.parse(dates,${revive});
      ${restoreMessages}
      for (const id of Object.keys(holiday_definitions)) Object.assign(holiday_definitions[id],calendar[id]);`;
    return code.slice(0, entries[0]!.start) + 'const ' + countries + ';\n' +
      packSpellings(code.slice(end), (tokens, meanings) => dictionary(JSON.stringify([tokens, rows, columns, [...names.keys()], extra, meanings])), hydrate);
  }
  const data = `const columns=${JSON.stringify(columns)},names=${JSON.stringify([...names.keys()])};
    const {${Object.keys(calendars).join(',')}}=JSON.parse(${JSON.stringify(rows)},${revive});`;
  return code.slice(0, entries[0]!.start) + data + '\n' + packSpellings(code.slice(end), dictionary);
}

// The app never asks the parser for diagnostics in other languages. This
// table is only for output, separate from the worldwide input vocabulary.
function diagnostics(code: string) {
  const start = code.indexOf('var data =');
  const end = code.indexOf('function interpolate(', start);
  if (start < 0 || end <= start) throw new Error('Missing opening_hours messages');
  const statement = parseAst(code.slice(start, end)).body[0];
  if (statement?.type !== 'VariableDeclaration') throw new Error('Unexpected opening_hours messages');
  const { en, de } = literal(statement.declarations[0]!.init) as Record<string, Messages>;
  if (!en || !de) throw new Error('Missing app languages');
  const replace = (data: object) => code.slice(0, start) + 'var data = ' + JSON.stringify(data) + ';\n' + code.slice(start + statement.end);
  return { en, de, replace };
}

export function appDiagnostics(code: string): string {
  const { en, de, replace } = diagnostics(code);
  return replace({ en, de });
}

// The output messages use the same keys in both languages. Keep those keys
// once, next to the offline input vocabulary, without another request.
export function packHours(code: string, dictionary: Dictionary): string {
  const { en, de, replace } = diagnostics(code);
  const keys = (v: object) => JSON.stringify(Object.keys(v).sort());
  if (keys(en) !== keys(de)) throw new Error('Different opening_hours sections');
  const tables = Object.fromEntries(Object.entries(en).map(([section, entries]) => {
    const other = de[section]!;
    if (keys(entries) !== keys(other)) throw new Error('Different opening_hours messages');
    return [section, Object.entries(entries).map(([key, text]) => [key, text, other[key]])];
  }));
  // These two static vocabulary tables are consulted only when parsing.
  // Keep the objects held by resolver_layers, filling them with the dictionary.
  let script = replace({});
  function extract(name: string, next: string, declaration = 'var ' + name + ' = {};') {
    const start = script.indexOf('var ' + name + ' =');
    const end = script.indexOf('var ' + next + ' =', start);
    if (start < 0 || end <= start) throw new Error('Missing opening_hours ' + name);
    const block = parseAst(script.slice(start, end)).body;
    const statement = block[0];
    if (block.length !== 1 || statement?.type !== 'VariableDeclaration' || statement.declarations.length !== 1)
      throw new Error('Unexpected opening_hours ' + name);
    const table = literal(statement.declarations[0]!.init);
    script = script.slice(0, start) + declaration + '\n' + script.slice(start + statement.end);
    return table;
  }
  const corrections = extract('data$1', 'data');
  // Declare the three resolver tables together. The resolver holds these
  // same objects across a failed dictionary fetch and an offline retry.
  const universal = extract('universal', 'crossLocale', '');
  const canonical = extract('canonical', 'crossLocale', '');
  const regions = extract('regionLangs', 'resolver_layers', 'var regionLangs = {}, canonical = {}, universal = {};');
  // These constructor tables are literal data. Preserve private copies for
  // each parser and keep the existing dictionary's single offline request.
  const names = ['months', 'weekdays', 'string_to_token_map', 'default_prettify_conf', 'osm_tag_defaults', 'weekday_name_to_num'];
  const ctor = parseAst(script).body.find(n => n.type === 'FunctionDeclaration' && n.id?.name === 'index');
  if (ctor?.type !== 'FunctionDeclaration' || !ctor.body) throw Error('Missing opening_hours constructor');
  const presets: string[] = [];
  for (const statement of [...ctor.body.body].reverse()) {
    if (statement.type !== 'VariableDeclaration') continue;
    for (const { id, init } of [...statement.declarations].reverse()) {
      if (id.type !== 'Identifier' || !names.includes(id.name) || !init) continue;
      const i = presets.push(JSON.stringify(literal(init))) - 1;
      script = script.slice(0, init.start) + 'JSON.parse(index.presets[' + i + '])' + script.slice(init.end);
    }
  }
  if (presets.length !== names.length) throw Error('Unexpected opening_hours presets');
  return packCalendar(script, dictionary, { messages: tables, corrections, regions, presets, canonical, universal });
}

// Keep the full parser, including the warning pass that orders selectors for
// prettifyValue(). Wayfinch never displays parser diagnostics. Retain the
// warning indices for token correction but omit building messages for them.
export function hoursForApp(source: string) {
  const tree = parseAst(source);
  const ctor = tree.body.find(node => node.type === 'FunctionDeclaration' && node.id?.name === 'index');
  if (ctor?.type !== 'FunctionDeclaration' || !ctor.body) throw Error('Missing opening_hours constructor');
  const omit = new Set(['getStateString', 'getComment', 'getPublicHolidayContext', 'getStructuredWarnings',
    'getNextChange', 'isWeekStable', 'isEqualTo', 'getOpenDuration']);
  const sections = ctor.body.body.filter(n => n.type === 'ExpressionStatement' &&
    n.expression.type === 'AssignmentExpression' && n.expression.left.type === 'MemberExpression' &&
    n.expression.left.object.type === 'ThisExpression' && n.expression.left.property.type === 'Identifier' &&
    omit.delete(n.expression.left.property.name));
  if (omit.size) throw Error('Unexpected opening_hours methods');
  const edits: { start: number; end: number; value: string }[] = sections.map(n => ({ start: n.start, end: n.end, value: '' }));
  const warnings = ctor.body.body.find(n => n.type === 'FunctionDeclaration' && n.id?.name === 'getWarnings');
  if (warnings?.type !== 'FunctionDeclaration' || !warnings.body) throw Error('Missing opening_hours diagnostics');
  const [list, loop, result] = warnings.body.body.slice(-3);
  if (list?.type !== 'VariableDeclaration' || list.declarations[0]?.id.type !== 'Identifier' ||
    list.declarations[0].id.name !== 'warnings' || loop?.type !== 'ForStatement' ||
    result?.type !== 'ReturnStatement' || result.argument?.type !== 'Identifier' || result.argument.name !== 'warnings')
    throw Error('Unexpected opening_hours diagnostics');
  edits.push({ start: loop.start, end: loop.end, value: '' });
  function visit(node: ESTree.Node) {
    if (node === loop) return;
    if (node.type === 'ThrowStatement') {
      edits.push({ start: node.argument.start, end: node.argument.end, value: "'Invalid opening hours'" });
      return;
    }
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' &&
      node.callee.object.type === 'Identifier' && node.callee.object.name === 'parsing_warnings' &&
      node.callee.property.type === 'Identifier' && node.callee.property.name === 'push') {
      const row = node.arguments[0];
      if (row?.type !== 'ArrayExpression') throw Error('Unexpected opening_hours warning');
      edits.push({ start: row.start, end: row.end, value: '[]' });
      return;
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) {
        for (const item of child) if (item?.type) visit(item);
      } else if (child?.type) visit(child);
    }
  }
  for (const node of ctor.body.body) if (!sections.includes(node)) visit(node);
  for (const edit of edits.sort((a, b) => b.start - a.start))
    source = source.slice(0, edit.start) + edit.value + source.slice(edit.end);
  return source;
}

export const holidayAsset: Plugin = {
  name: 'wf-holiday-data', apply: 'build', enforce: 'pre',
  transform(code, id) {
    if (!id.replaceAll('\\', '/').endsWith('/opening_hours/build/opening_hours.esm.mjs')) return;
    // Like the guide's vocabulary, this is data. Precache it under its own
    // content hash so changes to the parser do not invalidate the dictionary.
    return packHours(hoursForApp(code), (rows) => {
      const hash = createHash('sha256').update(rows).digest('hex').slice(0, 12);
      const fileName = `assets/hours-spellings-${hash}.txt`;
      this.emitFile({ type: 'asset', fileName, source: rows });
      return '/' + fileName;
    });
  },
};
