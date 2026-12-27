import type { Route } from '../types.ts';
import { effortProfile } from './stages.ts';

export type Charge = { km: number; min: number };
export type BatteryPlan = {
  wh: number; start: number; spare: number; reserve: number; rate: number; mode: number;
  mass: number; bags: number; temp: number; watts: number; stops: Charge[];
};

export const limits = {
  wh: [50, 5000], start: [0, 100], spare: [0, 5000], reserve: [0, 50], rate: [1, 50],
  mass: [25, 350], bags: [0, 200], temp: [-40, 60], watts: [1, 1000], mode: [0, 2],
} as const;

export function batteryPlan(raw: unknown, length: number): BatteryPlan | null {
  const b = raw as BatteryPlan;
  if (!b || !Number.isInteger(b.mode) || !Array.isArray(b.stops) || b.stops.length > 31) return null;
  const { wh, start, spare, reserve, rate, mode, mass, bags, temp, watts } = b;
  const plan: BatteryPlan = { wh, start, spare, reserve, rate, mode, mass, bags, temp, watts, stops: [] };
  for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
    const n = b[key];
    if (!Number.isFinite(n) || n < limits[key][0] || n > limits[key][1]) return null;
  }
  let last = 0;
  for (const stop of b.stops) {
    if (!stop || !Number.isFinite(stop.km) || !(stop.km > last && stop.km < length)
      || !Number.isInteger(stop.min) || stop.min < 1 || stop.min > 1440) return null;
    plan.stops.push({ km: stop.km, min: stop.min });
    last = stop.km;
  }
  return plan;
}

type Point = { km: number; pct: number; elev: number | null };
const epsilon = 1e-8;

// Scenario assumptions, not motor specs. The editable flat Tour reference is
// for 100 kg. Model a mass-sensitive rolling share and a fixed air resistance
// share. The climb adds mgh in Wh times the motor share / drive efficiency.
// No regeneration. Cold is a planning allowance, not a battery health reading.
function factors(plan: BatteryPlan) {
  const { mode } = plan;
  const mass = plan.mass + plan.bags;
  const cold = 1 + Math.min(25, Math.max(0, 15 - plan.temp)) / 100;
  const scale = [0.7, 1, 1.4][mode]! * (0.55 + 0.45 * mass / 100) * cold;
  const perM = mass * 9.81 / 3600 * [0.4, 0.6, 0.8][mode]! / 0.8 * cold;
  return { scale, perM };
}

// One observed ride with the same bike, mode, load and conditions, no charging
// or battery swap. Remove its climbing contribution before applying a new route.
export function observedRate(p: BatteryPlan, km: number, up: number, spent: number) {
  const { scale, perM } = factors(p);
  const rate = (p.wh * spent / 100 - up * perM) / km / scale;
  return km > 0 && up >= 0 && spent > 0 && spent <= 100 && rate >= limits.rate[0] && rate <= limits.rate[1]
    ? Math.round(rate * 100) / 100 : null;
}

export function rideRange(route: Route, plan: BatteryPlan, profile = effortProfile(route)) {
  const { samples, fallback, ascent } = profile;
  const { wh, spare, start, reserve, stops } = plan;
  const { scale, perM } = factors(plan);
  const perKm = plan.rate * scale;
  const capacity = wh + spare;
  const initial = wh * start / 100 + spare;
  const floor = capacity * reserve / 100;
  const available = Math.max(0, initial - floor);
  const length = route.lengthKm;
  const used = perKm * length + perM * (ascent ?? 0);
  // Extrapolate past the finish only for the comparison with similar terrain.
  let range = used ? available * length / used : 0;
  let low: number | null = null, empty: number | null = null;
  let energy = initial, prev = 0, prevKm = 0;
  const curve: Point[] = [];
  const charges: (number | null)[] = [];
  const days: (number | null)[] = [];
  const pct = () => Math.max(0, energy * 100 / capacity);
  // Insert every event into the profile, even between very distant GPX samples.
  const events = new Set([0, ...samples.map(s => s.kmExact), ...route.stages.map(s => s.endKm), ...stops.map(s => s.km), length]);
  let i = 0;
  for (const km of [...events].sort((a, b) => a - b)) {
    while (i + 1 < samples.length && samples[i + 1]!.kmExact <= km) i++;
    const a = samples[i], b = samples[i + 1] ?? a;
    const f = a && b && b.kmExact > a.kmExact ? (km - a.kmExact) / (b.kmExact - a.kmExact) : 0;
    const up = a?.upExact != null && b?.upExact != null ? a.upExact + (b.upExact - a.upExact) * f
      : length ? (ascent ?? 0) * km / length : 0;
    const elev = a?.elev != null && b?.elev != null ? a.elev + (b.elev - a.elev) * f : null;
    const total = perKm * km + perM * up;
    const cost = total - prev;
    const crossing = (left: number) => prevKm + (km - prevKm) * Math.max(0, left) / cost;
    if (cost > 0) {
      if (prev <= available && total > available) range = crossing(available - prev);
      if (low === null && energy - cost < floor - epsilon) low = crossing(energy - floor);
      if (empty === null && energy - cost < -epsilon) {
        empty = crossing(energy);
        const previous = curve.at(-1)?.elev;
        curve.push({ km: empty, pct: 0, elev: previous == null || elev == null ? null :
          previous + (elev - previous) * (empty - prevKm) / (km - prevKm) });
      }
    }
    energy = Math.max(0, energy - cost);
    curve.push({ km, elev, pct: pct() });
    // Show arrival first. A stop at an overnight boundary counts exactly once.
    while (route.stages[days.length]?.endKm === km) days.push(empty === null ? pct() : null);
    const stop = stops[charges.length];
    if (stop && stop.km === km) {
      const gain = Math.min(capacity - energy, stop.min * plan.watts / 60);
      charges.push(empty === null ? gain : null);
      if (empty === null) {
        energy += gain;
        curve.push({ km, elev, pct: pct() });
      }
    }
    prevKm = km;
    prev = total;
  }
  return { range, used, low, empty, curve, charges, days, end: empty === null ? pct() : null, fallback };
}

// At a charge point show the level on departure. Never interpolate a charge
// backwards along the preceding climb.
export function batteryAt(curve: Point[], km: number) {
  const i = curve.findIndex(p => p.km > km);
  if (i < 0) return curve.at(-1)!.pct;
  if (!i) return curve[0]!.pct;
  const a = curve[i - 1]!, b = curve[i]!;
  return a.pct + (b.pct - a.pct) * (km - a.km) / (b.km - a.km);
}
