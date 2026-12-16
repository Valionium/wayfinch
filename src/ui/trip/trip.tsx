// The Trip tab (spec section 3.3, guided Trip design of 8 Nov 2026): the bike and the trip line first, then the four steps (Route,
// Get ready offline, Bags, Go) and the route's summary. It renders what the engines and the store give and works out no answer of
// its own; which step is done is read from the trip, what Get ready offline saved and the running trip.
import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { localIsoDate } from '../../core/answers/time.ts';
import { shortIsoDay, W } from '../../core/wording/en.ts';
import { onChanged } from '../../store/changed.ts';
import { bikeSource } from '../bike/live.ts';
import { ActionNotice } from '../card.tsx';
import { DEPARTURE_CHECKLIST_HREF, incomingGpx } from '../nav.ts';
import { degradedSignal, noteTripFacts } from '../degraded.ts';
import { installOffer, promptInstall } from '../install.ts';
import { InfoHelp } from '../info-help.tsx';
import { fillText, germanTripText, useGermanTripText } from '../language.ts';
import type { Translate } from '../language.ts';
import { runningSignal } from './run-state.ts';
import { TripBike } from './bike-hint.tsx';
import { lineKey, routeDoneLine, suggestedNights, tripLineOf } from './model.ts';
import { lazy } from '../lazy.tsx';
import type { TripServices, TripSnapshot } from './services.ts';
import './trip.css';

// Add a route (the file picker, the replace question, Plan from A to B) is a chunk of its own, with the GPX reading: it shows only in
// the open Route step (TRIP-GUIDED-FIRST).
const AddRoute = lazy(() => import('./add-route.tsx').then((m) => m.AddRoute));
// The departure date, the nights and the trip details are a chunk too: they show only once Trip details is open (TRIP-DETAILS-ALL),
// so the guided Trip adds nothing to the first screen (TRIP-GUIDED-FIRST).
const TripSettings = lazy(() => import('./settings.tsx').then((m) => m.TripSettings));
// Get ready offline's step body is one more: it opens with its step (its run is shared with Ahead's card, run.tsx).
const GetReady = lazy(() => import('./getready.tsx').then((m) => m.GetReady));
// The route's summary, with its profile and the stops on it, is its own chunk as well.
const RouteSummary = lazy(() => import('./summary.tsx').then((m) => m.RouteSummary));

/** Contract 2: open the planner with this trip. */
function PlanBags({ handOff, say }: { handOff: NonNullable<TripServices['handOff']>; say: Translate }) {
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  return (
    <div data-handoff>
      <div class="with-info">
        <button type="button" class="btn btn-primary" disabled={busy} onClick={async () => {
          setBusy(true);
          setReason(null);
          const out = await handOff().catch(() => undefined);
          setBusy(false);
          if (!out?.ok) setReason(out?.reason ?? W.appHandoffFailed);
        }}>{say(busy ? W.appLazyLoading : W.appHandoffButton)}</button>
        <InfoHelp title={say(W.appHandoffHelp)} closeLabel={say(W.appAheadClose)}><p>{say(W.appHandoffNote)}</p></InfoHelp>
      </div>
      {reason ? <p class="notice" role="alert">{say(reason)}<ActionNotice text={say(reason)} error /></p> : null}
    </div>
  );
}

type StepName = 'route' | 'getready' | 'bags' | 'go';
type StepState = 'done' | 'next' | 'later';

/**
 * One of the four steps (guided Trip design §2.2). Open, it shows its body; folded, one line: done, its summary and Change (or
 * Update); otherwise what it will do, its title a button when it can be opened.
 */
function Step({ name, n, title: heading, state, open, line, change, canOpen, onOpen, say, children, below, beside }: {
  name: StepName; n: number; title: string; state: StepState; open: boolean; line: ComponentChildren; change?: string; canOpen: boolean;
  onOpen: () => void; say: Translate; children?: ComponentChildren; below?: ComponentChildren;
  /** The empty trip line, or a folded step's second action after Change. */
  beside?: ComponentChildren;
}) {
  const no = <span class="visually-hidden">{say(W.appTripStepNo('%1'), n)}</span>;
  const title = say(heading);
  const word = say(change ?? W.appTripStepChange);
  return (
    <li class={`trip-step trip-step-${state}`} data-step={name} data-state={state} data-open={open ? 'true' : undefined}>
      <span class="trip-dot" aria-hidden="true">{state === 'done' ? '✓' : n}</span>
      <div class="trip-step-body">
        <div class="trip-step-head">
          {/* Opened from its title or Change, the step's heading takes the focus (review of PR 73, I4). */}
          {open || state === 'done' || !canOpen
            ? <h2 tabIndex={-1}>{no}{title}</h2>
            : <h2>{no}<button type="button" class="trip-step-open" onClick={onOpen}>{title}</button></h2>}
          {!open && state === 'done' ? <button type="button" class="trip-step-change" aria-label={`${word}: ${title}`} onClick={onOpen}>{word}</button> : null}
          {open && state === 'done' ? null : beside}
        </div>
        {open ? children : line ? <p class={state === 'done' ? 'trip-step-line' : 'trip-step-line muted'}>{typeof line === 'string' ? say(line) : line}</p> : null}
        {below}
      </div>
    </li>
  );
}

// Change date's taps, numbered for the page's whole visit, so the date field answers each once (review of PR 177, m-3).
let asks = 0;

const PACE_WORD = { steady: W.appTripPaceSteady, sporting: W.appTripPaceSporting, hard: W.appTripPaceHard } as const;
const STAY_WORD = { camping: W.appTripStayCamping, mixed: W.appTripStayMixed, accommodation: W.appTripStayAccommodation } as const;

function detailLine(snap: TripSnapshot, nights: number | null, german: typeof germanTripText.value): string {
  const { settings, trip } = snap;
  const { flatKph, startTime } = settings;
  const pace = PACE_WORD[settings.pace];
  const stay = STAY_WORD[settings.stay];
  const date = trip?.departureDate;
  return german
    ? german.details(pace, flatKph, stay, startTime, date, nights)
    : W.appTripDetailsLine(pace, String(flatKph), stay, startTime, trip ? shortIsoDay(date ?? '') ?? W.appTripLineNoDate : undefined, nights);
}

export function TripScreen({ services }: { services: TripServices }) {
  const german = useGermanTripText();
  const say = german?.say ?? fillText;
  const [snap, setSnap] = useState<TripSnapshot | null>(null);
  const [focusChecklist, setFocusChecklist] = useState(() => typeof location !== 'undefined' && location.hash === DEPARTURE_CHECKLIST_HREF);
  // The step the rider opened; null: the one the trip suggests.
  const [chosen, setChosen] = useState<StepName | null>(focusChecklist ? 'getready' : null);
  // The message after a route was added, which goes on to Get ready offline.
  const [added, setAdded] = useState<string | null>(null);
  // A GPX dropped anywhere on Trip (spec 3.8) goes to the Route step, which asks before it replaces a route (review of PR 73, I3).
  const [dropped, setDropped] = useState<File | 'unreadable' | null>(null);
  // The step the rider opened by a tap, whose heading takes the focus once it shows.
  const focusTo = useRef<StepName | null>(null);
  // Trip details: 0 folded, -1 opened by its own button, or the number of the Change date tap on the trip line that opened it (sweep of
  // 14 Nov 2026, #3): each tap counts, so the date field takes the focus even with Trip details open, and answers each tap once, so a
  // new route or Trip details' own button does not move the focus to it (review of PR 177, m-3).
  const [details, setDetails] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  const zone = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = zone.current;
    const take = (file: File | 'unreadable'): void => { setChosen('route'); setDropped(file); };
    const drop = (e: Event): void => { const file = (e as CustomEvent<File>).detail; if (file) take(file); };
    const stop = incomingGpx.subscribe((file) => {
      if (file) { incomingGpx.value = null; take(file); }
    });
    el?.addEventListener('filedrop', drop);
    return () => { stop(); el?.removeEventListener('filedrop', drop); };
  }, []);
  useEffect(() => {
    if (!focusTo.current) return;
    list.current?.querySelector<HTMLElement>(`[data-step="${focusTo.current}"] h2`)?.focus();
    focusTo.current = null;
  });
  const alive = useRef(true);
  const latest = useRef(0);
  const reload = useCallback(async (): Promise<void> => {
    // Only the newest read is shown: an older one that finishes late would put a value back that has just been changed.
    const mine = (latest.current += 1);
    const next = await services.load();
    if (!alive.current || mine !== latest.current) return;
    setSnap(next);
    if (next.available) noteTripFacts(next.trip !== null, next.prepared !== null);
    else noteTripFacts(null, null);
  }, [services]);
  useEffect(() => {
    alive.current = true;
    void reload();
    const stop = onChanged(() => void reload());
    return () => { alive.current = false; stop(); };
  }, [reload]);

  const bike = bikeSource.value;
  const offer = installOffer.value;
  const trip = snap?.trip;
  const hasTrip = !!trip;
  // Get ready offline is done once a run ended with every step through; one with a step missing stays the step to do.
  const readyDone = !!snap?.prepared?.steps.every((x) => x.ok);
  // Bags is done once the bag planner holds a plan for this trip's nights (sweep of 14 Nov 2026, #5; review M3): its line is the
  // Tools card's. A plan made for other nights is not this trip's.
  const nights = snap?.trip ? snap.settings.nights ?? suggestedNights(snap.trip) : null;
  const plan = nights !== null && bike.summary && !('empty' in bike.summary) && bike.summary.nights === nights ? bike.summary : null;
  const suggested: StepName = snap?.running && trip ? 'go' : !trip ? 'route' : !readyDone ? 'getready' : plan ? 'go' : 'bags';
  // Only Get ready offline and Bags need a route (design §2.2).
  const openStep: StepName = chosen && (hasTrip || chosen === 'route' || chosen === 'go') ? chosen : suggested;
  const stateOf = (name: StepName, done: boolean): StepState => (done ? 'done' : name === suggested ? 'next' : 'later');
  const choose = (name: StepName) => () => { focusTo.current = name; setChosen(name); };
  const line = snap ? tripLineOf(snap.trip, localIsoDate(snap.now, snap.zone), german?.calendar) : null;
  const goLink = <p><a class="btn btn-primary" href="#/ahead">{say(W.appTripOpenAhead)}</a></p>;
  return (
    <div class="trip" aria-busy={!snap || undefined} data-trip-loaded={snap ? 'true' : undefined} data-trip-drop ref={zone}>
      {/* Two panes on a wide screen: the bike, the trip line and the steps; then the route's summary (design §2.2). */}
      <div class="trip-main" lang={german ? 'de' : 'en'}>
        <TripBike bike={bike} trip={snap ? hasTrip : null} />
        {trip && line ? <p class="trip-line" data-trip-line><strong>{line.name}</strong><span>{line.when}</span>
          <button type="button" class="trip-step-change" onClick={() => setDetails(++asks)}>{say(W.appTripChangeDate)}</button></p> : null}
        {/* The shell says it already when the browser refuses storage outright; once is enough. */}
        {snap && !snap.available && !degradedSignal.value.includes('storageBlocked') ? <p class="notice" role="status">{W.appStorageBlocked}</p> : null}
        {snap ? <ol class="trip-steps-list" aria-label={say(W.appTripStepsLabel)} ref={list}>
          <Step
            name="route" say={say} n={1} title={W.appTripStepRoute} state={stateOf('route', hasTrip)} open={openStep === 'route'} canOpen onOpen={choose('route')}
            line={trip ? routeDoneLine(trip) : null}
            below={(
              // With a trip, departure date and nights are the first fields (TRIP-DETAILS-ALL).
              <div class="trip-details" data-trip-details>
                <div class="with-info">
                  <button type="button" class="trip-step-change" aria-expanded={!!details} onClick={() => setDetails(details ? 0 : -1)}>{say(W.appTripDetails)}</button>
                  <InfoHelp title={say(W.appTripDetailsHelp)} closeLabel={say(W.appAheadClose)}>
                    <p>{detailLine(snap, nights, german)}</p>
                  </InfoHelp>
                </div>
                {details && trip ? <TripSettings services={services} snap={snap} reload={reload} part="when" focusDate={details} /> : null}
                {details ? <TripSettings services={services} snap={snap} reload={reload} part="details" /> : null}
              </div>
            )}
            beside={hasTrip ? <TripSettings services={services} snap={snap} reload={reload} part="remove" /> : <span class="muted" data-trip-line>{line?.name}</span>}
          >
            <AddRoute services={services} snap={snap} reload={reload} dropped={dropped} onDropTaken={() => setDropped(null)} onAdded={(said) => { setAdded(said); setChosen(null); }} />
          </Step>
          <Step
            name="getready" say={say} n={2} title={W.appTripGetReadyTitle} state={stateOf('getready', readyDone)} open={openStep === 'getready'} canOpen={hasTrip}
            onOpen={choose('getready')} change={W.appTripUpdateButton} line={runningSignal.value ? W.appTripWorking : readyDone ? <GetReady snap={snap} statusOnly locale={german?.saved} /> : W.appTripGetReadyLater}
            below={hasTrip && snap.nothingSaved ? <p class="notice trip-need" data-need>{say(W.appAheadNeedTitle)}</p> : null} beside={readyDone ? <GetReady snap={snap} /> : null}
          >
            {trip ? (
              <GetReady
                key={lineKey(trip.route)} services={services} snap={snap} reload={reload} lead={added}
                onChecklistOpened={focusChecklist ? () => setFocusChecklist(false) : undefined}
                onRun={() => { setAdded(null); setChosen('getready'); }}
              />
            ) : null}
          </Step>
          <Step name="bags" say={say} n={3} title={W.appTripStepBags} state={stateOf('bags', plan !== null)} open={openStep === 'bags'} canOpen={hasTrip} onOpen={choose('bags')}
            line={plan ? W.tyreBagCardLine(plan.bags.count, plan.weight.carriedKg) : W.appTripBagsLater}
          >
            {services.handOff ? <PlanBags handOff={services.handOff} say={say} /> : null}
            <p><a class="btn" href="/tools/bags/">{say(W.appTripOpenBagPlanner)}</a></p>
          </Step>
          {/* Open En route shows as soon as Get ready offline is done, whichever step is open (owner's finding J, 8 Nov 2026). */}
          <Step
            name="go" say={say} n={4} title={W.appTripStepGo} state={stateOf('go', false)} open={openStep === 'go'} canOpen onOpen={choose('go')} line={W.appTripGoLater}
            below={readyDone && openStep !== 'go' ? goLink : null}
          >
            <p>{say(W.appTripFlightMode)}</p>
            {goLink}
          </Step>
        </ol> : null}
        {offer ? <button type="button" class="btn gap" onClick={() => void promptInstall()}>{say(W.appTripInstall)}</button> : null}
      </div>
      <div class="trip-side">
        {snap ? <RouteSummary snap={snap} stops={services.stops} beds={services.dayBeds} /> : null}
      </div>
    </div>
  );
}
