import { expect, test } from 'vitest';
import * as bike from '../../../../src/core/bike/planner.ts';
import { blankItem } from '../../../../src/core/gear/library.ts';
import * as engine from '../../../../src/core/packing/engine.js';
import { packForTrip, type TripPacking } from '../../../../src/core/packing/for-trip.ts';
import { flatRoute, testTrip } from '../../../fixtures/build.ts';
import { trySmaller } from '../../../../src/core/finch/packing.ts';

const trip = testTrip({ route: flatRoute(80, { stageEnds: [40] }), stay: 'camping', departureDate: '2026-07-01' });
const ctx = { trip, now: new Date('2026-06-11T07:00:00Z'), routeZones: [], forecast: null };
const checklist = { checked: [], skipped: [], extra: [], cook: true, cold: false };
const tent = { ...blankItem('my-tent'), name: 'Solo', origin: 'tent', cat: 'Sleep' as const,
  actual: 3.4, litres: 4.2, kg: 1.1, rigid: 32, notes: 'private detail', photo: 'private image' };
const group = {
  riders: ['A', 'B'].map(name => ({ name, bike: '', speed: 17, paid: 0, grams: 0, ml: 0 })), meet: 'private place',
  items: [{ name: 'Zelt', by: 1, grams: 2400, ml: 7250, packed: true },
    { name: 'Radio', by: 0, grams: 610, ml: 840, packed: false }],
};
const pack = (options: Partial<TripPacking> = {}) => packForTrip({ ctx, checklist, ...options }, engine, bike);

test('[FINCH-TALK] a smaller set really carries the same kit and leaves the original and pinned items alone', () => {
  const preview = packForTrip({
    ctx: { ...ctx, trip: testTrip({ route: flatRoute(35), departureDate: '2026-07-01' }) }, checklist,
    setup: { bags: [{ uid: 1, pos: 'frame', L: 3 }, { uid: 2, pos: 'seat', L: 12 }, { uid: 3, pos: 'bar', L: 10 }] },
  }, engine, bike);
  const copy = structuredClone(preview);
  const calc = (trial: engine.PackingInput) => engine.calculatePacking(trial, bike);
  const smaller = trySmaller(preview, calc);
  expect(smaller.alternative?.length).toBeLessThan(smaller.count);
  expect(trySmaller(preview, trial => ({ ...calc(trial), items: [] })).alternative).toBeUndefined();
  expect(preview).toEqual(copy);
  preview.result.plan.hand.kept.push('tent');
  expect(trySmaller(preview, () => { throw Error('Must not move pinned kit'); }).alternative).toBeUndefined();
});

test('[TRIP-PACK-RULES] the journey starts on arrival, includes nights off the bike and respects sleeping choices', () => {
  const p = pack({ ctx: { ...ctx, trip: { ...trip, stay: 'accommodation', journey: { id: 'my-trip', days: [
    { id: 'a', ride: false, night: { kind: 'camping', note: 'private detail' } }, { id: 'b', ride: true },
    { id: 'c', ride: false }, { id: 'd', ride: true },
  ] } } } });
  expect(p.input.state).toMatchObject({ month: 5, nights: 3, sleep: 'camp' });
  expect(p.input.hours).toBe(trip.route.stages.reduce((n, r) => n + r.ridingHours, 0));
  expect(p.result.kit.tent).toBe(true);
  expect(p.result.qty.socks).toBe(2);
  expect(p.result.items.find(i => i.id === 'socks')?.count).toBe(2);
  expect(JSON.stringify(p.input)).not.toContain('private detail');
  expect(pack({ ctx: { ...ctx, trip: { ...trip, stay: 'accommodation' } } }).result.kit.tent).toBe(false);
});

test('[TRIP-PACK-RULES] hemisphere and supplied climate affect a day ride without carrying route coordinates', () => {
  const route = flatRoute(120);
  const day = { ...ctx, trip: { ...trip, route: { ...route, points: route.points.map(p => ({ ...p, lat: -34.456 })) } } };
  const p = pack({ ctx: day, climate: { nightCold: 0, dayMean: 4, wetChance: 75 } });
  expect(p.input.state.southernHemisphere).toBe(true);
  expect(JSON.stringify(p.input)).not.toContain('-34.456');
  expect(p.result.kit.shades).toBe(false);
  expect(p.result.kit.rainpants).toBe(true);
});
test('[TRIP-PACK-RULES] keep legacy kit choices, never claim a second copy for an explicitly linked extra', () => {
  const request = { checklist: { ...checklist, extra: [{ id: 'own-2', name: 'My shelter' }] },
    library: { items: [tent, { ...tent, id: 'double', actual: 6 }] }, links: { 'own-2': 'double' },
    setup: { kit: { rain: false } } };
  const proposal = pack(request);
  expect(proposal.result.kit.rain).toBe(false);
  expect(proposal.byChecklist['own-2']).toEqual(['tent']);
  expect(proposal.result.items.filter(k => k.id === 'tent')).toEqual([{ id: 'tent', litres: 6, kg: 1.1, count: 1 }]);
  expect(proposal.input.addedKit).toEqual([]);
});

test('[TRIP-PACK-RULES] an explicit cooking preference and a manual override survive a long tour', () => {
  const long = { ...ctx, trip: { ...trip, route: flatRoute(120, { stageEnds: [30, 60, 90] }) } };
  const noCooking = { ...checklist, cook: false };
  expect(pack({ ctx: long, checklist: noCooking }).result.kit.stove).toBe(false);
  expect(pack({ ctx: long, checklist: noCooking, setup: { kit: { stove: true }, kitTouched: { stove: true } } }).result.kit.stove).toBe(true);
});

test('[TRIP-PACK-RULES] an explicit shared item cannot hide in lightweight mode or be multiplied by a personal quantity', () => {
  const shared = { ...group, items: [{ by: 1, name: 'Kitchen towel', grams: 130, ml: 200, packed: false }] };
  const p = pack({ group: shared, groupLinks: { 0: 'towel' }, rider: 1, setup: { mode: 'light', qty: { towel: 3 } } });
  expect(p.result.items.find(k => k.id === 'towel')).toEqual({ id: 'towel', kg: 0.13, litres: 0.2, count: 1 });
  expect(pack({ group: shared, groupLinks: { 0: 'towel' }, rider: 0 }).result.items.some(k => k.id === 'towel')).toBe(false);
});

test('[TRIP-PACK-RULES] a personal tube with the same dimensions as the day estimate is still personal gear', () => {
  const tube = { ...tent, id: 'measured-tubes', origin: 'tubes', name: 'Tubes', actual: 0.35, kg: 0.18, rigid: 0 };
  const p = pack({ library: { items: [tube] } });
  expect(p.result.custom.tubes).toEqual({ L: 0.35, kg: 0.18, rigid: 0 });
  expect(p.result.items.find(k => k.id === 'tubes')).toMatchObject({ litres: 0.35, kg: 0.18 });
});

test('[TRIP-PACK-RULES] use measured gear, keep manual values and amounts, and replay detached input', () => {
  const setup = { qty: { socks: 3 }, bags: [{ uid: 3, pos: 'seat' as const, L: 8 }] };
  const request = { library: { items: [tent] }, setup };
  const before = structuredClone(request);
  const p = pack(request);
  expect(p.result.custom.tent).toEqual({ L: 3.4, kg: 1.1, rigid: 32 });
  expect(p.result.proposal).toBeNull();
  expect(p.result.qty.socks).toBe(3);
  expect(p.result.plan.summary.overL).toBeGreaterThan(0);
  expect(p.sources.tent).toBe('library');
  expect(JSON.stringify(p.input)).not.toContain('private');
  expect(engine.calculatePacking(JSON.parse(JSON.stringify(p.input)), bike)).toEqual(p.result);
  p.input.state.bags![0]!.L = 1;
  expect(request).toEqual(before);
  const own = { L: 2, kg: 0.9, rigid: 20 };
  expect(pack({ ...request, setup: { ...setup, custom: { tent: own } } }).result.custom.tent).toEqual(own);
});

test('[TRIP-PACK-RULES] ticks do not assert ownership, ambiguous matches and absent measurements are still open', () => {
  const items = [tent, { ...tent, id: 'second', actual: 6 }];
  const a = pack({ library: { items }, checklist: { ...checklist, checked: ['tent', 'sleep'] } });
  expect(a.unresolved).toEqual(expect.arrayContaining(['tent', 'sleep']));
  expect(a.missing).toEqual([]);
  expect(a.result.custom.tent).toBeUndefined();
  expect(a.result).toEqual(pack({ library: { items } }).result);
  const b = pack({ library: { items }, links: { tent: 'second' }, missing: ['sleep'] });
  expect(b.result.custom.tent?.L).toBe(6);
  expect(b.unresolved).not.toContain('tent');
  expect(b.unresolved).not.toContain('sleep');
  expect(b.missing).toEqual(['sleep']);
  expect(b.result.kit.quilt).toBe(true);
});

test('[TRIP-PACK-RULES] one shared tent follows the explicit carrier, open assignments stay open', () => {
  const request = { group, library: { items: [tent] } };
  const a = pack({ ...request, rider: 0 }), b = pack({ ...request, rider: 1 });
  expect(a.result.items.some(k => k.id === 'tent')).toBe(false);
  expect(a.result.items.find(k => k.id === 'x_group_1')).toMatchObject({ litres: 0.84, kg: 0.61 });
  expect(a.unresolved).not.toContain('tent');
  expect(b.result.items.filter(k => k.id === 'tent')).toEqual([{ id: 'tent', count: 1, litres: 7.25, kg: 2.4 }]);
  expect(b.sources.tent).toBe('group');
  expect(b.result.items.some(k => k.id === 'x_group_1')).toBe(false);
  expect(JSON.stringify(b.input)).not.toContain('private');
  expect(pack(request).groupOpen).toEqual([0, 1]);
  const open = pack({ rider: 1, group: { ...group, items: [{ ...group.items[0]!, by: null }] } });
  expect(open.groupOpen).toEqual([0]);
  expect(open.unresolved).toContain('tent');
  expect(open.result.items.some(k => k.id === 'tent')).toBe(false);
});

test('[TRIP-PACK-RULES] map additions once, suppress skipped kit, and honour deliberate planner choices', () => {
  const extra = [{ id: 'e1', name: ' Lamp ' }, { id: 'e2', name: 'Unknown' }];
  const lamp = { ...blankItem('my-lamp'), name: 'Lamp', litres: 0.45, kg: 0.22 };
  const p = pack({ checklist: { ...checklist, extra, skipped: ['sleep', 'tube'] }, library: { items: [lamp] },
    setup: { kitTouched: { rain: true }, kit: { rain: false } } });
  expect(p.result.items.filter(i => i.id === p.byChecklist.e1?.[0])).toHaveLength(1);
  expect(p.result.kit.quilt).toBe(false);
  expect(p.result.kit.tubes).toBe(false);
  expect(p.result.kit.rain).toBe(false);
  expect(p.result.kit.stove).toBe(true);
  expect(p.unresolved).toContain('e2');
  expect(p.unresolved).not.toContain('e1');
  expect(p.unresolved).not.toContain('sleep');
});

test('[TRIP-PACK-RULES] a short ride keeps the planner defaults, repair choices and bottle rules', () => {
  const day = { ...ctx, trip: { ...trip, route: flatRoute(22) }, tyres: 'tubeless' as const, drive: 'belt' as const };
  const p = pack({ ctx: day });
  expect(p.result.kit).toMatchObject({ tent: false, firstaid: false, link: false, plugs: true, lock: false });
  expect(p.result.waterL).toBeGreaterThan(0);
  expect(p.result.kit.water).toBe(false);
  expect(p.result.kit.snacks).toBe(true);
  expect(p.input.climate).toEqual({});
  expect(p.result.bagCount).toBe(p.result.plan.inUse.length);
});
