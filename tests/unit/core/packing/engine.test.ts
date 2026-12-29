import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { expect, test } from 'vitest';
import * as bike from '../../../../src/core/bike/planner.ts';
import { calculatePacking, type PackingInput } from '../../../../src/core/packing/engine.js';

const { appVM } = createRequire(import.meta.url)('../../../../qa/app-vm.cjs') as {
  appVM(): { run: (source: string) => unknown };
};

// Captured from the planner on 54207e6 before extracting the rules. Check actual
// placements and individual volumes too, not just totals that could cancel out.
const cases: [string, PackingInput, number[], string][] = [
  ['day', {hours: 3, climate: {nightCold: 5, dayMean: 21, wetChance: 15}, state: {nights: 0, month: 6, gpx: {copilotRoute: 'route'}}},
    [1.06, 0.87, 0.5, 0, 0], '87660f0cb4b795bdd98983a986a643673a6027fbd71b29f8c4c44bc22f61b124'],
  ['cold', {hours: 7, climate: {nightCold: -3, dayMean: 6, wetChance: 58}, state: {nights: 0, month: 10, bikeProfile: {tyres: 'tubeless', fit: {style: 'diamond-level', size: 'M'}}, gpx: {copilotRoute: 'route'}}},
    [12.32, 4.17, 2.18, 0, 0], 'd6a87486b706b5615aae76a2b7b709448cb899469d6c7f006e993605c6d53a4a'],
  ['camp', {hours: 19, climate: {nightCold: 4, dayMean: 15, wetChance: 20}, state: {nights: 3, sleep: 'camp', bikeProfile: {drive: 'belt', fit: {style: 'diamond-level', size: 'M'}}, gpx: {copilotRoute: 'route'}}},
    [26.32, 30.32, 8.1, 2.31, 4], 'edf1b528d6f0de0158fd92c851bdd7503595b137b73f560d1dca75753aba1e4f'],
  ['own', {hours: 24, climate: {}, state: {nights: 5, sleep: 'indoor', bags: [{uid: 1, pos: 'frame', L: 6}, {uid: 2, pos: 'bottle', slot: 'dt', L: 0.75}, {uid: 3, pos: 'rack', L: 10, pair: true}, {uid: 4, pos: 'top', slot: 'rear', L: 1.2}], nextUid: 5, qty: {socks: 3}, pinned: {phone: '4-0'}, custom: {socks: {L: 0.27, kg: 0.067, rigid: 0}}, gpx: {copilotRoute: 'route'}}},
    [23.43, 12.8, 6.03, 0, 0], 'cb00836337200fc9cfb960f7f45e43f47d3b4f4846fb516b597f44dfff79d281'],
  ['over', {hours: 10, climate: {}, state: {nights: 2, sleep: 'camp', mode: 'light', bags: [{uid: 1, pos: 'top', L: 1, slot: 'front', longestCm: 12}, {uid: 2, pos: 'frame', L: 5}, {uid: 3, pos: 'rack', L: 6, pair: true}], bikeProfile: {rackMounts: 'no', fit: {style: 'full-suspension', size: 'S'}}, nextUid: 4, qty: {socks: 2}, custom: {quilt: {L: 14, kg: 1.04, rigid: 26}}, gpx: {copilotRoute: 'route'}}},
    [13.64, 34.47, 4.61, 4.55, 20.83], '7b147a3865ea4e12f6b2c343d2e743b9c351b5ff201f4bf91a30ef6fa7fbadb3'],
  ['deck', {hours: 20, climate: {}, state: {nights: 8, sleep: 'camp', bags: [{uid: 1, pos: 'rack', L: 10, pair: true}, {uid: 2, pos: 'bar', L: 12}], nextUid: 3, decks: {rack: true, bar: true}, packEff: 0.84, foodMode: 'all', kitTouched: {rain: true}, kit: {rain: false}, gpx: {copilotRoute: 'route'}}},
    [26.88, 25.39, 12.68, 0, 0], '1258193ad25e84adf0206d254c0148e0e997c9f09630defdec4213a944307776'],
  ['mount', {hours: 9, climate: {}, state: {nights: 1, sleep: 'indoor', bikeProfile: {fit: {style: 'step-through', topTubeBag: 'no', size: 'S'}}, bags: [{uid: 1, pos: 'frame', L: 5}, {uid: 2, pos: 'seat', L: 9}, {uid: 3, pos: 'top', L: 1, slot: 'front'}], nextUid: 4, gpx: {copilotRoute: 'route'}}},
    [7.92, 11.57, 3.73, 1.93, 3.65], '965dc63373b341d5c830f6b91f4a652918e500c89be0132bddee4b4f85e17b00'],
];

test.each(cases)('[TRIP-PACK-RULES] %s matches the original positions, quantities, weight, litres and overflow', (_, input, totals, signature) => {
  const before = structuredClone(input);
  const r = calculatePacking(input, bike);
  const p = r.plan;
  expect([p.summary.mountedL, r.kitL, p.carriedKg, p.unplacedKg, p.summary.overL]).toEqual(totals);
  expect(createHash('sha256').update(JSON.stringify([p.items, p.overflow, p.units, p.byPositionKg,
    r.kit, r.bags, r.custom, r.qty, r.pockets, r.deck])).digest('hex')).toBe(signature);
  expect(input).toEqual(before);
  const vm = appVM();
  // Run the real UI-side read path and its placement cache with an independent state.
  const actual = vm.run(`(() => {
    const { state, hours, climate } = ${JSON.stringify(input)};
    Object.assign(S, {...state, kit: {...S.kit,...state.kit}});
    dayRideHours = () => hours; tripClimate = () => climate;
    applyTripKitDefaults();
    if (!S.nights) oneSpareTube();
    if (!S.nights && afternoonRide() && !S.pockets) S.pockets = {jersey:true,bib:true};
    const proposed = gearBags().length ? null : proposedTripBags();
    if (proposed) {
      for (const id of proposed.leave) {S.kit[id]=false;S.kitTouched[id]=true;}
      S.bags = [...S.bags,...proposed.bags];
    }
    return JSON.stringify(currentPlan());
  })()`);
  expect(JSON.parse(JSON.stringify(p))).toEqual(JSON.parse(String(actual)));
  r.bags[0]!.L = 999;
  expect(calculatePacking(input, bike).bags[0]!.L).not.toBe(999);
  expect(input).toEqual(before);
});

test('[TRIP-PACK-RULES] current plans retain physical placement keys and a fresh pass also honours manual pins', () => {
  const request = cases[3]![1], first = calculatePacking(request, bike);
  const { basis, items, inUse } = first.plan;
  const state = { ...request.state, kit: first.kit, kitTouched: first.kitTouched, custom: first.custom,
    placements: { v: 1 as const, basis, items, inUse } };
  const saved = structuredClone(state);
  for (const mode of ['current', 'fresh'] as const) {
    const next = calculatePacking({ ...request, state, mode }, bike);
    expect(next.plan.items).toEqual(items);
    expect(next.plan.inUse).toEqual(inUse);
    expect(next.plan.hand.kept).toContain('phone');
    expect(next.plan.summary).toEqual(first.plan.summary);
  }
  expect(state).toEqual(saved);
});

test('[TRIP-PACK-RULES] real frame geometry, a measured frame bag and an unavailable mount stay distinct', () => {
  const setup: PackingInput = { hours: 2, climate: {}, state: { nights: 0, month: 6, gpx: { copilotRoute: 'route' },
    bikeProfile: { id: 'my_bike', fit: { style: 'diamond-level', size: { kind: 'letter', value: 'M' },
      bolts: { st: 'no', dt: 'yes', un: 'no' } } },
    bags: [{ uid: 1, pos: 'frame', L: 4.5, shape: 1 }, { uid: 2, pos: 'bottle', slot: 'dt', L: 0.75 },
      { uid: 3, pos: 'bottle', slot: 'st', L: 0.5 }] } };
  const estimated = calculatePacking(setup, bike);
  expect(estimated.bottles.map(b => b.slot)).toEqual(['dt']);
  expect(estimated.plan.unusable.map(x => x.uid)).toEqual([3]);
  setup.state.bags![0]!.userL = true;
  const measured = calculatePacking(setup, bike);
  expect(measured.plan.summary.mountedL).toBe(3.96);
  expect(estimated.plan.summary.mountedL).toBeLessThan(measured.plan.summary.mountedL);
});
test('[TRIP-PACK-RULES] separate mounted bags, unselected capacity and usable bottles', () => {
  const r = calculatePacking(cases[3]![1], bike);
  expect(r.bagCount).toBe(r.plan.inUse.length);
  expect(r.bottles.map(b => b.slot)).toEqual(['dt']);
  expect(r.waterL).toBe(0.75);
  expect(r.ratedL).toBeLessThanOrEqual(r.availableL);
  const own = calculatePacking({ ...cases[0]![1], state: { nights: 0,
    bags: [{ uid: 1, pos: 'rack', L: 10, pair: true }, { uid: 2, pos: 'bottle', slot: 'dt', L: 0.75 }] } }, bike);
  expect(own.availableL).toBe(20);
  expect(own.plan.summary.mountedL).toBeCloseTo(own.ratedL * 0.88);
  expect(own.ratedL).toBe(own.bagCount * 10);
});

test('[TRIP-PACK-RULES] reject invalid measures, conflicting IDs and non-planner quantities', () => {
  const run = (state: PackingInput['state']) => calculatePacking({ state, hours: 2, climate: {} }, bike);
  expect(() => run({ nights: 31 })).toThrow(RangeError);
  expect(() => run({ nights: 1, packEff: 1.01 })).toThrow(RangeError);
  expect(() => run({ nights: 1, qty: { socks: 10 } })).toThrow(RangeError);
  expect(() => run({ nights: 1, custom: { socks: { L: NaN, kg: 0 } } })).toThrow(RangeError);
  expect(() => run({ nights: 1, bags: [{ uid: 1, pos: 'bar', L: 5 }, { uid: 1, pos: 'seat', L: 5 }] })).toThrow(RangeError);
  expect(() => calculatePacking({ ...cases[0]![1], addedKit: [
    { id: '__proto__', cat: 'Wear', L: 1, kg: 1, name: 'Boots' },
  ] }, bike)).toThrow(RangeError);
});

test('[TRIP-PACK-RULES] rider mounts, hand placement, pockets and the frozen pack factor', () => {
  const run = (k: number) => calculatePacking(cases[k]![1], bike);
  expect(run(0).pockets.phone).toBe('bib');
  expect(run(2).packEff).toBe(0.88);
  expect(run(3).plan.hand.kept).toContain('phone');
  expect(run(5).deck).toEqual(['quilt', 'pad', 'tent']);
  expect(run(6).plan.unusable.map(x => x.uid)).toEqual([1, 3]);
});
