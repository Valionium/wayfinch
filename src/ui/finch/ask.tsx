import { useState } from 'preact/hooks';
import { language } from '../language.ts';
import { access, topics } from './session.ts';
import { hint } from '../../core/finch/ride-hint.ts';
import type { Screen, CardName } from '../../core/screen/screen.ts';

let dismissed = '';
export function RideHelp({ screen, today, open }: { screen: Screen; today: string; open: (topic: CardName) => void }) {
  const [hidden, hide] = useState(dismissed);
  const topic = access.value === 'hints' && hint(screen, today, topics.value);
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
    {(!topic || hidden === key) && <small>{de ? 'Finch · Hinweise an' : 'Finch · Ride hints on'}</small>}
  </div>;
}
