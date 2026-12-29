// What the You screen reads and does, in one object, so the components hold no store of their own and a test can put a fake in
// its place (as Trip does). `browserYouServices()` is the real one.
import { reportRide } from '../../core/engines/ride-report.ts';
import type { RideOutcome, RideReport } from '../../core/engines/ride-report.ts';
import type { Profile } from '../../core/types.ts';
import { shortMapDate, W } from '../../core/wording/en.ts';
import { IR } from '../../core/wording/en-import-refuse.ts';
import { decodeLibrary } from '../../core/gear/library.ts';
import { Y } from '../../core/wording/en-you.ts';
import { WEATHER_MODE } from '../../data/weather-mode.ts';
import type { WeatherMode } from '../../data/weather-mode.ts';
import { RefusedError } from '../../store/changed.ts';
import { readLoadSummary } from '../../store/loadcheck-read.ts';
import { deleteCopilotData, exportAll, fileProblem, importAll } from '../../store/export.ts';
import { mergeLibrary, prepareMerge } from '../../store/library-backup.ts';
import { inTx } from '../../store/db.ts';
import type { ExportFile, ImportResult } from '../../store/export.ts';
import { DEFAULT_PROFILE, readProfile } from '../../store/profile.ts';
import { DEFAULT_SETTINGS } from '../../store/rules.ts';
import type { Settings } from '../../store/rules.ts';
import { readSettings, settingsWithTrip } from '../../store/settings.ts';
import { readLocalSettings, SETTINGS_KEY } from '../../store/settings-local.ts';
import { readTrip } from '../../store/trip.ts';
import { logRide, readRides, writeProfile } from '../../store/you.ts';
import type { ProfileField, ProfileWrite } from '../../store/you.ts';
import { forgetRiderKg, loadRiderKg } from '../rider-kg.ts';
import { refreshBikeSource } from '../bike/live.ts';
import { applyTheme } from '../theme-apply.ts';
import { noteThemeChoice, themeNow } from '../theme-choice.ts';
import { newerChoice, noteBikeChoice } from '../tools/bike-choice.ts';
import { fillText } from '../language.ts';
import type { Translate } from '../language.ts';
import { browserTripServices } from '../trip/services.ts';
import type { SettingsOutcome } from '../trip/services.ts';
import { alignPassports } from './passport-import.ts';
import { withBagPlanner } from './bag-backup.ts';
import type { BagBackup } from './bag-backup.ts';

export type YouSnapshot = {
  /** False when the browser would not open the database: nothing can be read or kept. */
  available: boolean;
  hasTrip?: boolean;
  profile: Profile;
  settings: Settings;
  rides: number;
  /** Hilly reports: kept on the phone, outside every factor and the count above. */
  hillyRides: number;
  /** The bag plan's bottle capacity, when there is a plan with water in it. */
  planBottleL: number | null;
};

export type PendingBagDelete = { id: string };

/** What an export file would bring, worked out without writing anything. */
export type ImportPreview = { ok: true; lines: string[]; warnings: string[]; library?: { date?: string; summary: string[]; changes: string; total: number } }
  | { ok: false; reason: string };

export type ImportCopy = { say: Translate; date: typeof shortMapDate };

export type YouServices = {
  now: () => Date;
  weatherMode: WeatherMode;
  load: () => Promise<YouSnapshot>;
  writeProfile: (partial: Partial<Record<ProfileField, unknown>>) => Promise<ProfileWrite>;
  writeSettings: (partial: Partial<Record<keyof Settings, unknown>>) => Promise<SettingsOutcome>;
  report: (report: RideReport, profile: Profile, flatKph: number) => Promise<{ outcome: RideOutcome; refused: string | null }>;
  exportFile: (includeLibrary?: boolean) => Promise<{ name: string; text: string }>;
  save: (name: string, text: string) => void;
  preview: (text: string, copy?: ImportCopy) => Promise<ImportPreview>;
  applyImport: (text: string, libraryOnly?: boolean) => Promise<ImportResult & { bagsIncomplete?: boolean }>;
  deleteAll: (alsoBags: boolean) => Promise<{ ok: boolean }>;
  /** A request to delete the bag planner's data that the bag planner has not applied yet. */
  pendingBagDelete: () => PendingBagDelete | null;
};

export const DELETE_REQUEST_KEY = 'copilot:delete-request:v1';
const APPLIED_KEY = 'loadcheck:delete-applied';

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const readJson = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
};

/** The request that is waiting; gone from the phone once the bag planner has written its id (Contract 3). Never writes `loadcheck:*`. */
export function pendingBagDelete(): PendingBagDelete | null {
  const request = readJson(DELETE_REQUEST_KEY);
  if (!isObject(request) || request.app !== 'copilot' || request.kind !== 'delete-request' || request.v !== 1 || typeof request.id !== 'string' || !/^[0-9a-f]{32}$/.test(request.id)) return null;
  const applied = readJson(APPLIED_KEY);
  if (isObject(applied) && applied.id === request.id) {
    try { localStorage.removeItem(DELETE_REQUEST_KEY); } catch { /* it stays, and shows, until it can go */ }
    return null;
  }
  return { id: request.id };
}

const randomId = (): string => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
};

/** Stores Contract 3's request; its id, or null when the browser would not keep it. */
function storeDeleteRequest(now: Date): string | null {
  const id = randomId();
  try {
    localStorage.setItem(DELETE_REQUEST_KEY, JSON.stringify({ app: 'copilot', kind: 'delete-request', v: 1, id, createdAt: now.toISOString() }));
    return id;
  } catch {
    return null;
  }
}

export const bagDeleteHref = (id: string): string => `/tools/bags/#copilot-delete=${id}`;

const isStamp = (x: unknown): x is string => typeof x === 'string' && Number.isFinite(Date.parse(x));
const dayOf = (stamp: string, format: typeof shortMapDate): string => format(stamp.slice(0, 10)) ?? stamp.slice(0, 10);
const sameFields = (a: unknown, b: Record<string, unknown>): boolean => isObject(a) && Object.keys(b).every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));

/**
 * What a file would bring, in the words of the screen, set against what this phone holds (`here`, its own export). `lines` is what
 * arrives; `warnings` is what would be lost or is newer here, which needs a second, explicit confirm.
 */
export async function describeImport(text: string, here: ExportFile | null = null, hasPlan = false, copy?: ImportCopy): Promise<ImportPreview> {
  const say = copy?.say ?? fillText;
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return { ok: false, reason: say(Y.youImportUnreadable) };
  }
  if (!isObject(file) || file.app !== 'copilot' || file.kind !== 'export') return { ok: false, reason: say(IR.appStoreImportNotOurs) };
  if (typeof file.v === 'number' && file.v > 1) {
    const problem = fileProblem(file);
    if (problem) return { ok: false, reason: say(problem) };
  }
  const lines: string[] = [];
  const warnings: string[] = [];
  let library;
  if (Object.hasOwn(file, 'library')) {
    const problem = fileProblem(file);
    if (problem) return { ok: false, reason: say(problem) };
    try {
      const merge = await prepareMerge(file.library);
      const data = merge.library;
      const { added, kept } = await inTx(['meta'], 'readonly', (tx) => mergeLibrary(tx, merge, false));
      library = {
        date: isStamp(file.exportedAt) ? say(Y.youBackupDate, new Date(file.exportedAt).toLocaleDateString(copy ? 'de-DE' : 'en-GB', { dateStyle: 'medium' })) : undefined,
        summary: [say(Y.youLibraryTrips, data.tours.length), say(Y.youLibraryRoutes, data.routes.length), say(Y.youLibraryVariants, data.variants.length)],
        changes: say(Y.youLibraryChanges, added, kept),
        total: added + kept,
      };
    } catch { return { ok: false, reason: say(Y.youImportLibraryInvalid) }; }
  }
  if (Object.hasOwn(file, 'bagPlanner')) {
    if (!isBagBackup(file.bagPlanner)) return { ok: false, reason: say(Y.youImportBagsInvalid) };
    lines.push(say(Y.youImportBags));
    if (file.bagPlanner.gearLibrary) {
      lines.push(say('Personal gear including photos and purchase details'));
      if (isObject(file.bagPlanner.gearLibrary) && file.bagPlanner.gearLibrary.reviews) lines.push(say('Personal trip reviews'));
    }
    if (hasPlan && file.bagPlanner.draft) warnings.push(say(Y.youImportPlanReplaces));
  } else {
    lines.push(say(Y.youImportNoBags));
  }
  const trip = file.trip;
  if (file.rideTimes !== undefined) {
    const problem = fileProblem(file);
    if (problem) return { ok: false, reason: say(problem) };
    const times = (file as ExportFile).rideTimes!;
    if (times.length) lines.push(say('Personal riding times'));
    const keys = new Set(times.map(r => r.date + '/' + r.loaded));
    if (here?.rideTimes?.some(r => keys.has(r.date + '/' + r.loaded))) {
      warnings.push(say('Times for the same day and luggage choice will be replaced.'));
    }
  }
  if (file.passports !== undefined) {
    const problem = fileProblem(file);
    if (problem) return { ok: false, reason: say(problem) };
    const passes = (file as ExportFile).passports!;
    if (passes.length) lines.push(say('Bike passports including photos and receipts'));
    if (here?.passports?.some((p) => passes.some((other) => p.bike === other.bike))) {
      warnings.push(say('The file may replace bike passports for matching bikes.'));
    }
  }
  if (Array.isArray(file.service) && file.service.length) {
    lines.push(say('Mileage and maintenance reminders'));
    if (here?.service?.some((l) => Array.isArray(file.service) && file.service.some((v) => isObject(v) && v.bike === l.bike))) {
      warnings.push(say('The file replaces maintenance records for matching bikes.'));
    }
  }
  if (isObject(trip) && isObject(trip.route) && typeof trip.route.name === 'string' && typeof trip.route.lengthKm === 'number') {
    const km = String(Math.round(trip.route.lengthKm * 10) / 10);
    lines.push(say(Y.youImportTrip('%1', '%2'), trip.route.name.slice(0, 80), copy ? km.replace('.', ',') : km));
    const mine = here?.trip?.route;
    if (trip.meals) lines.push(say('Meal plan and shopping list'));
    if (here?.trip?.meals) warnings.push(say('This replaces the current shopping list.'));
    if (trip.battery) lines.push(say('E-bike battery and charging stops'));
    if (here?.trip?.battery) warnings.push(say('This replaces the current battery plan.'));
    if (trip.group) lines.push(say('Shared riders, luggage and payments'));
    if (here?.trip?.group) warnings.push(say('This replaces the current group plan.'));
    if (Array.isArray(trip.journal) && trip.journal.length) {
      lines.push(trip.journal.length === 1 ? say('Travel journal · 1 entry') : say('Travel journal · %1 entries', trip.journal.length));
    }
    if (here?.trip?.journal?.length && (library || Array.isArray(trip.journal) || trip.route.hash !== mine?.hash)) {
      warnings.push(say('The current journal and its photos will be replaced.'));
    }
    if (mine && (library || trip.route.hash !== mine.hash)) warnings.push(say(Y.youImportRouteClears('%1'), mine.name.slice(0, 80)));
  }
  const dated = (part: string, mineStamp: string | null | undefined, theirs: unknown): void => {
    if (!isStamp(mineStamp)) return;
    if (!isStamp(theirs)) warnings.push(say(Y.youImportUndated('%1'), part));
    else if (Date.parse(theirs) < Date.parse(mineStamp)) warnings.push(say(Y.youImportOlder('%1', '%2'), part, dayOf(theirs, copy?.date ?? shortMapDate)));
  };
  const profile = file.profile;
  if (isObject(profile) && (profile.updatedAt != null || !sameFields(profile, { ...DEFAULT_PROFILE }))) {
    lines.push(say(Y.youImportRider));
    dated(say(Y.youImportPartRider), here?.profile.updatedAt, profile.updatedAt);
  }
  const settings = file.settings;
  if (isObject(settings) && (settings.updatedAt != null || !sameFields(settings, { ...DEFAULT_SETTINGS }))) {
    lines.push(say(Y.youImportSettings));
    dated(say(Y.youImportPartSettings), here?.settings.updatedAt, settings.updatedAt);
  }
  const cal = file.calibration;
  const rides = isObject(cal) && Array.isArray(cal.rides) ? cal.rides.length : 0;
  const hasRides = isObject(cal) && (rides > 0 || cal.updatedAt != null);
  if (hasRides) lines.push(rides <= 1 ? say(Y.youImportRides(rides)) : say('%1 logged rides', rides));
  const mineRides = here?.calibration.rides.length ?? 0;
  if (hasRides && mineRides > rides) {
    const lost = mineRides - rides;
    const wording = lost === 1 ? 'One logged ride would be removed. This device has %1 and the file has %2.' : '%3 logged rides would be removed. This device has %1 and the file has %2.';
    warnings.push(copy ? say(wording, mineRides, rides, lost) : Y.youImportRidesLose(mineRides, rides));
  }
  const tyres = isObject(file.tyres) && isObject(file.tyres.byBike) ? Object.keys(file.tyres.byBike).length : 0;
  const mineTyres = here ? Object.keys(here.tyres.byBike).length : 0;
  if (tyres > 0) lines.push(tyres === 1 ? say(Y.youImportTyres(tyres)) : say('tyre details for %1 bikes', tyres));
  if (isObject(file.tyres) && (tyres > 0 || file.tyres.updatedAt != null) && mineTyres > tyres) {
    warnings.push(copy ? say('The device has tyre details for %1, and the file has details for %2. All other tyre details would be removed.', mineTyres, tyres) : Y.youImportTyresLose(mineTyres, tyres));
  }
  return { ok: true, lines, warnings, library };
}

function bottleL(): number | null {
  const plan = readLoadSummary();
  return plan && !('empty' in plan) && plan.water.totalL > 0 ? plan.water.totalL : null;
}

const refusal = (e: unknown): string => (e instanceof RefusedError ? e.message : W.appStoreNotKept);

const isBagBackup = (file: unknown): file is Record<string, unknown> =>
  isObject(file) && file.app === 'load-check' && file.version === 2 &&
  (!Object.hasOwn(file, 'gearLibrary') || !!decodeLibrary(file.gearLibrary));

export function browserYouServices(now: () => Date = () => new Date(), usePlanner = withBagPlanner): YouServices {
  const trip = browserTripServices(now);
  return {
    now,
    weatherMode: WEATHER_MODE,
    load: async () => {
      // Nothing is kept yet, or it was just deleted: the reads below make no database and find nothing.
      try {
        const { settings, hasTrip } = await settingsWithTrip();
        const profile = await readProfile();
        const all = await readRides();
        const hillyRides = all.filter((r) => r.hilly === true).length;
        return { available: true, hasTrip, profile, settings, rides: all.length - hillyRides, hillyRides, planBottleL: bottleL() };
      } catch {
        return { available: false, profile: DEFAULT_PROFILE, settings: DEFAULT_SETTINGS, rides: 0, hillyRides: 0, planBottleL: bottleL() };
      }
    },
    writeProfile: async (partial) => {
      try {
        // A window writes only over the version it has read.
        await readProfile();
        const result = await writeProfile(partial, now());
        await loadRiderKg();
        return result;
      } catch (e) {
        return { ok: false, profile: DEFAULT_PROFILE, reasons: {}, newerReason: refusal(e) };
      }
    },
    writeSettings: (partial) => trip.writeSettings(partial),
    report: async (report, profile, flatKph) => {
      const outcome = reportRide(report, profile, flatKph);
      if (!outcome.ok) return { outcome, refused: null };
      try {
        await readProfile();
        await readRides();
        const done = await logRide(outcome.ride, now());
        return { outcome, refused: done.ok ? null : done.newerReason };
      } catch (e) {
        return { outcome, refused: refusal(e) };
      }
    },
    exportFile: async (includeLibrary = false) => {
      // The one theme both apps show, which may be the bag planner's newer choice (theme-choice.ts)
      const stored = await exportAll(includeLibrary);
      // and the bike every tool starts with: the newer choice of either app, else what an import brought
      const bike = newerChoice((k) => { try { return localStorage.getItem(k); } catch { return null; } });
      const bagPlanner: unknown = JSON.parse(await usePlanner((planner) => planner.exportData()));
      const exportedAt = now().toISOString();
      const file = { ...stored, ...(includeLibrary ? { exportedAt } : {}),
        settings: { ...stored.settings, theme: themeNow(), toolBike: bike ? bike.bikeId : stored.settings.toolBike }, bagPlanner };
      const date = exportedAt.slice(0, 10);
      return { name: `wayfinch-${includeLibrary ? 'transfer' : 'data'}-${date}.json`, text: `${JSON.stringify(file, null, includeLibrary ? 0 : 2)}\n` };
    },
    save: (name, text) => {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.append(a);
      a.click();
      // Taken away after the click has been handled: some browsers cancel a download whose link is gone at once.
      setTimeout(() => a.remove(), 1000);
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
    preview: async (text, copy) => describeImport(text, await exportAll().catch(() => null), isObject(readJson('loadcheck:draft')), copy),
    applyImport: async (text, libraryOnly = false) => {
      let file: unknown;
      try {
        file = JSON.parse(text);
      } catch {
        return { ok: false, reason: Y.youImportUnreadable, routeChanged: false, ridesLeftOut: 0 };
      }
      const bags = isObject(file) && Object.hasOwn(file, 'bagPlanner') ? file.bagPlanner : undefined;
      if (bags !== undefined && !isBagBackup(bags)) return { ok: false, reason: Y.youImportBagsInvalid, routeChanged: false, ridesLeftOut: 0 };
      if (libraryOnly) return importAll(file, true);
      // Read what is here first, so this window may write over it (the store's rule).
      await Promise.all([readProfile(), readSettings(), readRides(), readTrip()]).catch(() => undefined);
      const before = localStorage.getItem(SETTINGS_KEY);
      if (isObject(bags) && !fileProblem(file)) alignPassports(file as ExportFile, bags, readJson('loadcheck:bikeProfiles'), randomId);
      const result = await importAll(file);
      const bagResult: Awaited<ReturnType<BagBackup['importData']>> | null = result.ok && bags !== undefined
        ? await usePlanner((planner) => planner.importData(JSON.stringify(bags), readLocalSettings().settings.toolBike)).catch(() => ({ complete: false }))
        : null;
      // Settings that came with the file are a choice made now: the bag planner shows their theme too.
      if (result.ok && (localStorage.getItem(SETTINGS_KEY) !== before || bagResult)) {
        const { theme, toolBike } = readLocalSettings().settings;
        noteThemeChoice(theme);
        // The bike comes with them as a choice made now; a file without one leaves the choice as it is. Another phone's bike this phone lacks falls back.
        const mapped = bagResult?.bikeId === undefined ? toolBike : bagResult.bikeId;
        if (mapped !== null) noteBikeChoice(mapped);
      }
      await loadRiderKg();
      applyTheme(themeNow());
      refreshBikeSource();
      return { ...result, bagsIncomplete: bagResult?.complete === false };
    },
    deleteAll: async (alsoBags) => {
      try {
        await deleteCopilotData();
        forgetRiderKg();
        applyTheme(themeNow());
      } catch {
        return { ok: false };
      }
      if (alsoBags) {
        // The request survives a failed background load so the next opening can finish it.
        const id = storeDeleteRequest(now());
        if (id === null) return { ok: false };
        await usePlanner((planner) => planner.deleteData(id)).catch(() => false);
        applyTheme(themeNow());
        refreshBikeSource();
      }
      return { ok: true };
    },
    pendingBagDelete,
  };
}
