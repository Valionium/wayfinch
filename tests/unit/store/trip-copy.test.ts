import { beforeEach, expect, test } from 'vitest';
import { freshStore, trip } from './helpers.ts';
import { buildRoute } from '../../../src/core/route/profile.ts';
import { planStages } from '../../../src/core/route/stages.ts';
import { DEFAULT_SETTINGS } from '../../../src/store/rules.ts';
import { listTours, openTour, saveCopy } from '../../../src/store/trip-library.ts';
import { copyText, previewCopy } from '../../../src/store/trip-copy.ts';
import { readTrip } from '../../../src/store/trip.ts';
import { readChecklist } from '../../../src/store/packing-list.ts';

beforeEach(freshStore);
async function source() {
  const route = await buildRoute([{ lat: 48, lon: 8, ele: 300 }, { lat: 49, lon: 8, ele: 510 },
    { lat: 50, lon: 8, ele: 550 }], 'Weekend', 'gpx');
  route.stages = planStages(route, { ...DEFAULT_SETTINGS, nights: 1 });
  return trip({ route, flatKph: DEFAULT_SETTINGS.flatKph, startTime: '09:00', departureDate: '2027-01-21',
    journey: { id: 'rail', days: [{ id: 'a', ride: false, night: { kind: 'private', name: 'Private name',
      note: 'Private note', contact: { phone: '+4900000000' } } }, { id: 'b', ride: true }, { id: 'c', ride: true }] } });
}
const list = { checked: ['tent'], skipped: [], cold: false, cook: true, extra: [],
  pieces: [{ id: 'socks', row: 'socks', n: 1 }], manifest: { v: 1 as const, bags: [], rows: [] } };
const at = '2026-12-29T05:30:00.000Z';
test('[TRIP-COPY] no notes by default, no writes before acceptance, keep the active journey and reject duplicate or future versions', async () => {
  const t = await source();
  const file = copyText({ ...t, ...{ journal: 'Private diary', position: 5 } }, list, at, false);
  expect(file).not.toMatch(/Private|490000|prepared|forecast|position/);
  const a = await previewCopy(file);
  expect(a.trip.journey?.days?.map(d => d.ride)).toEqual([false, true, true]);
  expect(await listTours()).toHaveLength(0);
  for (const edit of [{ v: 2 }, { days: [] }, { kind: 'trip-proposal' }, { checklist: { ...list, pieces: [{ id: 'bad', n: -1 }] } }])
    await expect(previewCopy(JSON.stringify({ ...JSON.parse(file), ...edit }))).rejects.toThrow();
  await saveCopy(a);
  const [first] = await listTours();
  await openTour(first!, null, DEFAULT_SETTINGS.nights, t.departureDate);
  const active = (await readTrip())!;
  expect((await readChecklist(active)).pieces).toEqual(list.pieces);
  const again = await previewCopy(copyText(t, list, '2026-12-30T00:00:00.000Z', false));
  expect(again.trip.journey!.id).toBe(a.trip.journey!.id);
  await expect(saveCopy(again)).rejects.toThrow();
  const changed = await previewCopy(copyText(t, list, at, true));
  expect(changed.trip.journey?.days?.[0]?.night?.note).toBe('Private note');
  await saveCopy(changed);
  expect(await listTours()).toHaveLength(2);
  expect(await readTrip()).toEqual(active);
});

test('[TRIP-COPY] two previews race for a single entry, optional supplies survive and custom names stay private', async () => {
  const t = await source();
  const meals = { people: 1, interval: 60, diet: 'plant' as const, dinner: 'cook' as const, fuel: 80, own: 0, out: 0, shops: [45], checked: [] };
  const battery = { wh: 500, start: 100, spare: 0, reserve: 10, rate: 6, mode: 1, mass: 100, bags: 2, temp: 20, watts: 80,
    stops: [{ km: 60, min: 30 }] };
  const extra = { id: 'own-private', name: 'Unlisted personal item' };
  const row = { id: 'list_own-private', row: extra.id, name: extra.name, group: 'Person', pos: 'seat', count: 1, kg: 0, litres: 0 };
  const custom = { ...list, extra: [extra], manifest: { ...list.manifest, rows: [row] } };
  const minimal = copyText(t, custom, at, false);
  expect(minimal).not.toContain(extra.name);
  expect(JSON.parse(minimal)).not.toHaveProperty('meals');
  expect(JSON.parse(minimal)).not.toHaveProperty('battery');
  expect(copyText(t, custom, at, true)).toContain(extra.name);
  expect(custom.extra[0]!.name).toBe(extra.name);
  const bytes = copyText(t, custom, at, false, { meals, battery });
  const result = await Promise.allSettled([saveCopy(await previewCopy(bytes)), saveCopy(await previewCopy(bytes))]);
  expect(result.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  expect(await listTours()).toMatchObject([{ meals, battery }]);
  expect(await readTrip()).toBeNull();
});
