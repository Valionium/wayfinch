import { signal } from '@preact/signals';
import type { Replan } from '../../core/route/replan.ts';
import type { Trip } from '../../core/types.ts';

// One tab, one handoff. No route details or conversation in URLs or storage.
export type RideRequest = { towns: [string, string]; date?: string; back: string; plan?: import('../../core/finch/journey.ts').Wishes };
export const rideRequest = signal<RideRequest>();
export const inspect = signal<{ request: Replan; valid: (trip: Trip) => boolean; today: string; map?: boolean }>();
export const editNight = signal<{ stage: number; route: string }>();
export const jump = signal<{ section: string; day: number; valid: (trip: Trip) => boolean }>();
