// The Bag planner card of Tools: the bike drawing and the plan line. It is in the first screen, shown while the rest of Tools loads, so the
// bike is drawn when the browser reveals the page and glides back from the bag planner (LC-GLIDE); the full Tools screen (a chunk of
// its own, tools.tsx) shows the same card. Reads only; the bag planner's own storage is never written.
import type { ComponentChildren } from 'preact';
import type { BikeRecord } from '../../core/bike/normalise.ts';
import { W } from '../../core/wording/en.ts';
import type { TyreServices } from '../../tools/tyre/services.ts';
import { BikeDrawing } from '../bike/drawing.tsx';
import { bikeSource } from '../bike/live.ts';
import { savedDay } from '../saved-day.ts';
import './tools.css';

/**
 * `chosen` is the bike the rider chose in Tools' bike line, which the full Tools screen works out (its chunk carries the choice): the
 * card draws it at once, though the plan moves to it only when the bag planner next opens, with its Undo line (owner, 7 Nov 2026).
 * Its bags are the plan's, on the plan's bike: a summary naming another bike draws none. Without it, the plan's bike; null is "Without a
 * bike", the grey standard bike, with the bike line saying so (owner, 7 Nov 2026). `line`, from the full Tools screen, also counts the bottles in the
 * plan's cages (the owner's ruling of 14 Nov 2026, sweep #26); while that screen loads, the line counts the bags only.
 */
export function BagCard({ services, chosen, line, copy, children }: {
  services: TyreServices;
  chosen?: BikeRecord | null | undefined;
  line?: string | undefined;
  copy?: { title: string; open: string; saved: string | null } | undefined;
  children?: ComponentChildren;
}) {
  const sum = services.host().summary;
  const date = sum && !copy ? savedDay(sum.at) : null;
  const saved = copy?.saved ?? (date ? W.tyreBagCardAge(date) : null);
  const title = copy?.title ?? W.tyreBagCardTitle;
  const bike = bikeSource.value;
  return (
    <section class="card tool-pack" lang={copy ? 'de' : undefined}>
      <div class="tool-ride">
        <BikeDrawing bike={chosen === undefined ? bike.bike : chosen} summary={bike.summary} known={bike.known} back="tools" caption={false} />
        {children}
      </div>
      <div class="tool-entry">
        <h2 aria-label={title}><a href="/tools/bags/#ride" aria-label={copy?.open ?? W.tyreCardOpen + ' ' + title}>{title}</a></h2>
        <p class="tool-line">{line ?? (sum ? W.tyreBagCardLine(sum.bagCount, sum.carriedKg) : W.tyreBagCardNone)}</p>
        {saved ? <p>{saved}</p> : null}
      </div>
    </section>
  );
}

/** [the bike the full Tools screen drew, the plan's bike beside it], in this tab: written by tools.tsx, read while its chunk loads. */
export const DRAWN_KEY = 'wf:toolsBike';
/**
 * The bike the full screen drew last in this tab, while the plan is still the one it was drawn beside: the bike glides back from the bag
 * planner onto it, with no plan's bike first (re-check of PR 65, R3). Anything else (none, broken, a bike gone, the plan moved): undefined.
 */
function drawnLast(): BikeRecord | null | undefined {
  try {
    const [id, plan] = JSON.parse(sessionStorage.getItem(DRAWN_KEY) ?? '0') as [string | null, string | null];
    const b = bikeSource.value;
    if (plan === (b.bike?.id ?? null)) return id === null ? null : b.bikes.find((x) => x.id === id);
  } catch { /* the plan's bike */ }
  return undefined;
}

/** Reserve space for the bike picker while Tools loads. */
export function ToolsFirst({ services }: { services: TyreServices }) {
  return (
    <BagCard services={services} chosen={drawnLast()}>
      <p class="bike-line" aria-hidden="true" />
    </BagCard>
  );
}
