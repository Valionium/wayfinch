// Climb check's list (CC-LIST, CC-TRIP): a chunk of its own, loaded when the rider opens Climb check under Trip's days, so neither
// the first screen nor the route summary carries the maths. It renders what climbCheck gives and works out nothing of its own.
import { climbCheck, shownClimbMin } from '../../core/climb/check.ts';
import type { ClimbLevel } from '../../core/climb/check.ts';
import type { Route } from '../../core/types.ts';
import { CC } from '../../core/wording/en-climb.ts';
import { showKm } from '../../core/wording/en.ts';
import type { Translate } from '../../core/wording/template.ts';
import { LowestGear } from './lowest-gear.tsx';

const LEVEL: Record<ClimbLevel, string> = { steady: CC.appClimbSteady, steep: CC.appClimbSteep, walk: CC.appClimbWalk };

export function ClimbList({ route, flatKph, ebike, say, german }: {
  route: Route; flatKph: number; ebike: boolean; say: Translate; german: boolean;
}) {
  const check = climbCheck(route, { flatKph, ebike });
  if (check.kind === 'no-heights') return <p class="notice">{say(CC.appClimbNoHeights)}</p>;
  if (check.kind === 'none') return <p>{say(CC.appClimbNone)}</p>;
  const decimal = (n: string): string => german ? n.replace('.', ',') : n;
  const km = (distance: number): string => decimal(showKm(distance));
  return (
    <>
      <p class="muted">{CC.appClimbLead(decimal(String(flatKph)), say)}</p>
      {ebike ? <p class="muted" data-climb-ebike>{say(CC.appClimbEbike)}</p> : null}
      <ol class="trip-days" data-climb-list aria-label={say(CC.appClimbListLabel)}>
        {check.climbs.map((c) => (
          <li key={`${c.startKm}-${c.topKm}`} data-climb-level={c.level}>
            <strong>{CC.appClimbWhere(c.firstDay, c.lastDay, km(c.startKm), km(c.topKm), say)}</strong>
            <span>{CC.appClimbFigures(km(c.lengthKm), c.gainM, decimal(c.avgGradePct.toFixed(1)), decimal(c.steepestPct.toFixed(1)), say, german ? '.' : ',')}</span>
            <span>{c.ridingMin === null ? say(CC.appClimbNoTime) : CC.appClimbTime(shownClimbMin(c.ridingMin), say)}</span>
            {c.dayEnds.map((d) => <span key={d.day} data-climb-day-end>{CC.appClimbDayEnd(d.day, km(d.km), say)}</span>)}
            {c.level === 'walk' ? <strong>{say(LEVEL[c.level])}</strong> : <span class="muted">{say(LEVEL[c.level])}</span>}
          </li>
        ))}
      </ol>
      {check.more > 0 ? <p class="muted">{CC.appClimbMore(check.more, say)}</p> : null}
      <LowestGear key={route.id} climb={check.steepest} say={say} km={km} decimal={decimal} />
    </>
  );
}
