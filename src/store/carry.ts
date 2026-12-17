import { announceHere, markChanged, tracked } from './changed.ts';
import { inTx, openExisting, type Tx } from './db.ts';
import { CARRY, carryState } from './carry-state.ts';
import { readLoadSummary } from './loadcheck-read.ts';
import { PROFILE_META, usableProfile } from './profile.ts';

export type Carry = ReturnType<typeof carryState>;

async function snapshot(tx: Tx) {
  const meta = tx.objectStore('meta');
  const profile = usableProfile(await meta.get(PROFILE_META));
  const saved = await meta.get(CARRY);
  return carryState(readLoadSummary(), profile.capacityL, saved);
}

export async function readCarry(): Promise<Carry> {
  if (!await openExisting()) return carryState(readLoadSummary(), null, undefined);
  return inTx(['meta'], 'readonly', snapshot, { existing: true });
}

/** An open form cannot confirm a new bike, another bag layout or a second window's edit.
 * The only write is to our own meta record. In particular this is never a refill. */
export function confirmCarry(before: Carry, slots: string[]): Promise<boolean> {
  return tracked(inTx(['meta'], 'readwrite', async (tx) => {
    const state = await snapshot(tx);
    if (state.layout !== before.layout || JSON.stringify(state.previous) !== JSON.stringify(before.previous)
      || state.invalid || !state.options.length || slots.length !== new Set(slots).size
      || slots.some((s) => !state.options.some((o) => o.slot === s))) return false;
    await tx.objectStore('meta').put({ layout: state.layout, slots }, CARRY);
    return true;
  }).then((ok) => {
    if (ok) { markChanged('profile'); announceHere('profile'); }
    return ok;
  }));
}
