import { signal } from '@preact/signals';
import { language } from '../language.ts';
import { introduce, invitation } from './invitation.ts';

// Native dialogs make the navigation inert. Their buttons open the same panel
// above the current task and return focus to the exact place that opened it.
export const askedBy = signal<HTMLButtonElement | HTMLAnchorElement | null>(null);

export function FinchButton({ nav = false }: { nav?: boolean }) {
  const bird = <button type="button" class="wf-bird" data-ask-finch
    aria-label={language.value === 'de' ? 'Finch fragen' : 'Ask Finch'}
    aria-description={language.value === 'de' ? 'KI-Hilfe' : 'AI help'}
    aria-haspopup="dialog" onClick={e => { askedBy.value = e.currentTarget; }} />;
  return nav ? <div class="wf-float" ref={introduce}>
    {bird}<span aria-hidden="true">{invitation(language.value === 'de')}</span>
  </div> : bird;
}
