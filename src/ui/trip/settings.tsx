// Trip settings (spec section 3.3). Every field saves when it is changed; a value outside its range is refused with the range
// named, and the field goes back to the last good value. Nothing here works out the days: the services re-plan them.
import { useEffect, useRef, useState } from 'preact/hooks';
import { endsOf, planAround, unevenDays } from '../../core/route/day-stops.ts';
import type { Trip, TripStops } from '../../core/types.ts';
import { showKm, W } from '../../core/wording/en.ts';
import { TR } from '../../core/wording/en-trip.ts';
import { TF } from '../../core/wording/en-trip-fields.ts';
import { keepFreshOffered } from '../../data/refresh.ts';
import type { Settings } from '../../store/rules.ts';
import { useFollowing } from '../follow.ts';
import { InfoHelp } from '../info-help.tsx';
import { RemoveTrip } from './remove.tsx';
import { lineKey, suggestedNights } from './model.ts';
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
export async function stopsLine(trip: Trip, n: number, settle: Settle = settleNow): Promise<string> {
  const held = trip.stops?.routeId === trip.route.id ? trip.stops : undefined;
  if (!held || !Array.isArray(held.days) || held.days.length === 0) return '';
  const a = planAround(held, trip.route, n, held.days.length === n);
  const dropped = a.dropped.map((d) => TF.appTripStopNight(d.stop.name, d.night, true)).join(', ');
  if (n < 1) return dropped ? TF.appTripStopsNewNights(0, '', dropped, '') : '';
  // only a place the rider picked can leave a day uneven: the days as they now end, with the other nights' places
  const settled = a.kept.some((k) => k.stop.placeId !== null) ? await settle().catch(() => null) : null;
  const uneven = settled ? unevenDays(trip.route, endsOf(settled, trip.route.lengthKm)).map((u) => TF.appTripDayUneven(u.day, showKm(u.km), u.long)).join('; ') : '';
  return TF.appTripStopsNewNights(n, a.kept.map((k) => TF.appTripStopNight(k.stop.name, k.night)).join(', '), dropped, uneven);
}

// Remove this trip stands next to Change in the Route step's done row (owner, 9 Nov 2026): `part="remove"` of this chunk, with its
// confirm step and its words, so the first screen carries no import of its own for it.

export function NumberField({ id, label, value, step, min, max, placeholder, onCommit, problem }: {
  id: string; label: string; value: number | null; step: string; min: number; max: number; placeholder?: string;
  onCommit: (value: number | null) => Promise<boolean>; problem: string | null;
}) {
  const shown = value === null ? '' : String(value);
  const [draft, setDraft] = useFollowing(shown);
  return (
    <div class="field">
      <label for={id}>{label}</label>
      <input
        id={id} type="number" inputMode="decimal" step={step} min={min} max={max} value={draft} placeholder={placeholder} aria-describedby={problem ? `${id}-problem` : undefined} aria-invalid={problem ? 'true' : undefined}
        onInput={(e) => setDraft(e.currentTarget.value)}
        onChange={async (e) => {
          const text = e.currentTarget.value.trim();
          const ok = await onCommit(text === '' ? null : Number(text));
          if (!ok) setDraft(shown);
        }}
      />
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
  services: TripServices; snap: TripSnapshot; reload: () => Promise<void>; part: 'when' | 'details' | 'remove';
  /** The trip line's last Change date tap, numbered: each new one puts the focus on the date (sweep of 14 Nov 2026, #3). */
  focusDate?: number;
  settle?: Settle;
};

// The last Change date tap the date field answered: a part that mounts again (a new route, Trip details opened by its own button, a
// trip added in another window) does not take the focus for a tap already answered (review of PR 177, m-3).
let answered = 0;

/**
 * The two parts of Trip details, folded under the Route step (guided Trip design §2.2; the owner's ruling A of 15 Nov 2026,
 * TRIP-DETAILS-ALL): `when`, the departure date and the nights, first and only with a trip; `details`, start time, pace, flat speed,
 * stay type, camp water and keep fresh. Each part says its own nights line (TRIP-STOPS-KEEP), as before. A new route (replaced here
 * or in another window) starts both afresh, as the Route step's fold did before: nothing said about the old route stays (review of
 * PR 177, I-1); the route's line is the key, as Prepare this route's, so the heights step's new id keeps what was said.
 */
export function TripSettings(props: Props) {
  const { snap, reload } = props;
  return props.part === 'remove' ? <RemoveTrip snap={snap} reload={reload} /> : <Part key={snap.trip ? lineKey(snap.trip.route) : ''} {...props} />;
}

function Part({ services, snap, reload, part, focusDate = 0, settle = settleNow }: Props) {
  const { settings, trip } = snap;
  const [problems, setProblems] = useState<Partial<Record<string, string>>>({});
  const [startDraft, setStartDraft] = useFollowing(settings.startTime);
  const [dateDraft, setDateDraft] = useFollowing(trip?.departureDate ?? '');
  const dateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [fresh, setFresh] = useFollowing(settings.keepFresh);
  const dateField = useRef<HTMLInputElement>(null);
  const [stopsSaid, setStopsSaid] = useState('');
  const [pending, setPending] = useState<{ trip: Trip; nights: number; days: string; field: keyof Settings; value: unknown }>();
  const days = JSON.stringify(trip?.route.stages);
  useEffect(() => {
    setProblems((current) => {
      const entries = Object.entries(current);
      const remaining = entries.filter(([, message]) => message !== W.appTripDaysLater);
      return remaining.length === entries.length ? current : Object.fromEntries(remaining);
    });
  }, [days]);
  // Use the stops saved before the change to name what went, and the recovered plan for its day lengths.
  useEffect(() => {
    if (!pending || !trip || days === pending.days || settings[pending.field] !== pending.value
      || trip.route.stages.length !== pending.nights + 1) return;
    setPending(undefined);
    void stopsLine(pending.trip, pending.nights, async () => trip.stops ?? null).then(setStopsSaid);
  }, [days, pending, settings, trip]);
  useEffect(() => { if (focusDate > answered) { answered = focusDate; dateField.current?.focus(); } }, [focusDate]);
  // The stops' code a change of nights plans its days with comes as Trip details opens, so the taps after a change do not wait for it
  // on a slow link (review of PR 175, m-1).
  useEffect(() => { if (part === 'when') void stopsCode().catch(() => undefined); }, []);

  const save = async (field: keyof Settings, value: unknown, nights?: number | null): Promise<boolean> => {
    const result = await services.writeSettings({ [field]: value });
    // Days whose code could not load are said to update by themselves only where Your route plans them again: a prepared trip's on
    // each open and back online, and nights set apart from the days; elsewhere main's sentence asks for the change again (review of
    // PR 181, I-1).
    const note = result.note === W.appTripReplanFailed && trip && (snap.prepared || snap.places > 0
      || (field === 'nights' && value !== null && trip.route.stages.length !== (value as number) + 1)) ? W.appTripDaysLater : result.note;
    // A refusal stays beside its field only until the next change that is accepted.
    // An accepted change clears the old refusals, but a note about it (its days could not be updated) is always shown.
    setProblems((p) => (result.ok ? (note ? { [field]: note } : {}) : { ...p, [field]: result.reasons[field] ?? note ?? '' }));
    // The caller puts a refused value back at once, as the refusal shows: not only once the trip has been read again (on a busy
    // phone that took long enough for the refused value to linger beside its message).
    void reload();
    if (nights !== undefined) {
      const before = result.ok && trip && nights !== null ? trip : null;
      setPending(before && nights !== null && note === W.appTripDaysLater ? { trip: before, nights, days, field, value } : undefined);
      setStopsSaid(before && nights !== null && !note ? await stopsLine(before, nights, settle) : '');
    }
    return result.ok;
  };
  const setDate = async (date: string | null): Promise<void> => {
    const reason = await services.setDeparture(date);
    setProblems((p) => ({ ...p, date: reason ?? '' }));
    await reload();
  };
  const problem = (f: string): string | null => problems[f] || null;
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
    return (
      <div data-settings="when">
        {trip ? (
          <div class="field">
            <label for="trip-date">{TF.appTripDeparture}</label>
            <input
              id="trip-date" type="date" value={dateDraft} ref={dateField}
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
                >{TF.appTripDateClear}</button>
              </p>
            ) : <p class="muted">{TF.appTripDepartureNone}</p>}
            {problem('date') ? <p class="field-problem" role="alert">{problem('date')}</p> : null}
          </div>
        ) : null}
        <NumberField
          id="trip-nights" label={TF.appTripNights} value={settings.nights} step="1" min={0} max={30}
          placeholder={trip ? String(suggestedNights(trip)) : undefined} onCommit={saveNights} problem={problem('nights')}
        />
        {trip ? (
          <div class="with-info">
            <p class="muted">{TF.appTripNightsSuggested(suggestedNights(trip))}</p>
            <InfoHelp title={TF.appTripNights}><p>{TR.appTripSettingsStageNote}</p></InfoHelp>
          </div>
        ) : null}
        <p class="muted" role="status" data-nights-stops>{stopsSaid}</p>
        {settings.nights !== null ? <button type="button" class="btn" onClick={() => void saveNights(null)}>{TF.appTripNightsUseSuggested}</button> : null}
      </div>
    );
  }

  return (
    <div data-settings="details">
      <div class="field">
        <label for="trip-start">{TF.appTripStartTime}</label>
        <input
          id="trip-start" type="time" min="04:00" max="14:00" value={startDraft} onInput={(e) => setStartDraft(e.currentTarget.value)}
          onChange={async (e) => { if (!(await save('startTime', e.currentTarget.value))) setStartDraft(settings.startTime); }}
        />
        {problem('startTime') ? <p class="field-problem" role="alert">{problem('startTime')}</p> : null}
      </div>

      <Choice
        name="pace" legend={TF.appTripPace} value={settings.pace} onPick={(v) => savePlan('pace', v)}
        options={[['steady', W.appTripPaceSteady], ['sporting', W.appTripPaceSporting], ['hard', W.appTripPaceHard]]}
      />
      {problem('pace') ? <p class="field-problem" role="alert">{problem('pace')}</p> : null}

      <NumberField id="trip-kph" label={TF.appTripFlatKph} value={settings.flatKph} step="0.5" min={15} max={40} onCommit={(v) => savePlan('flatKph', v ?? Number.NaN)} problem={problem('flatKph')} />
      <p class="muted" role="status" data-plan-stops>{stopsSaid}</p>

      <Choice
        name="stay" legend={TF.appTripStay} value={settings.stay} onPick={(v) => save('stay', v)}
        options={[['camping', W.appTripStayCamping], ['mixed', W.appTripStayMixed], ['accommodation', W.appTripStayAccommodation]]}
      />
      {problem('stay') ? <p class="field-problem" role="alert">{problem('stay')}</p> : null}

      <NumberField id="trip-camp" label={TF.appTripCampWater} value={settings.campWaterL} step="0.1" min={0} max={5} onCommit={(v) => save('campWaterL', v ?? Number.NaN)} problem={problem('campWaterL')} />

      {keepFreshOffered(services.env.weatherMode) ? (
        <div class="field with-info">
          <label class="choice-option">
            <input type="checkbox" checked={fresh} onChange={async (e) => { const on = e.currentTarget.checked; setFresh(on); if (!(await save('keepFresh', on))) setFresh(settings.keepFresh); }} />
            <span>{W.weatherKeepFresh}</span>
          </label>
          <InfoHelp title={W.weatherKeepFresh}><p>{TR.appTripKeepFreshWhy}</p></InfoHelp>
        </div>
      ) : null}
    </div>
  );
}
