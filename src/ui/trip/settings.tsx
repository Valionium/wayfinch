// Trip settings (spec section 3.3). Every field saves when it is changed; a value outside its range is refused with the range
// named, and the field goes back to the last good value. Nothing here works out the days: the services re-plan them.
import { useEffect, useRef, useState } from 'preact/hooks';
import { endsOf, planAround, unevenDays } from '../../core/route/day-stops.ts';
import type { TargetedEvent, TargetedInputEvent } from 'preact';
import { parseDecimal } from '../../core/number.ts';
import type { Trip, TripStops } from '../../core/types.ts';
import { showKm, W } from '../../core/wording/en.ts';
import { TR } from '../../core/wording/en-trip.ts';
import { keepFreshLabel, appTripDaysLater, TF } from '../../core/wording/en-trip-fields.ts';
import { keepFreshOffered } from '../../data/refresh.ts';
import type { Settings } from '../../store/rules.ts';
import { useFollowing } from '../follow.ts';
import { InfoHelp } from '../info-help.tsx';
import { fillText } from '../language.ts';
import type { AppLanguage, Translate } from '../language.ts';
import { useGermanTrip } from './gpx-words.ts';
import { RemoveTrip } from './remove.tsx';
import { lineKey, suggestedNights } from './model.ts';
import { editor } from './editor.ts';
import { durationLine } from './calendar-line.ts';
// The day stops' loader is the route summary's own: one copy in the lazy part. The summary's chunk comes with this one (on Trip it is
// loaded already; You's screens, which import from this file, load it with it).
import { stopsCode } from '../../data/trip-stops-code.ts';
import type { TripServices, TripSnapshot } from './services.ts';

/** Settles the day stops now and gives the stops as they are then (Trip's summary's own settle, from its chunk). */
export type Settle = () => Promise<TripStops | null>;
const settleNow: Settle = () => stopsCode().then((m) => m.settleStops(new Date()));

/**
 * The line for a trip whose nights become `n`, '' when it held no stops: by the very rule the settle plans them by (planAround, the
 * owner's rulings of 14 Nov 2026), the rider's own stops are named, kept with their new nights or not kept with their old; a day much
 * longer or shorter than an even day is said with its length once the nights have their places (`settle`; review of the rework, m-3);
 * a day ride names only what goes, and says nothing with automatic stops alone. Stops that already have `n` nights (stored before
 * another window changed the nights) keep each pick on its night, as the settle keeps them (re-review 3 of PR 163, m-8).
 */
export async function stopsLine(trip: Trip, n: number, settle: Settle = settleNow, translate?: Translate): Promise<string> {
  const held = trip.stops?.routeId === trip.route.id ? trip.stops : undefined;
  if (!held || !Array.isArray(held.days) || held.days.length === 0) return '';
  const a = planAround(held, trip.route, n, held.days.length === n);
  const stop = (name: string | null, night: number, was = false): string => translate
    ? translate(was ? '%1 (was night %2)' : '%1 (night %2)', name ?? translate('No stop'), night)
    : TF.appTripStopNight(name, night, was);
  const dropped = a.dropped.map((d) => stop(d.stop.name, d.night, true)).join(', ');
  if (n < 1) return dropped ? translate?.('A day ride has no nights, so your stops are not kept: %1.', dropped) ?? TF.appTripStopsNewNights(0, '', dropped, '') : '';
  // only a place the rider picked can leave a day uneven: the days as they now end, with the other nights' places
  const settled = a.kept.some((k) => k.stop.placeId !== null) ? await settle().catch(() => null) : null;
  const uneven = settled ? unevenDays(trip.route, endsOf(settled, trip.route.lengthKm)).map((u) => translate
    ? translate(u.long ? 'Day %1 (%2 km) is much longer than an even day' : 'Day %1 (%2 km) is much shorter than an even day', u.day, showKm(u.km))
    : TF.appTripDayUneven(u.day, showKm(u.km), u.long)).join('; ') : '';
  const kept = a.kept.map((k) => stop(k.stop.name, k.night)).join(', ');
  if (!translate) return TF.appTripStopsNewNights(n, kept, dropped, uneven);
  return [
    kept ? translate('New stops, keeping yours: %1.', kept) : translate('New stops.'),
    dropped && translate('Not kept: %1.', dropped),
    uneven && translate('Around your stops, %1.', uneven),
    (kept || dropped) && translate('To change a stop, use Change stop under its day in Your route.'),
  ].filter(Boolean).join(' ');
}

// Remove this trip stands next to Change in the Route step's done row (owner, 9 Nov 2026): `part="remove"` of this chunk, with its
// confirm step and its words, so the first screen carries no import of its own for it.

export function NumberField({ id, label, value, step, min, max, placeholder, onCommit, problem, lang = 'en' }: {
  id: string; label: string; value: number | null; step: string; min: number; max: number; placeholder?: string;
  onCommit: (value: number | null) => Promise<boolean>; problem: string | null; lang?: AppLanguage;
}) {
  const germanDecimal = lang === 'de';
  const shown = value === null ? '' : germanDecimal ? String(value).replace('.', ',') : String(value);
  const [draft, setDraft] = useState(shown);
  const editing = useRef(false);
  const focusedAt = useRef(shown);
  const latest = useRef(shown);
  const revision = useRef(0);
  latest.current = shown;
  useEffect(() => { if (!editing.current) setDraft(shown); }, [shown]);

  const field = {
    id,
    inputMode: 'decimal' as const,
    value: draft,
    placeholder,
    'aria-describedby': problem ? `${id}-problem` : undefined,
    'aria-invalid': problem ? 'true' as const : undefined,
    onFocus: (e: TargetedEvent<HTMLInputElement>) => { focusedAt.current = e.currentTarget.value; },
    onInput: (e: TargetedInputEvent<HTMLInputElement>) => {
      editing.current = true;
      revision.current++;
      setDraft(e.currentTarget.value);
    },
    onBlur: (e: TargetedEvent<HTMLInputElement>) => {
      // The browser sends no change when the rider types and then returns to the value they started with.
      if (editing.current && e.currentTarget.value === focusedAt.current) {
        editing.current = false;
        setDraft(latest.current);
      }
    },
    onChange: async (e: TargetedEvent<HTMLInputElement>) => {
      const text = e.currentTarget.value.trim();
      const entered = germanDecimal ? (parseDecimal(text, true) ?? Number.NaN) : Number(text);
      const turn = revision.current;
      editing.current = false;
      const kept = await onCommit(text === '' ? null : entered);
      if (!kept && turn === revision.current) setDraft(latest.current);
    },
  };
  return (
    <div class="field">
      <label for={id}>{label}</label>
      {germanDecimal ? <input {...field} type="text" /> : <input {...field} type="number" step={step} min={min} max={max} />}
      {problem ? <p class="field-problem" id={`${id}-problem`} role="alert">{problem}</p> : null}
    </div>
  );
}

/** The choice shows at once; if the store refuses it, the last good one comes back. */
export function Choice({ name, legend, value, options, onPick }: { name: string; legend: string; value: string; options: [string, string][]; onPick: (v: string) => Promise<boolean> }) {
  const [shown, setShown] = useFollowing(value);
  return (
    <fieldset class="field choice">
      <legend>{legend}</legend>
      {options.map(([v, text]) => (
        <label key={v} class="choice-option">
          <input type="radio" name={name} value={v} checked={shown === v} onChange={async () => { setShown(v); if (!(await onPick(v))) setShown(value); }} />
          <span>{text}</span>
        </label>
      ))}
    </fieldset>
  );
}

type Props = {
  services: TripServices; snap: TripSnapshot; reload: () => Promise<void>; part: 'when' | 'details' | 'remove' | 'calendar';
  /** A request to focus this part's date or start time field. Each tap is answered once. */
  focusField?: number;
  settle?: Settle;
};

// The last focus request answered: a part that mounts again (a new route, Trip details opened by its own button, a
// trip added in another window) does not take the focus for a tap already answered (review of PR 177, m-3).
let answered = 0;

const Calendar = editor(() => import('./calendar.tsx').then(m => m.Calendar));
function CalendarFold({ snap, focusField, reload }: Props) {
  const german = useGermanTrip();
  const say = german?.tripText ?? fillText;
  const [open, show] = useState(false);
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (focusField && ref.current) {
      ref.current.open = true;
      ref.current.querySelector('summary')?.focus();
    }
  }, [focusField]);
  const trip = snap.trip!;
  if (!trip.route.stages.length) return null;
  return <details data-calendar ref={ref} onToggle={e => show(e.currentTarget.open)}>
    <summary class="btn linky">{open ? say('Plan travel days') : durationLine(trip, say)}</summary>
    {open && <Calendar trip={trip} nights={snap.settings.nights} reload={reload} say={say} de={!!german} />}
  </details>;
}

/**
 * The two parts of Trip details, folded under the Route step (guided Trip design §2.2; the owner's ruling A of 15 Nov 2026,
 * TRIP-DETAILS-ALL): `when`, the departure date and the nights, first and only with a trip; `details`, start time, pace, flat speed,
 * stay type, camp water and keep fresh. Each part says its own nights line (TRIP-STOPS-KEEP), as before. A new route (replaced here
 * or in another window) starts both afresh, as the Route step's fold did before: nothing said about the old route stays (review of
 * PR 177, I-1); the route's line is the key, as Prepare this route's, so the heights step's new id keeps what was said.
 */
export function TripSettings(props: Props) {
  const { snap, reload } = props;
  if (props.part === 'calendar') return <CalendarFold key={snap.trip?.route.id} {...props} />;
  return props.part === 'remove' ? <RemoveTrip snap={snap} reload={reload} /> : <Part key={snap.trip ? lineKey(snap.trip.route) : ''} {...props} />;
}

function Part({ services, snap, reload, part, focusField = 0, settle = settleNow }: Props) {
  const german = useGermanTrip();
  const say = german?.tripText ?? fillText;
  const lang = german ? 'de' : 'en';
  const { settings, trip } = snap;
  const [problems, setProblems] = useState<Partial<Record<string, string>>>({});
  const [startDraft, setStartDraft] = useFollowing(settings.startTime);
  const [dateDraft, setDateDraft] = useFollowing(trip?.departureDate ?? '');
  const dateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [fresh, setFresh] = useFollowing(settings.keepFresh);
  const focusInput = useRef<HTMLInputElement>(null);
  const [stopsSaid, setStopsSaid] = useState('');
  const [pending, setPending] = useState<{ trip: Trip; nights: number; days: string; field: keyof Settings; value: unknown }>();
  const days = JSON.stringify(trip?.route.stages);
  useEffect(() => {
    setProblems((current) => {
      const entries = Object.entries(current);
      const remaining = entries.filter(([, message]) => message !== appTripDaysLater);
      return remaining.length === entries.length ? current : Object.fromEntries(remaining);
    });
  }, [days]);
  // Use the stops saved before the change to name what went, and the recovered plan for its day lengths.
  useEffect(() => {
    if (!pending || !trip || days === pending.days || settings[pending.field] !== pending.value
      || trip.route.stages.length !== pending.nights + 1) return;
    setPending(undefined);
    void stopsLine(pending.trip, pending.nights, async () => trip.stops ?? null, german?.tripText).then(setStopsSaid);
  }, [days, pending, settings, trip, german]);
  useEffect(() => { if (focusField > answered) { answered = focusField; focusInput.current?.focus(); } }, [focusField]);
  // The stops' code a change of nights plans its days with comes as Trip details opens, so the taps after a change do not wait for it
  // on a slow link (review of PR 175, m-1).
  useEffect(() => { if (part === 'when') void stopsCode().catch(() => undefined); }, []);

  const save = async (field: keyof Settings, value: unknown, nights?: number | null): Promise<boolean> => {
    const result = await services.writeSettings({ [field]: value });
    // Days whose code could not load are said to update by themselves only where Your route plans them again: a prepared trip's on
    // each open and back online, and nights set apart from the days; elsewhere main's sentence asks for the change again (review of
    // PR 181, I-1).
    const note = result.note === W.appTripReplanFailed && trip && (snap.prepared || snap.places > 0
      || (field === 'nights' && value !== null && trip.route.stages.length !== (value as number) + 1)) ? appTripDaysLater : result.note;
    // A refusal stays beside its field only until the next change that is accepted.
    // An accepted change clears the old refusals, but a note about it (its days could not be updated) is always shown.
    setProblems((p) => (result.ok ? (note ? { [field]: note } : {}) : { ...p, [field]: result.reasons[field] ?? note ?? '' }));
    // The caller puts a refused value back at once, as the refusal shows: not only once the trip has been read again (on a busy
    // phone that took long enough for the refused value to linger beside its message).
    void reload();
    if (nights !== undefined) {
      const before = result.ok && trip && nights !== null ? trip : null;
      setPending(before && nights !== null && note === appTripDaysLater ? { trip: before, nights, days, field, value } : undefined);
      setStopsSaid(before && nights !== null && !note ? await stopsLine(before, nights, settle, german?.tripText) : '');
    }
    return result.ok;
  };
  const setDate = async (date: string | null): Promise<void> => {
    const reason = await services.setDeparture(date);
    setProblems((p) => ({ ...p, date: reason ?? '' }));
    await reload();
  };
  const problem = (field: string): string | null => {
    const message = problems[field];
    return message ? say(message) : null;
  };
  // Other nights are planned around the rider's own stops (TRIP-DAY-STOPS, TRIP-STOPS-KEEP): said once, here, when the trip had
  // stops (review of PR 101, M4).
  const savePlan = (field: 'nights' | 'pace' | 'flatKph', value: number | string | null): Promise<boolean> => {
    const was = trip ? settings.nights ?? suggestedNights(trip) : null;
    const next = trip ? field === 'nights' ? (value as number | null) ?? suggestedNights(trip)
      : settings.nights ?? suggestedNights({ ...trip, [field]: value }) : null;
    return save(field, value, next === was ? null : next);
  };
  const saveNights = (value: number | null) => savePlan('nights', value);

  if (part === 'when') {
    const suggested = trip ? suggestedNights(trip) : 0;
    const suggestion = german
      ? say('Suggested: %1 · %2', say(suggested === 0 ? '%1 day' : '%1 days', suggested + 1), say(suggested === 1 ? '%1 night' : '%1 nights', suggested))
      : TF.appTripNightsSuggested(suggested);
    return (
      <div data-settings="when" lang={lang}>
        {trip ? (
          <div class="field">
            <label for="trip-date">{say(TF.appTripDeparture)}</label>
            <input
              id="trip-date" type="date" value={dateDraft} ref={focusInput}
              onChange={(e) => {
                // A date typed digit by digit passes through other dates: it is saved once it has settled, or when the field is left.
                const v = e.currentTarget.value;
                setDateDraft(v);
                if (dateTimer.current) clearTimeout(dateTimer.current);
                dateTimer.current = setTimeout(() => { dateTimer.current = null; void setDate(v === '' ? null : v); }, 700);
              }}
              onBlur={(e) => {
                if (!dateTimer.current) return;
                clearTimeout(dateTimer.current);
                dateTimer.current = null;
                void setDate(e.currentTarget.value === '' ? null : e.currentTarget.value);
              }}
            />
            {trip.departureDate !== null ? (
              <p>
                <button
                  type="button" class="btn"
                  onClick={() => {
                    // A date still settling from the field goes too: the tap is the last word.
                    if (dateTimer.current) clearTimeout(dateTimer.current);
                    dateTimer.current = null;
                    setDateDraft('');
                    void setDate(null);
                  }}
                >{say(TF.appTripDateClear)}</button>
              </p>
            ) : <p class="muted">{say(TF.appTripDepartureNone)}</p>}
            {problem('date') ? <p class="field-problem" role="alert">{problem('date')}</p> : null}
          </div>
        ) : null}
        <NumberField
          id="trip-nights" label={say(TF.appTripNights)} value={settings.nights} step="1" min={0} max={30}
          placeholder={trip ? String(suggested) : undefined} onCommit={saveNights} problem={problem('nights')}
        />
        {trip ? (
          <div class="with-info">
            <p class="muted">{suggestion}</p>
            <InfoHelp title={say(TF.appTripNights)} closeLabel={say(W.appAheadClose)}><p>{say(TR.appTripSettingsStageNote)}</p></InfoHelp>
          </div>
        ) : null}
        <p class="muted" role="status" data-nights-stops>{stopsSaid}</p>
        {settings.nights !== null ? <button type="button" class="btn" onClick={() => void saveNights(null)}>{say(TF.appTripNightsUseSuggested)}</button> : null}
      </div>
    );
  }

  return (
    <div data-settings="details" lang={lang}>
      <div class="field">
        <label for="trip-start">{say(TF.appTripStartTime)}</label>
        <input
          id="trip-start" ref={focusInput} type="time" min="04:00" max="14:00" value={startDraft} onInput={(e) => setStartDraft(e.currentTarget.value)}
          onChange={async (e) => { if (!(await save('startTime', e.currentTarget.value))) setStartDraft(settings.startTime); }}
        />
        {problem('startTime') ? <p class="field-problem" role="alert">{problem('startTime')}</p> : null}
      </div>

      <Choice
        name="pace" legend={say(TF.appTripPace)} value={settings.pace} onPick={(v) => savePlan('pace', v)}
        options={[['steady', say(W.appTripPaceSteady)], ['sporting', say(W.appTripPaceSporting)], ['hard', say(W.appTripPaceHard)]]}
      />
      {problem('pace') ? <p class="field-problem" role="alert">{problem('pace')}</p> : null}

      <NumberField id="trip-kph" lang={lang} label={say(TF.appTripFlatKph)} value={settings.flatKph} step="0.5" min={15} max={40} onCommit={(v) => savePlan('flatKph', v ?? Number.NaN)} problem={problem('flatKph')} />
      <p class="muted" role="status" data-plan-stops>{stopsSaid}</p>

      <Choice
        name="stay" legend={say(TF.appTripStay)} value={settings.stay} onPick={(v) => save('stay', v)}
        options={[['camping', say(W.appTripStayCamping)], ['mixed', say(W.appTripStayMixed)], ['accommodation', say(W.appTripStayAccommodation)]]}
      />
      {problem('stay') ? <p class="field-problem" role="alert">{problem('stay')}</p> : null}

      <NumberField id="trip-camp" lang={lang} label={say(TF.appTripCampWater)} value={settings.campWaterL} step="0.1" min={0} max={5} onCommit={(v) => save('campWaterL', v ?? Number.NaN)} problem={problem('campWaterL')} />

      {keepFreshOffered(services.env.weatherMode) ? (
        <div class="field with-info">
          <label class="choice-option">
            <input type="checkbox" checked={fresh} onChange={async (e) => { const on = e.currentTarget.checked; setFresh(on); if (!(await save('keepFresh', on))) setFresh(settings.keepFresh); }} />
            <span>{say(keepFreshLabel)}</span>
          </label>
          <InfoHelp title={say(keepFreshLabel)} closeLabel={say(W.appAheadClose)}><p>{say(TR.appTripKeepFreshWhy)}</p></InfoHelp>
        </div>
      ) : null}
    </div>
  );
}
