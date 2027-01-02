// Trip retains the route-only entry and adds the personal bike check to an active itinerary.
import { guideFor, saveGuide, steps, type StepName } from '../../store/trip-guide.ts';
import { rideRequest } from './inspect.ts';
import { askedBy } from '../finch/button.tsx';
import { TravelButton } from '../travel.tsx';
import type { ComponentChildren } from 'preact';
import type { Review } from '../../core/screen/plan-changes.ts';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { legacyPacking, travel } from '../../core/route/travel.ts';
import { localIsoDate } from '../../core/answers/time.ts';
import { shortIsoDay, W } from '../../core/wording/en.ts';
import { onChanged } from '../../store/changed.ts';
import { bikeSource } from '../bike/live.ts';
import { DEPARTURE_CHECKLIST_HREF, incomingGpx, type IncomingGpx } from '../nav.ts';
import { degradedSignal, noteTripFacts } from '../degraded.ts';
import { Card } from '../card.tsx';
import { reveal } from '../section-focus.ts';
import { InfoHelp } from '../info-help.tsx';
import { installedHere, installOffer, promptInstall, type DeviceFacts } from '../install.ts';
import { fillText, germanTripText, language, useGermanTripText } from '../language.ts';
import type { Translate } from '../language.ts';
import { runningSignal } from './run-state.ts';
import { TripBike } from './bike-hint.tsx';
import type { RouteLead } from './add-route.tsx';
import { lineKey, offlineResult, routeDoneLine, suggestedNights, tripLineOf } from './trip-info.ts';
import { lazy } from '../lazy.tsx';
import type { TripServices, TripSnapshot } from './services.ts';
import './trip.css';

const InstallAdvice = lazy(() => import('../tab-top.tsx').then(m => m.InstallAdvice));

/** Keep the install action in the same position while the browser decides whether to offer a prompt. */
function TripInstall({ env }: { env: DeviceFacts }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const de = language.value === 'de';
  const offer = installOffer.value;
  if (env.standalone || installedHere.value || document.referrer.startsWith('android-app://')) return null;
  const title = de ? 'App installieren' : offer ? W.appTripInstall : 'Install app';
  return (
    <>
      <button type="button" class="btn trip-install" lang={language.value} aria-haspopup={offer ? undefined : 'dialog'}
        onClick={() => offer ? void promptInstall() : dialog.current?.showModal()}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
        </svg>
        {title}
      </button>
      <dialog ref={dialog} class="info-help-dialog" lang={language.value} aria-label={title}>
        <InstallAdvice env={env} />
        <a class="wf-bird" href="#/finch?install" aria-haspopup="dialog" onClick={event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          askedBy.value = event.currentTarget;
        }}>{de ? 'Installationshilfe von Finch' : 'Finch installation help'}</a>
        <button type="button" class="btn" onClick={() => dialog.current?.close()}>{de ? 'Schließen' : W.appAheadClose}</button>
      </dialog>
    </>
  );
}

// Add a route (the file picker, the replace question, Plan from A to B) is a chunk of its own, with the GPX reading: it shows only in
// the open Route step (TRIP-GUIDED-FIRST).
const AddRoute = lazy(() => import('./add-route.tsx').then((m) => m.AddRoute));
// The departure date, the nights and the trip details are a chunk too: they show only once Trip details is open (TRIP-DETAILS-ALL),
// so the guided Trip adds nothing to the first screen (TRIP-GUIDED-FIRST).
const TripSettings = lazy(() => import('./settings.tsx').then((m) => m.TripSettings));
// Get ready offline's step body is one more: it opens with its step (its run is shared with Ahead's card, run.tsx).
const preparation = () => import('./getready.tsx');
const GetReady = lazy(() => preparation().then((m) => m.GetReady));
const PlanBags = lazy(() => preparation().then((m) => m.PlanBags), () => null);
// The route's summary, with its profile and the stops on it, is its own chunk as well.
const RouteSummary = lazy(() => import('./summary.tsx').then((m) => m.RouteSummary),
  ({ snap }) => snap.trip ? <Card title={snap.trip.route.name}><p class="muted" aria-busy="true">{W.appLazyLoading}</p></Card> : null);
const MyTrips = lazy(() => import('./summary.tsx').then((m) => m.MyTrips), () => null);
const Now = lazy(() => import('./summary.tsx').then(m => m.Now), () => null);


const Check = lazy(() => import('./departure.tsx').then(m => m.Departure));
type StepState = 'done' | 'next' | 'later';

/**
 * One of the steps (guided Trip design §2.2). Open, it shows its body; folded, one line: done, its summary and Change (or
 * Update); otherwise what it will do, its title a button when it can be opened.
 */
function Step({ name, n, title: heading, state, open, line, change, canOpen, onOpen, say, children, below, beside, after, review }: {
  name: StepName; n: number; title: string; state: StepState; open: boolean; line: ComponentChildren; change?: string; canOpen: boolean;
  onOpen: () => void; say: Translate; children?: ComponentChildren; below?: ComponentChildren;
  /** The empty trip line, or a folded step's second action after Change. */
  beside?: ComponentChildren; after?: ComponentChildren; review?: boolean;
}) {
  const [folded, fold] = useState(false);
  useLayoutEffect(() => { if (!open) fold(false); }, [open]);
  const no = <span class="visually-hidden">{say(W.appTripStepNo('%1'), n)}</span>;
  const title = say(heading);
  const word = say(change ?? W.appTripStepChange);
  return (
    <li class={`trip-step trip-step-${state}`} data-step={name} data-state={state} data-open={open ? 'true' : undefined}>
      <span class="trip-dot" data-review={review} aria-hidden="true">{state === 'done' ? review ? '!' : '✓' : n}</span>
      <div class="trip-step-body" data-folded={folded || undefined}>
        <div class="trip-step-head">
          {/* Opened from its title or Change, the step's heading takes the focus (review of PR 73, I4). */}
          <div class="trip-toggle">
            {open && <button class="trip-step-open trip-fold" type="button" aria-label={say(W.appTripStepNo('%1'), n) + title}
              aria-expanded={!folded} onClick={() => fold(!folded)} />}
            {open || state === 'done' || !canOpen
              ? <h2 tabIndex={-1}>{no}{title}</h2>
              : <h2>{no}<button type="button" class="trip-step-open" aria-expanded={false} onClick={onOpen}>{title}</button></h2>}
          </div>
          {!open && state === 'done' ? <button type="button" class="trip-step-change" aria-expanded={false} aria-label={`${word}: ${title}`} onClick={onOpen}>{word}</button> : null}
          {open && state === 'done' ? null : beside}
        </div>
        {open ? children : line ? <p class={state === 'done' ? 'trip-step-line' : 'trip-step-line muted'}>{typeof line === 'string' ? say(line) : line}</p> : null}
        {below}
      </div>
      {after}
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
  const date = trip && travel(trip).start;
  return german
    ? german.details(pace, flatKph, stay, startTime, date, nights)
    : W.appTripDetailsLine(pace, String(flatKph), stay, startTime, trip ? shortIsoDay(date ?? '') ?? W.appTripLineNoDate : undefined, nights);
}

export function TripScreen({ services }: { services: TripServices }) {
  const german = useGermanTripText();
  const say = german?.say ?? fillText;
  const [version, bump] = useState(0);
  const [unsaved, warn] = useState(false);
  const [snap, setSnap] = useState<TripSnapshot | null>(null);
  // The step the rider opened; null: the one the trip suggests.
  const [chosen, setChosen] = useState<StepName | null>(() =>
    globalThis.location?.hash === DEPARTURE_CHECKLIST_HREF ? 'getready' : globalThis.location?.hash === '#/trip?kit' ? 'bags' : null);
  // The message after a route was added, which goes on to Get ready offline.
  const [added, setAdded] = useState<RouteLead | null>(null);
  const [finished, setFinished] = useState(false);
  const receipt = useRef<HTMLParagraphElement>(null);
  // A GPX dropped anywhere on Trip (spec 3.8) goes to the Route step, which asks before it replaces a route (review of PR 73, I3).
  const [dropped, setDropped] = useState<IncomingGpx | null>(null);
  // The step the rider opened by a tap, whose heading takes the focus once it shows.
  const focusTo = useRef<StepName | null>(null);
  const request = rideRequest.value;
  useLayoutEffect(() => { if (request) { focusTo.current = 'route'; setChosen('route'); } }, [request]);
  // An empty request opens the settings without moving focus. A new numbered request focuses a particular field.
  const [details, setDetails] = useState<{ start?: number; date?: number } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const zone = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = zone.current;
    const take = (file: IncomingGpx): void => { focusTo.current = 'route'; setChosen('route'); setDropped(file); };
    const drop = (e: Event): void => { const file = (e as CustomEvent<File>).detail; if (file) take(file); };
    const stop = incomingGpx.subscribe((file) => {
      if (file) { incomingGpx.value = null; take(file); }
    });
    el?.addEventListener('filedrop', drop);
    return () => { stop(); el?.removeEventListener('filedrop', drop); };
  }, []);
  const focusStep = (name: StepName) => {
    const step = list.current?.querySelector<HTMLElement>(`[data-step="${name}"]`);
    const heading = step?.querySelector('h2');
    if (!heading) return;
    step?.querySelector<HTMLButtonElement>('.trip-fold[aria-expanded=false]')?.click();
    heading.focus({ preventScroll: true });
    reveal(heading, step);
  };
  // Focus the newly opened step before its controls become interactive. A later
  // effect could steal Enter from a rider who has already reached the picker.
  useLayoutEffect(() => {
    if (focusTo.current) focusStep(focusTo.current);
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
    if (next.trip) setFinished(false);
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
  const trip = snap?.trip;
  const today = snap && localIsoDate(snap.now, snap.zone);
  useLayoutEffect(() => {
    if (finished && !trip) receipt.current?.focus();
  }, [finished, trip]);
  const [, tick] = useState(0);
  // The day shortcuts and offline readouts follow the route clock.
  const timed = snap && trip ? { ...snap, now: services.now() } : snap;
  useEffect(() => {
    if (!trip || !snap) return;
    const update = (resume?: Event) => {
      if (document.hidden) return;
      tick(n => n + 1);
      if (resume || localIsoDate(services.now(), snap.zone) !== today) void reload();
    };
    const timer = setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, [trip, snap?.zone, snap?.forecastTo, today, services, reload]);
  const activeLine = trip ? lineKey(trip.route) : undefined;
  const [review, publish] = useState<Review>();
  const [jacket, requestJacket] = useState(0);
  const hasTrip = !!trip;
  // Get ready offline is done once a run ended with every step through; one with a step missing stays the step to do.
  const readyDone = !!snap?.prepared?.steps.every((x) => x.ok);
  // Keep the rider's step selection, but do not show a success tick after records have gone missing.
  const verified = !!timed && offlineResult(timed).ok;
  // Only legacy records lack a trip link. The general bike drawing remains available
  // independently of whether that older plan can complete this trip's Bags step.
  const nights = snap?.trip ? trip?.journey?.days ? trip.journey.days.length - 1 : snap.settings.nights ?? suggestedNights(snap.trip) : null;
  const plan = snap?.kit !== undefined ? snap.kit : trip && legacyPacking(trip) && nights !== null && bike.summary && !('empty' in bike.summary) && bike.summary.nights === nights ? bike.summary : null;
  const suggested: StepName = snap?.running && trip ? 'go' : !trip ? 'route' : !readyDone ? 'getready' : plan ? 'go' : 'bags';
  const t = (en: string, de: string) => german ? de : en;
  const guide = useMemo(() => trip && guideFor(trip, bike.bike?.id ?? null, plan?.packing?.revision, snap?.forecastFetchedAt?.getTime()),
    [trip, bike.bike?.id, plan, snap?.forecastFetchedAt, version]);
  const resume = guide?.last;
  // Updating an already completed step is a one-off visit. Keep the next
  // unfinished step available after reload, including Before you leave.
  const complete = readyDone && (resume === 'getready' || resume === 'bags' && plan);
  const active = chosen ?? (complete && resume && !guide?.marks[resume] ? undefined : resume);
  const openStep: StepName = active && (hasTrip || active === 'route' || active === 'go') ? active : suggested;
  const headings = {
    route: W.appTripStepRoute, getready: W.appTripGetReadyTitle, bags: W.appTripStepBags,
    bike: t('Plan maintenance', 'Wartung planen'), go: W.appTripStepGo,
  };
  const stateOf = (name: StepName, done: boolean): StepState => {
    const mark = guide?.marks[name];
    return mark === 'later' ? 'later' : mark === 'review' ? 'next' : done ? 'done' : name === suggested ? 'next' : 'later';
  };
  const choose = (name: StepName, later?: StepName, checked?: StepName) => () => {
    if (guide) {
      warn(!saveGuide(guide, name, later, checked));
      bump(n => n + 1);
    }
    // The Kit return address is for one visit. A later choice must
    // survive a reload even after returning from the separate planner.
    if (location.hash === '#/trip?kit' && name !== 'bags') history.replaceState(history.state, '', '#/trip');
    if (openStep === name) return focusStep(name);
    focusTo.current = name;
    setChosen(name);
  };
  function action(step: StepName) {
    if (!guide) return null;
    const mark = guide.marks[step];
    const next = steps[steps.indexOf(step) + 1] ?? 'route';
    return <>
      {mark && <small class="trip-mark" data-mark={mark}>{mark === 'later' ? t('Later', 'Später') :
        mark === 'review' ? t('Details changed · check again', 'Angaben geändert · prüfen') : step === 'bike' ? t('Viewed', 'Angesehen') : t('Reviewed', 'Geprüft')}</small>}
      {step === openStep && <div class="trip-next">
        {step !== 'go' && <button class={step === 'bike' ? 'btn btn-primary' : 'btn'} type="button" onClick={choose(next, undefined, step)}>{step === 'bike' ? t('Continue to departure', 'Weiter zum Start') : t('Reviewed · next', 'Geprüft · weiter')}</button>}
        <button class="btn linky" type="button" onClick={choose(next, step)}>{t('Later', 'Später')}</button>
      </div>}
    </>;
  }
  const line = snap ? tripLineOf(snap.trip, localIsoDate(snap.now, snap.zone), german?.calendar) : null;
  const stays = trip && travel(trip).count > 1;
  const goLink = <p><a class={openStep === 'go' ? 'btn btn-primary' : 'btn'} href="#/ahead">{say(W.appTripOpenAhead)}</a></p>;
  const bikeCard = <TripBike bike={snap?.kit ? { ...bike, summary: snap.kit } : bike} trip={snap ? hasTrip : null} say={say} />;
  const library = snap?.available && <MyTrips snap={snap} review={review} pack={() => { choose('bags')(); requestJacket(++asks); }}
    visit={step => choose(step)()} clock={timed!.now}
    opened={done => { setAdded(null); setDetails(null); setFinished(!!done); setChosen(done ? 'route' : 'getready'); }} />;
  const panes = (
    <div class="trip" aria-busy={!snap || undefined} data-trip-loaded={snap ? 'true' : undefined} data-trip-drop ref={zone}>
      {/* Two panes on a wide screen: trip line, bike and steps; then the route's summary (design §2.2). */}
      <div class="trip-main" lang={german ? 'de' : 'en'}>
        {finished && !trip && <p class="notice" role="status" tabIndex={-1} data-trip-finished ref={receipt}>
          {t('Trip finished. Find your recap in Saved trips.', 'Tour abgeschlossen. Deinen Rückblick findest du unter „Gespeicherte Reisen“.')}
        </p>}
        {trip && line ? <p class="trip-line" data-trip-line><strong>{line.name}</strong><span>{line.when}</span>
          <button type="button" class="trip-step-change" onClick={() => setDetails({ date: ++asks })}>{say(W.appTripChangeDate)}</button></p> : null}
        {/* The shell says it already when the browser refuses storage outright; once is enough. */}
        {snap && !snap.available && !degradedSignal.value.includes('storageBlocked') ? <p class="notice" role="status">{W.appStorageBlocked}</p> : null}
        {trip && <div class="trip-next trip-resume">
          <button type="button" class="btn" data-resume onClick={() => focusStep(openStep)}>
            {say(W.appTripStepNo('%1'), steps.indexOf(openStep) + 1)}
            <small>{say(headings[openStep])}</small>
          </button>
          <a class="btn" data-ride-now href="#/ahead">{say(W.appTripOpenAhead)}</a>
          <Now snap={timed!} de={!!german} choose={choose} />
        </div>}
        {hasTrip && bikeCard}
        {hasTrip && library}
        {unsaved && <p role="status">{t('Progress not saved. Reload to check for changes.', 'Fortschritt nicht gespeichert. Zum Prüfen neu laden.')}</p>}
        {/* The saved bike is the return transition target. Mount it in its route slot from the first paint. */}
        {snap || bike.bike ? <ol class="trip-steps-list" aria-label={say(W.appTripStepsLabel)} ref={list}>
          <Step
            name="route" say={say} n={1} title={headings.route} state={stateOf('route', hasTrip)} open={openStep === 'route'} canOpen={!!snap} onOpen={choose('route')}
            line={trip ? german?.routeDone(trip) ?? routeDoneLine(trip) : null}
            below={snap && (
              // With a trip, departure date and nights are the first fields (TRIP-DETAILS-ALL).
              <div class="trip-details" data-trip-details>
                <div class="with-info">
                  <button type="button" class="trip-step-change" aria-expanded={!!details} onClick={() => setDetails(details ? null : trip?.journey?.days ? { date: ++asks } : {})}>{say(trip ? W.appTripDetails : 'Pace and overnight stay')}</button>
                  <InfoHelp title={say(W.appTripDetailsHelp)} closeLabel={say(W.appAheadClose)}>
                    <p>{detailLine(snap, nights, german)}</p>
                  </InfoHelp>
                </div>
                {trip && <small class="trip-schedule" data-trip-schedule>{detailLine(snap, nights, german)}</small>}
                {trip && <TripSettings services={services} snap={snap} reload={reload} part="calendar" focusField={trip.journey?.days && details?.date} />}
                {details && trip && !trip.journey?.days ? <TripSettings services={services} snap={snap} reload={reload} part="when" focusField={details.date} /> : null}
                {details ? <TripSettings services={services} snap={snap} reload={reload} part="details" focusField={details.start} /> : null}
                {details && trip && <TravelButton de={!!german} route={trip.route} />}
                {action('route')}
              </div>
            )}
            after={!hasTrip && <div class="trip-optional">{library}{bikeCard}</div>}
            beside={hasTrip ? <TripSettings services={services} snap={snap} reload={reload} part="remove" /> : <span class="muted" data-trip-line>{line?.name}</span>}
          >
            {snap && <AddRoute services={services} snap={snap} reload={reload} dropped={dropped} onDropTaken={() => setDropped(null)} onAdded={(said) => {
              setAdded(said);
              // Keep a step opened while this write was in progress.
              if (said) {
                if (said.back) focusTo.current = 'bags';
                setChosen((current) => current === chosen ? said.back ? 'bags' : 'getready' : current);
              }
            }} />}
          </Step>
          {snap && <>
          <Step
            name="getready" say={say} n={2} title={headings.getready} state={stateOf('getready', readyDone)} review={readyDone && !verified} open={openStep === 'getready'} canOpen={hasTrip}
            onOpen={choose('getready')} change={W.appTripUpdateButton} line={runningSignal.value ? W.appTripWorking : snap.prepared ? <GetReady snap={timed!} statusOnly locale={german?.saved} /> : W.appTripGetReadyLater}
            below={<>{stays && openStep !== 'getready' && <small class="trip-mark">{t('Overnight stays', 'Übernachtungen')} · {travel(trip!).count - 1}</small>}{hasTrip && snap.nothingSaved ? <p class="notice trip-need" data-need>{say(W.appAheadNeedTitle)}</p> : null}{action('getready')}</>} beside={readyDone ? <GetReady snap={snap} /> : null}
          >
            {stays && <button type="button" class="btn trip-stays" onClick={() => {
              const card = zone.current?.querySelector<HTMLDetailsElement>('[data-calendar]');
              if (card) { card.open = true; card.querySelector('summary')?.focus(); }
            }}>{t('Plan overnight stays', 'Übernachtungen planen')}</button>}
            {trip ? (
              <GetReady
                key={activeLine} services={services} snap={timed!} reload={reload}
                lead={added?.id === trip.route.id && added.name === trip.route.name ? added : null}
                onRun={() => { setAdded(null); setChosen('getready'); }}
              />
            ) : null}
          </Step>
          <Step name="bags" say={say} n={3} title={headings.bags} state={stateOf('bags', plan !== null)} open={openStep === 'bags'} canOpen={hasTrip} onOpen={choose('bags')}
            below={action('bags')} line={plan ? W.tyreBagCardLine(plan.bags.count, plan.weight.carriedKg) : W.appTripBagsLater}
          >
            {trip && added?.back && added.id === trip.route.id && <div class="notice" data-finch-ride>
              <strong>{trip.route.name}</strong>
              <p>{trip.route.lengthKm.toLocaleString(german ? 'de' : 'en', { maximumFractionDigits: 1 })} km · {trip.departureDate} · {trip.startTime}</p>
              <p>{added.back === 'rail' ? t('Check train times and bike carriage.', 'Prüfe Zugverbindungen und Radmitnahme.') :
                added.back === 'later' ? t('Only the ride out is included. Check the return.', 'Bisher ist nur die Hinfahrt geplant. Kläre noch den Rückweg.') : ''}</p>
              <button type="button" class="btn" onClick={choose('getready')}>{t('Weather & offline data', 'Wetter & Offline-Daten')} →</button>
            </div>}
            <PlanBags handOff={services.handOff} say={say} snap={snap} jacket={jacket} handled={requestJacket}>
              <p><a class="btn" href="/tools/bags/#ride" onClick={() => {
                // Return to the next suggested step, keeping all the rider's marks.
                if (guide) warn(!saveGuide(guide, undefined));
              }}>{say(W.appTripOpenBagPlanner)}</a></p>
            </PlanBags>
          </Step>
          {trip && <Step name="bike" n={4} canOpen say={say} title={headings.bike}
            state={stateOf('bike', guide?.marks.bike === 'checked')} open={openStep === 'bike'} onOpen={choose('bike')}
            line={bike.bike?.name || t('Service and equipment', 'Wartung und Ausstattung')} below={action('bike')}>
            <Check clock={services.now} snap={snap} bike={bike.bike} de={!!german} />
          </Step>}
          {/* Open En route shows as soon as Get ready offline is done, whichever step is open (owner's finding J, 8 Nov 2026). */}
          <Step
            name="go" say={say} n={trip ? 5 : 4} title={headings.go} state={stateOf('go', false)} open={openStep === 'go'} canOpen onOpen={choose('go')} line={trip ? t('Pack & leave', 'Packen & starten') : W.appTripGoLater}
            below={<>{readyDone && openStep !== 'go' ? goLink : null}{action('go')}</>}
          >
            {goLink}
            {trip && <><h3>{t('Pack & leave', 'Packen & starten')}</h3><Check clock={services.now} snap={timed!} bike={bike.bike} de={!!german} pack prepare={choose('getready')} /></>}
            <p>{say(W.appTripFlightMode)}</p>
          </Step>
          </>}
        </ol> : null}
      </div>
      <div class="trip-side">
        {snap ? <RouteSummary key={activeLine} snap={snap} stops={services.stops} beds={services.dayBeds} publish={publish}
          onEdit={(field) => field === 'prepare' ? choose('getready')() : setDetails({ [field]: ++asks })} /> : null}
      </div>
    </div>
  );
  // Keep the content in flow below the subtitle while the header controls load.
  return <div><TripInstall env={services.env} />{panes}</div>;
}
