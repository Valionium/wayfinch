import { travel } from '../../core/route/travel.ts';
import { useEffect, useRef, useState } from 'preact/hooks';
import { routeStops } from '../../core/screen/route-stops.ts';
import type { TourCheck } from '../../core/screen/tour-check.ts';
import type { Trip } from '../../core/types.ts';
import { stopsCode } from '../../data/trip-stops-code.ts';
import { announceHere } from '../../store/changed.ts';
import { readInputs } from '../../store/inputs.ts';
import { applyPlan, applyStart, forgetVariant, listVariants, planOf, samePlan, sameStart, saveVariant, tripFor, type Plan, type Variant } from '../../store/variants.ts';
import type { Translate } from '../language.ts';
import type { TripSnapshot } from './services.ts';
import { checkHeadline, duration } from './tour-check.tsx';

type Props = { snap: TripSnapshot; tick: string; say: Translate; km: (n: number) => string; german: boolean; openDayPlan: () => void };

// Keep rider choices with their original nights. Re-evaluate the overnight
// suggestions for the trial date and split without changing the active trip.
async function trial(snap: TripSnapshot, trip: Trip, days: number): Promise<Trip> {
  const sameDays = days === trip.route.stages.length;
  if (sameDays && trip.flatKph === snap.trip!.flatKph && trip.departureDate === snap.trip!.departureDate) return trip;
  if (trip.journey?.days) {
    const [{ prepareCalendar, changeRides }, { journeyOf }] = await Promise.all([
      import('../../core/route/calendar-edit.ts'), import('../../core/route/journey.ts'),
    ]);
    const draft = changeRides(journeyOf(trip), days);
    return prepareCalendar({ ...snap.trip!, startTime: trip.startTime, flatKph: trip.flatKph }, draft, trip.journey.id).trip;
  }
  const inputs = await readInputs(snap.now);
  if (!inputs || inputs.trip.route.id !== trip.route.id) throw new Error();
  const { stages, next } = (await stopsCode()).plannedDays({
    ...inputs, trip: { ...trip, stops: sameDays ? trip.stops : undefined },
  }, undefined, days - 1);
  return { ...trip, route: { ...trip.route, stages }, stops: next ?? undefined };
}

const calendar = (p: Plan) => travel({ ...p, route: p });
function shortDate(p: Plan, german: boolean) {
  const { start } = calendar(p);
  return start && new Intl.DateTimeFormat(german ? 'de-DE' : 'en-GB',
    { dateStyle: 'short', timeZone: 'UTC' }).format(new Date(start));
}

// Two stops at the same kilometre can still be different rider choices.
const picked = (v: Variant) => JSON.stringify(v.stops?.days.flatMap((s, i) => s.by === 'rider' ? [[i, s.placeId]] : []) ?? []);
const sameSplit = (a: Variant, b: Variant) => samePlan(a, b)
  && (a.autoNights === undefined || b.autoNights === undefined || a.autoNights === b.autoNights)
  && (a.pace ?? b.pace) === (b.pace ?? a.pace) && picked(a) === picked(b);

// Read both forecasts and opening windows from the same offline data. Never use
// a check from another track, or keep one after a selection or plan changes.
async function review(snap: TripSnapshot, plans: Plan[]): Promise<(TourCheck | null)[]> {
  const inputs = await readInputs(snap.now);
  if (!inputs || !samePlan(planOf(inputs.trip), planOf(snap.trip!))) return [];
  return plans.map((plan) => {
    if (!plan.departureDate || plan.hash !== inputs.trip.route.hash) return null;
    const trip = tripFor(inputs.trip, plan);
    if (!trip) return null;
    let result: TourCheck | null = null;
    routeStops({ ...inputs, trip }, (check) => { result = check; });
    return result;
  });
}

function Comparison({ snap, tick, say, km, german, left, right }: Props & { left: Variant; right: Variant }) {
  const plans = [left, right];
  const key = tick && [tick, left.id, right.id].join('|');
  const [results, setResults] = useState<{ key: string; checks: (TourCheck | null)[] }>();
  useEffect(() => {
    if (!key) return;
    let active = true;
    const show = (checks: (TourCheck | null)[]) => { if (active) setResults({ key, checks }); };
    review(snap, plans).then(show, () => show([]));
    return () => { active = false; };
  }, [key]);
  const checks = results?.key === key ? results.checks : [];
  const checked = checks.some(Boolean);
  const [a, b] = checks;
  const common = a && b && a.day === b.day && a.kind === b.kind ? a : null;
  const reason = (c: TourCheck) => say(c.kind === 'food' ? 'Food supply' : c.kind === 'water' ? 'Water' : 'Daylight');
  const stop = common?.at;
  const sharedStop = stop && stop.lat === b?.at?.lat && stop.lon === b.at.lon && stop.closes === b.at.closes;
  const matching = sameSplit(left, right);
  const count = Math.max(calendar(left).count, calendar(right).count);
  const [allDays, setAllDays] = useState(false);
  const finding = (c: TourCheck) => {
    const minutes = c.later?.marginMinutes;
    if (minutes === undefined) return checkHeadline(snap, c, say).heading;
    return say(minutes < 0 ? '%1 too late' : '%1 to spare', duration(Math.abs(minutes), say));
  };
  const row = (title: string, value: (p: Plan, c?: TourCheck | null) => string | number | undefined | null, markLate = false) => {
    const cells = plans.map((p, i) => value(p, checks[i]) ?? '–');
    return <tr data-different={cells[0] !== cells[1] || undefined}>
      <th scope="row">{title}</th>{cells.map((v, i) =>
        <td class={markLate && (checks[i]?.later?.marginMinutes ?? 0) < 0 ? 'badge-warning' : undefined}>{v}</td>)}
    </tr>;
  };
  return <>
    <table aria-label={say('Compare trip variants')}>
      <thead><tr><td /><th scope="col">{left.name}</th><th scope="col">{right.name}</th></tr></thead>
      <tbody>
        {row(say('Date'), (p) => shortDate(p, german))}
        {row(say('Start'), (p) => say('%1 hrs', p.startTime))}
        {!matching && <>
          {plans.some(p => p.journey?.days) && row(say('Travel days'), p => calendar(p).count)}
          {row(say('Stages'), (p) => p.stages.length || null)}
          {count > 3 && row(say('Longest stage'), (p) => p.stages.length
            ? km(Math.max(...p.stages.map((s) => s.endKm - s.startKm))) + ' km' : null)}
          {row(say('Flat speed'), (p) => km(p.flatKph) + ' km/h')}
        </>}
        {common && <tr><th colSpan={3} scope="rowgroup">
          {say('Day %1', common.day)} · {sharedStop
            ? say('%1 at km %2 closes at %3.', stop.name || say(stop.word), km(stop.km), stop.closes)
            : reason(common)}
        </th></tr>}
        {checked && !common && row(say('Tightest stage'), (_, c) => c && say('Day %1', c.day))}
        {checked && !common && row(say('Limit'), (_, c) => c && reason(c))}
        {checked && checks.every((c) => c?.later?.marginMinutes !== undefined) &&
          row(say('Start by'), (_, c) => c?.time && say('%1 hrs', c.time))}
        {checked && row(say('Tour check'), (_, c) => c && finding(c), true)}
        {checked && row(say('Est. finish'), (_, c) => c?.later && say('%1 hrs', c.later.arrival))}
        {checks.some((c) => c && checkHeadline(snap, c, say).partial) && <tr>
          <td colSpan={3} class="variant-note">{say('Incomplete data. Check supplies and opening hours.')}</td>
        </tr>}
        {!matching && <>
          {left.hash !== right.hash && <>
            {row(say('Route'), (p) => p.routeName)}
            {row(say('Distance'), (p) => km(p.lengthKm) + ' km')}
            {row(say('Elevation gain'), (p) => p.ascentM === null ? null : Math.round(p.ascentM) + ' m')}
          </>}
          {row(say('Riding time'), (p) => p.stages.length ? duration(Math.round(p.stages.reduce((h, s) => h + s.ridingHours, 0) * 60), say) : null)}
          {(count <= 3 || allDays) && Array.from({ length: count }, (_, i) =>
            row(say('Day %1', i + 1), (p) => {
              const stage = p.stages[calendar(p).at(i) - 1];
              if (!stage && p.journey?.days?.[i]) return say('No ride planned');
              return stage && km(stage.endKm - stage.startKm) + ' km';
            }))}
        </>}
      </tbody>
    </table>
    {!matching && count > 3 && <button class="btn" type="button" aria-expanded={allDays} onClick={() => setAllDays(!allDays)}>
      {say(allDays ? 'Hide stages' : 'Compare all stages')}
    </button>}
    {matching && sameStart(left, right) && <p>{say('These plans match. Try a new variant or open another GPX file to compare.')}</p>}
    {key && results?.key !== key ? <p>{say('Checking the stages…')}</p> : (!checked || checks.includes(null)) &&
      <p class="muted">{say('Tour checks need an upcoming date and matching offline data.')}</p>}
  </>;
}

function Editor({ trip, say, save, cancel }: {
  trip: Trip; say: Translate; save: (trip: Trip, name: string, days: number) => void; cancel?: () => void;
}) {
  const [name, setName] = useState('');
  const [date, setDate] = useState(trip.departureDate ?? '');
  const [startTime, setTime] = useState(trip.startTime);
  const [days, setDays] = useState(String(trip.route.stages.length || 1));
  const [speed, setSpeed] = useState(String(trip.flatKph));
  return <form onSubmit={(e) => {
    e.preventDefault();
    if (name.trim()) save({ ...trip, flatKph: Number(speed), startTime, departureDate: date || null }, name.trim(), Number(days));
  }}>
    <p>{say('Try a different start, speed or number of days. Saving keeps your trip unchanged.')}</p>
    <div class="field"><label for="variant-name">{say('Variant name')}</label>
      <input id="variant-name" type="text" required maxLength={60} placeholder={say('e.g. Early start')}
        value={name} onInput={(e) => setName(e.currentTarget.value)} />
    </div>
    <div class="variant-when">
      <div class="field"><label for="variant-date">{say(trip.journey?.days ? 'First riding date' : 'Departure date')}</label>
        <input id="variant-date" type="date" value={date} onInput={(e) => setDate(e.currentTarget.value)} />
      </div>
      <div class="field"><label for="variant-time">{say('Daily start time')}</label>
        <input id="variant-time" type="time" required min="04:00" max="14:00" value={startTime} onInput={(e) => setTime(e.currentTarget.value)} />
      </div>
    </div>
    <details>
      <summary>{say('Change days or speed')}</summary>
      <p class="muted">{say('Changing the number of days keeps your chosen overnight stops with the old plan.')}</p>
      <div class="variant-when">
        <div class="field"><label for="variant-days">{say('Riding days')}</label>
          <input id="variant-days" type="number" required min={1} max={31 - travel(trip).count + trip.route.stages.length} disabled={!!trip.stops?.fixedThrough && !!trip.journey?.days} value={days} onInput={(e) => setDays(e.currentTarget.value)} />
        </div>
        <div class="field"><label for="variant-speed">{say('Flat speed, unloaded (km/h)')}</label>
          <input id="variant-speed" type="number" required min={15} max={40} step="any" value={speed} onInput={(e) => setSpeed(e.currentTarget.value)} />
        </div>
      </div>
    </details>
    <div class="row">
      <button class="btn btn-primary" type="submit" disabled={!name.trim()}>{say('Save variant')}</button>
      {cancel && <button class="btn" type="button" onClick={cancel}>{say('Cancel')}</button>}
    </div>
  </form>;
}

export function Variants(props: Props) {
  const { say, snap } = props;
  const trip = snap.trip!;
  const [list, setList] = useState<Variant[]>();
  const [ids, setIds] = useState(['', '']);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLSelectElement>(null);
  const current = { ...planOf(trip), id: '', name: say('Current plan'), autoNights: snap.settings.nights === null };
  const failed = () => setMessage(say('Could not update variants. Reopen to check your saved plans.'));
  useEffect(() => { listVariants().then(setList, failed); }, []);
  // An automatic safety copy of the active plan would appear twice after undo.
  const choices: Variant[] = [current, ...(list ?? []).filter((v) => !v.automatic || !sameSplit(current, v) || !sameStart(current, v))
    .map((v) => v.automatic ? { ...v, name: say('Previous plan') } : v)];
  const several = choices.filter((v) => v.automatic).length > 1;
  const label = (v: Variant) => several && v.automatic ? [v.name, shortDate(v, props.german), v.startTime,
    say(calendar(v).count === 1 ? '%1 day' : '%1 days', calendar(v).count), props.km(v.flatKph) + ' km/h'].filter(Boolean).join(' · ') : v.name;
  const left = choices.find((v) => v.id === ids[0]) ?? current;
  const right = choices.find((v) => v.id === ids[1] && v !== left)
    ?? choices.find((v) => !sameSplit(left, v) || !sameStart(left, v)) ?? choices.find((v) => v !== left);
  const status = useRef<HTMLParagraphElement>(null);
  const applied = say('Plan updated. Your previous plan is saved.');
  const update = async (change: () => Promise<Variant | void>, note: string) => {
    setBusy(true);
    try {
      const selected = await change();
      setList(await listVariants());
      setIds(['', selected?.id ?? '']);
      setMessage(note);
      setEditing(false);
      requestAnimationFrame(() => (note === applied ? status : first).current?.focus());
    } catch { failed(); } finally { setBusy(false); setRemoving(false); }
  };
  const pick = (a: Variant, b: Variant, index: number) =>
    <label>{say('Plan %1', index === 0 ? 'A' : 'B')}
      <select value={a.id} ref={index === 0 ? first : undefined} onChange={(e) => {
        const id = e.currentTarget.value;
        const other = id === b.id ? a.id : b.id;
        setIds(index === 0 ? [id, other] : [other, id]);
        setMessage('');
        setRemoving(false);
      }}>{choices.map((v) => <option key={v.id} value={v.id}>{label(v)}</option>)}</select>
    </label>;
  const target = right?.id ? right : left;
  const bothSaved = left.id && right?.id;
  const action = (v: Variant) => {
    const split = !sameSplit(current, v);
    if (!split && sameStart(current, v)) return null;
    if (v.hash !== current.hash || v.lengthKm !== current.lengthKm) {
      return <p>{say('Open the route for “%1” first to use this plan.', v.name)}</p>;
    }
    const restore = !bothSaved && v.automatic && split;
    return <>
      {trip.journey?.days?.some(d => d.night?.status === 'booked') && <p class="notice">{say('Check the booked nights before switching plans. Reservations stay on their original dates.')}</p>}
      {!bothSaved && !restore && <p>{say(split ? 'Use the stages, speed and start from “%1”? Your current plan stays saved.'
        : 'Use the date and time from “%1” and keep the previous start as a variant.', v.name)}</p>}
      <button class="btn btn-primary" type="button" onClick={() => update(async () => {
        const previous = await (split ? applyPlan(trip, v, snap.settings.nights) : applyStart(trip, v));
        announceHere('trip');
        return previous;
      }, split ? applied : say('Start updated.'))}>
        {bothSaved ? say('Use plan %1', v === left ? 'A' : 'B') : say(restore ? 'Restore previous plan' : split ? 'Use this plan' : 'Use this start')}
      </button>
    </>;
  };
  return <fieldset class="variant-plans" disabled={busy} aria-label={say('Compare trip variants')}>
    <p role="status" tabIndex={-1} ref={status}>{message}</p>
    {message === applied && <button class="btn" type="button" onClick={props.openDayPlan}>{say('Open day plan')}</button>}
    {list && (editing || !right ? <Editor trip={trip} say={say}
      cancel={right ? () => { setEditing(false); setMessage(''); } : undefined}
      save={(plan, name, days) => {
        if (choices.some((v) => v.name === name)) setMessage(say('Choose a different name.'));
        else void update(async () => saveVariant(await trial(snap, plan, days), name), say('Variant saved. Your trip is unchanged.'));
      }} /> : <>
      {pick(left, right, 0)}
      {pick(right, left, 1)}
      <Comparison {...props} left={left} right={right} />
      {bothSaved && <p>{say('Choose a plan to use. Your current plan stays saved.')}</p>}
      <div class="row">
        {bothSaved && action(left)}
        {action(target)}
        <button class="btn" type="button" onClick={() => {
          setEditing(true); setRemoving(false); setMessage('');
          requestAnimationFrame(() => document.getElementById('variant-name')?.focus());
        }}>{say('New variant')}</button>
        {!removing && <button class="btn linky" type="button" onClick={() => setRemoving(true)}>{say('Delete variant')}</button>}
      </div>
      {removing && <div>
        <p>{say('Delete “%1” from this device?', label(target))}</p>
        <div class="row">
          <button type="button" class="btn" onClick={() => setRemoving(false)}>{say('Cancel')}</button>
          <button type="button" class="btn" onClick={() => update(() => forgetVariant(target), say('Variant deleted.'))}>{say('Delete permanently')}</button>
        </div>
      </div>}
    </>)}
    <p class="muted">{say('Saved on this device. To move variants, include the library under You → Data.')}</p>
  </fieldset>;
}
