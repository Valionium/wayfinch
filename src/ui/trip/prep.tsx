// Trip prep: "Before you leave" at the end of Trip's Prepare this route step (design of 15 November 2026), in that step's chunk, so the
// first screen carries none of it. The rider's own list: each item links where the app does it, and a tick stays on this phone for this
// route (store/prep-ticks.ts). Nothing here calls the trip ready, safe or complete, and nothing counts the ticks (Decision 2).
import { useEffect, useRef, useState } from 'preact/hooks';
import { localIsoDate } from '../../core/answers/time.ts';
import { prepFacts, prepItems } from '../../core/prep/items.ts';
import type { PrepItem } from '../../core/prep/items.ts';
import type { Trip } from '../../core/types.ts';
import { PR } from '../../core/wording/en-prep.ts';
import { english } from '../../core/wording/en-trip.ts';
import { readTicks, setTick } from '../../store/prep-ticks.ts';
import { bikeSource } from '../bike/live.ts';
import { InfoHelp } from '../info-help.tsx';
import { DEPARTURE_CHECKLIST_HREF } from '../nav.ts';
import { useGermanTrip } from './gpx-words.ts';
import type { TripSnapshot } from './services.ts';
import './prep.css';

type Ticks = { route: string; ticked: string[]; notKept: boolean };

/** What the list reads of Trip's snapshot: the trip, and the moment and zone that give today (as Trip's line reads it). */
type Snap = Pick<TripSnapshot, 'trip'> & Partial<Pick<TripSnapshot, 'now' | 'zone'>>;

/** The list for Trip's snapshot and Trip's bike (the bag planner's current one, as Trip draws it); nothing without a trip. */
export function BeforeYouGo({ snap }: { snap: Snap }) {
  const german = useGermanTrip();
  const say = german?.tripText ?? english;
  const trip: Trip | null = snap.trip;
  const bike = bikeSource.value.bike;
  const route = trip?.route.id ?? '';
  const [state, setState] = useState<Ticks>(() => ({ route, ticked: readTicks(route), notKept: false }));
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (location.hash !== DEPARTURE_CHECKLIST_HREF || !title.current) return;
    // Keep browser Back pointing to En route and focus this checklist only on entry.
    history.replaceState(history.state, '', '#/trip');
    title.current.focus();
  }, []);
  // Another route: its own ticks, read afresh.
  const ticks = state.route === route ? state : { route, ticked: readTicks(route), notKept: false };
  if (!trip) return null;
  const facts = prepFacts(trip, bike, snap.now && snap.zone ? localIsoDate(snap.now, snap.zone) : undefined);
  const items = prepItems(facts);
  const night = facts.night;
  const itemText = (item: PrepItem): string => item.id === 'night' && night
    ? say(PR.prepNightAt('%1')).replace('%1', () => night)
    : say(item.text);
  // Bike care with Trip's bike chosen: tools/bike-link.ts's toolHref, written out so the chunk needs none of that module (a test holds it equal).
  const careHref = bike ? `#/tools/care?bike=${encodeURIComponent(bike.id)}` : '#/tools/care';

  const flip = (id: string, on: boolean): void => {
    const kept = setTick(route, id, on);
    // Refused: the tick shows for now, and the line says it is not kept.
    const shown = kept ?? (on ? [...ticks.ticked.filter((x) => x !== id), id] : ticks.ticked.filter((x) => x !== id));
    setState({ route, notKept: kept === null, ticked: shown });
  };

  // The repair kit opens Bike care at Roadside repairs, What to carry: a one-time mark Bike care reads as it opens (tools/care/ui.tsx).
  const toCarry = (): void => { try { sessionStorage.setItem('wf:careCarry', '1'); } catch { /* Bike care opens at its top */ } };
  const linkOf = (it: PrepItem) => (it.link === 'care'
    ? <a class="prep-link" href={careHref} aria-label={say(PR.prepInCareLabel('%1')).replace('%1', () => itemText(it))} onClick={it.id === 'kit' ? toCarry : undefined}>{say(PR.prepInCare)}</a>
    : null);

  return (
    <section class="prep" aria-labelledby="prep-title" data-prep lang={german ? 'de' : 'en'}>
      <div class="with-info">
        <h3 id="prep-title" ref={title} tabIndex={-1}>{say(PR.prepTitle)}</h3>
        <InfoHelp title={say(PR.prepHelp)} closeLabel={german?.words.closeHelp}><p>{say(PR.prepIntro)}</p></InfoHelp>
      </div>
      <h4>{say('Maintenance before the trip')}</h4>
      <ul class="prep-list">
        {items.map((it) => (
          <li key={it.id} data-prep-item={it.id}>
            {it.id === 'kit' && <h4>{say('Packing and planning')}</h4>}
            <label class="choice-option prep-tick">
              <input type="checkbox" checked={ticks.ticked.includes(it.id)} onChange={(e) => flip(it.id, e.currentTarget.checked)} />
              <span>{(!bike || bike.brakes === 'unknown') && it.id.startsWith('brakes-pads-') &&
                <small data-brake-option>{say('Depending on brake type')} · </small>}{itemText(it)}</span>
            </label>
            {linkOf(it)}
          </li>
        ))}
      </ul>
      {ticks.notKept ? <p class="notice" role="status">{say(PR.prepNotKept)}</p> : null}
    </section>
  );
}

/** Whether the list beside the folded step was shown last: kept while the page lives, so Back from Bike care finds it as it was. */
let besideShown = false;

/**
 * Once Prepare this route has run, its step folds to one row with Update (which only opens the step). Beside it, "Before you leave"
 * shows the list below the row and hides it again (the sweep of 15 November 2026, finding 1); the step stays folded.
 */
export function PrepBeside({ snap }: { snap: Snap }) {
  const german = useGermanTrip();
  const [shown, setShown] = useState(besideShown);
  if (!snap.trip) return null;
  const flip = (): void => { besideShown = !shown; setShown(besideShown); };
  return (
    <div class="prep-beside">
      <button type="button" class="trip-step-change" aria-expanded={shown} aria-controls="prep-beside-list" lang={german ? 'de' : 'en'} onClick={flip}>{german?.tripText(PR.prepTitle) ?? PR.prepTitle}</button>
      {shown ? <div id="prep-beside-list" class="prep-beside-list"><BeforeYouGo snap={snap} /></div> : null}
    </div>
  );
}
