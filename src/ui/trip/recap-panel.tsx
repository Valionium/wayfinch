import { useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import type { Trip } from '../../core/types.ts';
import type { Tour } from '../../store/trip-library.ts';
import type { Translate } from '../language.ts';
import { editor } from './editor.ts';

export type RecapProps = { source: Trip | Tour; current?: Trip | undefined; say: Translate; de: boolean; finish?: () => void; nights?: number | null };
const Recap = editor(() => import('./recap.tsx').then(m => m.Recap));

// Other tabs reload Trip through onChanged. Local editor saves only need a fresh preview.
export const recapRevision = signal(0);

export function RecapPanel(props: RecapProps) {
  const [open, show] = useState(false);
  return <details data-trip-recap onToggle={e => show(e.currentTarget.open)}>
    <summary class="btn linky">{props.say(props.finish ? 'Review and finish trip' : 'Trip recap')}</summary>
    {open && <Recap {...props} />}
  </details>;
}
