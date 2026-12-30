// Which screen the app opens on (spec section 3.1): Ahead while a trip runs, otherwise Trip. It is decided once the store has been
// read, and only when the address names no screen and the rider has not already chosen one.
import { noteTripFacts } from '../degraded.ts';
import { defaultScreen, screenSignal } from '../nav.ts';
import type { TripSnapshot } from './services.ts';

export async function openOnFirstScreen(services: { load: (preview?: boolean) => Promise<TripSnapshot> }, hasAddress: boolean): Promise<void> {
  const shown = screenSignal.value;
  const hash = globalThis.location?.hash;
  const snap = await services.load(true);
  // A read that failed (`available` false) found out nothing about the route.
  if (snap.available) noteTripFacts(snap.trip !== null, snap.prepared !== null);
  else noteTripFacts(null, null);
  // Clicking the already visible tab can set its hash without changing the screen signal.
  if (hasAddress || screenSignal.value !== shown || globalThis.location?.hash !== hash) return;
  // No history entry: the app opened here, and Back should leave it.
  screenSignal.value = defaultScreen(snap.running);
}
