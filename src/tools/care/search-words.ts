type SearchWords = Record<string, string[]>;

const url = Object.values(import.meta.glob('../../core/wording/en-care-search.json', { query: '?url', import: 'default', eager: true }))[0] as string;
let held: SearchWords | null = null;
let pending: Promise<SearchWords | null> | null = null;

export const cachedCareSearch = (): SearchWords | null => held;

export function loadCareSearch(): Promise<SearchWords | null> {
  if (held) return Promise.resolve(held);
  pending ??= fetch(url).then(async (response) => {
    if (!response.ok) return null;
    const value: unknown = await response.json();
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const words = value as SearchWords;
    if (!Object.values(words).every((list) => Array.isArray(list) && list.every((word) => typeof word === 'string'))) return null;
    held = words;
    return held;
  }).catch(() => null).finally(() => { pending = null; });
  return pending;
}
