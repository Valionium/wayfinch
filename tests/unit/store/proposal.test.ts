import { beforeEach, expect, test } from 'vitest';
import { freshStore, trip } from './helpers.ts';
import { buildRoute } from '../../../src/core/route/profile.ts';
import { planStages } from '../../../src/core/route/stages.ts';
import { DEFAULT_SETTINGS } from '../../../src/store/rules.ts';
import { listTours, openTour, saveProposedTour } from '../../../src/store/trip-library.ts';
import { proposalText, readProposal } from '../../../src/store/proposal.ts';
import { listVariants, saveVariant, tripFor } from '../../../src/store/variants.ts';
import { readTrip } from '../../../src/store/trip.ts';

beforeEach(freshStore);
async function plan() {
  const route = await buildRoute([{ lat: 48, lon: 8, ele: 300 }, { lat: 49, lon: 8, ele: 510 },
    { lat: 50, lon: 8, ele: 550 }], 'Private route name', 'gpx');
  route.stages = planStages(route, { ...DEFAULT_SETTINGS, nights: 1 });
  route.gpxStops = [{ name: 'Private stop', lat: 48, lon: 8 }];
  return trip({ route, flatKph: DEFAULT_SETTINGS.flatKph, startTime: '09:00', departureDate: '2027-01-21' });
}

test('[TRIP-PROPOSAL] share only the reviewed plan, preview without writing, keep a separate trip and compare the reply', async () => {
  const source = await plan();
  const file = proposalText({ ...source, ...{ journal: ['Private photo'], budget: 'Private costs' } }, 'Weekend', 'Meet here');
  expect(file).not.toContain('Private');
  const offer = await readProposal(file, DEFAULT_SETTINGS);
  expect(offer.note).toBe('Meet here');
  expect(offer.trip.route.hash).toBe(source.route.hash);
  expect(offer.trip.route.stages.map((s) => s.endKm)).toEqual(source.route.stages.map((s) => s.endKm));
  expect(await listTours()).toHaveLength(0);
  await saveProposedTour(offer.trip, offer.note);
  expect(await readTrip()).toBeNull();
  const [copy] = await listTours();
  expect(copy?.name).toBe('Weekend');
  await openTour(copy!, null, null, copy!.plan.departureDate);
  const local = (await readTrip())!;
  const reply = await readProposal(proposalText({ ...local, startTime: '10:00' }, 'Later', 'An hour later'), DEFAULT_SETTINGS);
  await saveVariant(reply.trip, 'Later');
  expect(tripFor(local, (await listVariants())[0]!)?.startTime).toBe('10:00');
  expect((await readTrip())?.startTime).toBe('09:00');
  await expect(saveProposedTour(offer.trip, offer.note)).rejects.toThrow();
});

test('[TRIP-PROPOSAL] reject invalid coordinates, section breaks, dates and stage splits without creating a trip', async () => {
  const file = JSON.parse(proposalText(await plan(), 'Test', ''));
  for (const bad of [{ kind: 'export' }, { v: 2 }, { points: [[97, 8, 100], [30, 2, null]] }, { ends: [99, 60] },
    { ends: [-10] }, { points: [[48, 8, 0, true], [49, 8, 0]] }, { startTime: '30:00' }, { departureDate: '2026-02-30' }]) {
    await expect(readProposal(JSON.stringify({ ...file, ...bad }), DEFAULT_SETTINGS)).rejects.toThrow();
  }
  expect(await listTours()).toHaveLength(0);
});
