import { parseAst, type ESTree, type Plugin } from 'vite';

// The pinned opening_hours module embeds all its calendars as literal data. Store each
// set of field names and each holiday name only once, in the same lazy, offline script.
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
function packSpellings(code: string): string {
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
  const data = `var crossLocale = Object.fromEntries(${JSON.stringify(rows)}.split('~').flatMap(row => {
    const [key,...words]=row.split('|');
    return words.map(word => [word,key.split(',').map(code => {
      const [meaning,type]=${JSON.stringify(meanings)}[parseInt(code.slice(-1),36)];
      return { lang:code.slice(0,-1), meaning, type };
    })]);
  }));`;
  return code.slice(0, start) + data + '\n' + code.slice(end);
}

export function packCalendar(code: string): string {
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
    if (Array.isArray(value) && value[0] < 0) throw new Error('Reserved calendar row');
    if (!value || typeof value !== 'object' || Array.isArray(value) || !('name' in value)) return value;
    if (typeof value.name !== 'string') throw new Error('Unexpected holiday name');
    if (!names.has(value.name)) names.set(value.name, names.size);
    const keys = Object.keys(value);
    const shape = JSON.stringify(keys);
    if (!shapes.has(shape)) shapes.set(shape, columns.push(keys) - 1);
    return [~shapes.get(shape)!, ...Object.values({ ...value, name: names.get(value.name) })];
  });
  const data = `const columns=${JSON.stringify(columns)},names=${JSON.stringify([...names.keys()])};
    const {${Object.keys(calendars).join(',')}}=JSON.parse(${JSON.stringify(rows)},(_,v)=>
      Array.isArray(v) && v[0]<0 ? Object.fromEntries(columns[~v[0]].map((k,i)=>[k,k==='name'?names[v[i+1]]:v[i+1]])) : v);`;
  return code.slice(0, entries[0]!.start) + data + '\n' + packSpellings(code.slice(end));
}

export const holidayAsset: Plugin = {
  name: 'wf-holiday-data', apply: 'build', enforce: 'pre',
  transform(code, id) {
    if (id.replaceAll('\\', '/').endsWith('/opening_hours/build/opening_hours.esm.mjs')) return packCalendar(code);
  },
};
