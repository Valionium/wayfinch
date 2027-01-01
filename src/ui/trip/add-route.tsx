// Add a route on Trip (spec section 3.3): a GPX file (chosen, or dropped anywhere on Trip), or Plan from A to B; a second route asks
// before it replaces the first. A chunk of its own, shown in the open Route step.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { rideRequest, type RideRequest } from './inspect.ts';
import { GPX_MAX_BYTES, GpxError } from '../../core/route/gpx.ts';
import { sameStops } from '../../core/route/personal-stops.ts';
import type { Route } from '../../core/types.ts';
import { showKm, W } from '../../core/wording/en.ts';
import { AB } from '../../core/wording/en-plan.ts';
import type { FoundPlace } from '../../data/routing.ts';
import { listSavedRoutes, readSavedRoute } from '../../store/saved-routes.ts';
import type { SavedRouteSummary } from '../../store/saved-routes.ts';
import { sameLine } from '../../store/trip.ts';
import { ActionNotice } from '../card.tsx';
import { InfoHelp } from '../info-help.tsx';
import { fillText } from '../language.ts';
import type { IncomingGpx } from '../nav.ts';
import { englishGpx, useGermanTrip } from './gpx-words.ts';
import { lineKey } from './model.ts';
import { PlanAB } from './plan.tsx';
import { Example } from './example.tsx';
import { routeFromGpx, type GpxStep } from './read-gpx.ts';
import { reveal, watchInteraction } from '../section-focus.ts';
import { reasonOf } from './services.ts';
import type { RouteChoice, TripServices, TripSnapshot } from './services.ts';

/**
 * The two towns of a route planned from A to B (the owner's ruling B of 15 Nov 2026, TRIP-ROUTE-KEPT). Nothing more is stored (the
 * coordinator's ruling the same day), so their names come from the route's name, parted where AB.appAbName joins them and only when
 * that gives exactly two, and their points are the route's first and last; nothing else is guessed ("where" stays empty; `source`
 * only says which credit a list of hits carries, never shown for a place already chosen). null for a GPX route or another name.
 */
export function routeEnds(route: Route): { from: FoundPlace; to: FoundPlace } | null {
  const parts = route.name.split(AB.appAbName('', ''));
  const names = parts.length === 1 ? route.name.split(' to ') : parts;
  if (route.source !== 'planned' || names.length !== 2 || !names[0] || !names[1]) return null;
  const end = (name: string, at: Route['points'][number]): FoundPlace => ({ name, where: '', lat: at.lat, lon: at.lon, source: 'osm' });
  return { from: end(names[0], route.points[0]!), to: end(names[1], route.points[route.points.length - 1]!) };
}

/** The next step is lazy. Only follow the import once its actual button has rendered. */
export type RouteLead = { back?: string; text: string; id: string; name: string; follow: () => boolean };

export function AddRoute({ services, snap, reload, onAdded, dropped, onDropTaken }: {
  services: TripServices; snap: TripSnapshot | null; reload: () => Promise<void>; onAdded: (lead: RouteLead | null) => void;
  /** A file dropped anywhere on Trip (spec 3.8), read as if it had been chosen here, once: `onDropTaken` lets it go. */
  dropped: IncomingGpx | null; onDropTaken: () => void;
}) {
  const [busy, setBusy] = useState<'reading' | 'saving' | GpxStep | null>(null);
  const request = useRef(0);
  const writing = useRef(false);
  const follow = useRef<() => boolean>(() => true);
  const opener = useRef<HTMLElement | null>(null);
  const pendingOpener = useRef<HTMLElement | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const savedBox = useRef<HTMLDivElement>(null);
  const savedFollow = useRef<(() => boolean) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string>();
  const [said, setSaid] = useState<string | null>(null);
  const [pending, setPending] = useState<RouteChoice | null>(null);
  const [savedOpen, setSavedOpen] = useState(false);
  const [saved, setSaved] = useState<SavedRouteSummary[] | 'failed' | null>(null);
  const [round, setRound] = useState(0);
  const [ride, draft] = useState<RideRequest>();
  const incoming = rideRequest.value;
  const asking = useRef<HTMLHeadingElement>(null);
  const old = snap?.trip ?? null;
  const route = old?.route ?? null;
  const previous = useRef(route);
  const german = useGermanTrip();
  const lang = german ? 'de' : 'en';
  const words = german?.words ?? englishGpx;
  const say = german?.tripText ?? fillText;
  const updatingStops = !!(old && pending && sameLine(old.route, pending.route));
  const stopNote = ({ route, skippedStops }: RouteChoice): string => {
    const n = route.gpxStops?.length ?? 0;
    const note = n ? say(n === 1 ? '1 personal stop.' : '%1 personal stops.', n)
      : say('No personal stops in this GPX.');
    return skippedStops ? `${note} ${say('Skipped %1 invalid or excess stops.', skippedStops)}` : note;
  };
  const android = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
  // A file, a saved route and a planned route are competing choices. Only the latest
  // read may reach the store. Once a write has started it must finish atomically.
  useLayoutEffect(() => () => { request.current++; }, []);
  useLayoutEffect(() => {
    // A storage event can update the active trip while a replacement is being
    // read or confirmed. A new elevation lookup alone is still the same ride.
    const before = previous.current;
    previous.current = route;
    if (writing.current || before === route || (before && route && before.name === route.name &&
        sameLine(before, route) && sameStops(before.gpxStops, route.gpxStops))) return;
    request.current++;
    setPending(null);
    setSaid(null);
    setRefusal(undefined);
    setError(pending || busy ? say(W.appStoreChangedElsewhere) : null);
    setBusy(null);
    draft(undefined);
    setRound((n) => n + 1);
  }, [route]);
  const begin = (source: HTMLElement | null, reading: boolean) => {
    if (writing.current) return null;
    const mine = ++request.current;
    follow.current = watchInteraction();
    opener.current = source;
    if (!reading) setPending(null);
    setRefusal(undefined);
    setError(null);
    setSaid(null);
    setBusy(reading ? 'reading' : null);
    return () => request.current === mine;
  };
  useLayoutEffect(() => {
    if (!incoming || !snap || writing.current) return;
    rideRequest.value = undefined;
    begin(null, false);
    draft(incoming);
    setRound(n => n + 1);
  }, [incoming, snap, busy]);
  useLayoutEffect(() => {
    if (!pending) return;
    pendingOpener.current = opener.current;
    if (follow.current()) {
      asking.current?.focus({ preventScroll: true });
      reveal(asking.current?.parentElement ?? null);
    }
  }, [pending]);
  // The temporary notice can cover the picker after Imported GPX tracks was closed.
  useLayoutEffect(() => {
    if ((!error && !said) || !follow.current()) return;
    const button = opener.current?.closest('.file-pick')?.getBoundingClientRect();
    const notice = document.querySelector('[data-add-route] .action-notice')?.getBoundingClientRect();
    if (button && notice && button.bottom > notice.top && button.top < notice.bottom) {
      window.scrollBy({ top: button.top - notice.bottom - 8, behavior: 'instant' });
    }
  }, [error, said]);
  useLayoutEffect(() => {
    if (!savedOpen || saved === null || !savedFollow.current?.()) return;
    savedFollow.current = null;
    reveal(savedBox.current?.querySelector<HTMLElement>('.hit, p') ?? null);
  }, [savedOpen, saved]);
  useEffect(() => {
    if (!savedOpen) return;
    let active = true;
    void listSavedRoutes().then(
      (routes) => { if (active) setSaved(routes); },
      () => { if (active) setSaved('failed'); },
    );
    return () => { active = false; };
  }, [savedOpen, snap]);

  const refused = (message: string): void => setError(old ? `${message} ${words.appTripUnchanged}` : message);

  const cancel = (): void => {
    if (busy) return;
    const target = pendingOpener.current?.isConnected ? pendingOpener.current : picker.current;
    setPending(null);
    target?.focus({ preventScroll: true });
    reveal(target?.closest<HTMLElement>('.file-pick') ?? target);
  };

  const commit = async (found: RouteChoice): Promise<void> => {
    if (writing.current) return;
    writing.current = true;
    const unmoved = pending ? watchInteraction() : follow.current;
    setBusy('saving');
    setError(null);
    setPending(null);
    try {
      const out = await services.addRoute(found, old?.route ?? null);
      // The next snapshot reflects our own change, even when it renders
      // after the write has finished. Preserve the stop update confirmation.
      if (out.kind !== 'same') previous.current = out.kind === 'stops' && old
        ? { ...old.route, gpxStops: found.route.gpxStops } : found.route;
      draft(undefined);
      await reload();
      setRound((n) => n + 1);
      if (out.kind === 'same') setSaid(words.appTripSameRoute);
      else if (out.kind === 'stops') {
        onAdded(null); // The earlier import message had the previous count.
        setSaid(`${say('Stops updated.')} ${stopNote(found)}`);
      } else {
        const note = found.route.source === 'gpx' ? ` ${stopNote(found)}` : '';
        const next = words.appTripNextGetReady;
        const text = out.kind === 'added' ? `${words.appTripAdded(out.name)}${note} ${next}`
          : `${out.dateNotSaved ? words.appTripReplacedNoDate(out.name) : words.appTripReplaced(out.name)} ${next}${note}`;
        let first = true;
        onAdded({ text, back: out.dateNotSaved ? undefined : found.ride?.back, id: found.route.id, name: out.name, follow: () => {
          if (!first) return false;
          first = false;
          return unmoved();
        } });
      }
    } catch (e) {
      refused(reasonOf(e));
    } finally {
      writing.current = false;
      setBusy(null);
    }
  };

  const onFile = (input: HTMLInputElement): void => {
    const file = input.files?.[0];
    if (!file) return;
    try { input.value = ''; } catch { /* a file input that won't be cleared */ }
    void read(file, input);
  };
  // Taken once: a replace cancelled now does not come back with the next Change.
  useLayoutEffect(() => { if (dropped) { onDropTaken(); void read(dropped); } }, [dropped]);

  const chooseRoute = async (found: RouteChoice): Promise<void> => {
    // A route that cannot be read leaves an open question as it was.
    setPending(null);
    if (old && sameLine(old.route, found.route) && (!found.route.gpxStops?.length || sameStops(old.route.gpxStops, found.route.gpxStops))) {
      setSaid(found.skippedStops ? `${words.appTripSameRoute} ${stopNote(found)}` : words.appTripSameRoute);
    } else if (old) setPending(found);
    else await commit(found);
  };

  const read = async (incoming: IncomingGpx, source = picker.current): Promise<void> => {
    const current = begin(source, true);
    if (!current) return;
    try {
      const file = await incoming;
      if (!current()) return;
      if (file === 'unreadable') { refused(words.appTripFileFailed); return; }
      if (file.size > GPX_MAX_BYTES) throw new GpxError('too-large', W.routeGpxTooLarge);
      const text = await file.text();
      if (!current()) return;
      // Paint before XML parsing and profile work. Between point batches let
      // the browser handle taps and abandon superseded files before continuing.
      const progress = async (step: GpxStep) => {
        setBusy(step);
        if (typeof step !== 'number' && document.visibilityState === 'visible') {
          await new Promise<number>((resolve) => requestAnimationFrame(resolve));
        }
        // Avoid the minimum delay of nested timers on long tracks where the browser supports yielding.
        if (typeof step === 'number' && typeof globalThis.scheduler?.yield === 'function') await scheduler.yield();
        else await new Promise<void>((resolve) => setTimeout(resolve, 0));
        if (!current()) throw new DOMException('Superseded', 'AbortError');
      };
      const found = await routeFromGpx(text, file.name, services.parseXml, file.size >= 128 * 1024 ? progress : undefined);
      if (current()) await chooseRoute(found);
    } catch (e) {
      if (current()) {
        if (e instanceof GpxError) setRefusal('gpx-' + e.reason);
        refused(e instanceof GpxError ? german?.errors[e.reason] ?? e.message : words.appTripFileFailed);
      }
    } finally {
      if (current()) setBusy(null);
    }
  };

  const openSaved = async (savedId: string, button: HTMLButtonElement): Promise<void> => {
    const current = begin(button, true);
    if (!current) return;
    try {
      const route = await readSavedRoute(savedId);
      if (current()) await chooseRoute({ route, savedId, hadHeights: route.points.every((p) => p.ele !== null) });
    } catch (e) {
      if (current()) refused(reasonOf(e));
    } finally {
      if (current()) setBusy(null);
    }
  };

  // With a trip, the route that is kept comes first, then the form for another (TRIP-ROUTE-KEPT); nothing changes until one is added.
  const ends = old ? routeEnds(old.route) : null;
  return (
    <>
      {old ? <p lang={lang} data-route-kept>{words.appTripRouteKept(ends ? `${ends.from.name} → ${ends.to.name}` : old.route.name)}</p> : null}
      <section lang={lang} aria-label={old ? undefined : words.appTripAddTitle} aria-labelledby={old ? 'trip-another' : undefined}>
        {old ? <h3 id="trip-another">{words.appTripReplaceHeading}</h3> : null}
        <div data-add-route>
          <p class="muted" id="gpx-meaning">{words.appTripGpxMeaning}</p>
          <div class="with-info route-file">
            <label class="btn file-pick">
              {words.appTripPickGpx}
              <input ref={picker} type="file" disabled={busy === 'saving'} aria-describedby={android ? 'gpx-meaning gpx-android' : 'gpx-meaning'} accept={android ? '.gpx,application/gpx+xml,application/x-gpx+xml,application/xml,text/xml' : undefined} onChange={(e) => onFile(e.currentTarget)} />
            </label>
            <InfoHelp title={words.appTripGpxHelp} closeLabel={words.closeHelp}>
              <p data-choose-hint>{words.appTripChooseHint}</p>
              <p>{words.appTripGpxHint}</p>
              <ul>
                <li>
                  {words.appTripGpxKomoot} {words.appTripGpxKomootRegion}{' '}
                  <a href={`https://support.komoot.com/hc/${lang === 'de' ? 'de' : 'en-us'}/articles/10115477099674`} target="_blank" rel="noreferrer">{words.appTripGpxKomootHelp}</a>
                </li>
                <li>{words.appTripGpxStrava}</li>
                <li>{words.appTripGpxRideWithGps}</li>
              </ul>
              <p>{words.appTripGpxFind}</p>
              <p>{words.appTripGpxImport}</p>
            </InfoHelp>
          </div>
          {busy ? <p class="route-reading" role="status">
            {busy === 'saving' ? words.appTripSavingRoute
              : busy === 'checking' ? words.appTripCheckingGpx
                : busy === 'profile' ? words.appTripCalculatingGpx
                  : typeof busy === 'number' ? <>{words.appTripCheckedPoints} <span aria-hidden="true">{busy.toLocaleString(lang)}</span></>
                    : words.appTripReading}
          </p> : null}
          {android ? (
            <>
              <p class="muted" id="gpx-android">{words.android}</p>
              <label class="btn file-pick">
                {words.browse}
                <input type="file" disabled={busy === 'saving'} onChange={(e) => onFile(e.currentTarget)} />
              </label>
            </>
          ) : null}
          <p class="muted trip-route-or" id="ab-meaning">{words.appTripRouteOr}</p>
          <PlanAB ride={ride} snap={snap} key={`${round} ${old && lineKey(old.route)}`} services={services} ends={ends} under={!!old} words={words} lang={lang}
            beginPlan={() => begin(document.querySelector('[data-plan-ab] .btn-primary'), false)}
            onRoute={async (found) => { const choice = { ...found, ride }; if (old) setPending(choice); else await commit(choice); }} />
          <div class="trip-saved-routes" ref={savedBox}>
            <button type="button" class="btn trip-ab-toggle" aria-expanded={savedOpen} onClick={() => { savedFollow.current = watchInteraction(); setSaved(null); setSavedOpen(!savedOpen); }}>
              {words.appTripSavedRoutes}
            </button>
            {savedOpen && (saved === 'failed' ? <p role="alert">{words.appTripSavedRoutesFailed}<ActionNotice text={words.appTripSavedRoutesFailed} error /></p>
              : saved === null ? <p role="status">{words.appTripReading}</p>
              : saved.length === 0 ? <p class="muted">{words.appTripSavedRoutesEmpty}</p>
              : <ul class="hits" aria-label={words.appTripSavedRoutes}>
                {saved.map(({ id, name, lengthKm }) => <li key={id}>
                  <button type="button" class="btn hit" disabled={busy === 'saving'} onClick={(e) => void openSaved(id, e.currentTarget)}>
                    <span class="hit-name">{name}</span>
                    <span class="hit-line">{W.appTripDistance(showKm(lengthKm))}</span>
                  </button>
                </li>)}
              </ul>)}
          </div>
          {!old && <Example de={!!german} />}
          {error ? <p class="notice" role="alert" data-gpx-refusal={refusal}>{error}<ActionNotice text={error} error /></p> : null}
          {said ? <p role="status">{said}<ActionNotice text={said} /></p> : null}
          {pending && old ? (
            <div class="notice" role="alertdialog" aria-labelledby="trip-replace-title" data-replace
              onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); cancel(); } }}>
              <h3 id="trip-replace-title" tabIndex={-1} ref={asking}>{updatingStops ? say('Update personal stops?') : words.appTripReplaceTitle}</h3>
              <p>{updatingStops ? say('Only the stop list will be replaced. Your trip and offline data stay saved.')
                : words.appTripReplaceBody(old.route.name, pending.route.name, german ? showKm(pending.route.lengthKm).replace('.', ',') : showKm(pending.route.lengthKm),
                  pending.ride?.date ?? (german ? 'heute' : 'today'))}</p>
              {pending.route.source === 'gpx' ? <p>{stopNote(pending)}</p> : null}
              <div class="row">
                <button type="button" class="btn btn-primary" disabled={!!busy} onClick={() => void commit(pending)}>{updatingStops ? say('Update stops') : words.appTripReplaceYes}</button>
                <button type="button" class="btn" disabled={!!busy} onClick={cancel}>{words.appTripReplaceCancel}</button>
              </div>
            </div>
          ) : null}
        </div>
      </section>
    </>
  );
}
