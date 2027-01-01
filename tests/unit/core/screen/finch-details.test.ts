import { expect, test } from 'vitest';
import { flatRoute, testTrip } from '../../../fixtures/build.ts';
import { inputsOf } from './screen-helpers.ts';
import { budgetAnswer, batteryAnswer, whoCarries, todayNights } from '../../../../src/core/finch/details.ts';
import { findGear } from '../../../../src/core/finch/gear.ts';
import { emptyBudget } from '../../../../src/core/route/trip-budget.ts';
import type { BatteryPlan } from '../../../../src/core/route/ebike.ts';
import type { CargoRow } from '../../../../src/core/packing/departure.ts';
import { intent } from '../../../../src/core/finch/talk.ts';
import { appHelp } from '../../../../src/core/finch/help.ts';

test('[FINCH-KNOW] route real needs to trip data and explanations to the manual, without treating packages as gear', () => {
  expect(intent('Where do I cancel a travel package?').subject).toBeUndefined();
  expect(intent('Where did I pack my stove?').subject).toBe('item');
  expect(intent('When will the station shop be closing?').subject).toBe('shopping');
  expect(intent('Will 900 ml last until my next refill?').subject).toBe('bottles');
  expect(intent('Can I reach the tap with a full bottle?').subject).toBe('bottles');
  expect(appHelp('Wo finde ich Wasser unterwegs?', true, '#/trip')).toBeUndefined();
  for (const prompt of ['Wo finde ich Wasser unterwegs?', 'Where is the next water stop?', 'How far to drinking wter?']) {
    const first = intent(prompt);
    expect(first.topic, prompt).toBe('water');
    expect(intent('Und morgen?', first)).toMatchObject({ topic: 'water', tomorrow: true });
    expect(intent('What about tomorrow?', first)).toMatchObject({ topic: 'water', tomorrow: true });
  }
  expect(appHelp('Muss ich mich auf Regen unterwegs einstellen?', true, '#/trip')).toBeUndefined();
  expect(appHelp('Wie bestimmt ihr den spätesten Start?', true, '#/trip')?.id).toBe('calc-leave');
  expect(appHelp('Wie entscheidet Wayfinch zwischen Warten und Starten?', true, '#/trip')?.id).toBe('calc-wait');
  expect(appHelp('Why can’t I see my forecast?', false, '#/trip')?.id).toBe('problem-weather');
  expect(appHelp('Where do I record my kilometres?', false, '#/trip')?.answer).toMatch(/journal/i);
});

test('[FINCH-READ] divide the actual remainder by calendar days including breaks, keep debt, exclude expense notes', () => {
  const b = emptyBudget();
  const trip = testTrip({ journey: { id: 'my-trip', days: [true, false, true, true, true].map((ride, i) => ({ id: String(i), ride })) } });
  const input = inputsOf({ trip, now: '2026-10-19 08:00' });
  expect(budgetAnswer(input, b, true)).toMatch(/Budget.*fehl/);
  b.plan.limit = 2000;
  b.plan.currency = 'CHF';
  b.expenses.push({ id: 'a', amount: 2195, day: 1, kind: 'food', note: 'private' });
  const answer = budgetAnswer(input, b, true);
  expect(answer).toContain('78,05 CHF');
  expect(answer).toContain('26,01 CHF');
  expect(answer).toContain('3');
  expect(answer).not.toContain('private');
  b.expenses[0]!.amount = 10450;
  expect(budgetAnswer(input, b, false)).toMatch(/over.*4\.50 CHF/i);
  expect(budgetAnswer(input, b, false)).not.toContain('-1.50');
  b.plan.limit = 0;
  expect(budgetAnswer(input, b, true)).toContain('104,50 CHF');
  expect(intent('Wie viel darf ich täglich noch ausgeben?').subject).toBe('budget');
});

test('[FINCH-READ] give the reserve crossing, never assume a charging station or reset overnight', () => {
  const trip = testTrip({ route: flatRoute(120, { stageEnds: [30, 120] }) });
  const input = inputsOf({ trip, now: '2026-10-17 07:30' });
  const plan: BatteryPlan = { wh: 500, start: 100, spare: 0, reserve: 20, rate: 10, mode: 1, mass: 90, bags: 10, temp: 20, watts: 300, stops: [] };
  const q = intent('Wo muss ich morgen spätestens laden?');
  expect(q.subject).toBe('battery');
  expect(batteryAnswer(input, q, null, true)).toMatch(/Akku.*fehl/);
  expect(batteryAnswer(input, q, plan, true)).toMatch(/Reserve.*km 40/);
  expect(batteryAnswer(input, q, plan, false)).toMatch(/no .*station/i);
  // 500 Wh minus 30 km at 10 Wh/km leaves 200 Wh (40%).
  expect(batteryAnswer(input, intent('Will my battery last on stage 1?'), plan, false)).toContain('40%');
  expect(batteryAnswer(input, intent('Reicht mein Akku heute?'), plan, true)).toContain('40%');
  expect(batteryAnswer(input, intent('Reicht mein Akku heute?'), plan, true)).not.toContain('km 40');
  expect(batteryAnswer(input, intent('Will my battery last the whole trip?'), plan, false)).toContain('km 40');
  expect(batteryAnswer(input, intent('Will my battery last on stage 9?'), plan, false)).toMatch(/no .*stage/i);
  expect(batteryAnswer(input, q, { ...plan, stops: [{ km: 30, min: 60 }] }, false)).toContain('km 70');
});

const item: CargoRow = { id: 'patch', name: 'Patch kit', row: 'tools', pos: 'seat,frame', count: 3, litres: 1, kg: 0.1, group: 'tools' };
const shirt = { ...item, id: 'x1', row: 'change', name: 'Spare shirt', pos: 'out', count: 1 };
const list = { checked: [], pieces: [{ id: 'patch', row: 'tools', n: 1 }], skipped: [] as string[] };
test('[FINCH-READ] only saved positions count, distinguish unplaced, partially checked, skipped and unknown gear', () => {
  const rows = [item, shirt];
  const where = (q: string, de = false) => findGear(rows, list, q, de);
  expect(where('Wo ist mein Flickzeug?', true)).toMatch(/Sattel.*Rahmen/);
  expect(where('Which bag holds the patch kit?')).toMatch(/Seat.*Frame/);
  expect(where('In welcher Tasche ist mein Wechselshirt?', true)).toMatch(/ohne Platz/);
  expect(where('Where did I pack my drone?')).toMatch(/no .*location/i);
  expect(where('')).toMatch(/2 × Patch kit/);
  expect(where('')).toContain('1 × Spare shirt');
  expect(findGear(rows, { ...list, skipped: ['change'] }, '', false)).not.toContain('Spare shirt');
  expect(findGear([], list, '', false)).toMatch(/no .*progress/i);
  const many = [item, shirt, ...['lamp', 'pins', 'bowl', 'own-one'].map(row => ({ ...shirt, row, id: row, name: row }))];
  const brief = findGear(many, { checked: [], skipped: [] }, '', true, true);
  expect(brief).toMatch(/^1 × own-one/);
  expect(brief.split('\n')).toHaveLength(5);
  expect(brief).toMatch(/2 weitere$/);
  expect(findGear(many, { checked: [], skipped: [] }, '', true).split('\n')).toHaveLength(6);
  expect(intent('Was fehlt mir noch?').subject).toBe('remaining');
  expect(intent('Wo befindet sich mein Wechselshirt?').subject).toBe('item');
});

test('[FINCH-READ] report actual group assignments only and omit private settlement and meeting info', () => {
  const group = { riders: [{ name: 'Lina', bike: 'Private bike', speed: 16, grams: 1000, ml: 2000, paid: 5500 }], meet: 'Secret',
    items: [{ name: 'Tent', by: 0, grams: 300, ml: 400, packed: false }, { name: 'Stove', by: null, grams: 400, ml: 500, packed: false }] };
  const text = whoCarries(group, false);
  expect(text).toContain('Lina');
  expect(text).toMatch(/Stove.*unassigned/i);
  expect(text).not.toMatch(/Private|Secret|5500/);
  expect(intent('Wer trägt welche gemeinsame Ausrüstung?').subject).toBe('group');
  expect(intent('Which nights are still undecided?').subject).toBe('nights');
  expect(todayNights(testTrip(), true)).toMatch(/1.*2.*3/);
  const trip = testTrip({ journey: { id: 'my-trip', days: [
    { id: '1', ride: true, night: { name: 'Secret', status: 'booked', bookedFor: '2026-10-17' } },
    { id: '2', ride: true, night: { name: 'Secret', status: 'booked', bookedFor: '2026-10-17' } },
    { id: '3', ride: true, night: { kind: 'private' } }, { id: '4', ride: true },
  ] } });
  const open = todayNights(trip, false);
  expect(open).toContain('2026-10-18');
  expect(open).not.toMatch(/2026-10-17|2026-10-19|Secret/);
});

test('[FINCH-READ] distinguish feature help from checking the actual journey', () => {
  expect(intent('Wie exportiere ich nur die dritte Etappe?')).toMatchObject({ guide: 'export gpx', stage: 3 });
  expect(intent('Welche Wartung steht vor der Reise an?').subject).toBe('service');
  expect(intent('Welche Daten fehlen mir noch für morgen?').subject).toBe('offline');
  expect(intent('Wie stark weiche ich bisher von meiner Planung ab?').subject).toBe('progress');
  expect(intent('What bike maintenance is due before departure?').subject).toBe('service');
  expect(intent('Am I behind my original plan?').subject).toBe('progress');
  expect(intent('Where do I open bike care?').guide).toBe('bike care');
});
