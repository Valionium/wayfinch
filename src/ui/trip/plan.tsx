// Plan from A to B (spec section 7.1): two place searches, then a bike router. Only the words typed go to a place search and only
// the two chosen points go to a router (the note below says so). If no bike router answers, it asks for a GPX file instead.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { GpxError } from '../../core/route/gpx.ts';
import type { Route } from '../../core/types.ts';
import { AB } from '../../core/wording/en-plan.ts';
import { joinRide, planRoute, searchPlace } from '../../data/routing.ts';
import type { FoundPlace } from '../../data/routing.ts';
import { InfoHelp } from '../info-help.tsx';
import type { AppLanguage } from '../language.ts';
import { GeoNamesCredit, OsmCredit } from './credit.tsx';
import { englishGpx, germanGpx } from './gpx-words.ts';
import type { RouteEntryWords } from './gpx-words.ts';
import { routeFromPoints } from './read-gpx.ts';
import { reveal, watchInteraction } from '../section-focus.ts';
import type { RouteChoice, TripServices, TripSnapshot } from './services.ts';
import { JourneyPreview } from './journey-preview.tsx';

type Slot = 'from' | 'to';

/** The one hint under Start and End, which both fields name as their description (sweep of 14 Nov 2026, #8). */
const HINT_ID = 'ab-hint';

function PlaceChoice({ id, label, words, services, chosen, onChoose, initial }: {
  initial?: string;
  id: string; label: string; words: RouteEntryWords;
  services: TripServices; chosen: FoundPlace | null; onChoose: (place: FoundPlace | null) => void;
}) {
  const [text, setText] = useState(initial ?? '');
  const [hits, setHits] = useState<FoundPlace[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLDivElement>(null);
  const request = useRef<symbol | null>(null);
  const unmoved = useRef<(() => boolean) | null>(null);
  useLayoutEffect(() => () => { request.current = null; }, []);
  useLayoutEffect(() => {
    if ((!hits && !problem) || !unmoved.current?.() || field.current?.closest('[hidden]')) return;
    reveal(field.current?.querySelector<HTMLElement>('.hit, [role="alert"]') ?? null);
  }, [hits, problem]);

  const edit = (value: string) => {
    if (value === text) return;
    request.current = null;
    setText(value);
    setBusy(false);
    setHits(null);
    setProblem(null);
  };

  const search = async (automatic = false): Promise<void> => {
    // Search stays in the tab order while it runs (aria-disabled, not disabled); a press meanwhile sends nothing more.
    if (request.current) return;
    const mine = Symbol();
    request.current = mine;
    // Concurrent searches must not scroll the rider from Start straight past the first results.
    unmoved.current = automatic && id === 'ab-to' ? null : watchInteraction();
    setProblem(null);
    setHits(null);
    setBusy(true);
    try {
      const found = await searchPlace(text, services.fetch);
      if (request.current !== mine) return;
      setHits(found);
      if (found.length === 0) setProblem(words.appAbNoResults);
    } catch {
      if (request.current === mine) setProblem(words.appAbSearchFailed);
    } finally {
      if (request.current === mine) {
        request.current = null;
        setBusy(false);
      }
    }
  };

  // Only a confirmed Finch request can supply initial towns. Editing invalidates the search.
  useLayoutEffect(() => { if (initial) void search(true); }, []);
  if (chosen) {
    return (
      <div class="field">
        <span class="field-label">{label}</span>
        <p class="tool-line">{chosen.name}<span class="muted">{[chosen.street, chosen.where].filter(Boolean).map((x) => ` · ${x}`).join('')}</span></p>
        <button type="button" class="btn" onClick={() => { onChoose(null); setHits(null); }}>{words.appAbChange(label)}</button>
      </div>
    );
  }
  return (
    <div class="field" ref={field}>
      <label for={id}>{label}</label>
      <form class="row" onSubmit={(e) => { e.preventDefault(); void search(); }}>
        <input
          id={id} type="search" value={text} autoComplete="off" maxLength={200} aria-describedby={HINT_ID} onInput={(e) => edit(e.currentTarget.value)}
        />
        <button type="submit" class="btn" aria-disabled={busy ? 'true' : undefined}>{words.appAbSearch}</button>
      </form>
      {busy ? <p role="status">{words.appAbSearching}</p> : null}
      {problem ? <p class="notice" role="alert">{problem}</p> : null}
      {/* In the page from the start and filled when the hits come, so a screen reader hears the prompt. */}
      <p class="muted ab-picking" role="status" data-pick-status>{hits && hits.length > 0 ? words.appAbPick : ''}</p>
      {hits && hits.length > 0 ? (
        <>
          {hits.some((h) => h.source === 'osm') ? <OsmCredit lead={words.appTripOsmSearch} /> : null}
          {hits.some((h) => h.source === 'geonames') ? <GeoNamesCredit lead={words.appTripOsmSearch} /> : null}
          <ul class="hits" aria-label={`${words.appAbList}: ${label}`}>
            {hits.map((h, i) => (
              <li key={i}>
                <button type="button" class="btn hit" onClick={() => onChoose(h)}>
                  <span class="hit-name">{h.name}</span>
                  {/* Unseen commas keep the parts of the button's name apart for a screen reader. */}
                  {[h.street, h.kind, h.where].map((x, i) => (x ? <span key={i} class="hit-line"><span class="visually-hidden">, </span>{x}</span> : null))}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

/**
 * `ends`: Start and End already chosen, the current route's towns (TRIP-ROUTE-KEPT); `under`: the form sits under "Use another route",
 * so its heading is one level down (review of PR 177, m-2).
 */
export function PlanAB({ services, onRoute, beginPlan, ends, under, words = englishGpx, lang = 'en', ride, snap }: {
  snap?: TripSnapshot | null;
  ride?: import('./inspect.ts').RideRequest;
  services: TripServices; onRoute: (found: RouteChoice) => Promise<void>; ends?: Record<Slot, FoundPlace> | null;
  /** A file or saved route can supersede this request. A write already in progress cannot be superseded. */
  beginPlan?: () => (() => boolean) | null;
  under?: boolean; words?: RouteEntryWords; lang?: AppLanguage;
}) {
  const t = (en: string, de: string) => lang === 'de' ? de : en;
  const Heading = under ? 'h4' : 'h3';
  const [open, setOpen] = useState(!!ride);
  const [preview, review] = useState<{ route: Route; current: () => boolean }>();
  const [picked, setPicked] = useState<Record<Slot, FoundPlace | null>>(!ride && ends || { from: null, to: null });
  const [waiting, setWaiting] = useState(false);
  const request = useRef<(() => boolean) | null>(null);
  const busy = waiting && request.current?.();
  const [failure, setFailure] = useState<{ latest?: () => boolean; reason?: string } | null>(null);
  const message = failure && failure.latest?.() !== false ? failure.reason ?? words.appAbNone : null;
  const unmoved = useRef<(() => boolean) | null>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const form = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => () => { request.current = null; }, []);
  useLayoutEffect(() => {
    if (open) reveal(form.current?.querySelector<HTMLElement>('.field') ?? null);
  }, [open]);
  useLayoutEffect(() => {
    if (message && unmoved.current?.()) reveal(alert.current);
  }, [message]);
  // After a pick (or Change) the focus goes on to the next thing to do, never to the page (sweep of 14 Nov 2026, #9).
  const picking = useRef(false);
  const planButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!picking.current) return;
    picking.current = false;
    const next = !picked.from ? 'ab-from' : !picked.to ? 'ab-to' : null;
    const target = next ? document.getElementById(next) : planButton.current;
    target?.focus({ preventScroll: true });
    reveal(target);
  }, [picked, preview]);
  const choose = (slot: Slot) => (p: FoundPlace | null): void => {
    review(undefined);
    request.current = null;
    setWaiting(false);
    setFailure(null);
    picking.current = true;
    setPicked((s) => ({ ...s, [slot]: p }));
  };

  const plan = async (): Promise<void> => {
    const { from, to } = picked;
    if (!from || !to || request.current?.()) return;
    const latest = beginPlan?.();
    if (latest === null) return;
    const current = (): boolean => request.current === current && (latest?.() ?? true);
    request.current = current;
    unmoved.current = watchInteraction();
    setFailure(null);
    setWaiting(true);
    try {
      let line = await planRoute(from, to, services.fetch);
      if (!current()) return;
      if ('none' in line) {
        setFailure({ latest });
        return;
      }
      let name = AB.appAbName(from.name, to.name);
      if (ride?.back === 'bike') {
        const back = await planRoute(to, from, services.fetch);
        if (!current()) return;
        const loop = !('none' in back) && joinRide(line, back);
        if (!loop) {
          setFailure({ latest, reason: t('No matching return route. Try different endpoints.', 'Keine passende Rückfahrt gefunden. Probiere andere Start- und Zielorte.') });
          return;
        }
        name = AB.appAbName(name, from.name);
        line = loop;
      }
      const route = await routeFromPoints(line, name);
      if (current()) {
        if (ride?.plan) review({ route, current: () => latest?.() ?? true });
        else await onRoute({ route, hadHeights: route.points.every((p) => p.ele !== null) });
      }
    } catch (e) {
      if (!current()) return;
      const reason = e instanceof GpxError ? (lang === 'de' && germanGpx.peek()?.errors[e.reason]) || e.message : undefined;
      setFailure({ latest, reason });
    } finally {
      if (request.current === current) {
        request.current = null;
        setWaiting(false);
      }
    }
  };

  return (
    <div data-plan-ab lang={lang}>
      <Heading><button type="button" class="btn trip-ab-toggle" aria-describedby="ab-meaning" aria-expanded={open} aria-controls="trip-ab-form" onClick={() => setOpen(!open)}>{words.appAbTitle}</button></Heading>
      <div id="trip-ab-form" ref={form} hidden={!open}>
        <PlaceChoice initial={ride?.towns[0]} id="ab-from" label={words.appAbFrom} words={words} services={services} chosen={picked.from} onChoose={choose('from')} />
        <PlaceChoice initial={ride?.towns[1]} id="ab-to" label={words.appAbTo} words={words} services={services} chosen={picked.to} onChoose={choose('to')} />
        <div class="with-info">
          <InfoHelp title={words.appAbHelp} closeLabel={words.closeHelp}><p>{words.appAbRouteHint}</p><p id={HINT_ID}>{words.appAbHint}</p></InfoHelp>
          <InfoHelp title={words.appAbWhatIsSent} closeLabel={words.closeHelp}><p>{words.appAbNote}</p></InfoHelp>
        </div>
        {ride && <p class="muted" data-ride-plan>Finch · {ride.date} · {ride.back === 'bike' ? t('Round trip', 'Hin und zurück') :
          ride.back === 'rail' ? t('Train back · check times and bike carriage', 'Zurück mit der Bahn · Verbindung und Radmitnahme prüfen') :
            t('Outbound only', 'Nur Hinfahrt')}</p>}
        {preview?.current() && ride && snap ?
          <JourneyPreview route={preview.route} snap={snap} ride={ride} de={lang === 'de'} services={services}
            cancel={() => { picking.current = true; review(undefined); }} accept={draft => {
              if (!preview.current()) return;
              review(undefined);
              void onRoute({ route: preview.route, hadHeights: preview.route.points.every(p => p.ele !== null), draft });
            }} /> :
          picked.from && picked.to ? <button type="button" class="btn btn-primary" ref={planButton} aria-disabled={busy ? 'true' : undefined} onClick={() => void plan()}>{words.appAbPlan}</button> : null}
      </div>
      {busy ? <p role="status">{words.appAbPlanning}</p> : null}
      {message ? <p class="notice" role="alert" ref={alert}>{message}</p> : null}
    </div>
  );
}
