import type { Entry } from './book.ts';

// Each sheet is pinned by its URL or by the integrity value on the request.
// Translation dictionaries use the English text as keys. Number both sides
// in document order so the app and Finch can share those words.
function lines(sheets: unknown[]) {
  const values: string[] = [];
  function visit(value: unknown) {
    if (typeof value === 'string') values.push(value);
    else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        values.push(key);
        visit(item);
      }
    }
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
