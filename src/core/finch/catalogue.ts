import type { Entry } from './book.ts';

// The URLs of these JSON files are content-hashed. Number strings in
// document order so the browser can resolve lines against the very same
// assets as Bike care, Learn and the bike finder.
function lines(sheets: unknown[]) {
  const values: string[] = [];
  function visit(value: unknown) {
    if (typeof value === 'string') values.push(value);
    else if (value && typeof value === 'object') Object.values(value).forEach(visit);
  }
  visit(sheets);
  return values;
}

export function encode(book: Entry[], sheets: unknown[]): string {
  const ids = new Map(lines(sheets).map((text, i) => [text, i]));
  return JSON.stringify(book, (_, value: unknown) => {
    if (typeof value !== 'string' || value.length < 16) return value;
    const refs = value.split('\n').map(line => ids.get(line) ?? line);
    return refs.some(ref => typeof ref === 'number') ? { refs } : value;
  });
}

export function decode(data: string, sheets: unknown[]): Entry[] {
  const values = lines(sheets);
  return JSON.parse(data, (_, value) => value?.refs ? value.refs.map((ref: number | string) => {
    if (typeof ref === 'string') return ref;
    if (values[ref] === undefined) throw Error('Missing reference');
    return values[ref];
  }).join('\n') : value);
}
