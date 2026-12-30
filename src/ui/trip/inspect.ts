import { signal } from '@preact/signals';
import type { Replan } from '../../core/route/replan.ts';
import type { Trip } from '../../core/types.ts';

// One tab, one handoff. No route details or conversation in URLs or storage.
export const inspect = signal<{ request: Replan; valid: (trip: Trip) => boolean; today: string }>();
export const jump = signal<{ section: string; day: number; valid: (trip: Trip) => boolean }>();
