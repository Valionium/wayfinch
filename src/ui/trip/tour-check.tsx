import { addDaysIso, localIsoDate } from '../../core/answers/time.ts';
import type { TourCheck } from '../../core/screen/tour-check.ts';
import type { Translate } from '../language.ts';
import type { TripSnapshot } from './services.ts';

export type EditPlan = (field: 'date' | 'start' | 'prepare') => void;

type Props = {
  snap: TripSnapshot; check?: TourCheck | null; ready: boolean;
  onEdit?: EditPlan; say: Translate; km: (n: number) => string;
};

export function TripCheck({ snap, check, ready, onEdit, say, km }: Props) {
  const trip = snap.trip!;
  const date = trip.departureDate;
  const past = date && addDaysIso(date, trip.route.stages.length || 1) <= localIsoDate(snap.now, snap.zone);
  const title = say('Tour check');
  if (!date || past || !ready || !check) {
    const change = !date || past;
    const message = change ? say('Choose an upcoming date to check start times.')
      : !ready ? say('Prepare the route to check stops and daylight.')
      : check === undefined ? say('Checking the stages…') : say('Start times unavailable. Update the route data.');
    return (
      <div class="trip-check" data-tour-check role="status">
        <strong>{title}</strong>
        <p>{message}</p>
        {onEdit && (change || !ready || check === null) ? <button class="trip-step-change" type="button"
          onClick={() => onEdit(change ? 'date' : 'prepare')}>{say(change ? 'Change date' : 'Review preparation')}</button> : null}
      </div>
    );
  }
  const { kind, day, at, sunset, passed, beforeDawn, time, window } = check;
  const shorten = kind === 'shorten';
  const review = shorten || passed || beforeDawn;
  const partial = check.partial || !snap.prepared || snap.prepared.steps.some((s) => !s.ok && ['places', 'hours', 'heights'].includes(s.step));
  const heading = shorten ? say('Shorten this stage') : passed ? say('The start window has passed')
    : beforeDawn ? say('This would mean starting before dawn')
    : window ? say('Check the opening hours')
    : say(partial && kind === 'daylight' ? 'For daylight, start by about %1' : 'Start by about %1', time!);
  const reason = shorten ? say('The stage needs more daylight at your pace.')
    : at ? say('%1 at km %2 closes at %3.', at.name || say(at.word), km(at.km), at.closes)
    : kind === 'daylight' && sunset ? say('Sunset at the finish is at %1. A daylight margin is included.', sunset)
    : say('The stops and daylight limit your start.');
  return (
    <section class="trip-check" data-tour-check={kind} aria-labelledby="check-heading" aria-live="polite">
      <div class="check-day">{title} · {say('Day %1', day)}</div>
      <h3 id="check-heading">{heading}</h3>
      <p>{kind === 'water' ? say('Water stop') + ' · ' : kind === 'food' ? say('Food stop') + ' · ' : ''}{reason}</p>
      {!shorten && <p class="muted">{say('Planned start %1', trip.startTime)}{review || window ? ' · ' + say('latest about %1', time!) : ''}</p>}
      {partial ? <p>{say('Incomplete data. Check supplies and opening hours.')}</p> : null}
      {onEdit && <button class="trip-step-change" type="button" onClick={() => onEdit(review ? 'date' : 'start')}>
        {say(review ? 'Review dates and nights' : 'Review start time')}
      </button>}
    </section>
  );
}
