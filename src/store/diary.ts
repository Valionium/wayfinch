import { diaryDays, sketch } from '../core/route/diary.ts';
import type { Trip } from '../core/types.ts';
import { CHECKLIST_KEY, CURRENT, inTx } from './db.ts';
import { exportJournal, linkedTourId, savedJournal } from './journal.ts';
import { validChecklist } from './packing-list.ts';
import { exportTimes } from './ride-times.ts';
import { checkedBudget, exportBudget } from './trip-budget.ts';
import { storedTours, TRACK, type Track } from './trip-library.ts';

// The linked journal is also stored with its library entry. Use the live
// ledger for that one copy, and retain private pages only after opt-in.
export const readDiary = (include?: { id: string; year: string }) =>
  inTx(['meta', 'trip'], 'readonly', async tx => {
    const active = await tx.objectStore('trip').get(CURRENT) as Trip | undefined;
    const saved = await storedTours(tx);
    const link = active && await linkedTourId(tx);
    const current = saved.find(t => t.id === link);
    const chapters = [];
    const times = await exportTimes(tx);
    const meta = tx.objectStore('meta');
    for (const t of [...saved.filter(t => t !== current), ...(active ? [undefined] : [])]) {
      const plan = t?.plan ?? active!;
      const entries = t ? await savedJournal(tx, t.id) : await exportJournal(tx);
      if (!entries.length) continue;
      const id = t?.id ?? current?.id ?? 'active';
      for (const d of entries) {
        if (!include || include.id && id !== include.id || !d.date.startsWith(include.year)) {
          d.photos = [];
          d.note = '';
        }
      }
      const budget = t ? checkedBudget(t.budget) : await exportBudget(tx, true);
      const points = t ? (await meta.get(TRACK + t.plan.route.hash) as Track | undefined)?.points : active!.route.points;
      const list = validChecklist(t ? t.packing?.checklist : await meta.get(CHECKLIST_KEY));
      const bags = list?.manifest?.bags;
      chapters.push({ id, name: (t ?? current)?.name ?? plan.route.name, days: diaryDays(plan, entries, budget, times),
        kg: bags?.length ? bags.reduce((sum, b) => sum + b.kg, 0) : undefined, line: sketch(points ?? []) });
    }
    return chapters.sort((a, b) => a.days[0]!.date.localeCompare(b.days[0]!.date));
  }, { existing: true });
