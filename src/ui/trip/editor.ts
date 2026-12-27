import type { FunctionComponent } from 'preact';
import { lazy } from '../lazy.tsx';

// The production build supplies the hashed catalog address and replaces the
// editors' long say() literals with references into this array. In development
// and unit tests the original wording stays inline.
export let phrases: string[] = [];
let loading: Promise<void> | undefined;
async function loadText() {
  if (typeof __WF_PLANNING_FILE__ === 'undefined') return;
  const { url, size } = __WF_PLANNING_FILE__;
  const response = await fetch(url);
  if (!response.ok) throw Error('Trip words');
  const words: unknown = await response.json();
  if (!Array.isArray(words) || words.length !== size || words.some(v => typeof v !== 'string')) throw Error('Trip words');
  phrases = words;
}

export function editor<P extends object>(load: () => Promise<FunctionComponent<P>>) {
  return lazy(async () => {
    loading ??= loadText().catch((error: unknown) => { loading = undefined; throw error; });
    const [panel] = await Promise.all([load(), loading]);
    return panel;
  });
}
