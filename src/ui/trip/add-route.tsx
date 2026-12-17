// Add a route on Trip (spec section 3.3): a GPX file (chosen, or dropped anywhere on Trip), or Plan from A to B; a second route asks
// before it replaces the first. A chunk of its own, shown in the open Route step.
import { focusSection } from '../section-focus.ts';
import { useEffect, useRef, useState } from 'preact/hooks';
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
import { englishGpx, useGermanTrip } from './gpx-words.ts';
import { lineKey } from './model.ts';
import { PlanAB } from './plan.tsx';
import { routeFromGpx } from './read-gpx.ts';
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

/** `onAdded`: a route was added or replaced, with the message that goes on to the next step (owner's item 2). */
export function AddRoute({ services, snap, reload, onAdded, dropped, onDropTaken }: {
  services: TripServices; snap: TripSnapshot | null; reload: () => Promise<void>; onAdded: (said: string | null) => void;
  /** A file dropped anywhere on Trip (spec 3.8), read as if it had been chosen here, once: `onDropTaken` lets it go. */
  dropped: File | 'unreadable' | null; onDropTaken: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [pending, setPending] = useState<RouteChoice | null>(null);
  const [savedOpen, setSavedOpen] = useState(false);
  const [saved, setSaved] = useState<SavedRouteSummary[] | 'failed' | null>(null);
  const [round, setRound] = useState(0);
  const asking = useRef<HTMLHeadingElement>(null);
  const old = snap?.trip ?? null;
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
  useEffect(() => { if (pending) asking.current?.focus(); }, [pending]);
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

  const commit = async (found: RouteChoice): Promise<void> => {
    setBusy(true);
    setPending(null);
    try {
      const out = await services.addRoute(found, old?.route ?? null);
      await reload();
      setRound((n) => n + 1);
      if (out.kind === 'same') setSaid(words.appTripSameRoute);
      else if (out.kind === 'stops') {
        onAdded(null); // The earlier import message had the previous count.
        setSaid(`${say('Stops updated.')} ${stopNote(found)}`);
      } else {
        const previousFocus = document.activeElement;
        const note = found.route.source === 'gpx' ? ` ${stopNote(found)}` : '';
        const next = words.appTripNextGetReady;
        onAdded(out.kind === 'added' ? `${words.appTripAdded(out.name)}${note} ${next}`
          : `${out.dateNotSaved ? words.appTripReplacedNoDate(out.name) : words.appTripReplaced(out.name)} ${next}${note}`);
        requestAnimationFrame(() => {
          // A newer interaction, such as Remove trip, may already have moved the focus.
          if (document.activeElement === previousFocus || document.activeElement === document.body) {
            focusSection('[data-step="getready"][data-open] h2');
          }
        });
      }
    } catch (e) {
      refused(reasonOf(e));
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (input: HTMLInputElement): Promise<void> => {
    await read(input.files?.[0]);
    try { input.value = ''; } catch { /* a file input that won't be cleared */ }
  };
  // Taken once: a replace cancelled now does not come back with the next Change.
  useEffect(() => { if (dropped) { onDropTaken(); void read(dropped); } }, [dropped]);

  const chooseRoute = async (found: RouteChoice): Promise<void> => {
    // A route that cannot be read leaves an open question as it was.
    setPending(null);
    if (old && sameLine(old.route, found.route) && (!found.route.gpxStops?.length || sameStops(old.route.gpxStops, found.route.gpxStops))) {
      setSaid(found.route.source === 'gpx' ? `${words.appTripSameRoute} ${stopNote(found)}` : words.appTripSameRoute);
    } else if (old) setPending(found);
    else await commit(found);
  };

  const read = async (file: File | 'unreadable' | undefined): Promise<void> => {
    setError(null);
    setSaid(null);
    if (!file) return;
    if (file === 'unreadable') { refused(words.appTripFileFailed); return; }
    setBusy(true);
    try {
      if (file.size > GPX_MAX_BYTES) throw new GpxError('too-large', W.routeGpxTooLarge);
      await chooseRoute(await routeFromGpx(await file.text(), file.name, services.parseXml));
    } catch (e) {
      refused(e instanceof GpxError ? german?.errors[e.reason] ?? e.message : words.appTripFileFailed);
    } finally {
      setBusy(false);
    }
  };

  const openSaved = async (savedId: string): Promise<void> => {
    setError(null);
    setSaid(null);
    setBusy(true);
    try {
      const route = await readSavedRoute(savedId);
      await chooseRoute({ route, savedId, hadHeights: route.points.every((p) => p.ele !== null) });
    } catch (e) {
      refused(reasonOf(e));
    } finally {
      setBusy(false);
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
          <div class="with-info">
            <label class="btn btn-primary file-pick">
              {words.appTripPickGpx}
              <input type="file" aria-describedby={android ? 'gpx-meaning gpx-android' : 'gpx-meaning'} accept={android ? '.gpx,application/gpx+xml,application/x-gpx+xml,application/xml,text/xml' : undefined} onChange={(e) => void onFile(e.currentTarget)} />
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
          <p class="muted" id="gpx-meaning">{words.appTripGpxMeaning}</p>
          {android ? (
            <>
              <p class="muted" id="gpx-android">{words.android}</p>
              <label class="btn file-pick">
                {words.browse}
                <input type="file" onChange={(e) => void onFile(e.currentTarget)} />
              </label>
            </>
          ) : null}
          <p class="muted trip-route-or">{words.appTripRouteOr}</p>
          <PlanAB key={`${round} ${old && lineKey(old.route)}`} services={services} ends={ends} under={!!old} words={words} lang={lang} onRoute={async (found) => { if (old) setPending(found); else await commit(found); }} />
          <div class="trip-saved-routes">
            <button type="button" class="btn trip-ab-toggle" aria-expanded={savedOpen} onClick={() => { setSaved(null); setSavedOpen(!savedOpen); }}>
              {words.appTripSavedRoutes}
            </button>
            {savedOpen && (saved === 'failed' ? <p role="alert">{words.appTripSavedRoutesFailed}<ActionNotice text={words.appTripSavedRoutesFailed} error /></p>
              : saved === null ? <p role="status">{words.appTripReading}</p>
              : saved.length === 0 ? <p class="muted">{words.appTripSavedRoutesEmpty}</p>
              : <ul class="hits" aria-label={words.appTripSavedRoutes}>
                {saved.map(({ id, name, lengthKm }) => <li key={id}>
                  <button type="button" class="btn hit" disabled={busy} onClick={() => void openSaved(id)}>
                    <span class="hit-name">{name}</span>
                    <span class="hit-line">{W.appTripDistance(showKm(lengthKm))}</span>
                  </button>
                </li>)}
              </ul>)}
          </div>
          {busy ? <p role="status">{words.appTripReading}</p> : null}
          {error ? <p class="notice" role="alert">{error}<ActionNotice text={error} error /></p> : null}
          {said ? <p role="status">{said}<ActionNotice text={said} /></p> : null}
          {pending && old ? (
            <div class="notice" role="alertdialog" aria-labelledby="trip-replace-title" data-replace>
              <h3 id="trip-replace-title" tabIndex={-1} ref={asking}>{updatingStops ? say('Update personal stops?') : words.appTripReplaceTitle}</h3>
              <p>{updatingStops ? say('Only the stop list will be replaced. Your trip and offline data stay saved.')
                : words.appTripReplaceBody(old.route.name, pending.route.name, showKm(pending.route.lengthKm))}</p>
              {pending.route.source === 'gpx' ? <p>{stopNote(pending)}</p> : null}
              <div class="row">
                <button type="button" class="btn btn-primary" onClick={() => void commit(pending)}>{updatingStops ? say('Update stops') : words.appTripReplaceYes}</button>
                <button type="button" class="btn" onClick={() => setPending(null)}>{words.appTripReplaceCancel}</button>
              </div>
            </div>
          ) : null}
        </div>
      </section>
    </>
  );
}
