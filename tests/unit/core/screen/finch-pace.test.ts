import { expect, test } from 'vitest';
import { flatRoute } from '../../../fixtures/build.ts';
import { intent } from '../../../../src/core/finch/talk.ts';
import { comparePace, spending } from '../../../../src/core/finch/history.ts';
import { emptyBudget } from '../../../../src/core/route/trip-budget.ts';

test('[FINCH-HISTORY] last trip costs count booked journal expenses once, rest days included, and keep currencies apart', () => {
  for (const q of ['Was hat meine letzte Tour gekostet?', 'Wie viel habe ich auf der letzten Reise ausgegeben?',
    'What did my last trip cost?', 'How much did I spend per day on my previous trip?'])
    expect(intent(q).subject, q).toBe('pastCost');
  for (const q of ['How much can I spend today?', 'Why is this trip more expensive?', 'Letzte Tour?',
    'Apps im Abo', 'Show my previous trip']) expect(intent(q).subject, q).not.toBe('pastCost');
  const current = emptyBudget();
  current.plan.limit = 2000;
  const old = emptyBudget();
  old.plan.currency = 'CHF';
  old.plan.limit = 9000;
  old.expenses = [{ id: 'secret', day: 1, amount: 10000, kind: 'food', note: 'SECRET' }];
  const a = spending(old, 3, current, true);
  expect(a).toMatch(/100,00 CHF.*3 .*33,33 CHF.*20,00 EUR/s);
  expect(a).not.toMatch(/SECRET|90,00|13,33/);
  expect(spending(undefined, 2, current, false)).toMatch(/no .*expenses/i);
  expect(spending(emptyBudget(), 7, current, true)).not.toContain('0,00');
  old.expenses[0]!.amount = 0;
  expect(spending(old, 1, current, false)).toContain('0.00 CHF');
});

test('[FINCH-HISTORY] distinguish personal comparisons from factual stage and setup questions', () => {
  for (const q of ['Ist Etappe 2 realistisch für mich?', 'Schaffe ich die zweite Etappe mit meinem Tempo?',
    'Is stage 2 too hard for me?', 'How long would stage 2 take at my own pace?', 'Persönliche Tourberatung',
    'Passt die morgige Etappe zu meinem Tempo?', 'Can I manage stage 2 with luggage?'])
    expect(intent(q).subject, q).toBe('personal');
  for (const q of ['How long is stage two?', 'Which stage is hardest?', 'Wird es morgen regnen?',
    'Can I manage stage 2 before the rain?', 'Schaffe ich morgen vor dem Gewitter noch die Etappe?',
    'Schaffe ich es heute zum nächsten Bahnhof?', 'Can I manage to reach the next station tomorrow?',
    'Personal pace', 'Ist Etappe 2 sicher?', 'Längste Etappe?', 'Is stage 2 safe for me?', 'How can I delete my personal data?'])
    expect(intent(q).subject, q).not.toBe('personal');
});

test('[FINCH-HISTORY] compare at most twelve past days with matching luggage by the existing effort calculation, without notes or exact dates', () => {
  const route = flatRoute(160, { stageEnds: [60] });
  const rides = Array.from({ length: 14 }, (_, i) => ({ date: '2026-03-' + (i + 1).toString().padStart(2, '0'),
    km: i < 2 ? 190 : i % 2 ? 80 : 60, up: 500, minutes: i % 2 ? 300 : 240, loaded: true, title: 'SECRET' }));
  rides.push({ ...rides[0]!, date: '2026-03-15', km: 50, up: 0, minutes: 200, loaded: false });
  for (const d of ['16', '17']) rides.push({ ...rides[0]!, date: '2026-03-' + d });
  const before = structuredClone(rides);
  const loaded = comparePace(route, 2, rides, true, '2026-03-16', true);
  expect(loaded).toMatch(/12 .*mit Gepäck.*70 km.*500 m/s);
  expect(loaded).toMatch(/Etappe 2.*100 km.*300 min/s);
  expect(loaded).toMatch(/Pausen/);
  expect(loaded).not.toMatch(/SECRET|2026|190 km|50 km/);
  const light = comparePace(route, 2, rides, false, '2026-03-16', false);
  expect(light).toMatch(/1 .*without luggage.*50 km.*400 min/s);
  expect(light).toMatch(/single|one ride|one day/i);
  expect(rides).toEqual(before);
  expect(comparePace(route, 1, rides, false, '2026-03-15', false)).toBeNull();
  expect(comparePace(route, 0, rides, true, '2026-03-16', false)).toBeNull();
  const unknown = comparePace(flatRoute(160, { ele: null }), 1, rides, true, '2026-03-16', false);
  expect(unknown).toMatch(/missing|unknown/i);
  expect(unknown).not.toMatch(/480 min|0 m ↑/);
});
