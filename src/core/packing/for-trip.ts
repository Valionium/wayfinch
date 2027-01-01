import { effectiveVolume, normalName, type Gear, type Kit, type Library } from '../gear/library.ts';
import type { Group } from '../route/group.ts';
import { packingList, type PackContext } from '../route/packing-list.ts';
import { overnightKit } from '../route/stays.ts';
import { travel } from '../route/travel.ts';
import type { AddedKit, BikeGeometry, PackingBike, PackingEngine, PackingInput, Setup } from './engine.js';

type Checklist = {
  checked: readonly string[]; skipped: readonly string[]; extra: readonly { id: string; name: string }[];
  cold: boolean; cook: boolean;
};
export type TripPacking = {
  ctx: PackContext; checklist: Checklist; bikeProfile?: PackingBike | null;
  setup?: Setup & { addedKit?: AddedKit[] }; library?: Pick<Library, 'items'>;
  climate?: PackingInput['climate']; group?: Group; rider?: number;
  /** Kit ID (or an extra checklist ID) to library ID. Group row to kit ID. */
  links?: Record<string, string>; groupLinks?: Record<number, string>;
  /** Checklist IDs explicitly reported missing. A tick alone says nothing about ownership. */
  missing?: readonly string[];
};

// Relationships describe the request. The existing kit rules decide what is
// actually packed, including what is worn, pocketed or carried in bottle cages.
const kitItems = {
  phone: ['phone', 'cables'], wallet: ['docs', 'cash'], water: ['water'], food: ['food', 'snacks'],
  lock: ['lock'], firstAid: ['firstaid'], reservoir: ['water'], power: ['bank'], rain: ['rain', 'rainpants'],
  warm: ['puffy'], sun: ['sun'], socks: ['socks'], change: ['base1', 'base2', 'bibs', 'underwear'],
  pump: ['pump', 'levers'], tube: ['tubes', 'patch'], tools: ['tool'], plugs: ['plugs'], link: ['link'],
  shift: ['shiftcharger'], boot: ['boot'], wash: ['teeth', 'wash', 'towel'], tent: ['tent'], sleep: ['quilt'],
  mat: ['pad'], stove: ['stove', 'pot', 'spork'],
};
const related = new Map<string, string[]>(Object.entries(kitItems));
const outside = new Set(['helmet', 'lights', 'booking']);
const aliases = new Map([['zelt', 'tent'], ['sleeping bag', 'quilt'], ['schlafsack', 'quilt'],
  ['isomatte', 'pad'], ['kocher', 'stove'], ['stove', 'stove']]);
const unique = <T>(a: T[]) => a.length === 1 ? a[0] : undefined;
const measures = (g: Gear) => ({ L: effectiveVolume(g), kg: g.kg, rigid: g.rigid });

function bicycle(ctx: PackContext, bike: PackingBike = {}): PackingBike {
  const { id, fit, brakes, suspension, rackMounts, pressure, frontTyre, rearTyre, look } = bike;
  return { id, fit, brakes, suspension, rackMounts, pressure, frontTyre, rearTyre, look,
    drive: bike.drive ?? ctx.drive, tyres: bike.tyres ?? ctx.tyres, shifting: bike.shifting ?? ctx.shifting };
}

type Source = 'setup' | 'library' | 'group' | 'estimate';

/** The caller provides snapshots only. No planner DOM, persistence, clock, or forecast fetch. */
export function packForTrip(request: TripPacking, engine: PackingEngine, geometry: BikeGeometry) {
  const { ctx, checklist, setup = {}, library, group, rider, links = {}, groupLinks = {} } = request;
  const { trip } = ctx;
  const { count, start } = travel(trip);
  const bikeProfile = bicycle(ctx, request.bikeProfile ?? {});
  const { drive, tyres, shifting } = bikeProfile;
  const list = packingList({ ...ctx, drive, tyres, shifting, cook: checklist.cook, cold: checklist.cold });
  const camp = count > 1 && overnightKit(trip).camp;
  const catalogue = engine.packingCatalogue();
  const addedKit: AddedKit[] = (setup.addedKit ?? []).map(({ id, name, cat, L, kg, rigid, comfort }) =>
    ({ id, name, cat, L, kg, rigid, comfort }));
  const definitions = new Map<string, Kit>([...catalogue, ...addedKit].map(k => [k.id, k]));
  const sources: Record<string, Source> = {};
  // Match the planner's treatment of saved choices predating kitTouched.
  const manual = setup.kitTouched ?? Object.fromEntries(Object.keys(setup.kit ?? {}).map(id => [id, true]));
  const kit = { ...setup.kit }, kitTouched = { ...manual }, qty = { ...setup.qty };
  const carried = { ...setup.carried }, custom = { ...setup.custom };
  const select = (id: string, value: boolean) => { kit[id] = value; kitTouched[id] = true; };
  const gear = library?.items ?? [];
  const linked = (id: string) => gear.find(g => g.id === links[id]);
  const origins = new Map<string, string>();
  for (const [id, k] of definitions) {
    const own = addedKit.includes(k);
    const match = links[id] ? linked(id) : unique(gear.filter(g => g.origin === id ||
      (own && !g.origin && g.cat === k.cat && normalName(k.name) === normalName(g.name))));
    if (match) origins.set(match.id, id);
    if (custom[id] || own) sources[id] = 'setup';
    else if (match) { custom[id] = measures(match); sources[id] = 'library'; }
    else sources[id] = 'estimate';
  }

  const skipped = new Set(checklist.skipped);
  const byChecklist: Record<string, string[]> = {};
  const add = (k: Kit, source: Source) => {
    if (addedKit.length >= 400 || k.L > 100) return;
    let id = k.id;
    for (let i = 1; definitions.has(id); i++) id = k.id + '_' + i;
    const item = { ...k, id };
    definitions.set(id, item);
    addedKit.push(item);
    select(id, true);
    sources[id] = source;
    return id;
  };

  if (camp && !checklist.cook) {
    for (const id of related.get('stove')!) if (!manual[id]) select(id, false);
  }
  for (const row of [...list.items, ...checklist.extra]) {
    const ids = [...(related.get(row.id) ?? [])];
    byChecklist[row.id] = ids;
    if (skipped.has(row.id)) {
      for (const id of ids) if (!manual[id]) select(id, false);
      continue;
    }
    if ('count' in row && row.id === 'socks' && row.count && !qty.socks) qty.socks = Math.ceil(row.count / 2);
    if (row.id === 'stove' && camp) {
      for (const id of ids) if (!manual[id]) select(id, true);
    }
    if (row.id === 'boot' && !manual.boot) select('boot', true);
    if (ids.length || outside.has(row.id)) continue;
    const name = 'name' in row ? normalName(row.name) : null;
    const own = unique(addedKit.filter(k => normalName(k.name) === name));
    const match = links[row.id] ? linked(row.id) : unique(gear.filter(g => normalName(g.name) === name));
    const existing = (match && (origins.get(match.id) ?? (definitions.has(match.origin) ? match.origin : undefined))) ?? own?.id;
    if (existing) {
      ids.push(existing);
      if (!manual[existing]) select(existing, true);
      if (match && !custom[existing] && sources[existing] === 'estimate') {
        custom[existing] = measures(match);
        sources[existing] = 'library';
        origins.set(match.id, existing);
      }
    } else if (match) {
      const id = add({ id: 'x_' + row.id.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 68),
        name: match.name, cat: match.cat, ...measures(match) }, 'library');
      if (id) { ids.push(id); origins.set(match.id, id); }
    }
  }

  // Group weights and volumes are totals for a single shared load, even for
  // a catalogue item that can normally be selected in multiples.
  const groupOpen: number[] = [];
  const shared = new Set<string>(), assigned = new Set<string>(), undecided = new Set<string>();
  group?.items.forEach((g, index) => {
    const name = normalName(g.name);
    const match = unique(gear.filter(k => normalName(k.name) === name));
    const key = groupLinks[index] ?? aliases.get(name) ?? (match && origins.get(match.id)) ??
      unique([...definitions.values()].filter(k => normalName(k.name) === name))?.id;
    const def = key ? definitions.get(key) : undefined;
    if (def && !shared.has(def.id)) { shared.add(def.id); select(def.id, false); }
    const open = () => { groupOpen.push(index); if (def) undecided.add(def.id); };
    if (g.by === null || rider === undefined || !group.riders[rider] || !group.riders[g.by]) return open();
    if (g.by !== rider) return;
    const L = g.ml / 1000, kg = g.grams / 1000;
    if (L > 100 || kg > 100) return open();
    const standard = catalogue.find(k => k.id === key);
    if (def && !assigned.has(def.id) && !standard?.perDay && (!standard?.camp || camp)) {
      const id = def.id;
      custom[id] = { L, kg, rigid: def.rigid ?? 0 };
      qty[id] = 1;
      select(id, true);
      carried[id] = true;
      sources[id] = 'group';
      assigned.add(id);
    } else {
      const id = add({ id: 'x_group_' + index, name: g.name, L, kg, cat: def?.cat ?? 'Person', rigid: def?.rigid }, 'group');
      if (!id) open();
    }
  });

  const unresolved: string[] = [], missing: string[] = [];
  for (const [row, ids] of Object.entries(byChecklist)) {
    if (skipped.has(row) || outside.has(row)) continue;
    if (request.missing?.includes(row)) missing.push(row);
    else if (!ids.length || ids.some(id => undecided.has(id) || (!shared.has(id) && sources[id] === 'estimate'))) unresolved.push(row);
  }
  const { bags, nextUid, pinned, decks, pockets, mode, packEff, foodMode } = setup;
  const state: PackingInput['state'] = {
    bags, nextUid, pinned, decks, pockets, mode, packEff, foodMode, kit, kitTouched, qty, carried, custom, bikeProfile,
    nights: count - 1, sleep: camp ? 'camp' : 'indoor', month: start ? Number(start.slice(5, 7)) - 1 : ctx.now.getUTCMonth(),
    measuredTubes: sources.tubes === 'library' || sources.tubes === 'group',
    southernHemisphere: (trip.route.points[0]?.lat ?? 0) < 0, gpx: { copilotRoute: trip.route.hash || trip.route.id },
  };
  const hours = trip.route.stages.reduce((n, stage) => n + stage.ridingHours, 0);
  const { min, ridingMean, wetChance } = list.weather;
  // The day-ride rule uses the coldest riding hour and mean. No overnight low is inferred.
  const climate = request.climate ?? (count === 1 && min !== null ? { nightCold: min, dayMean: ridingMean, wetChance } : {});
  const input: PackingInput = structuredClone({ state, hours, climate, addedKit });
  const result = engine.calculatePacking(input, geometry);
  return { input, result, byChecklist, sources, unresolved, missing, groupOpen, required: list.items };
}
