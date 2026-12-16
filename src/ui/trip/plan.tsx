// Plan from A to B (spec section 7.1): two place searches, then a bike router. Only the words typed go to a place search and only
// the two chosen points go to a router (the note below says so). If no bike router answers, it asks for a GPX file instead.
import { useEffect, useRef, useState } from 'preact/hooks';
import { GpxError } from '../../core/route/gpx.ts';
import type { Route } from '../../core/types.ts';
import { AB } from '../../core/wording/en-plan.ts';
import { planRoute, searchPlace } from '../../data/routing.ts';
import type { FoundPlace } from '../../data/routing.ts';
import { InfoHelp } from '../info-help.tsx';
import type { AppLanguage } from '../language.ts';
import { GeoNamesCredit, OsmCredit } from './credit.tsx';
import { englishGpx } from './gpx-words.ts';
import type { RouteEntryWords } from './gpx-words.ts';
import { routeFromPoints } from './read-gpx.ts';
import type { TripServices } from './services.ts';

type Slot = 'from' | 'to';

/** The one hint under Start and End, which both fields name as their description (sweep of 14 Nov 2026, #8). */
const HINT_ID = 'ab-hint';

function PlaceChoice({ id, label, changeLabel, words, services, chosen, onChoose }: {
  id: string; label: string; changeLabel: string; words: RouteEntryWords;
  services: TripServices; chosen: FoundPlace | null; onChoose: (place: FoundPlace | null) => void;
}) {
  const [text, setText] = useState('');
  const [hits, setHits] = useState<FoundPlace[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const search = async (): Promise<void> => {
    // Search stays in the tab order while it runs (aria-disabled, not disabled); a press meanwhile sends nothing more.
    if (busy) return;
    setProblem(null);
    setHits(null);
    setBusy(true);
    try {
      const found = await searchPlace(text, services.fetch);
      setHits(found);
      if (found.length === 0) setProblem(words.appAbNoResults);
    } catch {
      setProblem(words.appAbSearchFailed);
    } finally {
      setBusy(false);
    }
  };

  if (chosen) {
    return (
      <div class="field">
        <span class="field-label">{label}</span>
        <p class="tool-line">{chosen.name}<span class="muted">{[chosen.street, chosen.where].filter(Boolean).map((x) => ` · ${x}`).join('')}</span></p>
        <button type="button" class="btn" onClick={() => { onChoose(null); setHits(null); }}>{changeLabel}</button>
      </div>
    );
  }
  return (
    <div class="field">
      <label for={id}>{label}</label>
      <form class="row" onSubmit={(e) => { e.preventDefault(); void search(); }}>
        <input
          id={id} type="search" value={text} autoComplete="off" maxLength={200} aria-describedby={HINT_ID} onInput={(e) => setText(e.currentTarget.value)}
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
export function PlanAB({ services, onRoute, ends, under, words = englishGpx, lang = 'en' }: {
  services: TripServices; onRoute: (found: { route: Route; hadHeights: boolean }) => Promise<void>; ends?: Record<Slot, FoundPlace> | null;
  under?: boolean; words?: RouteEntryWords; lang?: AppLanguage;
}) {
  const Heading = under ? 'h4' : 'h3';
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Record<Slot, FoundPlace | null>>(ends ?? { from: null, to: null });
  const [busy, setBusy] = useState(false);
  const [none, setNone] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // After a pick (or Change) the focus goes on to the next thing to do, never to the page (sweep of 14 Nov 2026, #9).
  const picking = useRef(false);
  const planButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!picking.current) return;
    picking.current = false;
    const next = !picked.from ? 'ab-from' : !picked.to ? 'ab-to' : null;
    (next ? document.getElementById(next) : planButton.current)?.focus();
  }, [picked]);
  const choose = (slot: Slot) => (p: FoundPlace | null): void => { picking.current = true; setPicked((s) => ({ ...s, [slot]: p })); };

  const plan = async (): Promise<void> => {
    const { from, to } = picked;
    if (!from || !to) return;
    setNone(false);
    setProblem(null);
    setBusy(true);
    try {
      const line = await planRoute(from, to, services.fetch);
      if ('none' in line) {
        setNone(true);
        return;
      }
      const route = await routeFromPoints(line, AB.appAbName(from.name, to.name));
      await onRoute({ route, hadHeights: route.points.every((p) => p.ele !== null) });
    } catch (e) {
      if (e instanceof GpxError) setProblem(lang === 'de' ? words.appAbBuildFailed : e.message);
      else setNone(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-plan-ab lang={lang}>
      <Heading><button type="button" class="btn trip-ab-toggle" aria-expanded={open} aria-controls="trip-ab-form" onClick={() => setOpen(!open)}>{words.appAbTitle}</button></Heading>
      <div id="trip-ab-form" hidden={!open}>
        <PlaceChoice id="ab-from" label={words.appAbFrom} changeLabel={words.appAbChangeFrom} words={words} services={services} chosen={picked.from} onChoose={choose('from')} />
        <PlaceChoice id="ab-to" label={words.appAbTo} changeLabel={words.appAbChangeTo} words={words} services={services} chosen={picked.to} onChoose={choose('to')} />
        <div class="with-info">
          <InfoHelp title={words.appAbHelp} closeLabel={words.closeHelp}><p>{words.appAbRouteHint}</p><p id={HINT_ID}>{words.appAbHint}</p></InfoHelp>
          <InfoHelp title={words.appAbWhatIsSent} closeLabel={words.closeHelp}><p>{words.appAbNote}</p></InfoHelp>
        </div>
        {picked.from && picked.to ? <button type="button" class="btn btn-primary" ref={planButton} onClick={() => void plan()}>{words.appAbPlan}</button> : null}
      </div>
      {busy ? <p role="status">{words.appAbPlanning}</p> : null}
      {none ? <p class="notice" role="alert">{words.appAbNone}</p> : null}
      {problem ? <p class="notice" role="alert">{problem}</p> : null}
    </div>
  );
}
