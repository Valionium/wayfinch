import { addDaysIso } from '../core/answers/time.ts';
import { markChanged, NewerDataError, RefusedError, tracked } from './changed.ts';
import { inTx, type Tx } from './db.ts';
import { recordWork } from './bike-pass.ts';
import { goodDate } from './rules.ts';

const KEY = 'service:v1';
export type Reminder = { name: string; km: number; date: string; everyKm: number | null; everyDays: number | null };
export type Log = { bike: string; km: number; tasks: Reminder[] };
export const localDay = (now: Date) => new Date(+now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const nextDay = (t: Reminder) => t.everyDays ? addDaysIso(t.date, t.everyDays) : null;
export const due = (t: Reminder, km: number, today: string) =>
  (t.everyKm !== null && km >= t.km + t.everyKm) || (t.everyDays !== null && addDaysIso(t.date, t.everyDays) <= today);

const whole = (n: unknown, min = 0, max = 9999999) => typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;
export function logs(raw: unknown): Log[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Log[] = [];
  for (const log of raw as Log[]) {
    if (!log || typeof log.bike !== 'string' || !log.bike.trim() || log.bike.length > 200 ||
      !whole(log.km) || out.some((b) => b.bike === log.bike) || !Array.isArray(log.tasks) || log.tasks.length > 200) return null;
    const tasks: Reminder[] = [];
    for (const t of log.tasks) {
      if (!t || typeof t.name !== 'string' || !t.name.trim() || t.name.length > 100 || !goodDate(t.date) ||
        t.date < '1900-01-01' || t.date > '9900-01-01' || !whole(t.km, 0, log.km) ||
        (t.everyKm === null && t.everyDays === null) || (t.everyKm !== null && !whole(t.everyKm, 1)) ||
        (t.everyDays !== null && !whole(t.everyDays, 1, 36500))) return null;
      tasks.push({ name: t.name.trim(), km: t.km, date: t.date, everyKm: t.everyKm, everyDays: t.everyDays });
    }
    out.push({ bike: log.bike, km: log.km, tasks });
  }
  return out;
}

export async function exportLogs(tx: Tx) {
  const raw: unknown = await tx.objectStore('meta').get(KEY);
  if (raw === undefined) return [];
  const all = logs(raw);
  if (!all) throw new RefusedError();
  return all;
}

export async function importLogs(tx: Tx, raw: Log[]) {
  const incoming = logs(raw);
  if (!incoming) throw new RefusedError();
  const local = await exportLogs(tx);
  await tx.objectStore('meta').put([...local.filter((b) => !incoming.some((i) => i.bike === b.bike)), ...incoming], KEY);
}
export const readLog = (bike: string) => inTx(['meta'], 'readonly', async (tx) =>
  (await exportLogs(tx)).find((l) => l.bike === bike) ?? null);

export function saveLog(before: Log | null, change: Log, completed?: number) {
  return tracked(inTx(['meta'], 'readwrite', async (tx) => {
    const next = logs([change])?.[0];
    if (!next) throw new RefusedError();
    const all = await exportLogs(tx);
    const old = all.find((log) => log.bike === next.bike) ?? null;
    if (JSON.stringify(old) !== JSON.stringify(before)) throw new NewerDataError('profile');
    if (completed !== undefined) {
      const task = next.tasks[completed];
      if (!task || !old?.tasks[completed] || task.km !== next.km) throw new RefusedError();
      await recordWork(tx, next.bike, task);
    }
    await tx.objectStore('meta').put([...all.filter((l) => l !== old), next], KEY);
    return next;
  })).then((next) => { markChanged('profile'); return next; });
}
