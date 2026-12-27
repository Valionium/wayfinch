import { normaliseBike } from '../../core/bike/normalise.ts';
import type { ExportFile } from '../../store/export.ts';

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

// The planner normally assigns a fresh id to a conflicting bike *after* Wayfinch has restored its own data.
// Reserve that copy in the parsed file first, so the two stores agree. Never write the planner's storage.
export function alignPassports(file: ExportFile, bags: Record<string, unknown>, local: unknown, fresh: () => string) {
  if (!file.passports?.length || !Array.isArray(local)) return;
  const profiles: unknown[] = Array.isArray(bags.bikeProfiles) ? bags.bikeProfiles : [];
  const reserved = new Set(file.passports.map((p) => p.bike));
  const bikes = local.map(normaliseBike).filter((b) => !!b);
  const plans = [bags.draft, ...(Array.isArray(bags.setups) ? bags.setups : [])];
  for (const p of file.passports) {
    const id = p.bike;
    const here = bikes.find((b) => b.id === id);
    const raw = profiles.find((b) => record(b) && b.id === id);
    const other = normaliseBike(raw);
    if (!here || JSON.stringify(here) === JSON.stringify(other)) continue;
    const name = other ? other.name.slice(0, 89) + ' · imported' : '';
    const copy = other && bikes.find((b) => !reserved.has(b.id) && b.name === name &&
      JSON.stringify({ ...other, id: b.id, name }) === JSON.stringify(b));
    const mapped = copy?.id ?? 'bike_import_' + fresh();
    reserved.add(mapped);
    // Without a profile the pass must remain in the archive, never on this device's unrelated bike.
    if (other && record(raw)) {
      raw.id = mapped;
      raw.name = name;
    }
    p.bike = mapped;
    for (const log of file.service ?? []) if (log.bike === id) log.bike = mapped;
    if (file.settings.toolBike === id) file.settings.toolBike = mapped;
    const tyres = file.tyres.byBike;
    if (Object.hasOwn(tyres, id)) {
      tyres[mapped] = tyres[id];
      delete tyres[id];
    }
    for (const plan of plans) {
      if (record(plan) && record(plan.bikeProfile) && plan.bikeProfile.id === id) plan.bikeProfile.id = mapped;
    }
  }
}
