import { signal } from '@preact/signals';
import { language } from '../language.ts';

// Native dialogs make the navigation inert. Their buttons open the same panel
// above the current task and return focus to the exact place that opened it.
export const askedBy = signal<HTMLButtonElement | HTMLAnchorElement | null>(null);

export function FinchButton({ nav = false }: { nav?: boolean }) {
  return <button type="button" class={nav ? undefined : 'btn'} data-ask-finch
    aria-label={language.value === 'de' ? 'Finch fragen' : 'Ask Finch'}
    aria-description={language.value === 'de' ? 'KI-Hilfe' : 'AI help'}
    aria-haspopup="dialog" onClick={e => { askedBy.value = e.currentTarget; }}>{nav ? <span>Finch</span> : 'Finch'}</button>;
}
