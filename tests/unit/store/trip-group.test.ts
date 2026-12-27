import { beforeEach, expect, test } from 'vitest';
import { distribute, groupOf, loads, withoutRider, type Group } from '../../../src/core/route/group.ts';
import { readTrip, saveTrip } from '../../../src/store/trip.ts';
import { buildRoute } from '../../../src/core/route/profile.ts';
import { planStages } from '../../../src/core/route/stages.ts';
import { DEFAULT_SETTINGS } from '../../../src/store/rules.ts';
import { proposalText, readProposal } from '../../../src/store/proposal.ts';
import { saveTour, listTours, openTour, saveProposedTour, readGroup, saveGroup } from '../../../src/store/trip-library.ts';
import { exportAll, importAll } from '../../../src/store/export.ts';
import { freshStore, trip } from './helpers.ts';

beforeEach(freshStore);
const rider = { name: 'Alva', bike: 'Gravel', speed: 20, grams: 3000, ml: 5000, paid: 1001 };
const tent = { name: 'Tent', grams: 2000, ml: 6000, by: null, packed: false };
const team: Group = { riders: [rider, { ...rider, name: 'Jo', ml: 9000, speed: 15, paid: 0 }],
  items: [tent, { ...tent, name: 'Stove', grams: 1000, ml: 1800, by: 0, packed: true },
    { ...tent, name: 'Water', grams: 4000, ml: 4000 }], meet: 'Station · 9 am' };

async function plan() {
  const route = await buildRoute([{ lat: 48, lon: 8, ele: 300 }, { lat: 49, lon: 8, ele: 510 },
    { lat: 50, lon: 8, ele: 550 }], 'Test', 'gpx');
  route.stages = planStages(route, { ...DEFAULT_SETTINGS, nights: 1 });
  return trip({ route, startTime: '09:00' });
}

test('[TRIP-GROUP] only share unassigned loads that fit, keep packed items, settle every cent and detach removed riders', () => {
  const next = distribute(team);
  expect(next.items.map((it) => it.by)).toEqual([1, 0, null]);
  expect(next.items[1]?.packed).toBe(true);
  expect(team.items[0]?.by).toBeNull();
  expect(distribute(next)).toEqual(next);
  const rows = loads(next);
  expect(rows.map((r) => r.grams)).toEqual([1000, 2000]);
  expect(rows.map((r) => r.balance)).toEqual([500, -500]);
  const smaller = withoutRider(next, 0);
  expect(smaller.items.map((it) => it.by)).toEqual([0, null, null]);
  expect(smaller.items[1]?.packed).toBe(false);
  expect(groupOf(smaller)).toEqual(smaller);
});

test('[TRIP-GROUP] every suggested assignment respects both capacities from solo to 30 riders and all balances cancel', () => {
  for (let count = 1; count <= 30; count++) {
    const riders = Array.from({ length: count }, (_, n) => ({
      ...rider, name: String(n), grams: n * 350, ml: (count - n) * 700, paid: 1237 * n + 21,
    }));
    const items = Array.from({ length: 60 }, (_, i) => ({
      ...tent, grams: 100 + i * 631 % 2000, ml: 200 + i * 317 % 6000,
    }));
    const result = distribute({ riders, items, meet: '' });
    expect(result.items).toHaveLength(items.length);
    const rows = loads(result);
    expect(rows.reduce((sum, r) => sum + r.balance, 0)).toBe(0);
    for (const [i, row] of rows.entries()) {
      expect(row.grams).toBeLessThanOrEqual(riders[i]!.grams);
      expect(row.ml).toBeLessThanOrEqual(riders[i]!.ml);
    }
    expect(distribute(result)).toEqual(result);
  }
});

test('[TRIP-GROUP] explicit group proposals allow replies on the same route without carrying personal gear or replacing the current journey', async () => {
  const t = await plan();
  const extra = { ...team, riders: [{ ...rider, email: 'private' }, team.riders[1]!], items: [{ ...tent, price: 'private' }] };
  expect(proposalText({ ...t, ...{ group: team } }, 'Weekend', '')).not.toContain('Alva');
  const file = proposalText(t, 'Weekend', '', extra);
  expect(file).not.toContain('private');
  const proposal = await readProposal(file, DEFAULT_SETTINGS);
  expect(proposal.group?.items).toEqual([tent]);
  expect(await listTours()).toHaveLength(0);
  await saveProposedTour(proposal.trip, '', proposal.group);
  await saveProposedTour(proposal.trip, '', team);
  expect(await listTours()).toHaveLength(2);
  expect(await readTrip()).toBeNull();
  const archived = (await listTours()).find((v) => v.group?.items.length === 3)!;
  await openTour(archived, null, null, archived.plan.departureDate);
  expect(await readGroup((await readTrip())!)).toEqual(team);
  for (const group of [{ ...team, riders: [rider, rider] }, { ...team, riders: [] }, { ...team, items: [{ ...tent, by: 3 }] },
    { ...team, items: [{ ...tent, packed: true }] }, { ...team, items: [{ ...tent, grams: -2 }] }]) {
    await expect(readProposal(JSON.stringify({ ...JSON.parse(file), group }), DEFAULT_SETTINGS)).rejects.toThrow();
  }
});

test('[TRIP-GROUP] reject stale edits, back up active and saved groups and reset payments and checkmarks on a repeat', async () => {
  const t = await plan();
  await readTrip();
  await saveTrip(t);
  await saveGroup(t, null, team);
  await expect(saveGroup(t, null, distribute(team))).rejects.toThrow();
  await expect(saveGroup({ ...t, departureDate: null }, team, null)).rejects.toThrow();
  await saveTour(t, 'Test', null);
  await saveGroup(t, team, distribute(team));
  expect((await listTours())[0]?.group).toEqual(distribute(team));
  await saveGroup(t, distribute(team), team);
  const file = await exportAll(true);
  expect(file.trip?.group).toEqual(team);
  expect(file.library?.tours[0]?.group).toEqual(team);
  expect((await importAll({ ...file, trip: { ...file.trip, group: {} } })).ok).toBe(false);
  await saveGroup(t, team, null);
  expect((await listTours())[0]?.group).toBeUndefined();
  freshStore();
  expect((await importAll(file)).ok).toBe(true);
  const tour = (await listTours())[0]!;
  expect(await readGroup((await readTrip())!)).toEqual(team);
  await openTour(tour, (await readTrip())!, null, '2028-04-04');
  const repeat = await readGroup((await readTrip())!);
  expect(repeat?.riders[0]?.paid).toBe(0);
  expect(repeat?.items[1]?.packed).toBe(false);
  expect(repeat?.meet).toBe('');
});
