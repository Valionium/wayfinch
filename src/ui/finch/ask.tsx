import { useState } from 'preact/hooks';
import { language } from '../language.ts';
import { lazy } from '../lazy.tsx';
import { access } from './session.ts';
import { hint } from '../../core/finch/hint.ts';
import type { Screen, CardName } from '../../core/screen/screen.ts';

const Panel = lazy(() => import('./panel.tsx').then(m => m.Panel));

let dismissed = '';
export function RideHelp({ screen, today, open }: { screen: Screen; today: string; open: (topic: CardName) => void }) {
  const [hidden, hide] = useState(dismissed);
  const topic = access.value === 'hints' && hint(screen, today);
  const key = today + topic;
  const de = language.value === 'de';
  return <div class="finch-ride">
    {topic && hidden !== key && <div role="status">
      <button type="button" class="btn" onClick={() => open(topic)}>
        {de ? 'Prüfe ' : 'Check '}{(de ? { weather: 'Wetter', water: 'Wasser', food: 'Essen', daylight: 'Tageslicht' } :
          { weather: 'weather', water: 'water', food: 'food', daylight: 'daylight' })[topic]}
      </button>
      <button type="button" class="btn linky" onClick={() => hide(dismissed = key)}>{de ? 'Ausblenden' : 'Dismiss'}</button>
    </div>}
    <AskFinch />
  </div>;
}
export function AskFinch() {
  const [open, show] = useState(false);
  const de = language.value === 'de';
  return <>
    <button class="btn" type="button" aria-haspopup="dialog" data-ask-finch onClick={() => show(true)}>
      {de ? 'Finch fragen' : 'Ask Finch'}
    </button>
    {open && <Panel de={de} close={() => show(false)} />}
  </>;
}
