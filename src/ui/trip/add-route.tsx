// Add a route on Trip (spec section 3.3): a GPX file (chosen, or dropped anywhere on Trip), or Plan from A to B; a second route asks
// before it replaces the first. A chunk of its own, shown in the open Route step.
import { useEffect, useRef, useState } from 'preact/hooks';
import { GPX_MAX_BYTES, GpxError } from '../../core/route/gpx.ts';
import type { Route } from '../../core/types.ts';
import { showKm, W } from '../../core/wording/en.ts';
import { AB } from '../../core/wording/en-plan.ts';
import { TR } from '../../core/wording/en-trip.ts';
import { TF } from '../../core/wording/en-trip-fields.ts';
import type { FoundPlace } from '../../data/routing.ts';
import { listSavedRoutes, readSavedRoute } from '../../store/saved-routes.ts';
import type { SavedRouteSummary } from '../../store/saved-routes.ts';
import { sameLine } from '../../store/trip.ts';
import { ActionNotice } from '../card.tsx';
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
  const names = route.name.split(AB.appAbName('', ''));
  if (route.source !== 'planned' || names.length !== 2 || !names[0] || !names[1]) return null;
  const end = (name: string, at: Route['points'][number]): FoundPlace => ({ name, where: '', lat: at.lat, lon: at.lon, source: 'osm' });
  return { from: end(names[0], route.points[0]!), to: end(names[1], route.points[route.points.length - 1]!) };
}

/** `onAdded`: a route was added or replaced, with the message that goes on to the next step (owner's item 2). */
export function AddRoute({ services, snap, reload, onAdded, dropped, onDropTaken }: {
  services: TripServices; snap: TripSnapshot | null; reload: () => Promise<void>; onAdded: (said: string) => void;
  /** A file dropped anywhere on Trip (spec 3.8), read as if it had been chosen here, once: `onDropTaken` lets it go. */
  dropped: File | null; onDropTaken: () => void;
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

  const refused = (message: string): void => setError(old ? `${message} ${TR.appTripUnchanged}` : message);

  const commit = async (found: RouteChoice): Promise<void> => {
    setBusy(true);
    setPending(null);
    try {
      const out = await services.addRoute(found, old?.route ?? null);
      setRound((n) => n + 1);
      if (out.kind === 'same') setSaid(TF.appTripSameRoute);
      else onAdded(`${out.kind === 'added' ? TF.appTripAdded(out.name) : out.dateNotSaved ? TF.appTripReplacedNoDate(out.name) : TF.appTripReplaced(out.name)} ${TF.appTripNextGetReady}`);
      await reload();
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
    if (old && sameLine(old.route, found.route)) setSaid(TF.appTripSameRoute);
    else if (old) setPending(found);
    else await commit(found);
  };

  const read = async (file: File | undefined): Promise<void> => {
    setError(null);
    setSaid(null);
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > GPX_MAX_BYTES) throw new GpxError('too-large', W.routeGpxTooLarge);
      await chooseRoute(await routeFromGpx(await file.text(), file.name, services.parseXml));
    } catch (e) {
      refused(e instanceof GpxError ? e.message : TR.appTripFileFailed);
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
      {old ? <p data-route-kept>{TF.appTripRouteKept(ends ? `${ends.from.name} → ${ends.to.name}` : old.route.name)}</p> : null}
      <section aria-label={old ? undefined : TF.appTripAddTitle} aria-labelledby={old ? 'trip-another' : undefined}>
        {old ? <h3 id="trip-another">{TF.appTripReplaceHeading}</h3> : null}
        <p class="muted" data-choose-hint>{TR.appTripChooseHint}</p>
        <div data-add-route>
          <label class="btn btn-primary file-pick">
            {TF.appTripPickGpx}
            {/* No accept list (owner's iPhone check, 6 Nov 2026): iOS turns it into its own file types, has none for .gpx and greys
                every GPX file out. Any file can be chosen; routeFromGpx refuses what is not a GPX, in words. */}
            <input type="file" onChange={(e) => void onFile(e.currentTarget)} />
          </label>
          <p class="muted">{TR.appTripGpxHint}</p>
          <details class="trip-gpx-help">
            <summary>{TR.appTripGpxHelp}</summary>
            <p>{TR.appTripGpxMeaning}</p>
            <ul>
              <li>{TR.appTripGpxKomoot}</li>
              <li>{TR.appTripGpxStrava}</li>
              <li>{TR.appTripGpxRideWithGps}</li>
            </ul>
            <p>{TR.appTripGpxFind}</p>
            <p>{TR.appTripGpxImport}</p>
          </details>
          <div class="trip-saved-routes">
            <button type="button" class="btn" aria-expanded={savedOpen} onClick={() => { setSaved(null); setSavedOpen(!savedOpen); }}>
              {TR.appTripSavedRoutes}
            </button>
            {savedOpen && (saved === 'failed' ? <p role="alert">{TR.appTripSavedRoutesFailed}<ActionNotice text={TR.appTripSavedRoutesFailed} error /></p>
              : saved === null ? <p role="status">{TF.appTripReading}</p>
              : saved.length === 0 ? <p class="muted">{TR.appTripSavedRoutesEmpty}</p>
              : <ul class="hits" aria-label={TR.appTripSavedRoutes}>
                {saved.map(({ id, name, lengthKm }) => <li key={id}>
                  <button type="button" class="btn hit" disabled={busy} onClick={() => void openSaved(id)}>
                    <span class="hit-name">{name}</span>
                    <span class="hit-line">{W.appTripDistance(showKm(lengthKm))}</span>
                  </button>
                </li>)}
              </ul>)}
          </div>
          {busy ? <p role="status">{TF.appTripReading}</p> : null}
          {error ? <p class="notice" role="alert">{error}<ActionNotice text={error} error /></p> : null}
          {said ? <p role="status">{said}<ActionNotice text={said} /></p> : null}
          {pending && old ? (
            <div class="notice" role="alertdialog" aria-labelledby="trip-replace-title" data-replace>
              <h3 id="trip-replace-title" tabIndex={-1} ref={asking}>{TR.appTripReplaceTitle}</h3>
              <p>{TF.appTripReplaceBody(old.route.name, pending.route.name, showKm(pending.route.lengthKm))}</p>
              <div class="row">
                <button type="button" class="btn btn-primary" onClick={() => void commit(pending)}>{TF.appTripReplaceYes}</button>
                <button type="button" class="btn" onClick={() => setPending(null)}>{TF.appTripReplaceCancel}</button>
              </div>
            </div>
          ) : null}
          <p class="muted trip-route-or">{TR.appTripRouteOr}</p>
          <PlanAB key={`${round} ${old && lineKey(old.route)}`} services={services} ends={ends} under={!!old} onRoute={async (found) => { if (old) setPending(found); else await commit(found); }} />
        </div>
      </section>
    </>
  );
}
