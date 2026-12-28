// Export, import and Delete co-pilot data (spec sections 3.5 and 4.4). The file holds the co-pilot's own data: profile, trip,
// settings, calibration and tyre details. Positions, check-ins, day starts, the route-end date, water left
// and Plan tomorrow stay out. You adds the separately managed Bag planner section to the download.
import { deleteDB } from 'idb';
import type { Profile, Trip } from '../core/types.ts';
import { tripOf } from './trip-record.ts';
import type { Ride } from '../core/engines/water-learning.ts';
import { W } from '../core/wording/en.ts';
import { IM } from '../core/wording/en-import.ts';
import { Y } from '../core/wording/en-you.ts';
import { IR } from '../core/wording/en-import-refuse.ts';
import { exportTyres, importTyres } from '../tools/tyre/storage.ts';
import { clearCopies, flushWrites, markChanged, nextStamp, noteCopy, tracked } from './changed.ts';
import { closeDb, CURRENT, DB_NAME, inTx } from './db.ts';
import type { Tx } from './db.ts';
import { DEFAULT_PROFILE, PROFILE_META, usableProfile } from './profile.ts';
import { DEFAULT_SETTINGS, settingProblem, tripProblem, usableTrip } from './rules.ts';
import type { Settings } from './rules.ts';
import { readLocalSettings, SETTINGS_KEY, writeLocalSettings } from './settings-local.ts';
import { exportPacking, importPacking } from './stage-packing.ts';
import type { PackingBackup } from './stage-packing.ts';
import type { Budget } from '../core/route/trip-budget.ts';
import { foodPlan, type FoodPlan } from '../core/route/meals.ts';
import { exportFood, importFood } from './trip-meals.ts';
import { batteryPlan, type BatteryPlan } from '../core/route/ebike.ts';
import { exportBattery, importBattery } from './trip-battery.ts';
import { groupOf, type Group } from '../core/route/group.ts';
import { exportGroup, importGroup } from './trip-group.ts';
import { exportBudget, importBudget } from './trip-budget.ts';
import { exportPasses, importPasses, passports, type Passport } from './bike-pass.ts';
import type { RideDay } from '../core/engines/personal-pace.ts';
import { exportTimes, importTimes, times } from './ride-times.ts';
import { exportLogs, importLogs, logs, type Log } from './service-log.ts';
import { exportJournal, importJournal, journal, restoreJournal, savedJournal, unlinkJournal, type JournalDay } from './journal.ts';
import { checkedLibrary, exportLibrary, mergeLibrary, prepareMerge, type Library, type PreparedMerge } from './library-backup.ts';
import { currentTour, storedTours, type Track } from './trip-library.ts';
import { sameDistances, TRACK } from './saved-routes.ts';
import { clearRouteData, forgetPlanTomorrow, forgetRouteChoices, readStamp, ROUTE_TX, sameLine, stampKey } from './trip.ts';

export const TYRES_META = 'tyres';

/** A pending request to delete the bag planner's data outlives Delete co-pilot data (Contract 3). */
const DELETE_REQUEST_KEY = 'copilot:delete-request:v1';

type Stamped = { updatedAt: string | null };
export type JsonRide = Omit<Ride, 'at'> & { at: string };
export type ExportFile = {
  library?: Library;
  rideTimes?: RideDay[];
  service?: Log[];
  passports?: Passport[];
  app: 'copilot'; kind: 'export'; v: 1 | 2;
  profile: Stamped & Profile;
  trip: (Stamped & Trip & { packing?: PackingBackup; budget?: Budget; meals?: FoodPlan; battery?: BatteryPlan; group?: Group; journal?: JournalDay[] }) | null;
  settings: Stamped & Settings;
  calibration: Stamped & { rides: JsonRide[] };
  tyres: Stamped & { byBike: Record<string, unknown> };
};
/** `ridesLeftOut`: rides of the file that couldn't be read, when others could. */
export type ImportResult = { ok: boolean; reason: string | null; routeChanged: boolean; ridesLeftOut: number; library?: { added: number; kept: number } };

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

// ---- The sections, in one fixed order of fields, so export and import are byte-identical ------------------------------

// The chosen bike is read leniently: an export from before it, or a bad id, comes in as none and never stops the file.
const settingsOf = (s: Settings): Settings => {
  const out = {} as Record<string, unknown>;
  for (const field of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) out[field] = field === 'toolBike' && settingProblem(field, s[field]) !== null ? null : (s[field] ?? DEFAULT_SETTINGS[field]);
  return out as Settings;
};
const profileOf = (p: Profile): Profile => {
  const { weightKg, thirst, ebike, capacityL, k, sumW, kDrink, weighedRides } = p;
  return { weightKg, thirst, ebike, capacityL, k, sumW, kDrink, weighedRides };
};
const rideOf = <T extends Ride | JsonRide>(r: T): Omit<T, never> => ({
  at: r.at, predictedL: r.predictedL, intakeL: r.intakeL, feel: r.feel,
  ...(r.massLossKg === undefined ? {} : { massLossKg: r.massLossKg }),
  ...(r.toiletStops === undefined ? {} : { toiletStops: r.toiletStops }),
}) as T;

export async function exportAll(includeLibrary = false): Promise<ExportFile> {
  const local = readLocalSettings();
  const mine = exportTyres(localStorage);
  const file = await inTx(['trip', 'calibration', 'meta'], 'readonly', async (tx) => {
    const trip = usableTrip(await tx.objectStore('trip').get(CURRENT), local.settings);
    const rides = (await tx.objectStore('calibration').getAll()) as unknown[];
    const tyres: unknown = await tx.objectStore('meta').get(TYRES_META);
    const stamp = async (section: string): Promise<string | null> => cleanStamp(await readStamp(tx, section));
    const packing = trip ? await exportPacking(tx, trip.route) : undefined;
    const budget = trip ? await exportBudget(tx) : undefined;
    const meals = trip ? await exportFood(tx, trip.route.lengthKm) : undefined;
    const battery = trip ? await exportBattery(tx, trip.route.lengthKm) : undefined;
    const group = trip ? await exportGroup(tx) : undefined;
    const passes = await exportPasses(tx);
    const rideTimes = await exportTimes(tx);
    const service = await exportLogs(tx);
    const days = trip ? await exportJournal(tx) : [];
    return {
      ...(includeLibrary ? { library: await exportLibrary(tx) } : {}),
      ...(rideTimes.length ? { rideTimes } : {}),
      ...(service.length ? { service } : {}),
      ...(passes.length ? { passports: passes } : {}),
      app: 'copilot' as const, kind: 'export' as const, v: 1 as 1 | 2,
      profile: { updatedAt: await stamp(PROFILE_META), ...profileOf(usableProfile(await tx.objectStore('meta').get(PROFILE_META))) },
      trip: trip && { updatedAt: await stamp('trip'), ...tripOf(trip), ...(packing ? { packing } : {}), ...(budget ? { budget } : {}),
        ...(meals ? { meals } : {}), ...(battery ? { battery } : {}), ...(group ? { group } : {}), ...(days.length ? { journal: days } : {}) },
      settings: { updatedAt: cleanStamp(local.stamp), ...settingsOf(local.settings) },
      calibration: { updatedAt: await stamp('calibration'), rides: rides.flatMap(jsonRide) },
      // The tyre tool keeps its details in its own key; they travel here. Older data in the database still goes when the tool has none.
      tyres: { updatedAt: mine?.updatedAt || (await stamp(TYRES_META)), byBike: mine ? mine.entries : isObject(tyres) && isObject(tyres.byBike) ? tyres.byBike : {} },
    };
  });
  if (file.library) file.library = await checkedLibrary(file.library);
  if (hasJourney(file)) file.v = 2;
  return file;
}

// A v1 reader must refuse a backup before it can silently strip calendar data.
// Keep producing the original format for trips and libraries without journey records.
function hasJourney(file: unknown): boolean {
  const { trip, library } = file as ExportFile;
  return trip?.journey !== undefined
    || (Array.isArray(library?.tours) && library.tours.some(t => t?.plan?.journey !== undefined))
    || (Array.isArray(library?.variants) && library.variants.some(v => v?.journey !== undefined));
}

// ---- Reading a file: everything is checked before anything is written -----------------------------------------------

const goodStamp = (x: unknown): boolean => x === null || (typeof x === 'string' && Number.isFinite(Date.parse(x)));
const cleanStamp = (x: string | null): string | null => (goodStamp(x) ? x : null);

const profileReads = (p: unknown): boolean => {
  if (!isObject(p) || !goodStamp(p.updatedAt)) return false;
  // Every field there, and each one as the reader would take it.
  const usable = usableProfile(p) as Record<string, unknown>;
  return Object.keys(profileOf(usableProfile({}))).every((k) => p[k] === usable[k]);
};
const settingsRead = (s: unknown): boolean => isObject(s) && goodStamp(s.updatedAt)
  && (Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]).every((k) => k === 'toolBike' || settingProblem(k, s[k]) === null);
const tripReads = (t: unknown): boolean => t === null || (isObject(t) && goodStamp(t.updatedAt) && tripProblem(t as unknown as Trip) === null);
const finiteOrMissing = (x: unknown): boolean => x === undefined || (typeof x === 'number' && Number.isFinite(x));
const rideReads = (r: unknown): boolean => isObject(r) && typeof r.at === 'string' && Number.isFinite(Date.parse(r.at))
  && typeof r.predictedL === 'number' && Number.isFinite(r.predictedL)
  && (r.intakeL === null || (typeof r.intakeL === 'number' && Number.isFinite(r.intakeL)))
  && (r.feel === null || r.feel === 'A' || r.feel === 'B' || r.feel === 'C')
  && finiteOrMissing(r.massLossKg) && finiteOrMissing(r.toiletStops);
/** A ride that can't be read stays out of the file, and out of the phone: one bad ride never costs a rider the backup. */
const jsonRide = (r: unknown): JsonRide[] => {
  if (!isObject(r) || !(r.at instanceof Date) || !Number.isFinite(r.at.getTime())) return [];
  // A hilly report stays on the phone: the file's format has no place for it, and a flat reading of it would mislead.
  if (r.hilly === true) return [];
  const ride = { ...r, at: r.at.toISOString() };
  return rideReads(ride) ? [rideOf(ride as unknown as JsonRide)] : [];
};
/** One bad ride is left out, but a list with none readable is a damaged file: taking it would wipe the rides on this phone. */
const calibrationReads = (c: unknown): boolean => isObject(c) && goodStamp(c.updatedAt) && Array.isArray(c.rides) && (c.rides.length === 0 || c.rides.some(rideReads));
const tyresRead = (t: unknown): boolean => isObject(t) && goodStamp(t.updatedAt) && isObject(t.byBike);

export function fileProblem(file: unknown): string | null {
  if (!isObject(file) || file.app !== 'copilot' || file.kind !== 'export') return IR.appStoreImportNotOurs;
  const version = hasJourney(file) ? 2 : 1;
  if (typeof file.v === 'number' && file.v > version) return IR.appStoreImportNewer;
  if (file.v !== version) return IR.appStoreImportNotOurs;
  if (!tripReads(file.trip)) return IM.appStoreImportTrip;
  if (isObject(file.trip) && file.trip.meals !== undefined && !foodPlan(file.trip.meals, (file.trip as Trip).route.lengthKm)) return IM.appStoreImportTrip;
  if (isObject(file.trip) && file.trip.battery !== undefined && !batteryPlan(file.trip.battery, (file.trip as Trip).route.lengthKm)) return IM.appStoreImportTrip;
  if (isObject(file.trip) && file.trip.group !== undefined && !groupOf(file.trip.group)) return IM.appStoreImportTrip;
  if (isObject(file.trip) && file.trip.journal !== undefined && !journal(file.trip.journal)) return IM.appStoreImportTrip;
  if (!profileReads(file.profile)) return IR.appStoreImportProfile;
  if (!settingsRead(file.settings)) return IM.appStoreImportSettings;
  if (!calibrationReads(file.calibration)) return IM.appStoreImportCalibration;
  if (!tyresRead(file.tyres)) return IM.appStoreImportTyres;
  if (file.rideTimes !== undefined && !times(file.rideTimes)) return Y.youImportTimesInvalid;
  if (file.passports !== undefined && !passports(file.passports)) return Y.youImportPassInvalid;
  if (file.service !== undefined && !logs(file.service)) return IM.appStoreImportService;
  return null;
}

/**
 * Takes a file's sections in, in one go: a bad file writes nothing. A section that's empty and unstamped leaves what's here;
 * what a section holds decides, not its stamp, so data that never got a stamp still comes back. Another route brings the same as replacing it: nothing of the old route stays. Reading a file is the
 * rider's own step, so it may be older than what's here, and other windows must then read again before they write.
 */
export function importAll(file: unknown, libraryOnly = false): Promise<ImportResult> {
  return tracked(importing(file, libraryOnly));
}

const putStamp = async (tx: Tx, section: string, stamp: string | null): Promise<void> => {
  const meta = tx.objectStore('meta');
  await (stamp === null ? meta.delete(stampKey(section)) : meta.put(stamp, stampKey(section)));
};

async function importing(file: unknown, libraryOnly: boolean): Promise<ImportResult> {
  const problem = fileProblem(file);
  if (problem) return { ok: false, reason: problem, routeChanged: false, ridesLeftOut: 0 };
  const f = file as ExportFile;
  const unchanged = { routeChanged: false, ridesLeftOut: 0 };
  let merge: PreparedMerge | undefined;
  if (f.library !== undefined || libraryOnly) {
    try { merge = await prepareMerge(f.library); }
    catch { return { ok: false, reason: Y.youImportLibraryInvalid, ...unchanged }; }
  }
  if (libraryOnly && merge) {
    try {
      const result = await inTx(['meta'], 'readwrite', (tx) => mergeLibrary(tx, merge, true));
      return { ok: true, reason: null, ...unchanged, library: result };
    } catch { return { ok: false, reason: W.appStoreNotKept, ...unchanged }; }
  }
  const library = merge?.library;
  let merged: ImportResult['library'];
  const { updatedAt: tripStamp = null, ...tripFields } = f.trip ?? {};
  const trip = f.trip ? tripOf(tripFields as Trip) : null;
  let restoredStamp = tripStamp as string | null;

  // Settings go first: this is the step the browser can refuse outright, and it can be put back.
  let settingsBefore = localStorage.getItem(SETTINGS_KEY);
  let settingsStamp = f.settings.updatedAt;
  const bringSettings = settingsStamp !== null || JSON.stringify(settingsOf(f.settings)) !== JSON.stringify(settingsOf(DEFAULT_SETTINGS));
  const bringProfile = f.profile.updatedAt !== null || JSON.stringify(profileOf(usableProfile(f.profile))) !== JSON.stringify(profileOf(DEFAULT_PROFILE));
  const rides = (f.calibration.rides as unknown[]).filter(rideReads) as JsonRide[];
  const bringRides = f.calibration.updatedAt !== null || rides.length > 0;
  const bringTyres = f.tyres.updatedAt !== null || Object.keys(f.tyres.byBike).length > 0;
  if (bringSettings) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ updatedAt: settingsStamp, ...settingsOf(f.settings) }));
    } catch {
      return { ok: false, reason: W.appStoreNotKept, routeChanged: false, ridesLeftOut: 0 };
    }
  }

  let routeChanged = false;
  let hadTrip = false;
  try {
    await inTx([...ROUTE_TX, 'calibration'], 'readwrite', async (tx) => {
      const meta = tx.objectStore('meta');
      if (merge) merged = await mergeLibrary(tx, merge, true);
      if (f.rideTimes?.length) await importTimes(tx, f.rideTimes);
      if (f.passports?.length) await importPasses(tx, f.passports);
      if (f.service?.length) await importLogs(tx, f.service);
      if (trip) {
        const before = (await tx.objectStore('trip').get(CURRENT)) as Trip | undefined;
        hadTrip = Boolean(before);
        // Two devices can edit a journey at the same instant. An old open tab must
        // still notice that restoring the other calendar replaced its copy.
        if (before && JSON.stringify(before.journey) !== JSON.stringify(trip.journey)
          && restoredStamp === await readStamp(tx, 'trip')) restoredStamp = nextStamp(restoredStamp);
        // A transfer starts with fresh ride data, even on a previously used line.
        routeChanged = !!library || !sameLine(before?.route, trip.route);
        if (routeChanged) await clearRouteData(tx);
        // Even a simple backup can bring an unrelated journey on the same line.
        // Detach before importing its journal, which would otherwise mirror into the saved copy.
        else await unlinkJournal(tx);
        await tx.objectStore('trip').put(trip, CURRENT);
        await importPacking(tx, trip.route, f.trip?.packing);
        await importBudget(tx, f.trip?.budget);
        await importFood(tx, trip.route.lengthKm, f.trip?.meals);
        await importBattery(tx, trip.route.lengthKm, f.trip?.battery);
        await importGroup(tx, f.trip?.group);
        const days = f.trip?.journal === undefined ? [] : await importJournal(tx, trip, f.trip.journal);
        if (library) {
          // A transfer can include more than one journey on the same plan.
          // Keep the active copy independent if its identity is ambiguous.
          const ids = new Set(library.tours.map((t) => t.id));
          const matches = [];
          for (const row of await storedTours(tx)) {
            if (!ids.has(row.id) || !currentTour([row], trip, f.settings.nights)) continue;
            if (JSON.stringify(row.packing) !== JSON.stringify(f.trip?.packing) ||
              JSON.stringify(row.meals) !== JSON.stringify(f.trip?.meals) ||
              JSON.stringify(row.battery) !== JSON.stringify(f.trip?.battery) ||
              JSON.stringify(row.group) !== JSON.stringify(f.trip?.group) ||
              JSON.stringify(row.budget) !== JSON.stringify(f.trip?.budget)) continue;
            if (JSON.stringify(await savedJournal(tx, row.id)) === JSON.stringify(days)) matches.push(row);
          }
          if (matches.length === 1) {
            // Equal plans and total length can still have a gap on a different leg.
            const track = await meta.get(TRACK + trip.route.hash) as Track | undefined;
            if (track && sameDistances(track.points, trip.route.points)) await restoreJournal(tx, matches[0]!.id, trip);
          }
        }
        await putStamp(tx, 'trip', restoredStamp);
      }
      if (bringProfile) {
        await meta.put(profileOf(usableProfile(f.profile)), PROFILE_META);
        await putStamp(tx, PROFILE_META, f.profile.updatedAt);
      }
      if (bringRides) {
        const store = tx.objectStore('calibration');
        // The flat rides are replaced; the hilly reports, which the file cannot hold, stay.
        let cursor = await store.openCursor();
        while (cursor) {
          if ((cursor.value as { hilly?: unknown }).hilly !== true) await cursor.delete();
          cursor = await cursor.continue();
        }
        for (const r of rides) await store.add(rideOf({ ...r, at: new Date(r.at) }));
        await putStamp(tx, 'calibration', f.calibration.updatedAt);
      }
      if (bringTyres) {
        await meta.put({ byBike: f.tyres.byBike }, TYRES_META);
        await putStamp(tx, TYRES_META, f.tyres.updatedAt);
      }
      // Replacing a different trip already clears its old nights. Otherwise an explicit count on this device
      // can replan the imported days as soon as Trip opens, even though the backup supplied no settings to apply.
      if (trip && !bringSettings && !(routeChanged && hadTrip)) {
        const localNights = readLocalSettings().settings.nights;
        const importedNights = trip.route.stages.length - 1;
        if (localNights !== null && localNights !== importedNights && settingProblem('nights', importedNights) === null) {
          settingsBefore = localStorage.getItem(SETTINGS_KEY);
          settingsStamp = writeLocalSettings({ nights: importedNights });
          if (settingsStamp === null) throw new Error(W.appStoreNotKept);
        }
      }
    });
  } catch {
    if (bringSettings || (settingsStamp !== null && readLocalSettings().stamp === settingsStamp)) {
      try {
        if (settingsBefore === null) localStorage.removeItem(SETTINGS_KEY);
        else localStorage.setItem(SETTINGS_KEY, settingsBefore);
      } catch { /* it was just written, so this is not expected */ }
    }
    return { ok: false, reason: W.appStoreNotKept, routeChanged: false, ridesLeftOut: 0 };
  }

  if (trip) {
    noteCopy('trip', restoredStamp);
    noteCopy('trip-settings', restoredStamp);
  }
  if (bringSettings || settingsStamp !== null) noteCopy('settings', settingsStamp);
  if (bringProfile) noteCopy('profile', f.profile.updatedAt);
  if (bringRides) noteCopy('calibration', f.calibration.updatedAt);
  if (bringTyres) noteCopy('tyres', f.tyres.updatedAt);
  // The tyre tool's own key, read as the tool reads it: a damaged entry is dropped, and none of it can stop the file.
  if (bringTyres) {
    const mineIn = Object.fromEntries(Object.entries(f.tyres.byBike).filter(([, e]) => isObject(e) && isObject(e.details)));
    const stamp = f.tyres.updatedAt === null ? new Date() : new Date(f.tyres.updatedAt);
    // An empty section replaces too: a phone that kept tyre details for a bike the file does not hold no longer shows them.
    try { importTyres(localStorage, { v: 1, entries: mineIn }, stamp); } catch { /* the file is already in */ }
  }
  // The old route's nights go with it, unless the file brought its own.
  if (routeChanged && hadTrip) {
    if (bringSettings) forgetPlanTomorrow();
    else forgetRouteChoices();
  }
  markChanged('all');
  return { ok: true, reason: null, routeChanged, ridesLeftOut: f.calibration.rides.length - rides.length, ...(merged ? { library: merged } : {}) };
}

// ---- Delete --------------------------------------------------------------------------------------------------------

/**
 * Removes the database and every `copilot:*` key but a pending request to delete the bag planner's data, key by key, and no other: never the whole storage at once, because the bag
 * planner's plans live beside them. Other windows let go of the database on its request, and hear of it through the event
 * this fires before its own key goes too.
 */
export async function deleteCopilotData(): Promise<void> {
  await flushWrites();
  closeDb();
  clearCopies();
  await deleteDB(DB_NAME);
  markChanged('all');
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key !== null && key.startsWith('copilot:') && key !== DELETE_REQUEST_KEY) keys.push(key);
  }
  for (const key of keys) localStorage.removeItem(key);
  // This window's screens hear no storage event of its own delete: the keys the app writes on its own stay deleted (ui/deleted.ts).
  try { globalThis.dispatchEvent(new Event('copilot:deleted')); } catch { /* no event system here */ }
  // Wayfinch's own keys of this tab too (wf:*, such as the bike Tools drew last, review of PR 70, M3): they hold bike ids.
  try {
    const own: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key !== null && key.startsWith('wf:')) own.push(key);
    }
    for (const key of own) sessionStorage.removeItem(key);
  } catch { /* no session storage: nothing kept there */ }
}
