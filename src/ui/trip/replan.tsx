import { useEffect, useRef, useState } from 'preact/hooks';
import type { Translate } from '../language.ts';
import { travel } from '../../core/route/travel.ts';
import { localIsoDate } from '../../core/answers/time.ts';
import { isOffRoute, latestPosition, usablePosition } from '../../core/engines/locate.ts';
import { dayStopOf } from '../../core/route/day-stops.ts';
import { PACE_HOURS } from '../../core/route/stages.ts';
import type { Replan, ReplanProblem } from '../../core/route/replan.ts';
import { inspect } from './inspect.ts';
import type { Stage, Trip } from '../../core/types.ts';
import { acceptReplan, previewReplan, sameTripPlan, type Proposal } from '../../data/replan.ts';
import { announceHere } from '../../store/changed.ts';
import { readInputs } from '../../store/inputs.ts';
import { applyPlan, type Variant } from '../../store/variants.ts';
import type { TripSnapshot } from './services.ts';
import './replan.css';

type Props = { snap: TripSnapshot; trip: Trip; de: boolean; say: Translate };
const length = (s: Stage) => s.endKm - s.startKm;
const decimal = (n: number, de: boolean) => n.toLocaleString(de ? 'de-DE' : 'en-GB', { maximumFractionDigits: 2, useGrouping: false });
const distance = (n: number, de: boolean) => decimal(n, de) + ' km';
function hours(n: number) {
  const mins = Math.round(n * 60);
  return [mins >= 60 && Math.floor(mins / 60) + ' h', (mins % 60 > 0 || !mins) && mins % 60 + ' min'].filter(Boolean).join(' ');
}
function dateOf(t: Trip, stage: number) {
  const c = travel(t);
  return c.date(c.index(stage));
}
function dayLabel(t: Trip, day: number, de: boolean) {
  const iso = dateOf(t, day);
  const date = iso && new Date(iso + 'T12:00:00').toLocaleDateString(de ? 'de-DE' : 'en-GB', { day: 'numeric', month: 'short' });
  return (de ? 'Tag ' : 'Day ') + (travel(t).index(day) + 1) + (date ? ' · ' + date : '');
}
const problem = (code: ReplanProblem, say: Translate) => ({
  distance: say('Enter at least 1 km. The new day must end before the finish.'),
  short: say('Too little route remains. Choose fewer extra days or a shorter stage.'),
  day: say('Choose an earlier day or add a day. The limit is 31 days.'),
  stop: say('A chosen overnight stop blocks this split. Shorten this stage or change the stop first.'),
  route: say('This route cannot be split.'),
  unchanged: say('These stages already match your plan.'),
})[code];

function Preview({ proposal, trip, de, say }: { proposal: Proposal; trip: Trip; de: boolean; say: Translate }) {
  const plan = proposal.trip;
  const { day, extraDays } = proposal.request;
  const stages = plan.route.stages;
  const current = stages[day - 1]!;
  const left = stages.length - day;
  const remaining = plan.route.lengthKm - current.endKm;
  const old = trip.route.stages[day - 1]!;
  const delta = length(old) - length(current);
  const { before, after, nights } = proposal.comparison;
  const climb = (s: Stage) => s.ascentM === null ? '—' : Math.round(s.ascentM) + ' m ↑';
  const limit = PACE_HOURS[trip.pace ?? 'sporting'];
  return <div class="rp-result">
    <dl class="rp-compare">
      <dt>{de ? 'Strecke' : 'Distance'}</dt><dd>{distance(length(old), de)} → <b>{distance(length(current), de)}</b></dd>
      <dt>{de ? 'Anstieg' : 'Ascent'}</dt><dd>{climb(old)} → <b>{climb(current)}</b></dd>
      <dt>{de ? 'Fahrzeit' : 'Riding time'}</dt><dd>{hours(old.ridingHours)} → <b>{hours(current.ridingHours)}</b></dd>
      <dt>{de ? 'Geplante Ankunft' : 'Planned arrival'}</dt><dd>{before ?? '—'} → <b>{after ?? '—'}</b></dd>
      <dt>{de ? 'Nächte prüfen' : 'Nights to review'}</dt><dd>{nights}</dd>
    </dl>
    <div class="rp-stat">
      <small>{say('After this stage')}</small>
      <strong>{distance(remaining, de)} · {left} {de ? left === 1 ? 'Tag' : 'Tage' : left === 1 ? 'day' : 'days'}</strong>
      <span>{extraDays ? (say('New finish')) + ' · ' + dayLabel(plan, stages.length, de)
        : say('Same finish day')}</span>
    </div>
    <p>{Math.abs(delta) >= 0.005 && <>{distance(Math.abs(delta), de)} {de ? delta > 0 ? 'kürzer' : 'länger' : delta > 0 ? 'shorter' : 'longer'} · </>}
      {de ? 'Neues Etappenende bei km ' : 'New stage end at km '}{decimal(current.endKm, de)}</p>
    <ol aria-label={say('Before and after')}>
      {stages.slice(day - 1).map(s => {
        const before = trip.route.stages[s.day - 1];
        const stay = dayStopOf(plan, s.day - 1);
        const previous = dayStopOf(trip, s.day - 1);
        const long = s.day > day && s.ridingHours > limit;
        return <li key={s.day}>
          <div class="rp-line">
            <b>{dayLabel(plan, s.day, de)}</b>
            <span>{before ? distance(length(before), de) : de ? 'Zusätzlich' : 'Extra'} → <strong>{distance(length(s), de)}</strong></span>
          </div>
          <small>{hours(s.ridingHours)} {de ? 'Fahrzeit' : 'riding'}{s.ascentM !== null && ' · ↑ ' + Math.round(s.ascentM) + ' m'}</small>
          {previous?.placeId && previous.placeId !== stay?.placeId &&
            <small>{say('Previously')} · {previous.name ?? previous.town ?? (say('Overnight stop'))}</small>}
          {stay?.placeId ? <small>{stay.by === 'rider' ? say('Your choice') : de ? 'Vorschlag' : 'Suggested'} · {stay.name ?? stay.town ?? (say('Overnight stop'))}</small>
            : s.day < stages.length && <small>{say('No overnight stop set')}</small>}
          {stay?.closed && <strong class="rp-caution">{say('Closed that night')}</strong>}
          {long && <strong class="rp-caution">{say('Above your target')} · {limit} h</strong>}
        </li>;
      })}
    </ol>
    <small>{say('Earlier days and the route stay the same. Check overnight stops, water and daylight. Bookings stay as they are.')}</small>
  </div>;
}

export function ReplanDays({ snap, trip, de, say }: Props) {
  const { route } = trip;
  const today = localIsoDate(snap.now, snap.zone);
  const first = trip.stops?.fixedThrough ?? 1;
  const calendar = travel(trip, today);
  const initial = Math.max(first, calendar.stage || calendar.next || (trip.journey?.days && calendar.current >= 0 ? route.stages.length : 1));
  const [day, choose] = useState(initial);
  const [extra, extend] = useState(initial === route.stages.length ? 1 : 0);
  const [raw, edit] = useState('');
  const [busy, working] = useState(false);
  const [error, fail] = useState('');
  const [message, notify] = useState('');
  const [agreed, agree] = useState(false);
  const [preview, show] = useState<{ proposal: Proposal; before: Trip; nights: number | null }>();
  const [undo, hold] = useState<{ expected: Trip; previous: Variant }>();
  const [checkIn, offer] = useState<{ day: number; km: number }>();
  const result = useRef<HTMLDivElement>(null);
  const stage = route.stages[day - 1];
  const count = route.stages.length;
  const stale = say('The plan changed. Reopen the replanning panel.');
  const current = preview !== undefined && sameTripPlan(trip, preview.before) && preview.nights === snap.settings.nights;
  const changedStop = dayStopOf(trip, day - 1);
  const release = current && changedStop?.by === 'rider' && changedStop.placeId !== null
    && dayStopOf(preview.proposal.trip, day - 1)?.placeId !== changedStop.placeId ? changedStop : null;
  const earliest = day === count ? 1 : 0;
  const last = 31 - calendar.count;
  useEffect(() => {
    let live = true;
    offer(undefined);
    if (stage && dateOf(trip, day) === today) void readInputs(snap.now).then(data => {
      if (!live || !data || !sameTripPlan(data.trip, trip)) return;
      const p = latestPosition(data.positions);
      if (p && usablePosition(p) && !p.approximate && !isOffRoute(p) && localIsoDate(p.at, snap.zone) === today
        && p.km >= stage.startKm + 1 && p.km < route.lengthKm) offer({ day, km: p.km - stage.startKm });
    }).catch(() => undefined);
    return () => { live = false; };
  }, [day, today, stage?.startKm, trip.departureDate, trip.journey, route.id]);
  function reset() { show(undefined); fail(''); notify(''); agree(false); }
  const reveal = () => requestAnimationFrame(() => { result.current?.focus(); result.current?.scrollIntoView?.({ block: 'nearest' }); });
  const pending = inspect.value;
  function load() {
    if (!pending || busy) return;
    inspect.value = undefined;
    if (!pending.valid(trip) || pending.today !== today || pending.request.day < first) {
      fail(stale);
      return;
    }
    const request = pending.request;
    previewRequest(request);
  }
  function previewRequest(request: Replan) {
    choose(request.day);
    edit(decimal(request.distanceKm, de));
    extend(request.extraDays);
    void calculate(request);
  }
  useEffect(() => {
    if (pending && !raw && !preview && !undo && !busy) load();
  }, [pending]);
  async function calculate(request?: Replan) {
    reset();
    const value = raw.trim().replace(',', '.');
    const distanceKm = request?.distanceKm ?? (/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? Number(value) : NaN);
    if (!Number.isFinite(distanceKm) || distanceKm < 1) { fail(problem('distance', say)); return; }
    working(true);
    try {
      const inputs = await readInputs(snap.now);
      if (!inputs || !sameTripPlan(inputs.trip, trip)) { fail(stale); return; }
      const proposal = await previewReplan(inputs, request ?? { day, distanceKm, extraDays: extra });
      if (typeof proposal === 'string') { fail(problem(proposal, say)); return; }
      show({ proposal, before: trip, nights: snap.settings.nights });
      reveal();
    } catch { fail(say('Preview unavailable. Reopen the trip.')); }
    finally { working(false); }
  }
  async function commit(restore = false) {
    if (busy) return;
    working(true); fail(''); notify('');
    try {
      if (restore && undo) {
        await applyPlan(undo.expected, undo.previous, undo.expected.route.stages.length - 1);
        hold(undefined);
        extend(day === undo.previous.stages.length ? 1 : 0);
        notify(say('Previous plan restored.'));
      } else if (current && preview && (!release || agreed)) {
        const previous = await acceptReplan(preview.before, preview.proposal, preview.nights, snap.now);
        hold({ expected: preview.proposal.trip, previous });
        extend(0);
        notify(say('Plan updated. Your previous plan is saved as a variant.'));
      } else { fail(stale); return; }
      show(undefined); edit(''); agree(false);
      announceHere('trip');
      reveal();
    } catch (e) {
      fail(e instanceof Error && e.name === 'NewerDataError' ? stale :
        say('Change not saved. Check storage and try again.'));
    } finally { working(false); }
  }
  if (!stage || day < first) return <p>{stale}</p>;
  return <div class="replan">
    {pending && <button class="btn" type="button" disabled={busy} onClick={load}>
      {pending.map ? say('Load map preview') : de ? 'Finch-Vorschlag laden' : 'Load Finch preview'} · {dayLabel(trip, pending.request.day, de)} · {distance(pending.request.distanceKm, de)}
    </button>}
    <form onSubmit={e => { e.preventDefault(); void calculate(); }}>
      <label>{say('Which stage is changing?')}
        <select class="btn" disabled={busy} value={day} onChange={e => {
          const n = Number(e.currentTarget.value);
          choose(n); edit(''); extend(n === count ? 1 : 0); reset();
        }}>
          {route.stages.slice(first - 1).map(s => <option key={s.day} value={s.day}>{dayLabel(trip, s.day, de)} · {distance(length(s), de)}</option>)}
        </select>
      </label>
      <label>{say('New distance for this day (km)')}
        <input inputMode="decimal" maxLength={12} disabled={busy} value={raw} onInput={e => { reset(); edit(e.currentTarget.value); }} />
      </label>
      <small>{de ? 'Ab dem Etappenstart bei km ' : 'From the stage start at km '}{decimal(stage.startKm, de)}</small>
      {length(stage) >= 21 && last >= earliest && <button class="btn" type="button" disabled={busy}
        onClick={() => previewRequest({ day, distanceKm: Math.round((length(stage) - 20) * 100) / 100, extraDays: extra })}>
        {de ? '20 km weniger' : '20 km less'}</button>}
      {checkIn?.day === day && <button class="btn linky" type="button" disabled={busy} onClick={() => { reset(); edit(decimal(checkIn.km, de)); }}>
        {say('Use last check-in')} · {distance(checkIn.km, de)}
      </button>}
      {last >= earliest && <label>{say('Time for the remaining route')}
        <select class="btn" disabled={busy} value={extra} onChange={e => { reset(); extend(Number(e.currentTarget.value)); }}>
          {Array.from({ length: last - earliest + 1 }, (_, idx) => {
            const n = idx + earliest;
            return <option key={n} value={n}>{!n ? say('Keep the finish day')
              : '+ ' + n + (de ? n === 1 ? ' Tag' : ' Tage' : n === 1 ? ' day' : ' days')}</option>;
          })}
        </select>
      </label>}
      {last < earliest ? <p>{problem('day', say)}</p> :
        <button class="btn" disabled={busy}>{say('Preview new stages')}</button>}
    </form>
    <div tabIndex={-1} ref={result}>
      {error && <p role="alert">{error}</p>}
      {preview && !current && !error && <p role="alert">{stale}</p>}
      {preview && current && <>
        {!earliest && last > 0 && extra <= 1 && <button type="button" class="btn" disabled={busy}
          onClick={() => previewRequest({ ...preview.proposal.request, extraDays: 1 - extra })}>
          {extra ? de ? 'Gleichen Zieltag vergleichen' : 'Compare same finish day' :
            de ? 'Zusätzlichen Tag vergleichen' : 'Compare one extra day'}
        </button>}
        <Preview say={say} proposal={preview.proposal} trip={trip} de={de} />
        {release && <label class="rp-confirm">
          <input type="checkbox" checked={agreed} onChange={e => agree(e.currentTarget.checked)} />
          {say('Remove this overnight stop from the plan')} · {release.name ?? release.town ?? dayLabel(trip, day, de)}
        </label>}
        <button class="btn btn-primary" type="button" disabled={busy || (!!release && !agreed)} onClick={() => void commit()}>
          {say('Apply new stages')}
        </button>
        <button class="btn linky" type="button" disabled={busy} onClick={reset}>{de ? 'Verwerfen' : 'Discard'}</button>
      </>}
      {message && <p role="status">{message}</p>}
      {undo && !preview && sameTripPlan(trip, undo.expected) &&
        <button class="btn" type="button" disabled={busy} onClick={() => void commit(true)}>{de ? 'Rückgängig' : 'Undo'}</button>}
    </div>
  </div>;
}
