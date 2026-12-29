import type { Trip } from '../core/types.ts';
import { tripStamp } from '../core/packing/transfer.ts';

export const steps = ['route', 'getready', 'bags', 'bike', 'go'] as const;
export type StepName = typeof steps[number];
type Stamps = Partial<Record<StepName, string>>;
const routeEditor = 'copilot:route-editor:v1';
type Saved = { v: 1; last?: StepName; route?: string; stamps: Stamps };
type Guide = {
  key: string; raw: string | null; last?: StepName; stamps: Stamps; basis: Stamps;
  marks: Partial<Record<StepName, 'checked' | 'later' | 'review'>>;
};

// A voluntary reminder belongs to one journey on this device. The route and
// bike checks have different dependencies. Never use a booking note as a key.
export function guideFor(t: Trip, bike: string | null, revision?: string, forecast?: number): Guide {
  const key = 'copilot:guide:v1:' + (t.journey?.id ?? t.route.id);
  const route = tripStamp(t);
  const basis = { route, getready: route, bags: JSON.stringify([route, bike, revision, forecast]),
    bike: JSON.stringify([bike, t.route.hash, t.departureDate]), go: route };
  const out: Guide = { key, basis, raw: null, stamps: {}, marks: {} };
  try {
    out.raw = localStorage.getItem(key);
    if (out.raw === null) return out;
    const saved: Saved = JSON.parse(out.raw);
    if (saved.v !== 1 || saved.last !== undefined && !steps.includes(saved.last) || !saved.stamps) throw Error();
    for (const step of steps) {
      const value = saved.stamps[step];
      if (typeof value !== 'string') continue;
      out.stamps[step] = value;
      out.marks[step] = value === 'later' ? 'later' : value === basis[step] ? 'checked' : 'review';
    }
    // A changed route or date finishes the current edit. Resume the next
    // pending step when the rider returns to the revised itinerary.
    // Opening the route editor in one tab must never open a replacement
    // workflow in a second tab. A reload in this tab can still resume it.
    if (saved.last !== 'route' || saved.route === route && sessionStorage.getItem(routeEditor) === key) out.last = saved.last;
  } catch { out.key = ''; }
  return out;
}

export function saveGuide(g: Guide, last: StepName | undefined, later?: StepName, checked?: StepName) {
  try {
    if (!g.key || localStorage.getItem(g.key) !== g.raw) return false;
    const stamps = { ...g.stamps };
    if (later) stamps[later] = 'later';
    if (checked) stamps[checked] = g.basis[checked];
    if (last === 'route') sessionStorage.setItem(routeEditor, g.key);
    if (last && stamps[last] === 'later' && later !== last) delete stamps[last];
    localStorage.setItem(g.key, JSON.stringify({ v: 1, last, stamps, route: last === 'route' ? g.basis.route : undefined }));
    return true;
  } catch { return false; }
}
