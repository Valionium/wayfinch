import { askedBy } from './finch/button.tsx';
import type { Distance, Suggestion } from '../core/route/travel-profile.ts';
import type { ProfileTool } from '../tools/travel-profile/profile.ts';
import './travel.css';

// Keep the diary, saved trips and gear out of the normal screen load.
export function TravelButton({ de, route, apply }: {
  de: boolean; route?: Distance; apply?: (s: Suggestion) => void;
}) {
  const url = '/tools/travel-profile/profile.js';
  return <button type="button" class="btn" aria-haspopup="dialog" data-travel-profile onClick={async e => {
    const button = e.currentTarget;
    try {
      const { open }: { open: ProfileTool } = await import(/* @vite-ignore */ url);
      if (button.isConnected) open(button, de, route, apply, b => { askedBy.value = b; }, async () => Promise.all([
        (await import('../store/ride-times.ts')).readTimes(),
        (await import('../store/trip-library.ts')).listTours(),
        (await import('../store/trip-budget.ts')).validBudget,
      ]));
    } catch { button.textContent = de ? 'Reiseprofil erneut laden' : 'Retry travel profile'; }
  }}>{de ? 'Reiseprofil' : 'Travel profile'}</button>;
}
