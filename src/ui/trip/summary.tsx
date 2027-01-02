// The route summary (spec section 3.3): distance, climbing, the elevation profile and the stage model's days. What it says about
// heights and places is only what was done: looked-up heights are credited, a route without them says so.
import { useEffect, useRef, useState } from 'preact/hooks';
import { localIsoDate } from '../../core/answers/time.ts';
import type { RouteStop } from '../../core/screen/route-stops.ts';
import type { MapStop } from '../../core/route/trip-map.ts';
import type { TourCheck } from '../../core/screen/tour-check.ts';
import type { Review } from '../../core/screen/plan-changes.ts';
import { PlanChanges, TripHint } from './plan-changes.tsx';
import { RecapPanel } from './recap-panel.tsx';
import { ReviewButton } from './review.tsx';
import { TripCheck, type EditPlan } from './tour-check.tsx';
import { CarryCheck } from '../carry-check.tsx';
import { windowKm } from '../../core/engines/day-beds.ts';
import type { BedChoice, DayBed } from '../../core/engines/day-beds.ts';
import { retired } from '../../core/places/retired.ts';
import { PlaceWebsite, reportPlace } from '../place-website.tsx';
import type { TripBeds } from './stops.ts';
import { travel } from '../../core/route/travel.ts';
import { dayStopOf } from '../../core/route/day-stops.ts';
import type { Route, Trip, TripStops } from '../../core/types.ts';
import type { StopChange } from '../../data/day-stops.ts';
import { zonesOfRoute } from '../../data/prepare.ts';
import { stopsCode } from '../../data/trip-stops-code.ts';
import { announceHere } from '../../store/changed.ts';
import { preparedStore } from '../../store/prepared.ts';
import { readWeatherState } from '../../store/weather.ts';
import { showKm, W } from '../../core/wording/en.ts';

import { TR } from '../../core/wording/en-trip.ts';
import { BD } from '../../core/wording/en-beds.ts';
import { TF } from '../../core/wording/en-trip-fields.ts';
import { CC } from '../../core/wording/en-climb.ts';
import { Glyph, ICON_WORD, slotsOf, useStripWidth } from '../ahead/strip.tsx';
import { bikeSource } from '../bike/live.ts';
import { Card } from '../card.tsx';
import { InfoHelp } from '../info-help.tsx';
import { fillText, useGermanTripText } from '../language.ts';
import type { Translate } from '../language.ts';
import { lazy } from '../lazy.tsx';
import { editor } from './editor.ts';
import { show } from './now.tsx';
import { editNight, inspect, jump } from './inspect.ts';
import { sameTripPlan } from '../../data/replan.ts';
export { Now } from './now.tsx';
import { OsmCredit } from './credit.tsx';
import { useGermanTrip } from './gpx-words.ts';
import { packDate } from './model.ts';
import { PROFILE_BOX, profileY, summaryOf } from './route-summary.ts';
import { TRIP_SUMMARY_WORDS } from '../../core/wording/en-trip-summary.ts';
import { runningSignal } from './run-state.ts';
import { PersonalStops } from './personal-stops.tsx';
import type { TripServices, TripSnapshot } from './services.ts';

// Climb check's list is a chunk of its own, loaded when the rider opens it (CC-TRIP).
const ClimbList = lazy(() => import('./climb-check.tsx').then((m) => m.ClimbList));
const StagePackingPlan = lazy(() => import('./stage-packing.tsx').then((m) => m.StagePackingPlan));
const plans = () => import('./plans.ts');
const Navigation = editor(() => plans().then((m) => m.Navigation));
const Meals = editor(() => import('./meals.tsx').then(m => m.Meals));
const Battery = editor(() => import('./battery.tsx').then(m => m.Battery));
const PersonalPace = editor(() => import('./personal-pace.tsx').then(m => m.PersonalPace));
const ReplanDays = editor(() => import('./replan.tsx').then(m => m.ReplanDays));
const Variants = editor(() => plans().then((m) => m.Variants));
const DayPlan = editor(() => plans().then((m) => m.DayPlan));
const Transfer = editor(() => import('./transfer.tsx').then(m => m.Transfer));
const Library = editor(() => import('./library.tsx').then((m) => m.Library));
const RouteMap = lazy(() => import('./route-map.tsx').then((m) => m.RouteMap));
const Alternatives = editor(() => import('./alternatives.tsx').then((m) => m.Alternatives));
const TripBudget = editor(() => import('./trip-budget.tsx').then((m) => m.TripBudget));
const Journal = editor(() => import('./journal.tsx').then((m) => m.Journal));

export function MyTrips({ snap, opened, review, pack, visit, clock }: {
  snap: TripSnapshot; opened: (finished?: boolean) => void; review?: Review; pack?: () => void;
  visit?: (target: 'bags' | 'getready') => void; clock?: Date;
}) {
  const german = useGermanTrip();
  const say = german?.tripText ?? fillText;
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [transfer, select] = useState<boolean | 'receive'>(false);
  const receiving = transfer === 'receive';
  const [together, ask] = useState(0);
  function planTogether() {
    setOpen(true); setNote(''); ask(n => n + 1);
  }
  useEffect(() => {
    function receive() {
      if (location.hash === '#/trip?plan') {
        history.replaceState(history.state, '', '#/trip');
        button.current?.closest('li')?.querySelector<HTMLButtonElement>('.trip-fold[aria-expanded=false]')?.click();
        planTogether();
        return;
      }
      if (location.hash !== '#/trip?receive') return;
      history.replaceState(history.state, '', '#/trip');
      select('receive');
      show(document.querySelector<HTMLDetailsElement>('[data-private-trip]'));
    }
    receive();
    addEventListener('hashchange', receive);
    return () => removeEventListener('hashchange', receive);
  }, []);
  const diary = jump.value?.section === 'diary';
  useEffect(() => { if (diary) setOpen(true); }, [diary]);
  const button = useRef<HTMLButtonElement>(null);
  const invite = <button class="btn" type="button" data-together onClick={planTogether}>{say('Plan together')}</button>;
  const library = <section class="trip-library" data-library>
    <button ref={button} class="btn trip-ab-toggle" type="button" aria-expanded={open}
      onClick={() => { setOpen(!open); setNote(''); ask(0); }}>{say('Saved trips')}</button>
    {snap.trip && invite}
    {snap.trip && <RecapPanel source={snap.trip} say={say} de={!!german} nights={snap.settings.nights}
      finish={() => { opened(true); announceHere('all'); }} />}
    <details data-private-trip class={!snap.trip && !open && !transfer ? 'receive-trip' : ''} onToggle={e => e.currentTarget.open ? select(v => v || true) : select(false)}>
      <summary class="btn linky">{say(snap.trip && !receiving ? 'Copy a trip to your phone' : 'Receive trip')}</summary>
      {transfer && <Transfer key={String(receiving) + (snap.trip?.journey?.id ?? snap.trip?.route.id)} receiving={receiving} snap={snap} de={!!german} added={() => setOpen(false)} />}
    </details>
    {!snap.trip && invite}
    {note && <p role="status">{note}</p>}
    {open && typeof location !== 'undefined' && location.hostname === 'app.wayfinch.app' &&
      <a class="btn" href="#/you?transfer">{say('Get trips from the old address')}</a>}
    {open && <Library snap={snap} together={together} say={say} german={!!german} km={german ? localizedKm : showKm} opened={() => {
      setOpen(false);
      setNote(say('Trip opened. Prepare it for offline use.'));
      opened();
      announceHere('all');
      button.current?.focus();
    }} />}
  </section>;
  const hints = { snap, pack, visit, clock, say, km: german ? localizedKm : showKm };
  return <>
    {snap.trip && (review ? <PlanChanges {...hints} review={review} /> : <TripHint {...hints} />)}
    {library}
  </>;
}

/**
 * Climb check (CC-TRIP): one button under the days, folded until the rider opens it. An e-bike gets no walk judgement (CC-EBIKE).
 * `pending`: the route has no heights; the summary's line saying so follows, except while Climb check is open and says it (sweep 2 of
 * 15 Nov 2026, #3: once, not twice).
 */
function ClimbCheck({ trip, pending, say, german }: { trip: Trip; pending: boolean; say: Translate; german: boolean }) {
  const [open, setOpen] = useState(false);
  const ebike = bikeSource.value.bike?.look?.ebike === true;
  return (
    <>
      <div data-climb-check>
        <div class="with-info">
          <button type="button" class="btn" aria-expanded={open ? 'true' : 'false'} aria-controls={open ? 'trip-climb-check' : undefined} onClick={() => setOpen(!open)}>{say(CC.appClimbButton)}</button>
          {open ? null : <InfoHelp title={say(CC.appClimbHelp)} closeLabel={say(W.appAheadClose)}>{say(CC.appClimbAbout)}</InfoHelp>}
        </div>
        {open ? <div id="trip-climb-check" lang={german ? 'de' : 'en'}><ClimbList route={trip.route} flatKph={trip.flatKph} ebike={ebike} say={say} german={german} /></div> : null}
      </div>
      {pending && !open ? <p class="muted">{say(TR.appTripHeightsPending)}</p> : null}
    </>
  );
}

/**
 * Room above the line for the icons: the profile grows from 72 to 118 px (design §6). Each icon stands on the line, its bottom at
 * the line's point. The "+N" badge stays within the icon button, so nothing hangs over the text
 * below (owner's finding L, 8 Nov 2026). 44 px of icon above the highest point (2 px from the top of the line's 72) fits in 46.
 */
const ROOM_PX = 46;
const ICON_PX = 44;
const localizedKm = (km: number): string => showKm(km).replace('.', ',');
const stopWords = (stop: RouteStop, km: typeof showKm, say: Translate): string => {
  const label = say(ICON_WORD[stop.kind]('%1'), km(stop.km));
  return stop.label ? `${label} · ${stop.label}` : label;
};

function PackingNotes({ route, number, km, say, german }: { route: Route; number: (stage: number) => number; km: typeof showKm; say: Translate; german: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <details data-stage-packing onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary class="btn linky">{say('Packing notes by stage')}</summary>
      {open ? <StagePackingPlan number={number} route={route} km={km} say={say} lang={german ? 'de' : 'en'} /> : null}
    </details>
  );
}

function ResupplyStops({ route, number, stops, km, say }: { route: Route; number: (stage: number) => number; stops: RouteStop[]; km: typeof showKm; say: Translate }) {
  const supply = stops.filter((stop) => stop.kind === 'water' || stop.kind === 'food');
  return (
    <details class="trip-resupply" data-resupply>
      <summary class="btn linky">{say('Food and water stops')}</summary>
      <p class="muted">{say('Suggestions from saved map data.')}</p>
      {route.stages.map((stage, i) => {
        const places = supply.filter((stop) => stop.km >= stage.startKm
          && (stop.km < stage.endKm || (i === route.stages.length - 1 && stop.km === stage.endKm)));
        return (
          <section key={stage.day} data-resupply-day={stage.day}>
            <h3>{say('Day %1', number(stage.day))}</h3>
            {places.length > 0
              ? <ul>{places.map((stop) => <li key={`${stop.kind}:${stop.km}`}>{stopWords(stop, km, say)}</li>)}</ul>
              : <p>{say('No suggestions for this stage.')}</p>}
          </section>
        );
      })}
    </details>
  );
}

/**
 * The stops on the profile (TRIP-STOPS): Ahead's strip icons for each day, on the line at their km and the height there, grouped as
 * the strip groups them. A tap lists a group's stops under the profile; it opens no Ahead card.
 */
function ProfileStops({ route, stops, km, say }: { route: Route; stops: RouteStop[]; km: typeof showKm; say: Translate }) {
  const { ref, width } = useStripWidth();
  const [picked, setPicked] = useState<number | null>(null);
  const slots = slotsOf(stops, { startKm: 0, endKm: route.lengthKm }, width);
  const shown = picked === null ? null : slots[picked];
  const label = (stop: RouteStop): string => stopWords(stop, km, say);
  return (
    <>
      <div class="trip-profile-stops" ref={ref} data-profile-stops>
        {slots.map(({ x, icons: [one, ...rest] }, n) => {
          const y = profileY(route, x * route.lengthKm) ?? PROFILE_BOX.h / 2;
          const more = rest.length ? W.appAheadIconMore(rest.length) : '';
          return (
            <button
              key={n} type="button" class={`ah-icon ah-icon-${one!.kind}${more && ' ah-icon-more'}`} style={{ left: `${(x * 100).toFixed(2)}%`, top: `${(ROOM_PX + y - ICON_PX).toFixed(1)}px` }}
              aria-label={more ? `${label(one!)}, ${more}: ${rest.map(label).join(', ')}` : label(one!)} aria-expanded={picked === n} aria-controls={picked === n ? 'trip-stop-list' : undefined}
              onClick={() => setPicked(picked === n ? null : n)}
            >
              <Glyph kind={one!.kind} />
              {more ? <span class="ah-icon-n">{more}</span> : null}
            </button>
          );
        })}
      </div>
      {shown ? <ul class="trip-stop-list" id="trip-stop-list" data-stop-list>{shown.icons.map((s, i) => <li key={i}>{label(s)}</li>)}</ul> : null}
      <ul class="visually-hidden" aria-label={say(TF.appTripStopsLabel)} data-stops-all>{stops.map((s, i) => <li key={i}>{label(s)}</li>)}</ul>
    </>
  );
}

/** The line under a day: where to sleep near its end, or that none is mapped there (TRIP-DAY-BEDS). */
function bedLine(b: DayBed | undefined, dayKm: number, say: Translate, km: typeof showKm): string | null {
  if (!b || b.last) return null;
  const w = km(windowKm(dayKm));
  if (b.bed) return say(BD.appTripBedNear('%1', '%2', b.bed.town ? '%3' : null), b.bed.name, km(b.bed.km), b.bed.town ?? '');
  return b.town ? say(BD.appTripBedTown('%1', '%2', '%3'), b.town.name, km(b.town.km), w) : say(BD.appTripBedNone('%1'), w);
}

/**
 * The words of a day that ends at a stop (TRIP-DAY-STOPS): its first line, and the line under it. Null: no stop holds for it.
 * `town`: the nearest town near a planned end with no place to sleep (review of PR 101, M1).
 */
export function dayEndWords(
  trip: Trip, i: number, text: string, town: { name: string; km: number } | null = null, say: Translate = fillText, kmOf: typeof showKm = showKm,
): { text: string; below: string | null } | null {
  const stop = dayStopOf(trip, i);
  const s = trip.route.stages[i];
  if (!stop || !s || !trip.stops) return null;
  const km = kmOf(s.endKm - s.startKm);
  if (stop.placeId !== null && stop.name) {
    // Day 1's leave-by time, when there is one, stays after the stop's name.
    const number = travel(trip).index(s.day) + 1;
    const rest = text.slice(say(TRIP_SUMMARY_WORDS.appTripDayRow, number, km).length);
    const below = stop.closed ? say(BD.appTripStopClosed) : stop.was ? say(BD.appTripStopGone('%1'), stop.was)
      : stop.town ? say(BD.appTripStopBy('%1'), stop.town) : null;
    return { text: `${say(BD.appTripDayTo('%1', '%2', '%3'), number, km, stop.name)}${rest}`, below };
  }
  if (stop.by === 'rider') return { text, below: say(BD.appTripStopSplit) };
  // The window the places were searched in: the planned day's (M2).
  const basis = trip.stops.basis;
  const w = kmOf(windowKm(basis[i]! - (basis[i - 1] ?? 0)));
  return { text, below: town ? say(BD.appTripBedTown('%1', '%2', '%3'), town.name, kmOf(town.km), w) : say(BD.appTripStopNone('%1'), w) };
}

/** Change a day's stop: the places near its planned end and "No stop", each a button (TRIP-DAY-STOPS). */
function StopChoices({ day, choices, current, pick, km, say }: { day: number; choices: BedChoice[] | null; current: string | null; pick: (to: BedChoice | null) => void; km: typeof showKm; say: Translate }) {
  return (
    <div data-stop-choices={day} id={`trip-stop-choices-${day}`}>
      {choices === null ? <p class="muted">{say(TR.appAbSearching)}</p> : (
        <>
          {choices.length === 0 ? <p class="muted">{say(BD.appTripStopNoChoice)}</p> : null}
          <ul class="trip-stop-choices">
            {choices.map((c) => (
              <li key={c.placeId}>
                <button type="button" class="btn hit" aria-current={c.placeId === current ? 'true' : undefined} onClick={() => pick(c)}>
                  {say(BD.appTripStopPick('%1', '%2'), c.name, km(c.km))}{c.placeId === current ? ` (${say(BD.appTripStopCurrent)})` : ''}
                </button>
              </li>
            ))}
            <li><button type="button" class="btn hit" aria-current={current === null ? 'true' : undefined} onClick={() => pick(null)}>{say(BD.appTripStopNo)}</button></li>
          </ul>
        </>
      )}
    </div>
  );
}

/** After a change, the focus goes back to that day's Change stop button: the one it came from (review of PR 101, M7). */
const focusChange = (day: number): void => {
  setTimeout(() => (document.querySelector(`[data-stop-change="${day}"]`) as HTMLButtonElement | null)?.focus(), 0);
};

const settleStops = (change?: StopChange): Promise<TripStops | null> => stopsCode().then((m) => m.settleStops(new Date(), change));
const stopChoices = (day: number): Promise<BedChoice[]> => stopsCode().then((m) => m.stopChoices(new Date(), day));

/**
 * The route's own zones as soon as it is there (the owner's ruling of 15 Nov 2026, TRIP-LOCAL-ZONE): with none stored (the phone's
 * zone stands in, country ''), Prepare this route's own lookup over the precached boundary file, stored as Prepare stores them, for
 * the stored route only (saveZones' own route check), never the trip itself. A file that can't be read leaves the phone's zone, unsaid.
 * While Prepare runs, its end reads all, so nothing is announced mid-run.
 */
async function findZones(): Promise<void> {
  const stored = await readWeatherState();
  if (!stored || stored.routeZones[0]!.country) return;
  const zones = await zonesOfRoute({ fetch }, stored.route);
  if (zones) {
    await preparedStore.saveZones(stored.route.id, zones);
    if (!runningSignal.peek()) announceHere('trip');
  }
}

export function RouteSummary({ snap, stops, beds, onEdit, publish, settle = settleStops, choices = stopChoices }: {
  publish?: (review?: Review) => void;
  onEdit?: EditPlan;
  snap: TripSnapshot; stops: TripServices['stops']; beds?: TripServices['dayBeds'];
  settle?: (change?: StopChange) => Promise<TripStops | null>; choices?: (day: number) => Promise<BedChoice[]>;
}) {
  const german = useGermanTripText();
  const say = german?.say ?? fillText;
  const km = german ? localizedKm : showKm;
  const { trip } = snap;
  const nav = useRef<HTMLDetailsElement>(null);
  const dayPlan = useRef<HTMLDetailsElement>(null);
  const [navOpen, setNavOpen] = useState(0);
  const [navDay, selectDay] = useState(0);
  const [eating, setEating] = useState(false);
  const [electric, setElectric] = useState(false);
  const [estimating, setEstimating] = useState(false);
  const [replanning, setReplanning] = useState(false);
  const pending = inspect.value;
  const planner = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (pending && trip) show(planner.current);
  }, [pending, trip?.route.id]);
  const [comparing, setComparing] = useState(false);
  const [budgeting, setBudgeting] = useState(false);
  const [journaling, setJournaling] = useState(false);
  const [mapping, setMapping] = useState(false);
  const [alternatives, explore] = useState(false);
  const [preferred, prefer] = useState<{ day: number; group: 'train' | 'bed' | 'shelter' }>();
  const map = useRef<HTMLDetailsElement>(null);
  const [pin, mark] = useState<{ day: number; stop?: MapStop; tick: string; id: number }>();
  const [sharing, setSharing] = useState(false);
  const showStop = () => {
    selectDay(0);
    setNavOpen((n) => n + 1);
    show(nav.current);
  };
  // A route added, or one Trip opens with: its zones, if none are stored yet.
  useEffect(() => { if (trip) findZones().catch(() => undefined); }, [trip?.route.id]);
  // The stops come once Get ready offline has saved places: read again when the route, its days, its date, what was saved or the
  // forecast (Update weather moves the cover icons: review of PR 73, M2) change.
  const ready = trip !== null && (snap.prepared !== null || snap.places > 0);
  const calendarKey = JSON.stringify(trip?.journey);
  const key = ready ? [trip.route.id, calendarKey, trip.route.stages.map((s) => s.endKm).join(','), trip.departureDate, trip.startTime,
    trip.stay, trip.flatKph, trip.pace, trip.campWaterL, trip.route.hash, JSON.stringify(trip.stops),
    snap.zone, snap.places, snap.prepared?.at?.getTime?.(), snap.forecastFetchedAt?.getTime(),
    Math.floor(snap.now.getTime() / 60_000)].join('|') : '';
  // The days end where you can sleep once places are saved: settled again whenever the route, its plan or what was saved change. Nights
  // set apart from the days (a change whose code could not load: review of PR 175, m-2) are planned the same way, now and when the
  // phone is back online.
  const behind = trip !== null && snap.settings.nights !== null && trip.route.stages.length !== snap.settings.nights + 1;
  const target = jump.value;
  useEffect(() => {
    if (!target || !trip || target.section === 'diary') return;
    jump.value = undefined;
    if (!target.valid(trip)) return;
    const { day, section } = target;
    if (section === 'train' || section === 'bed' || section === 'shelter') {
      prefer({ day, group: section });
      show(document.querySelector<HTMLDetailsElement>('.trip details[data-alternatives]'));
      return;
    }
    if (section === 'nav-export') {
      selectDay(day);
      setNavOpen(n => n + 1);
    } else if (section === 'route-map') mark(old => ({ day, tick: key, id: (old?.id ?? 0) + 1 }));
    show(document.querySelector<HTMLDetailsElement>('.trip details[data-' + section + ']'));
  }, [target, trip?.route.id]);
  useEffect(() => {
    if (!(key && !snap.onlyPlaces || behind)) return undefined;
    const again = (): void => { settle().catch(() => undefined); };
    again();
    addEventListener('online', again);
    return () => removeEventListener('online', again);
  }, [key, behind, settle, snap.onlyPlaces]);
  const [open, setOpen] = useState<{ day: number; list: BedChoice[] | null } | null>(null);
  const [undo, setUndo] = useState<{ day: number; before: TripStops | null; after: TripStops | null } | null>(null);
  const [said, setSaid] = useState('');
  // Undo is only for the change this window just made: a trip removed, another route, or a change from elsewhere ends it, and the
  // open list with it (review of PR 101, M3).
  const nowStops = JSON.stringify(trip?.stops ?? null);
  useEffect(() => {
    if (undo && (!key || JSON.stringify(undo.after) !== nowStops)) { setUndo(null); setOpen(null); setSaid(''); }
  }, [key, nowStops]);
  const openChoices = (day: number): void => {
    if (open?.day === day) { setOpen(null); return; }
    setOpen({ day, list: null });
    (choices ? choices(day) : Promise.resolve([])).then((list) => setOpen((o) => (o?.day === day ? { day, list } : o)), () => setOpen((o) => (o?.day === day ? { day, list: [] } : o)));
  };
  const pick = (day: number, to: BedChoice | null): void => {
    if (!settle || !trip) return;
    const before = trip.stops ?? null;
    setOpen(null);
    settle({ day, to }).then((after) => { setUndo({ day, before, after }); setSaid(say(BD.appTripStopChanged('%1'), number(day))); focusChange(day); }, () => undefined);
  };
  const undoPick = (): void => {
    if (!settle || !undo) return;
    const { before, day } = undo;
    setUndo(null);
    setSaid('');
    settle({ restore: before }).then(() => focusChange(day), () => undefined);
  };
  const [plan, setPlan] = useState<{ key: string; stops: RouteStop[]; check: TourCheck | null } | null>(null);
  const current = plan?.key === key ? plan : null;
  const found = current?.stops;
  useEffect(() => {
    setPlan(null);
    if (!key) return undefined;
    let alive = true;
    let check: TourCheck | null = null;
    let review: Review | undefined;
    stops((c, r) => { check = c; review = r; }).then(
      (s) => { if (alive) { setPlan({ key, stops: s, check }); publish?.(review); } },
      () => { if (alive) setPlan({ key, stops: [], check: null }); },
    );
    return () => { alive = false; publish?.(); };
  }, [key, stops, publish]);
  const [bedsFound, setBeds] = useState<TripBeds | null>(null);
  useEffect(() => {
    setBeds(null);
    if (!key || !beds) return undefined;
    let alive = true;
    beds().then((b) => { if (alive) setBeds(b); }, () => { if (alive) setBeds(null); });
    return () => { alive = false; };
  }, [key, beds]);
  if (!trip) return null;
  const { number } = travel(trip);
  const s = summaryOf(trip, { day1LeaveBy: snap.day1LeaveBy, km, say, lang: german ? 'de' : 'en', words: TRIP_SUMMARY_WORDS });
  const missingHeights = trip.route.ascentM === null;
  return (
    <Card title={say(TF.appTripSummaryTitle)} lang={german ? 'de' : undefined}>
      <div data-summary>
        <p class="tool-line"><strong>{s.name}</strong></p>
        <p class="tool-line">{s.distance} · {s.climbing}</p>
        <TripCheck snap={snap} ready={ready} check={current?.check} dayName={german?.calendar.day} onEdit={onEdit} onDetour={showStop} say={say} km={km} />
        <details data-alternatives onToggle={(e) => {
          explore(e.currentTarget.open);
          if (!e.currentTarget.open) prefer(undefined);
        }}>
          <summary class="btn linky">{say('Plan B · Weather and help')}</summary>
          {alternatives && <Alternatives key={trip.route.id + calendarKey} preferred={preferred} trip={trip} now={snap.now} tick={key} say={say} km={km}
            today={localIsoDate(snap.now, snap.zone)} onEdit={onEdit} onMap={(day, stop) => {
              mark((old) => ({ day, stop, tick: key, id: (old?.id ?? 0) + 1 }));
              show(map.current);
            }} />}
        </details>
        <details ref={map} data-route-map onToggle={(e) => {
          setMapping(e.currentTarget.open);
          if (!e.currentTarget.open) mark(undefined);
        }}>
          <summary class="btn linky">{say('Route map')}</summary>
          {mapping && <RouteMap key={trip.route.id + '/' + (pin?.tick === key ? pin.id : 0)} pin={pin?.tick === key ? pin : undefined}
            trip={trip} tick={key || [trip.route.id, snap.zone, snap.forecastFetchedAt?.getTime()].join('|')} now={snap.now} say={say} km={km} onEdit={onEdit}
            planStop={(day, distanceKm) => {
              if (distanceKm) inspect.value = {
                map: true, today: localIsoDate(snap.now, snap.zone), valid: next => sameTripPlan(trip, next),
                request: { day, distanceKm, extraDays: Number(day === trip.route.stages.length) },
              };
              else {
                editNight.value = { route: trip.route.id, stage: day };
                show(document.querySelector<HTMLDetailsElement>('.trip details[data-calendar]'));
              }
            }} />}
        </details>
        <CarryCheck say={say} lang={german ? 'de' : 'en'} />
        {trip.route.gpxStops?.length ? <PersonalStops route={trip.route} say={say} german={!!german} /> : null}
        <details ref={nav} data-nav-export onToggle={(e) => { if (e.currentTarget.open) setNavOpen((n) => n || 1); }}>
          <summary class="btn linky">{say('Detours and GPS export')}</summary>
          {navOpen > 0 && <Navigation number={number} key={trip.route.id + calendarKey} review={navOpen} requestedDay={navDay} route={trip.route} stops={found} check={current?.check} say={say} km={km} />}
        </details>
        {s.profile ? (
          <div class={ready ? 'trip-profile-box trip-profile-room' : 'trip-profile-box'}>
            <svg class="trip-profile" viewBox={`0 0 ${PROFILE_BOX.w} ${PROFILE_BOX.h}`} role="img" aria-label={say(TF.appTripProfileLabel('%1', '%2'), s.profile.minM, s.profile.maxM)} preserveAspectRatio="none">
              <path d={s.profile.path} fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" />
            </svg>
            {found && found.length > 0 ? <ProfileStops route={trip.route} stops={found} km={km} say={say} /> : null}
          </div>
        ) : <p class="muted">{say(TR.appTripProfileNone)}</p>}
        {s.note ? <p class="notice">{s.note}</p> : null}
        <ol class="trip-days">
          {s.stages.map((stage, i) => {
            const day = trip.route.stages[i];
            const near = day && bedsFound?.days.find((b) => b.day === day.day && b.endKm === day.endKm);
            const held = dayStopOf(trip, i);
            const stop = !ready && trip.stops?.fixedThrough && !held?.placeId ? null
              : dayEndWords(trip, i, stage.text, near?.town ?? null, say, km);
              const calendar = travel(trip);
              const index = calendar.index(i + 1);
              const night = trip.journey?.days?.[index]?.night;
              const start = trip.journey?.starts?.[calendar.date(index) ?? ''];
            const suggested = trip.journey?.days && held?.by === 'auto' && !held.placeId && near?.bed;
            const bed = (!stop || suggested) && day ? bedLine(near, day.endKm - day.startKm, say, km) : null;
            const site = stop && !suggested ? held : near?.bed;
            const href = bedsFound?.websites.get(site?.placeId ?? '');
            const closed = retired(held?.placeId) || retired(night?.placeId);
            const n = i + 1;
            return (
              <li key={i}>
                <span>{stop ? stop.text : stage.text}</span>
                  {start && <strong> · Start {start}</strong>}
                <span class="muted trip-day-detail">{stage.detail}</span>
                {night?.name && night.name !== held?.name && <span class="muted trip-day-detail">{say('Overnight stay')} · {night.name}</span>}
                {stop?.below && !suggested && (!night?.name || held?.closed || held?.was) ? <span class="muted trip-day-detail" data-day-stop>{stop.below}</span> : null}
                {bed && !night?.name ? <span class="muted trip-day-detail" data-day-bed>{bed}</span> : null}
                {closed ? <strong>{german ? 'Als geschlossen gemeldet. Bitte prüfe deine Übernachtung.' : 'Reported closed. Please check your overnight stay.'}</strong>
                  : href && site?.name && (!night?.name || night.placeId === site.placeId) ? <PlaceWebsite url={href} de={!!german} label={say(BD.appTripBedWebsite) + ' · ' + site.name} shown={say(BD.appTripBedWebsite)} /> : null}
                {!closed && (night?.name
                  ? reportPlace(night.placeId, night.name, night.contact?.website ?? (night.placeId === site?.placeId ? href : null), !!german)
                  : reportPlace(site?.placeId, site?.name, href, !!german))}
                {stop && night?.status !== 'booked' && n >= (trip.stops?.fixedThrough ?? 1) ? (
                  <span class="trip-stop-actions">
                    <button type="button" class="btn linky" data-stop-change={n} aria-expanded={open?.day === n} aria-controls={open?.day === n ? `trip-stop-choices-${n}` : undefined}
                      aria-label={say(BD.appTripStopChangeLabel('%1', held?.placeId ? '%2' : null), travel(trip).index(n) + 1, held?.name ?? '')}
                      onClick={() => openChoices(n)}>{say(BD.appTripStopChange)}</button>
                    {undo?.day === n ? <><span class="muted">{say(BD.appTripStopChanged('%1'), number(n))}</span> <button type="button" class="btn linky" onClick={undoPick}>{say(BD.appTripStopUndo)}</button></> : null}
                  </span>
                ) : null}
                {open?.day === n ? <StopChoices day={n} choices={open.list} current={held?.placeId ?? null} pick={(to) => pick(n, to)} km={km} say={say} /> : null}
              </li>
            );
          })}
        </ol>
        {ready ? null : <p class="muted">{say(W.appAheadStopsAfter)} {say(BD.appTripBedsAfter)}</p>}
        <p class="visually-hidden" role="status" aria-live="polite" data-stop-said>{said}</p>
        <h3 data-trip-group>{say('Stages and riding time')}</h3>
        {trip.route.stages.length > 0 && <details data-personal-pace onToggle={e => { if (e.currentTarget.open) setEstimating(true); }}>
          <summary class="btn linky">{say('Personal riding time')}</summary>
          {estimating && <PersonalPace key={trip.route.id + '/' + trip.route.hash + '/' + trip.departureDate}
            trip={trip} today={localIsoDate(snap.now, snap.zone)} say={say} lang={german ? 'de' : 'en'} />}
        </details>}
        {trip.route.stages.length > 0 && trip.route.lengthKm > 0 && <details data-battery onToggle={e => { if (e.currentTarget.open) setElectric(true); }}>
          <summary class="btn linky">{say('E-bike range')}</summary>
          {electric && <Battery key={trip.route.id + '/' + trip.route.hash + '/' + trip.departureDate}
            trip={trip} say={say} lang={german ? 'de' : 'en'} />}
        </details>}
        {trip.route.stages.length > 0 && <details ref={planner} data-replan onToggle={e => {
          setReplanning(e.currentTarget.open);
          if (!e.currentTarget.open) inspect.value = undefined;
        }}>
          <summary class="btn linky">{german ? 'Etappen neu planen' : 'Replan stages'}</summary>
          {replanning && <ReplanDays key={trip.route.id} trip={trip} snap={snap} de={!!german} say={say} />}
        </details>}
        <details data-variants onToggle={(e) => setComparing(e.currentTarget.open)}>
          <summary class="btn linky">{say('Compare trip variants')}</summary>
          {comparing && <Variants key={trip.route.id} snap={snap} tick={key} say={say} km={km} german={!!german} openDayPlan={() => show(dayPlan.current)} />}
        </details>
        <ClimbCheck trip={trip} pending={missingHeights} say={say} german={!!german} />
        <h3 data-trip-group>{say('Supplies and costs')}</h3>
        {found && <ResupplyStops number={number} route={trip.route} stops={found} km={km} say={say} />}
        <PackingNotes number={number} key={trip.route.id} route={trip.route} km={km} say={say} german={!!german} />
        {trip.route.stages.length > 0 && trip.route.lengthKm > 0 && <details data-meals onToggle={e => { if (e.currentTarget.open) setEating(true); }}>
          <summary class="btn linky">{say('Food and shopping list')}</summary>
          {eating && <Meals key={trip.route.id + '/' + trip.route.hash + '/' + trip.departureDate}
            trip={trip} stops={found} say={say} lang={german ? 'de' : 'en'} />}
        </details>}
        <details data-trip-budget onToggle={(e) => { if (e.currentTarget.open) setBudgeting(true); }}>
          <summary class="btn linky">{say('Daily budget and trip costs')}</summary>
          {budgeting && <TripBudget key={trip.route.id + '/' + trip.route.hash + '/' + trip.departureDate + '/' + trip.route.stages.length + calendarKey}
            trip={trip} today={localIsoDate(snap.now, snap.zone)} say={say} lang={german ? 'de' : 'en'} />}
        </details>
        <h3 data-trip-group>{say('Journal and sharing')}</h3>
        <details data-journal onToggle={(e) => { if (e.currentTarget.open) setJournaling(true); }}>
            <summary class="btn linky">{say('Travel journal')}</summary>
            {/* Back from the gear review can restore focus before the editor and journal entries load. */}
            <ReviewButton key={trip.journey?.id ?? trip.route.id} trip={trip} lang={german ? 'de' : 'en'} say={say} />
            {journaling && <Journal key={trip.route.id + '/' + trip.route.hash + '/' + trip.departureDate}
              trip={trip} today={localIsoDate(snap.now, snap.zone)} say={say} lang={german ? 'de' : 'en'} />}
          </details>
          {trip.route.stages.length > 0 && <details ref={dayPlan} data-day-plan onToggle={(e) => setSharing(e.currentTarget.open)}>
          <summary class="btn linky">{say('Share day plan')}</summary>
          {sharing && <DayPlan key={trip.route.id + calendarKey} snap={snap} tick={key} stops={stops} say={say} km={km} german={!!german} />}
        </details>}
        {!missingHeights && snap.heightsLookedUp ? <p class="muted">{say(TF.appTripHeightsCredit)}</p> : null}
        {trip.route.source === 'planned' || snap.prepared?.build ? <OsmCredit lead={say(TF.appTripOsmLead)} date={packDate(snap.prepared?.build)} /> : null}
        <p class="muted"><a href="/legal/licences/">{say(TF.appTripLicences)}</a></p>
      </div>
    </Card>
  );
}
