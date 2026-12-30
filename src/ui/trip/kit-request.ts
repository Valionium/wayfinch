import type { Trip } from '../../core/types.ts';
import { kitCalendar, tripStamp, tripKitSummary } from '../../core/packing/transfer.ts';
import type { PackingEngine, PackingInput, Setup, AddedKit } from '../../core/packing/engine.js';
import { resolveBikeSpec } from '../../core/bike/index.ts';
import { decodeLibrary, libraryKey } from '../../core/gear/library.ts';
import { readBike, readLoadSummary } from '../../store/loadcheck-read.ts';
import { readInputs } from '../../store/inputs.ts';
import { readChecklist } from '../../store/packing-list.ts';
import { readGroup } from '../../store/trip-library.ts';
import { browserHandoff, handoffGpx, handoffRefusal } from './handoff.ts';
import { loadPacking, previewPacking, replay } from './packing-preview.ts';

type Saved = Setup & {
  packed?: Record<string, boolean>;
  id?: string; kind?: string; saved?: string; updated?: string; isDefault?: boolean;
  bikeProfile?: { id: string } | null; addedKit?: AddedKit[]; settings?: Pick<Setup, 'packEff'>;
  placements?: PackingInput['state']['placements']; updatedAt?: string;
};
const read = (key: string) => JSON.parse(localStorage.getItem('loadcheck:' + key) ?? 'null');
const digest = async (value: unknown) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
  new TextEncoder().encode(JSON.stringify(value)))), n => n.toString(16).padStart(2, '0')).join('');

const values = (engine: PackingEngine, id: string, revision: string) =>
  engine.kitSourceKeys(id, revision).map(key => localStorage.getItem('loadcheck:' + key));

export async function makePreview(trip: Trip, now: Date, member?: number) {
  const [inputs, checklist, group, engine] = await Promise.all([readInputs(now, 'readonly'), readChecklist(trip), readGroup(trip), loadPacking()]);
  if (!inputs || tripStamp(inputs.trip) !== tripStamp(trip)) throw Error('Trip changed');
  const id = trip.journey?.id ?? trip.route.id;
  const source = values(engine, id, '').slice(0, -1);
  const bike = readBike(), bikeId = bike?.id ?? null;
  const summary = readLoadSummary('loadcheck:trip-kit:' + id);
  const associated = tripKitSummary(trip, summary, bikeId);
  const selected = member ?? associated?.packing?.rider;
  const rider = selected !== undefined && group?.riders[selected] ? selected : undefined;
  const sets: Saved[] = [...(read('setups') ?? []), ...(read('setups-more:v1') ?? [])];
  const draft: Saved | null = read('draft');
  const setup = engine.packingSetup(sets, bikeId, s => !!s.bags?.some(b => !b.pos.startsWith('bottle')), read('setup-marks:v1'))
    ?? ((draft?.bikeProfile?.id ?? null) === bikeId ? draft : null);
  const raw = localStorage.getItem(libraryKey);
  const library = raw ? decodeLibrary(JSON.parse(raw)) : undefined;
  if (library === null) throw Error('Unreadable library');
  const p = await previewPacking({
    ctx: { trip, now, forecast: inputs.forecast, routeZones: inputs.routeZones,
      bikeId, bikeType: bike ? resolveBikeSpec(bike, null).type.value : undefined, ebike: bike?.look?.ebike ?? inputs.profile.ebike },
    checklist, bikeProfile: bike, group: group ?? undefined, rider, library,
    setup: { ...setup, packEff: read('packEff') ?? setup?.settings?.packEff ?? null },
  }, engine);
  const stamp = tripStamp(trip);
  const proposal = { v: 2, id, stamp, rider, calendar: kitCalendar(trip), input: p.input,
    bike: bike && { ...bike, notes: '' }, departureDate: trip.departureDate, flatKph: trip.flatKph, pace: trip.pace,
    unresolved: p.unresolved, missing: p.missing, groupOpen: p.groupOpen };
  const revision = await digest(proposal);
  const current = values(engine, id, revision);
  if (source.some((raw, i) => raw !== current[i])) throw Error('Plan changed');
  const copy: Saved | null = JSON.parse(current.at(-1) ?? 'null');
  if (copy) {
    const { bags, kit, kitTouched, pinned, carried, mode, pockets, custom, qty, foodMode, decks, placements, settings, addedKit } = copy;
    p.input = { ...p.input, mode: 'current', addedKit, state: { ...p.input.state, bags, kit, kitTouched, pinned,
      carried, mode, pockets, custom, qty, foodMode, decks, placements, packEff: settings?.packEff } };
    p.result = replay(engine, p.input);
  }
  const catalog = [...engine.packingCatalogue(), ...(copy?.addedKit ?? p.input.addedKit ?? [])];
  const labels = new Map([...catalog, ...checklist.extra].map(k => [k.id, k.name]));
  return { ...p, trip, inputs, bike, group, rider, revision, proposal, labels, catalog, checklist, packed: copy?.packed, guard: await digest(current),
    saved: !!copy && associated?.packing?.revision === revision,
    changed: !!summary && associated?.packing?.revision !== revision };
}

export type Preview = Awaited<ReturnType<typeof makePreview>>;

/** Only the tap on Bag details & kit publishes a request. The classic planner owns every loadcheck write. */
export async function openKit(trip: Trip, preview: Preview) {
  const { proposal, revision } = preview;
  const deps = browserHandoff(() => new Date());
  const early = handoffRefusal(trip.route, null);
  if (early) throw Error(early);
  const gpx = handoffGpx(trip.route, [['v', '2'], ['route', trip.route.hash]]);
  const refusal = handoffRefusal(trip.route, gpx);
  if (refusal) throw Error(refusal);
  const id = deps.randomId(), createdAt = deps.now().toISOString();
  const envelope = { app: 'copilot', kind: 'kit', v: 2, id, createdAt };
  const record = { ...envelope, gpx, proposal, revision, guard: preview.guard };
  await deps.putRecord(record);
  try {
    if (await digest(values(await loadPacking(), proposal.id, revision)) !== preview.guard) throw Error('Plan changed');
    localStorage.setItem('copilot:handoff:v2', JSON.stringify(envelope));
  } catch (e) {
    await deps.deleteRecord(id).catch(() => undefined);
    throw e;
  }
  history.replaceState({ ...history.state, wfTarget: { href: 'kit', y: window.scrollY } }, '', '#/trip?kit');
  deps.go('/tools/bags/#copilot-handoff=' + id + '&kit=2');
}
