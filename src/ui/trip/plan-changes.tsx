import { useEffect, useState } from 'preact/hooks';
import { localIsoDate } from '../../core/answers/time.ts';
import { hintsForTrip, usbChargers } from '../../core/finch/hint.ts';
import { travel } from '../../core/route/travel.ts';
import { planning, quiet, topics } from '../finch/session.ts';
import { jump } from './inspect.ts';
import { offlineResult } from './trip-info.ts';
import { dayStopOf } from '../../core/route/day-stops.ts';
import { differences, type Change, type PlannedDay, type Review } from '../../core/screen/plan-changes.ts';
import { shortIsoDay } from '../../core/wording/en.ts';
import { checklistChanges, readChecklist, type Checklist } from '../../store/packing-list.ts';
import { reference, remember, samePlan } from '../../store/plan-changes.ts';
import { useGermanTripText, type Translate } from '../language.ts';
import type { TripSnapshot } from './services.ts';

type Props = { snap: TripSnapshot; review: Review; clock?: Date; pack?: () => void; visit?: Open; say: Translate; km: (n: number) => string };
type Result = { plan: Review; before: PlannedDay[]; changes: Change[] };

// Reuse the open trip's local review. There is no timer, independent data
// request or background notification. Dismissal covers this trip for today.
type Open = (target: 'bags' | 'getready') => void;
export function TripHint({ snap, say, km, visit, pack, result, jacket = false, chargers = 0, clock: now = snap.now }: Omit<Props, 'review'> & {
  result?: Result; jacket?: boolean; chargers?: number;
}) {
  const { trip, zone, offline } = snap;
  if (!visit || !trip || !planning.value) return null;
  const today = localIsoDate(now, zone);
  const c = travel(trip, today);
  const key = (trip.journey?.id ?? trip.route.id) + today;
  if (quiet.value === key || c.end && today > c.end) return null;
  const missing = offline?.stages?.find(s => s.gaps.length && c.index(s.day) >= c.current)?.day ?? 0;
  const days = result?.plan.days.filter((d, i) => result.plan.schedules[i]!.atKm(d.end) >= now) ?? [];
  const hint = hintsForTrip(topics.value, {
    today, days, missing, jacket, chargers,
    changes: result?.changes ?? [], fresh: !offlineResult({ ...snap, now }).stale && !!offline?.weatherOK,
  });
  if (!hint) return null;
  const { day, kind } = hint;
  const message = kind === 'offline' ? say('Stage %1', day) + ' · ' + say('Place data missing')
    : kind === 'charger' ? say('%1 USB-C chargers on the list. Check which ones you need.', hint.value)
    : say('Trip day %1', day) + ' · ' + (kind === 'jacket' ? say('Rain jacket is not checked off yet.')
      : kind === 'shop' ? say('The shop at km %1 may be closed when you arrive.', km(hint.value!))
      : say('Weather changed · check the forecast'));
  const open = () => {
    if (kind === 'offline') visit('getready');
    else if (kind === 'charger') visit('bags');
    else if (kind === 'jacket') pack?.();
    else jump.value = { section: kind === 'shop' ? 'route-map' : 'shelter',
      day: c.at(day - 1), valid: next => samePlan(trip, next) };
  };
  return <div data-finch-trip class="row">
    <button type="button" class="btn" onClick={open}>Finch · {message}</button>
    <button type="button" class="btn linky" onClick={() => { quiet.value = key; }}>{say('Dismiss')}</button>
  </div>;
}

export function PlanChanges({ review, snap, pack, say, km, visit, clock }: Props) {
  const german = useGermanTripText();
  const [result, set] = useState<Result>();
  const [rain, tick] = useState<'checked' | 'hidden' | 'open'>();
  const [chargers, count] = useState(0);
  const gear = planning.value && topics.value.includes('gear');
  const [failed, fail] = useState(false);
  const { inputs } = review;
  const matches = samePlan(snap.trip, inputs.trip) && snap.forecastFetchedAt?.getTime() === inputs.forecast?.fetchedAt.getTime();
  useEffect(() => {
    if (!matches) return;
    let alive = true;
    const update = (list: Checklist) => {
      tick(list.checked.includes('rain') ? 'checked' : list.skipped.includes('rain') ? 'hidden' : 'open');
      count(gear ? usbChargers(list.manifest?.rows.filter(r => !list.skipped.includes(r.row)) ?? []) : 0);
    };
    checklistChanges.add(update);
    readChecklist(inputs.trip).then(list => { if (alive) update(list); }, () => { if (alive) tick(undefined); });
    reference(review).then(before => {
      if (alive) {
        fail(false);
        set({ plan: review, before, changes: differences(review, before) });
      }
    }).catch(() => { if (alive) set(undefined); });
    return () => { alive = false; checklistChanges.delete(update); };
  }, [review, snap, matches, gear]);
  if (!matches || result?.plan !== review) return null;
  const tip = <TripHint snap={snap} say={say} km={km} visit={visit} pack={pack} result={result} clock={clock}
    jacket={rain === 'open' && snap.offline?.list !== 'invalid'} chargers={rain ? chargers : 0} />;
  if (!result.changes.length) return tip;
  const { changes, before } = result;
  const jacket = rain && rain !== 'checked' && changes.some(c => ['rain', 'storm', 'possible'].includes(c.kind));
  const row = ({ kind, day, value = 0 }: Change) => {
    const index = review.days.findIndex(d => d.day === day);
    const { date } = review.days[index]!;
    const { trip } = inputs;
    const night = trip.journey?.days ? trip.journey.days[day - 1]?.night : dayStopOf(trip, index);
    const name = ['earlier', 'later', 'end', 'booking'].includes(kind) && night?.name;
    const label = {
      storm: say('Thunderstorms possible'), rain: say('Rain likely'), possible: say('Rain possible'),
      booking: say('Check the booking date for this night.'),
      later: say('Arrival about %1 min later', value), earlier: say('Arrival about %1 min earlier', value),
      end: say('New finish at km %1', km(value)),
      date: say('Now planned for %1', german?.calendar.day(date) ?? shortIsoDay(date) ?? date),
      shop: say('The shop at km %1 may be closed when you arrive.', km(value)),
      count: say('Riding stages now planned · %1', value),
    };
    return <li>{kind !== 'count' && <strong>{say('Trip day %1', day)} · </strong>}{label[kind]}{name && <> · <bdi>{name}</bdi></>}</li>;
  };
  return <>{tip}<section class="card plan-changes" data-plan-changes aria-labelledby="plan-changes-title">
    <h2 id="plan-changes-title">{say('What changed in your plan')}</h2>
    <ul aria-live="polite">{changes.slice(0, 3).map(row)}</ul>
    {changes.length > 3 && <details>
      <summary>{say('More changes · %1', changes.length - 3)}</summary>
      <ul>{changes.slice(3).map(row)}</ul>
    </details>}
    {jacket && <p>{rain === 'hidden' ? say('Rain jacket is hidden in your packing list.') : say('Rain jacket is not checked off yet.')}</p>}
    <div class="row">
      {jacket && pack && <button class="btn" type="button" onClick={pack}>{say('Packing list')}</button>}
      <button class="btn linky" type="button" onClick={() => {
        void remember(review, before).then(() => {
          set(undefined);
          document.querySelector<HTMLElement>('[data-resume]')?.focus();
        }, () => fail(true));
      }}>{say('Got it')}</button>
    </div>
    {failed && <p role="status">{say('Could not save your review. Reload the plan and try again.')}</p>}
  </section></>;
}
