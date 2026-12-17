import type { LoadSummary } from '../core/types.ts';

export const CARRY = 'water:reachable';
export type Option = { slot: 'st' | 'dt' | 'un' | 'extra' | 'profile'; litres: number };
type Saved = { layout: string; slots: string[] };

/** Recompute litres from the source, never from a saved total. Null means no usable capacity. */
export function selectedLitres(options: Option[], slots: string[]): number | null {
  const litres = options.reduce((n, o) => slots.includes(o.slot) ? n + o.litres : n, 0);
  return litres > 0 ? Math.round(litres * 1000) / 1000 : null;
}

/** Ignore timestamps, contents, list order and the actual water reading. A bottle can be
 * blocked by a different bag even when the total volume hasn't changed. */
export function carryState(summary: LoadSummary | null, profileL: number | null, raw: unknown) {
  const plan = summary && !('empty' in summary) ? summary : null;
  const options: Option[] = [];
  let invalid = false;
  if (!summary) {
    try { invalid = localStorage.getItem('loadcheck:summary:v1') !== null; }
    catch { /* No readable pack plan. */ }
  }
  const bags: string[] = [];
  if (plan) {
    for (const b of plan.bags.items) {
      if (!b || typeof b.pos !== 'string' || !Number.isFinite(b.L)) invalid = true;
      else bags.push(JSON.stringify([b.pos, b.L, b.shape, b.slot, b.pair]));
    }
    const { bottles, cageL, extraL, totalL } = plan.water;
    let cage = 0;
    for (const b of bottles) {
      if (!b || !['st', 'dt', 'un'].includes(b.slot) || !(b.L > 0) || !Number.isFinite(b.L) || options.some((o) => o.slot === b.slot)) {
        invalid = true;
        break;
      }
      options.push({ slot: b.slot, litres: b.L });
      cage += b.L;
    }
    if (extraL < 0 || totalL > 20 || Math.abs(cage - cageL) > 0.001 || Math.abs(cage + extraL - totalL) > 0.001) invalid = true;
    if (extraL > 0) options.push({ slot: 'extra', litres: extraL });
  }
  if (invalid) options.length = 0;
  const manual = !options.length && !invalid;
  if (manual && profileL && profileL <= 20) options.push({ slot: 'profile', litres: profileL });
  const layout = JSON.stringify([plan?.bikeId, bags.sort(), plan?.decks.bar, plan?.decks.rack,
    options.map((o) => [o.slot, o.litres]).sort()]);
  const previous = raw as Partial<Saved> | undefined;
  const saved = previous?.layout === layout && Array.isArray(previous.slots) ? previous.slots : null;
  const slots = !plan && !previous ? ['profile'] : saved;
  return {
    layout, options, manual, profileL, invalid, previous, slots,
    pending: slots === null, capacity: selectedLitres(options, slots ?? []),
    visible: invalid || !!plan || !!previous,
  };
}
