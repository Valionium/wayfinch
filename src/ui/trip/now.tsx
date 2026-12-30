import { formatHm, localIsoDate } from '../../core/answers/time.ts';
import { startOn, travel } from '../../core/route/travel.ts';
import type { Trip } from '../../core/types.ts';
import type { StepName } from '../../store/trip-guide.ts';
import { offlineResult } from './trip-info.ts';
import type { TripSnapshot } from './services.ts';

// This is a choice of shortcuts, not a GPS fix or an automatic change
// to the itinerary. Keep both Continue planning and Ride view available.
export function moment(trip: Trip, now: Date, zone: string) {
  const date = localIsoDate(now, zone);
  const { start, current, stage, count } = travel(trip, date);
  if (!start || current < -3) return 'planning';
  if (current < 0) return 'preparation';
  if (current >= count) return 'past';
  if (!stage) return 'pause';
  const time = formatHm(now, zone);
  return time < startOn(trip, date) ? 'morning' : time < '18:00' ? 'day' : 'evening';
}

const shortcuts = {
  calendar: ['Dates & nights', 'Tage & Nächte'],
  'route-map': ['Route map', 'Streckenkarte'],
  'trip-recap': ['Recap', 'Rückblick'],
  'trip-budget': ['Costs', 'Kosten'],
  journal: ['Journal', 'Tagebuch'],
  alternatives: ['Weather & stops', 'Wetter & Stopps'],
  bags: ['Packing list', 'Packliste'],
  getready: ['Check offline data', 'Offline-Daten prüfen'],
  go: ['Departure checks', 'Startcheck'],
};
type Shortcut = keyof typeof shortcuts;
const actions: Record<ReturnType<typeof moment>, [string, string, Shortcut, Shortcut]> = {
  planning: ['Plan your route', 'Strecke planen', 'calendar', 'route-map'],
  preparation: ['Before you leave', 'Vor der Tour', 'bags', 'go'],
  morning: ['Morning check', 'Morgencheck', 'alternatives', 'go'],
  day: ['Along the way', 'Auf der Strecke', 'route-map', 'alternatives'],
  pause: ['Travel day without a ride', 'Tag ohne Radetappe', 'journal', 'calendar'],
  evening: ['This evening', 'Heute Abend', 'journal', 'alternatives'],
  past: ['After the planned finish', 'Nach dem geplanten Ende', 'trip-recap', 'trip-budget'],
};

export function show(panel: HTMLDetailsElement | null) {
  if (panel) {
    panel.open = true;
    panel.querySelector('summary')?.focus();
    panel.scrollIntoView?.({ block: 'start' });
  }
}

export function Now({ snap, de, choose }: { snap: TripSnapshot; de: boolean; choose: (step: StepName) => () => void }) {
  const { trip, now, zone } = snap;
  if (!trip?.route.stages.length) return null;
  const phase = moment(trip, now, zone);
  const [en, german, first, second] = actions[phase];
  const check = phase === 'preparation' && !offlineResult(snap).ok;
  function open(id: Shortcut) {
    if (id === 'go' || id === 'bags' || id === 'getready') return choose(id)();
    show(document.querySelector<HTMLDetailsElement>('.trip details[data-' + id + ']'));
  }
  const date = localIsoDate(now, zone);
  const ride = trip.route.stages[travel(trip, date).stage - 1];
  return <section class="trip-now" data-moment={phase}>
    <strong>{de ? german : en}{ride && <small> · {de ? 'Plan' : 'Planned'} {startOn(trip, date)} · {Math.round(ride.endKm - ride.startKm)} km</small>}</strong>
    {[first, check ? 'getready' as const : second].map(id =>
      <button key={id} type="button" class="btn linky" onClick={() => open(id)}>{shortcuts[id][+de]}</button>)}
  </section>;
}