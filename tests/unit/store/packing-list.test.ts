import { beforeEach, expect, test } from 'vitest';
import { freshStore, trip, route } from './helpers.ts';
import { readTrip, replaceRoute, saveTrip, RouteGoneError } from '../../../src/store/trip.ts';
import { editChecklist, readChecklist } from '../../../src/store/packing-list.ts';
import { exportAll, importAll } from '../../../src/store/export.ts';
import { packingStageKey, readStagePacking, readSupplyRates, saveStagePackingField, saveSupplyRate } from '../../../src/store/stage-packing.ts';
import { openTour, saveTour } from '../../../src/store/trip-library.ts';

beforeEach(freshStore);

test('[TRIP-PACKLIST] independent edits survive reload and backup. A replacement refuses stale writes', async () => {
  const first = trip();
  await saveTrip(first);
  await Promise.all([
    editChecklist(first, { type: 'tick', id: 'helmet', value: true }),
    editChecklist(first, { type: 'add', name: '  Camera  ' }),
    editChecklist(first, { type: 'skip', id: 'rain', value: true }),
  ]);
  const list = await readChecklist(first);
  expect(list.checked).toEqual(['helmet']);
  expect(list.skipped).toEqual(['rain']);
  expect(list.extra[0]?.name).toBe('Camera');
  expect((await exportAll()).trip?.packing?.checklist).toEqual(list);
  await readTrip();
  await replaceRoute(route({ id: 'next', hash: 'changed' }, 50));
  await expect(editChecklist(first, { type: 'reset' })).rejects.toBeInstanceOf(RouteGoneError);
  expect((await readChecklist((await readTrip())!)).checked).toEqual([]);
});

test('[TRIP-PACKLIST] reopening the saved journey restores custom items, a new date starts unchecked', async () => {
  const first = trip({ departureDate: '2026-06-20' });
  await saveTrip(first);
  await editChecklist(first, { type: 'add', name: 'Coffee' });
  await editChecklist(first, { type: 'tick', id: 'helmet', value: true });
  const tour = await saveTour(first, 'Lakes', null);
  await openTour(tour, first, null, '2026-07-12');
  const repeated = (await readTrip())!;
  const state = await readChecklist(repeated);
  expect(state.checked).toEqual([]);
  expect(state.extra[0]?.name).toBe('Coffee');
  await expect(editChecklist(first, { type: 'reset' })).rejects.toBeInstanceOf(RouteGoneError);
  await openTour(tour, repeated, null, first.departureDate);
  expect((await readChecklist((await readTrip())!)).checked).toEqual(['helmet']);
});

test('[TRIP-PACKLIST] backups restore a personal list alongside notes. A damaged list cannot replace the local copy', async () => {
  const active = trip();
  const stage = packingStageKey(active.route.stages[0]!);
  await saveTrip(active);
  await saveStagePackingField(active.route.id, stage, 'gear', 'Bag for wet clothes');
  await saveSupplyRate(active.route.id, 'water', 0.6);
  const item = (await editChecklist(active, { type: 'add', name: 'Camera' })).extra[0]!;
  await editChecklist(active, { type: 'tick', id: item.id, value: true });
  const state = await editChecklist(active, { type: 'cold', value: true });
  const file = JSON.parse(JSON.stringify(await exportAll())) as Awaited<ReturnType<typeof exportAll>>;
  await freshStore();
  expect((await importAll(file)).ok).toBe(true);
  expect(await readChecklist(active)).toEqual(state);
  expect(await readSupplyRates(active.route.id)).toEqual({ water: 0.6, food: null });
  expect((await readStagePacking(active.route.id, stage)).gear).toBe('Bag for wet clothes');
  file.trip!.packing!.checklist!.extra = [{ id: 'helmet', name: 'Invalid' }];
  expect((await importAll(file)).ok).toBe(true);
  expect(await readChecklist(active)).toEqual(state);
  const removed = await editChecklist(active, { type: 'remove', id: item.id });
  expect(removed.checked).toEqual([]);
  expect(removed.extra).toEqual([]);
});

test('[TRIP-PACKLIST] using the active saved trip again carries the latest edits, including notes, without stale ticks', async () => {
  const active = trip({ departureDate: '2026-06-20' });
  await saveTrip(active);
  const tour = await saveTour(active, 'Weekend', null);
  const stage = packingStageKey(active.route.stages[0]!);
  await saveStagePackingField(active.route.id, stage, 'gear', 'Spare key');
  await editChecklist(active, { type: 'tick', id: 'pump', value: true });
  await editChecklist(active, { type: 'skip', id: 'power', value: true });
  await openTour(tour, active, null, '2026-07-12');
  expect(await readChecklist((await readTrip())!)).toMatchObject({ checked: [], skipped: ['power'] });
  expect((await readStagePacking(active.route.id, stage)).gear).toBe('Spare key');
});

test('[TRIP-LEAVE] a changed bag retains the count and a stale tab cannot replace it', async () => {
  const t = trip();
  await saveTrip(t);
  const item = { id: 'socks', row: 'socks', name: 'Socks', count: 3, pos: 'seat', kg: .15, litres: .5, group: 'Wear' };
  const edit = { type: 'piece' as const, item, rows: [item], before: 0, n: 1 };
  await editChecklist(t, edit);
  await expect(editChecklist(t, { ...edit, n: 3 })).rejects.toThrow();
  const next = { ...item, pos: 'bar', count: 4 };
  const result = await editChecklist(t, { ...edit, item: next, rows: [next], before: 1, n: 2 });
  expect(result.pieces).toEqual([{ id: 'socks', row: 'socks', n: 2 }]);
  expect(result.checked).toEqual([]);
  expect((await exportAll()).trip?.packing?.checklist).toEqual(result);
  expect((await editChecklist(t, { type: 'reset' })).pieces).toBeUndefined();
});
