import type { PackingInput, PackingResult } from '../packing/engine.js';
import type { Bags } from './ride.ts';

type Preview = { result: PackingResult; input: PackingInput; groupOpen: number[]; missing: string[]; unresolved: string[] };

// Rerun the same packing engine without each mount. Never change gear,
// quantities, bottles or selected bike to obtain a smaller count.
export function trySmaller({ result: r, input, groupOpen, missing, unresolved }: Preview,
  calculate: (trial: PackingInput) => PackingResult): Bags {
  const answer: Bags = { count: r.bagCount, kg: r.kitKg, kitL: r.kitL, mountedL: r.plan.summary.mountedL,
    over: !!r.plan.overflow.length, estimated: !!unresolved.length };
  if (answer.over || groupOpen.length || missing.length || r.plan.hand.notKept.length || r.plan.hand.kept.length) return answer;
  for (const { uid } of new Map(r.plan.slots.map(slot => [slot.uid, slot])).values()) {
    const next = calculate({ ...input, mode: 'fresh', state: { ...input.state,
      bags: r.bags.filter(b => b.uid !== uid), kit: r.kit, kitTouched: r.kitTouched, custom: r.custom, qty: r.qty } });
    if (next.bagCount < r.bagCount && next.bagCount && !next.plan.overflow.length && !next.plan.unusable.length &&
      !next.plan.unplacedKg && !next.plan.reach.rainKitOut && !next.plan.reach.outOfReach.length &&
      next.waterL >= r.waterL && JSON.stringify(next.items) === JSON.stringify(r.items)) {
      answer.alternative = next.plan.slots.map(b => b.pos);
      break;
    }
  }
  return answer;
}
