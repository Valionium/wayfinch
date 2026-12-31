import { expect, test } from 'vitest';
import { hintsForTrip, usbChargers } from '../../../../src/core/finch/hint.ts';

const today = '2026-11-02';
const days = [{ day: 1, date: '2026-11-01', wet: 3 }, { day: 3, date: today, wet: 1 }];
const data = {
  today, days, fresh: true, jacket: true, chargers: 3,
  changes: [{ day: 1, kind: 'storm' as const }, { day: 3, kind: 'shop' as const, value: 32 }],
  missing: 4,
};

test('[FINCH-HINT] one opt-in planning prompt, from the right travel day, and never an excluded topic', () => {
  expect(hintsForTrip([], data)).toBeNull();
  expect(hintsForTrip(['weather', 'food', 'gear', 'offline'], data)).toEqual({ kind: 'shop', day: 3, value: 32 });
  expect(hintsForTrip(['offline'], data)).toEqual({ kind: 'offline', day: 4 });
  expect(hintsForTrip(['weather'], data)).toBeNull();
  expect(hintsForTrip(['gear'], data)).toEqual({ kind: 'jacket', day: 3 });
  expect(hintsForTrip(['gear'], { ...data, fresh: false })).toEqual({ kind: 'charger', day: 0, value: 3 });
  expect(hintsForTrip(['gear'], { ...data, jacket: false, chargers: 1 })).toBeNull();
  expect(hintsForTrip(['offline', 'gear'], { ...data, missing: 0, chargers: 0, today: '2026-11-05' })).toBeNull();
});

test('[FINCH-HINT] weather changes expire and do not imply that gear is missing', () => {
  const changed = { ...data, changes: [{ day: 3, kind: 'rain' as const }] };
  expect(hintsForTrip(['weather'], changed)).toEqual({ kind: 'rain', day: 3 });
  expect(hintsForTrip(['weather'], { ...changed, fresh: false })).toBeNull();
  expect(hintsForTrip(['weather', 'food'], { ...changed, days: [] })).toBeNull();
  expect(hintsForTrip(['gear'], { ...changed, days: days.slice(0, 1), chargers: 0 })).toBeNull();
});

test('[FINCH-HINT] count explicit chargers only, never infer compatibility from a cable, power bank or a port', () => {
  expect(usbChargers([
    { name: 'USB C charger', count: 2 },
    { name: 'Ladegerät USB-C', count: 1 },
    { name: 'Powerbank USB-C', count: 2 }, { name: 'USB-C cable', count: 3 },
    { name: 'USB-C charger cable', count: 5 }, { name: 'Kabel für USB-C-Ladegerät', count: 3 },
    { name: 'USB A charger', count: 1 }, { name: 'e-bike charger', count: 1 },
  ])).toBe(3);
  expect(usbChargers([])).toBe(0);
});
