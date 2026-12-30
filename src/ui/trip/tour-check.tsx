import { startOn, travel } from '../../core/route/travel.ts';
import { shortIsoDay } from '../../core/wording/en.ts';
import { localIsoDate } from '../../core/answers/time.ts';
import type { TourCheck } from '../../core/screen/tour-check.ts';
import type { Translate } from '../language.ts';
import type { TripSnapshot } from './services.ts';

export type EditPlan = (field: 'date' | 'start' | 'prepare') => void;

export function duration(minutes: number, say: Translate) {
  const hours = Math.floor(minutes / 60);
  return [hours ? say('%1 h', hours) : '', minutes % 60 || !hours ? say('%1 min', minutes % 60) : ''].filter(Boolean).join(' ');
}

type Props = {
  snap: TripSnapshot; check?: TourCheck | null; ready: boolean;
  dayName?: typeof shortIsoDay;
  onDetour?: () => void;
  onEdit?: EditPlan; say: Translate; km: (n: number) => string;
};

export function checkHeadline(snap: TripSnapshot, check: TourCheck, say: Translate) {
  const { kind, passed, beforeDawn, time, window } = check;
  const partial = check.partial || !snap.prepared || snap.prepared.steps.some((s) => !s.ok && ['places', 'hours', 'heights'].includes(s.step));
  const heading = kind === 'shorten' ? say('Shorten this stage') : passed ? say('The start window has passed')
    : beforeDawn ? say('This would mean starting before dawn')
    : window ? say('Check the opening hours')
    : say(partial && kind === 'daylight' ? 'For daylight, start by about %1' : 'Start by about %1', time!);
  return { partial, heading };
}

export function TripCheck({ snap, check, ready, onEdit, onDetour, say, km, dayName = shortIsoDay }: Props) {
  const trip = snap.trip!;
  const today = localIsoDate(snap.now, snap.zone);
  const calendar = travel(trip, today);
  const { start: date, end } = calendar;
  const past = end && end < today;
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
  const { kind, day, at, sunset, passed, beforeDawn, time, window, later } = check;
  const shorten = kind === 'shorten';
  // The check stores a calendar day. Arrival and rest days have no stage number.
  const stage = calendar.at(day - 1);
  const checkedDate = calendar.date(day - 1)!;
  const planned = startOn(trip, checkedDate);
  const label = trip.route.stages.length === 1 ? title : shorten ? say('Too little daylight') : say('Least time to spare');
  const review = shorten || passed || beforeDawn;
  const { partial, heading } = checkHeadline(snap, check, say);
  const reason = shorten ? say('The stage needs more daylight at your pace.')
    : at ? say('%1 at km %2 closes at %3.', at.name || say(at.word), km(at.km), at.closes)
    : kind === 'daylight' && sunset ? say('Sunset at the finish is at %1. A daylight margin is included.', sunset)
    : say('The stops and daylight limit your start.');
  return (
    <section class="trip-check" data-tour-check={kind} aria-labelledby="check-heading" aria-live="polite">
      {trip.route.stages.length > 1 && <strong>{title}</strong>}
      {calendar.current >= 0 && calendar.count > 1 && <div data-today-stage>{calendar.stage
        ? say('Today · Stage %1', calendar.stage) : say('Today · No riding stage')}</div>}
      <div class="check-day" data-limiting-stage>{label} · {say('Stage %1', stage)}
        {checkedDate !== today && <time dateTime={checkedDate}>{dayName(checkedDate)}</time>}
      </div>
      <h3 id="check-heading">{heading}</h3>
      <p>{kind === 'water' ? say('Water stop') + ' · ' : kind === 'food' ? say('Food stop') + ' · ' : ''}{reason}</p>
      {!shorten && <p class="muted">{say('Planned start %1', planned)}{review || window ? ' · ' + say('latest about %1', time!) : ''}</p>}
      {partial ? <p>{say('Incomplete data. Check supplies and opening hours.')}</p> : null}
      {onEdit && <button class="trip-step-change" type="button" onClick={() => onEdit(review ? 'date' : 'start')}>
        {say(review ? 'Review dates and nights' : 'Review start time')}
      </button>}
      {at && onDetour && <button type="button" class="trip-step-change" onClick={onDetour}>{say('Check detour')}</button>}
      {later && <details data-start-compare key={later.start}>
        <summary><span>{say('What if I start 45 min later?')}</span><span>{say('Back to plan')}</span></summary>
        <div data-preview>
          <table aria-label={say('What if I start 45 min later?')}>
            <thead><tr><td /><th scope="col">{say('Start')}</th><th scope="col">{say('Finish (est.)')}</th></tr></thead>
            <tbody>
              <tr><th scope="row">{say('Plan')}</th><td>{say('%1 hrs', planned)}</td><td>{say('%1 hrs', later.arrival)}</td></tr>
              <tr><th scope="row">{say('+45 min')}</th><td>{say('%1 hrs', later.start)}</td><td>{say('%1 hrs', later.laterArrival)}</td></tr>
            </tbody>
          </table>
          {later.stops.map((s) => <p key={s.id + ':' + s.km}>
            <strong>{say(s.food && s.water ? 'Food and water' : s.water ? 'Water stop' : 'Food stop')}</strong>
            {' · '}{say(!s.closes ? 'Check the opening hours' : s.gained ? 'Now possible' : 'Too little time')}
            <br />{say('%1 at km %2', s.name || say(s.word), km(s.km))}
            {s.closes && <><br />{say('There around %1, closes at %2.', s.arrival, s.closes)}</>}
            {s.closes && !s.gained && <small>{say(s.water ? 'Water must be open 30 min before and after arrival.' : 'Allow 30 min before closing.')}</small>}
          </p>)}
          {later.light && <p>{say(later.light === 'sunset' ? 'Arrival after sunset (%1).' : 'Less than the planned daylight margin. Sunset at %1.', sunset!)}</p>}
          {!later.light && !later.stops.length && !partial && <p>{say('No change to the checked limits.')}</p>}
        </div>
      </details>}
    </section>
  );
}
