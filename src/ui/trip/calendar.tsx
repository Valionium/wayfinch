import { useEffect, useMemo, useState } from 'preact/hooks';
import { addDaysIso } from '../../core/answers/time.ts';
import { arriveEarlier, journeyOf, stayLonger, type Journey, type JourneyDay, type NightChoice } from '../../core/route/journey.ts';
import { changeRides, prepareCalendar, returnLater } from '../../core/route/calendar-edit.ts';
import { travel } from '../../core/route/travel.ts';
import { overnightKit } from '../../core/route/stays.ts';
import { readInputs } from '../../store/inputs.ts';
import { NightPlace } from './night.tsx';
import type { ScreenInputs, Stage, Trip } from '../../core/types.ts';
import { sameTripPlan } from '../../data/replan.ts';
import { readTrip } from '../../store/trip.ts';
import { readLocalSettings } from '../../store/settings-local.ts';
import { announceHere } from '../../store/changed.ts';
import { applyPlan, applyReplan, type Variant } from '../../store/variants.ts';
import type { Translate } from '../language.ts';
import { suggestedNights } from './trip-info.ts';
import { durationLine } from './calendar-line.ts';
import { editNight } from './inspect.ts';
import { show } from './now.tsx';

type Props = { trip: Trip; nights: number | null; reload: () => Promise<void>; say: Translate; de: boolean };
const modes = ['train', 'bus', 'car', 'ferry', 'other'] as const;
const kinds = ['camping', 'accommodation', 'private', 'in-transit'] as const;

const freshDay = () => crypto.randomUUID();

function distance(stage: Stage, de: boolean, old?: Stage) {
  const km = (s: Stage) => (Math.round((s.endKm - s.startKm) * 10) / 10).toLocaleString(de ? 'de' : 'en');
  return (old && km(old) !== km(stage) ? km(old) + ' → ' : '') + km(stage) + ' km';
}

export function Calendar({ trip, nights, reload, say, de }: Props) {
  const [base, reset] = useState({ trip, nights });
  const [draft, set] = useState(() => journeyOf(trip));
  const [id] = useState(() => trip.journey?.id ?? crypto.randomUUID());
  const [agree, accept] = useState(false);
  const [busy, working] = useState(false);
  const [error, fail] = useState(false);
  const [undo, hold] = useState<Variant>();
  const { days, startDate } = draft;
  const count = days.filter(d => d.ride).length;
  const saved = base.trip;
  const [data, store] = useState<ScreenInputs>();
  useEffect(() => {
    let active = true;
    void readInputs(new Date()).then(inputs => {
      if (active) store(inputs?.trip.route.id === saved.route.id ? inputs : undefined);
    }, () => { if (active) store(undefined); });
    return () => { active = false; };
  }, [saved.route.id]);
  const old = journeyOf(saved);
  const dirty = JSON.stringify(draft) !== JSON.stringify(old);
  const stale = !busy && (base.nights !== nights || !sameTripPlan(saved, trip));
  const update = (value: Journey) => { set(value); accept(false); fail(false); };
  const change = (i: number, patch: Partial<JourneyDay>) => update({ ...draft, days: days.map((d, k) => k === i ? { ...d, ...patch } : d) });
  const remove = (i: number) => {
    const copy = days.filter((_, n) => n !== i);
    if (i === days.length - 1) copy[i - 1] = { ...copy[i - 1]!, night: undefined, returnBy: days[i]!.returnBy };
    update({ startDate: !i && startDate ? addDaysIso(startDate, 1) : startDate, days: copy });
  };
  const start = travel(saved);
  const fmt = (date: string | null) => date ? new Date(date).toLocaleDateString(de ? 'de-DE' : 'en-GB', { dateStyle: 'medium', timeZone: 'UTC' }) : say('No date yet');
  const restart = () => { reset({ trip, nights }); update(journeyOf(trip)); hold(undefined); };
  // The automatic stop search can finish just as the editor opens.
  // Refresh only an untouched draft. Rider edits still need an explicit reload.
  useEffect(() => { if (stale && !dirty) restart(); }, [stale, dirty]);
  const resize = (rides: number) => update(changeRides(draft, rides, freshDay));
  const plan = useMemo(() => {
    try { return prepareCalendar(saved, draft, id); } catch { return null; }
  }, [saved, draft, id]);
  // Resolve by stage in the current draft. An unsaved arrival or rest
  // day can already have shifted the dates visible in this editor.
  const night = editNight.value;
  useEffect(() => {
    if (!night) return;
    editNight.value = undefined;
    if (night.route === trip.route.id) show(document.querySelector<HTMLDetailsElement>('[data-calendar] [data-ride="' + night.stage + '"]'));
  }, [night]);
  if (stale) return <p role="alert">{say('Your trip changed elsewhere. Reload the plan to continue.')} <button class="btn" type="button" onClick={restart}>{say('Reload plan')}</button></p>;
  const end = plan && travel(plan.trip).end;
  const shift = start.end && end ? (Date.parse(end) - Date.parse(start.end)) / 86400000 : 0;
  const check = !!(plan?.review.length || plan?.dropped.length);
  const save = async (previous?: Variant) => {
    if (busy || !plan || (!previous && check && !agree)) return;
    working(true);
    try {
      const was = previous ? await applyPlan(saved, previous, base.nights) : await applyReplan(saved, plan.trip, base.nights);
      const current = (await readTrip())!;
      reset({ trip: current, nights: readLocalSettings().settings.nights });
      update(journeyOf(current));
      await reload();
      hold(previous ? undefined : was);
      announceHere('trip');
    } catch { fail(true); }
    finally { working(false); }
  };
  const room = days.length < 31;
  const option = (n: number) => <option value={n}>{n}</option>;
  return <fieldset class="cal" disabled={busy}>
    <legend class="visually-hidden">{say('Travel days')}</legend>
    <div class="cal-fields">
      <label>{say('Trip start')}<input type="date" value={startDate ?? ''} onChange={e => update({ ...draft, startDate: e.currentTarget.value || null })} /></label>
      <div><label for="cal-rides">{say('Riding days')}</label>
      <select id="cal-rides" value={count} disabled={!!saved.stops?.fixedThrough} onChange={e => resize(Number(e.currentTarget.value))}>
        {Array.from({ length: 31 - days.length + count }, (_, n) => option(n + 1))}
      </select></div>
    </div>
    <small>{say('Pace suggestion')} · {say(suggestedNights(saved) ? '%1 riding days' : '1 riding day', suggestedNights(saved) + 1)}</small>
    {count > 1 && !saved.stops?.fixedThrough && <button class="btn" type="button" onClick={() => resize(count - 1)}>{de ? 'Einen Tag früher ankommen' : 'Finish one day earlier'}</button>}
    {room && days[0]?.ride && <button class="btn" type="button" onClick={() => update(arriveEarlier(draft, freshDay(), days[0]?.arriveBy ?? 'train'))}>{say('Arrive the evening before')}</button>}
    {count > 1 && days[0]?.ride && !saved.stops?.fixedThrough && <button class="btn linky" type="button" onClick={() => change(0, { ride: false, endHere: undefined, arriveBy: days[0]?.arriveBy ?? 'train' })}>{say('Use day 1 for arrival')}</button>}
    {plan ? <>
      <div class="cal-overview" data-preview aria-live="polite">
        {dirty && <small>{say('Preview before saving')}</small>}
        <strong>{durationLine(plan.trip, say)}</strong>
        <span>{say('Longest stage')} · {Math.round(plan.previous) !== Math.round(plan.longest) && Math.round(plan.previous) + ' → '}{Math.round(plan.longest)} km</span>
        {days.length > 1 && <small>{say(overnightKit(plan.trip).camp ? 'Pack a tent, sleeping bag and mat.' : 'No camping kit needed.')}</small>}
        {end && <span>{say('Trip end')} · {start.end !== end && fmt(start.end) + ' → '}{fmt(end)}</span>}
        {!!shift && !saved.stops?.fixedThrough && count > shift && days.length - shift <= 31 &&
          <button class="btn" type="button" onClick={() => resize(count - shift)}>{say('Keep original end date')}</button>}
        {startDate && end && !saved.stops?.fixedThrough && <details>
          <summary>{say('Set a different end date')}</summary>
          <label>{say('Trip end')}<input type="date" value={end} min={addDaysIso(startDate, days.length - count)} max={addDaysIso(startDate, 30)}
            onChange={e => {
              const el = e.currentTarget;
              if (el.value && el.validity.valid) resize(count + Math.round((Date.parse(el.value) - Date.parse(end)) / 86400000));
              else { el.reportValidity(); el.value = end; }
            }} /></label>
        </details>}
      </div>
      {plan.calendar.days.map((d, i) => {
        const stage = d.stage && plan.trip.route.stages[d.stage - 1];
        const last = i === days.length - 1;
        const night = (n: NightChoice) => change(i, { night: { ...d.night, ...n } });
        const transfer = (field: 'arriveBy' | 'returnBy') => <label>{field === 'arriveBy' ? say('Getting there') : say('Getting home')}
          <select value={d[field] ?? ''} onChange={e => change(i, { [field]: e.currentTarget.value || undefined })}>
            <option value="">{say('None')}</option>
            {modes.map((m, j) => <option value={m}>{[say('Train'), say('Bus'), say('Car'), say('Ferry'), say('Other transport')][j]}</option>)}
          </select></label>;
        const label = stage ? say('Stage %1', d.stage!) + ' · ' + distance(stage, de, saved.route.stages[d.stage! - 1])
          : d.arriveBy ? say('Arrival') : d.returnBy ? say('Return journey') : say('Rest day');
        const stop = d.stage ? plan.trip.stops?.days[d.stage - 1]
          : d.night?.placeId && plan.trip.stops?.days.find(s => s.placeId === d.night?.placeId);
        const chosen = plan.trip.journey?.days?.[i]?.night;
        const status = chosen?.status;
        return <details key={d.id} data-travel-day={i + 1} data-ride={d.stage}>
          <summary><b>{say('Travel day %1', i + 1)}</b> · {label}
            <small>{[d.date && fmt(d.date), chosen?.name || (stop && stop.name),
              status === 'booked' ? say('Booked') : status === 'suggested' ? say('Suggested') : status === 'planned' && say('Planned')].filter(Boolean).join(' · ')}</small>
            {chosen?.bookedFor && <small>{say('Original booking · %1', fmt(chosen.bookedFor))}</small>}
          </summary>
          {i === 0 && transfer('arriveBy')}
          {last && transfer('returnBy')}
          {!last && <>
            <label>{say('Overnight stay')}<select value={d.night?.kind ?? ''} onChange={e => night({ kind: e.currentTarget.value as NightChoice['kind'] || undefined })}>
              <option value="">{say('Open')}</option>
              {kinds.map((kind, j) => <option value={kind}>{[say('Camping'), say('Accommodation'), say('Private'), say('In transit')][j]}</option>)}
            </select></label>
            <NightPlace day={d} after={plan.calendar.nights[i]!.afterStage} data={data} trip={plan.trip} edit={patch => change(i, patch)} say={say} de={de} />
            {room && <button type="button" class="btn" onClick={() => update(stayLonger(draft, d.id, freshDay()))}>{say('Stay one more night')}</button>}
          </>}
          {!saved.stops?.fixedThrough && (!d.ride || count > 1) && <button type="button" class="btn linky" onClick={() => change(i, { ride: !d.ride, endHere: undefined })}>{d.ride ? say('Skip cycling this day') : say('Ride this day')}</button>}
          {!d.ride && <button type="button" class="btn linky" onClick={() => remove(i)}>{say('Remove this day')}</button>}
        </details>;
      })}
      {room && days.at(-1)?.ride && <button type="button" class="btn" onClick={() => update(returnLater(draft, freshDay()))}>{say('Return the next day')}</button>}
      {check && <div class="notice">
        <p>{say('Check these nights before saving. Existing bookings do not change.')}</p>
        {plan.review.map(key => {
          const i = old.days.findIndex(d => d.id === key);
          const target = plan.calendar.days.find(d => d.id === key);
          return <div>{say('Travel day %1', i + 1)} · {old.days[i]?.night?.name && old.days[i]!.night!.name + ' · '}{fmt(start.date(i))}{target && target.date !== start.date(i) && ' → ' + fmt(target.date)}</div>;
        })}
        {plan.dropped.map(({ stop }) => <p>{say('Removed from this plan · %1', stop.name ?? say('No stop'))}</p>)}
        <label class="choice-option"><input type="checkbox" checked={agree} onChange={e => accept(e.currentTarget.checked)} />{say('I will check the affected nights')}</label>
      </div>}
      {dirty && <button type="button" class="btn btn-primary" disabled={check && !agree} onClick={() => void save()}>{say('Apply plan')}</button>}
    </> : <p role="alert">{say('These dates or stages do not fit. Try a different plan.')}</p>}
    {dirty && <button type="button" class="btn linky" onClick={() => update(old)}>{say('Discard')}</button>}
    {error && <p role="alert">{say('Plan not saved. Reopen the trip and try again.')}</p>}
    {undo && !dirty && <button class="btn" type="button" onClick={() => void save(undo)}>{say('Undo')}</button>}
  </fieldset>;
}
