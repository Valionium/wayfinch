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
function packSpellings(code: string, dictionary?: Dictionary, hydrate = ''): string {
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
      const [meaning,type]=${JSON.stringify(meanings)}[parseInt(code.slice(-1),36)];
      return { lang:code.slice(0,-1), meaning, type };
    })]);
  }))`;
  // The parser keeps a reference to this table. Fill it in place once the
  // data loader has the dictionary. No network work during module evaluation.
  const data = dictionary
    ? `var crossLocale = {}; index.spellings = {url:${JSON.stringify(dictionary(rows))},fill:text=>{
        const [rows,dates,columns,names]=JSON.parse(text);
        const tokens=${unpack};
        ${hydrate}
        Object.assign(crossLocale,tokens);
      }};`
    : `var crossLocale = ${unpack};`;
  return code.slice(0, start) + data + '\n' + code.slice(end);
}

export function packCalendar(code: string, dictionary?: Dictionary): string {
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
  const rows = JSON.stringify(calendars, (_, value: unknown) => {
    // A break [month, day, month, day] needs just two 9-bit positions.
    // Store the start and a three-digit offset so equal lengths compress
    // together. The offset wraps at 512, also for breaks across New Year.
    if (typeof value === 'number' && value <= -32000) throw new Error('Reserved calendar range');
    if (Array.isArray(value) && value[0] < 0) throw new Error('Reserved calendar row');
    if (Array.isArray(value) && value.length === 4 &&
      value.every((n, i) => Number.isInteger(n) && n >= 1 && n <= (i % 2 ? 31 : 12))) {
      const start = value[0] * 32 + value[1];
      const end = value[2] * 32 + value[3];
      return -(start * 1000 + (end + 512 - start) % 512);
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
      if (typeof v==='number' && v<=-32000) {
        const start=Math.floor(-v/1000),end=(start+(-v%1000))%512;
        return [start>>5,start%32,end>>5,end%32];
      }
      return Array.isArray(v) && v[0]<0 ? Object.fromEntries(columns[~v[0]].map((k,i)=>[k,k==='name'?names[v[i+1]]:v[i+1]])) : v;
    }`;
  if (dictionary) {
    // Keep the country references held by the frozen table. Both datasets are
    // ready before hoursCode() exposes the parser, including on an offline retry.
    const countries = Object.keys(calendars).map((id) => id + '={}').join(',');
    const hydrate = `const calendar=JSON.parse(dates,${revive});
      for (const id of Object.keys(holiday_definitions)) Object.assign(holiday_definitions[id],calendar[id]);`;
    return code.slice(0, entries[0]!.start) + 'const ' + countries + ';\n' +
      packSpellings(code.slice(end), (tokens) => dictionary(JSON.stringify([tokens, rows, columns, [...names.keys()]])), hydrate);
  }
  const data = `const columns=${JSON.stringify(columns)},names=${JSON.stringify([...names.keys()])};
    const {${Object.keys(calendars).join(',')}}=JSON.parse(${JSON.stringify(rows)},${revive});`;
  return code.slice(0, entries[0]!.start) + data + '\n' + packSpellings(code.slice(end), dictionary);
}

// The app never asks the parser for diagnostics in other languages. This
// table is only for output, separate from the worldwide input vocabulary.
export function appDiagnostics(code: string): string {
  const start = code.indexOf('var data =');
  const end = code.indexOf('function interpolate(', start);
  if (start < 0 || end <= start) throw new Error('Missing opening_hours messages');
  const statement = parseAst(code.slice(start, end)).body[0];
  if (statement?.type !== 'VariableDeclaration') throw new Error('Unexpected opening_hours messages');
  const { en, de } = literal(statement.declarations[0]!.init) as Record<string, unknown>;
  if (!en || !de) throw new Error('Missing app languages');
  return code.slice(0, start) + 'var data = ' + JSON.stringify({ en, de }) + ';\n' + code.slice(start + statement.end);
}

export const holidayAsset: Plugin = {
  name: 'wf-holiday-data', apply: 'build', enforce: 'pre',
  transform(code, id) {
    if (!id.replaceAll('\\', '/').endsWith('/opening_hours/build/opening_hours.esm.mjs')) return;
    // Like the guide's vocabulary, this is data. Precache it under its own
    // content hash so changes to the parser do not invalidate the dictionary.
    return packCalendar(appDiagnostics(code), (rows) => {
      const hash = createHash('sha256').update(rows).digest('hex').slice(0, 12);
      const fileName = `assets/hours-spellings-${hash}.txt`;
      this.emitFile({ type: 'asset', fileName, source: rows });
      return '/' + fileName;
    });
  },
};
