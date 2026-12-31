import { beforeEach, expect, test } from 'vitest';
import { readDiary } from '../../../src/store/diary.ts';
import { readJournal, writeDay } from '../../../src/store/journal.ts';
import { readSettings, writeSettings } from '../../../src/store/settings.ts';
import { readTrip, saveTrip } from '../../../src/store/trip.ts';
import { editBudget } from '../../../src/store/trip-budget.ts';
import { finishTour, readRecap, saveTour } from '../../../src/store/trip-library.ts';
import { testTrip } from '../../fixtures/build.ts';
import { freshStore } from './helpers.ts';

const may = testTrip({ departureDate: '2026-05-30' });
const log = { date: '2026-05-30', km: 61.2, up: 820, title: 'The pass', note: 'Private memory', photos: ['data:image/jpeg;base64,/9j/AAAA'] };
beforeEach(async () => {
  freshStore();
  await saveTrip(may);
  await readSettings();
  await writeSettings({ nights: 3 });
});

test('[TRIP-RECAP] yearbook reads the latest linked copy once, without changing an active or completed journal', async () => {
  expect(await readDiary()).toEqual([]);
  const saved = await saveTour(may, 'Spring', 3);
  await writeDay(may, null, log);
  await editBudget(may, { type: 'add', currency: 'EUR', expense: { day: 1, amount: 1250, kind: 'food', note: 'private shop' } });
  const active = await readTrip();
  const chapters = await readDiary();
  expect(chapters).toHaveLength(1);
  expect(chapters[0]).toMatchObject({ name: 'Spring', id: saved.id, days: [{ km: 61.2, up: 820, paid: 1250, currency: 'EUR' }] });
  expect(chapters[0]!.line.length).toBeGreaterThan(1);
  expect(JSON.stringify(chapters)).not.toMatch(/Private memory|private shop|jpeg|base64/);
  expect(await readTrip()).toEqual(active);
  expect(await readJournal(may)).toEqual([log]);
  await finishTour(may, 3, await readRecap(may));
  expect(await readDiary()).toEqual(chapters);
  expect((await readDiary({ id: saved.id, year: '2026' }))[0]!.days[0]).toMatchObject(log);
  expect(await readTrip()).toBeNull();
});

test('[TRIP-RECAP] notes and photos are limited to the requested trip and year, even on a repeated route', async () => {
  await writeDay(may, null, log);
  await finishTour(may, 3, await readRecap(may));
  const later = { ...may, departureDate: '2027-01-03' };
  await saveTrip(later);
  await writeDay(later, null, { ...log, date: later.departureDate, note: 'Second private memory' });
  const chapters = await readDiary();
  expect(chapters).toHaveLength(2);
  const id = chapters.find(c => c.days[0]!.date === log.date)!.id;
  expect(JSON.stringify(await readDiary({ id, year: '2027' }))).not.toMatch(/private memory|jpeg/i);
  const one = JSON.stringify(await readDiary({ id, year: '' }));
  expect(one).toContain('Private memory');
  expect(one).not.toContain('Second private memory');
  expect((await readTrip())?.departureDate).toBe('2027-01-03');
});
