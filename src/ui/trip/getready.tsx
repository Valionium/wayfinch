// Get ready offline on Trip (spec sections 3.3, 5 and 9.4). It reports what was done, step by step, and what was not: nothing
// here calls the trip ready, safe or complete (Decision 2). One fixed line asks the rider to test it in flight mode.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { ActionNotice } from '../card.tsx';
import type { Preview } from './kit-request.ts';
import { editor } from './editor.ts';
import { W } from '../../core/wording/en.ts';
import { isStale } from '../../core/engines/weather.ts';
import { HO } from '../../core/wording/en-handoff.ts';
import { english, TR } from '../../core/wording/en-trip.ts';
import { appTripJump, appTripPrepareHelp, TF } from '../../core/wording/en-trip-fields.ts';
import { askForHomeScreen } from '../install.ts';
import { InfoHelp } from '../info-help.tsx';
import { germanTripText } from '../language.ts';
import type { SavedStatus, Translate } from '../language.ts';
import { focusSection, reveal } from '../section-focus.ts';
import { railSignal } from '../wide/wide.ts';
import { useGermanTrip } from './gpx-words.ts';
import type { RouteLead } from './add-route.tsx';
import { BeforeYouGo, PrepBeside } from './prep.tsx';
import { labelOf, NotSaved, RunProgress, usePrepareRun } from './run.tsx';
import { savedLine } from './saved-line.ts';
import type { TripServices, TripSnapshot } from './services.ts';

/**
 * The Get ready offline step's body. `lead` is the message after a route was added (owner's item 2): it carries the step's one
 * Get ready offline button until the first run. `onRun` tells the steps a run started, so the step stays open with its result.
 */
type Props = { services: TripServices; snap: TripSnapshot; reload: () => Promise<void>; lead?: RouteLead | null; onRun?: () => void };

/**
 * The step's body; with the snapshot alone, what goes beside the folded step's Update instead: Before you leave (prep.tsx; the sweep
 * of 15 Nov 2026, finding 1). Through this component, so Trip's code in the first screen names no lazy component more.
 */
export function GetReady(props: Props | { snap: TripSnapshot; statusOnly?: true; locale?: SavedStatus; clock?: TripServices['now'] }) {
  // Keep the summary and the labels on the same clock, without re-reading a large route or fetching new data.
  const clock = 'services' in props ? props.services.now : props.clock;
  const timed = !!clock && !!props.snap.forecastTo;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!timed) return;
    const refresh = () => { if (!document.hidden) tick((n) => n + 1); };
    const timer = setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [timed]);
  const snap = timed ? { ...props.snap, now: clock() } : props.snap;
  if ('services' in props) return <Body {...props} snap={snap} />;
  if (props.statusOnly) return <>{savedLine(snap, props.locale)}<OfflineStatus snap={snap} folded /><RouteJump prepared /></>;
  return <PrepBeside snap={props.snap} />;
}

/** IndexedDB can hold a trip even when the browser hasn't installed the app's offline files. */
function OfflineStart({ say }: { say: Translate }) {
  const [active, setActive] = useState(false);
  useLayoutEffect(() => {
    let container: ServiceWorkerContainer | undefined;
    try { container = navigator.serviceWorker; } catch { return; }
    if (!container) return;
    let worker: ServiceWorker | null = null;
    const changed = () => setActive(worker?.state === 'activated');
    const follow = () => {
      worker?.removeEventListener('statechange', changed);
      worker = container.controller;
      worker?.addEventListener('statechange', changed);
      changed();
    };
    container.addEventListener('controllerchange', follow);
    follow();
    return () => {
      container.removeEventListener('controllerchange', follow);
      worker?.removeEventListener('statechange', changed);
    };
  }, []);
  return active ? null : <span class="offline-start" data-offline-start>{say(TR.appTripOfflineStart)}</span>;
}

/** A completed request isn't evidence of what is still on the device. */
function OfflineStatus({ snap, folded }: { snap: TripSnapshot; folded?: boolean }) {
  const say = useGermanTrip()?.tripText ?? english;
  const { offline, forecastTo, forecastFetchedAt, now } = snap;
  const stored = TR.appTripOfflineStored;
  const missing = TR.appTripOfflineMissing;
  const partial = TR.appTripOfflinePartial;
  const unknown = TR.appTripOfflineUnknown;
  const weather = !forecastTo ? missing : forecastTo <= now ? TR.appTripOfflineExpired
    : !forecastFetchedAt || isStale({ fetchedAt: forecastFetchedAt }, now) ? TR.appTripOfflineRefresh : stored;
  const places = !offline ? unknown : offline.coverage === 'whole' ? stored : offline.coverage === 'partial' ? partial : missing;
  const failedHours = snap.prepared?.steps.some((s) => s.step === 'hours' && !s.ok);
  const hours = !offline ? unknown : !offline.hasHours ? TR.appTripOfflineEmpty : failedHours ? partial : stored;
  if (folded) {
    const hints: ([string, string] | null)[] = [
      places !== stored && places !== missing ? [labelOf('places'), places] : null,
      [labelOf('hours'), hours],
      weather !== stored && weather !== missing ? [labelOf('weather'), weather] : null,
    ];
    return <span class="offline-short">
      {hints.map((pair) => pair && <span key={pair[0]}>{say(pair[0])} · {say(pair[1])}</span>)}
      <OfflineStart say={say} />
    </span>;
  }
  const rows = [
    ['route', W.appTripStepRoute, stored],
    ['places', labelOf('places'), places],
    ['hours', labelOf('hours'), hours],
    ['weather', labelOf('weather'), weather],
  ] as const;
  return <section class="offline-overview" aria-labelledby="offline-title" data-offline-status>
    <h3 id="offline-title">{say(TR.appTripOnDevice)}</h3>
    {places === stored && hours === stored && weather === missing &&
      <p data-offline-summary>{say('Route, places and opening hours saved. Weather unavailable.')}</p>}
    <dl>{rows.map(([key, title, state]) => (
      <div key={key} data-offline-item={key}>
        <dt>{say(title)}</dt>
        <dd data-stored={state === stored}><span aria-hidden="true">{state === stored ? '✓' : '–'}</span> {say(state)}</dd>
      </div>
    ))}</dl>
    <OfflineStart say={say} />
  </section>;
}

function RouteJump({ prepared }: { prepared: boolean }) {
  const german = useGermanTrip();
  const label = prepared ? 'Tour check and stops' : appTripJump;
  return <button type="button" class="trip-step-change trip-jump" onClick={() => focusSection('.trip-side h2')}>{german?.tripText(label) ?? label}</button>;
}

function Body({ services, snap, reload, lead = null, onRun }: Props) {
  const german = useGermanTrip();
  const say = german?.tripText ?? english;
  const run = usePrepareRun(services.prepare, reload);
  const { progress, reports } = run;
  const [dismissed, dismiss] = useState<typeof reports>(null);
  const prepareButton = useRef<HTMLButtonElement>(null);
  // While a run is going (started here, on Ahead, or before the step was folded), a tap joins it: never a second run.
  const go = (): void => {
    if (progress) return;
    if (!railSignal.value && typeof matchMedia === 'function') {
      const step = prepareButton.current?.closest('.trip-step');
      const box = step?.getBoundingClientRect();
      const bottom = document.querySelector('.tabs')?.getBoundingClientRect().top ?? window.innerHeight;
      if (box && (box.top < 0 || box.bottom > bottom)) {
        step?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      }
    }
    onRun?.();
    void run.go();
  };

  const steps = reports ?? snap.prepared?.steps ?? null;
  const failed = steps?.filter((s) => !s.ok) ?? [];
  // "Saving" is how the run ends, not data it saved; the stored record never holds it, so it isn't listed right after a run either.
  const saved = steps?.filter((s) => s.ok && s.step !== 'save') ?? [];
  const showResult = !progress && reports !== null && saved.length > 0 && !failed.some((step) => step.step === 'save');
  const savedLabels = saved.map((step) => say(labelOf(step.step))).join(', ');
  const missingLabels = failed.map((step) => say(labelOf(step.step))).join(', ');
  const result = showResult ? `${say(TR.appTripPrepSaved)}: ${savedLabels}. `
    + (missingLabels ? `${say(TR.appTripPrepMissing)}: ${missingLabels}. ` : '')
    + say(TR.appTripPrepFindResults) : '';
  const line = savedLine(snap, german ? germanTripText.value?.saved : undefined);
  const canTestOffline = !!line || showResult;
  const flightHint = <p class="tool-line">{say(W.appTripFlightMode)}</p>;
  const ask = askForHomeScreen({ userAgent: services.env.userAgent, maxTouchPoints: services.env.maxTouchPoints, platform: services.env.platform, standalone: services.env.standalone })
    && snap.prepared === null && snap.places === 0;
  const verb = snap.prepared === null && reports === null ? W.appTripGetReadyButton : failed.length > 0 ? W.appTripRetryButton : W.appTripUpdateButton;
  const button = <button ref={prepareButton} type="button" class={result && dismissed !== reports ? 'btn' : 'btn btn-primary'} onClick={go} aria-busy={progress ? 'true' : undefined}>{say(verb)}</button>;
  const leading = lead !== null && !progress && reports === null && (!run.failure || run.failure === W.appPrepRouteReplaced);
  useLayoutEffect(() => {
    if (!leading || !lead?.follow()) return;
    const button = prepareButton.current;
    const heading = button?.closest('.trip-step')?.querySelector('h2');
    if (heading) {
      heading.focus({ preventScroll: true });
      reveal(heading, button);
    }
  }, [lead, leading]);

  return (
    <div data-getready lang={german ? 'de' : 'en'}>
      {!progress && snap.trip && !leading ? <OfflineStatus snap={snap} /> : null}
      <div class={leading ? 'trip-added' : undefined} data-added={leading ? '' : undefined}>
        {leading ? <p role="status">{lead.text}</p> : null}
        <div class="with-info">
          {button}
          <InfoHelp title={say(appTripPrepareHelp)} closeLabel={german?.words.closeHelp}>
            <p>{say(TR.appTripPrepareLine)}</p>
            {canTestOffline ? null : flightHint}
            {line ? null : <p>{say(TF.appTripNothingSaved)}</p>}
            {snap.storageMb !== null ? <p>{say(TF.appTripStorage('%1')).replace('%1', () => String(snap.storageMb))}</p> : null}
            {!progress && saved.length > 0 ? <p>{say(TF.appTripStepsOk)}: {savedLabels}.</p> : null}
          </InfoHelp>
        </div>
      </div>
      {ask ? <p class="notice">{say(TR.appTripIphoneAsk)}</p> : null}
      <RunProgress run={run} showPartialNotice={!showResult} say={say} />
      <p class="visually-hidden" role="status">{result}</p>
      {result && dismissed !== reports ? (
        <aside class="action-notice trip-prepare-result" data-prepare-result>
          <p>{result}</p>
          <div class="row">
            <a class="btn btn-primary" href="#/ahead">{say(W.appTripOpenAhead)}</a>
            <button type="button" class="btn" onClick={() => { dismiss(reports); prepareButton.current?.focus(); }}>{say(W.appAheadClose)}</button>
          </div>
        </aside>
      ) : null}
      {!progress && snap.trip && leading ? <OfflineStatus snap={snap} /> : null}
      {progress ? null : <NotSaved failed={failed} say={say} />}
      {line ? <p class="tool-line">{line}</p> : null}
      {canTestOffline ? flightHint : null}
      <RouteJump prepared={canTestOffline} />
      <BeforeYouGo snap={snap} />
    </div>
  );
}

const PackingList = editor(() => import('./packing-list.tsx').then((m) => m.PackingList));
const Kit = editor(() => import('./kit.tsx').then(m => m.Kit));

/** The trip's own checklist works independently of the Contract 2 planner handoff. */
export function PlanBags({ handOff, say, snap, children }: {
  handOff: TripServices['handOff']; say: Translate; snap: TripSnapshot; children: ComponentChildren;
}) {
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [opened, open] = useState(false);
  const [preview, show] = useState<Preview>();
  const [revision, refresh] = useState(0);
  const german = useGermanTrip();
  const trip = snap.trip;
  return <>
    {trip && handOff && <Kit revision={revision} onPreview={show} key={trip.journey?.id ?? trip.route.id} trip={trip} now={snap.now} say={say} german={!!german} />}
    {trip && <details data-packlist onToggle={(e) => open(e.currentTarget.open)}>
      <summary class="btn linky">{say('Automatic packing list')}</summary>
      {opened && <PackingList key={trip.route.id + '/' + trip.route.hash + '/' + trip.departureDate + JSON.stringify(trip.journey)}
        trip={trip} now={snap.now} say={say} lang={german ? 'de' : 'en'} preview={preview}
        refresh={() => { show(undefined); refresh(n => n + 1); }} />}
    </details>}
    <details data-planner-options>
      <summary class="btn linky">{german ? 'Weitere Planungsoptionen' : 'More planning options'}</summary>
      {handOff && <div data-handoff>
        <div class="with-info">
          <button type="button" class="btn linky" disabled={busy} onClick={async () => {
            setBusy(true);
            setReason(null);
            const out = await handOff().catch(() => undefined);
            setBusy(false);
            if (!out?.ok) setReason(out?.reason ?? HO.appHandoffFailed);
          }}>{say(busy ? W.appLazyLoading : HO.appHandoffButton)}</button>
          <InfoHelp title={say(HO.appHandoffHelp)} closeLabel={say(W.appAheadClose)}><p>{say(HO.appHandoffNote)}</p></InfoHelp>
        </div>
        {reason ? <p class="notice" role="alert">{say(reason)}<ActionNotice text={say(reason)} error /></p> : null}
      </div>}
      {children}
    </details>
  </>;
}
