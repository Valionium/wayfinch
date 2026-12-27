import { expect, test } from 'vitest';
import { blankItem, decodeLibrary, mergeLibrary, type Library } from '../../../../src/core/gear/library.ts';
import { historyFor, recap, type Review, type Outcome } from '../../../../src/core/gear/reviews.ts';

const chair = { ...blankItem('chair'), name: 'Stuhl', kg: 0.85, litres: 4, actual: 3.2 };
const review = (day: number, outcome: Outcome): Review => ({
  id: 'ride' + day, trip: 'Elbe', date: '2026-03-0' + day, notes: 'Kurz',
  rows: [{ gearId: chair.id, name: chair.name, kg: chair.kg, litres: chair.actual, outcome }],
});
const base: Library = { version: 1, items: [chair], reviews: [review(1, 'used')] };

test('[GEAR-REVIEW] only deliberate omissions count as potential savings, including measured sizes', () => {
  const r = review(1, 'leave');
  r.rows.push({ gearId: null, name: 'Pannenset', kg: 0.5, litres: 1, outcome: 'unused' },
    { gearId: null, name: 'Becher', kg: null, litres: null, outcome: 'missing' });
  expect(recap(r)).toMatchObject({ kg: 0.85, litres: 3.2, unused: 2, used: 0, missing: ['Becher'], leave: ['Stuhl'] });
  expect(recap(review(2, 'unused')).leave).toEqual([]);
});

test('[GEAR-REVIEW] repeated explicit non-use, manual uses and retracted reviews stay distinct', () => {
  const entries = [review(3, 'leave'), review(1, 'unused'), review(2, 'unused')];
  expect(historyFor(chair, entries).unused).toBe(3);
  expect(historyFor(chair, [review(4, 'missing'), ...entries]).unused).toBe(3);
  const recent = { date: '2026-03-04', trip: 'Elbe' };
  const manual = { ...chair, uses: [recent] };
  expect(historyFor(manual, entries).unused).toBe(0);
  expect(historyFor(manual, [review(4, 'used'), ...entries]).uses).toEqual([recent]);
  expect(historyFor(chair, [review(4, 'used'), ...entries]).uses).toEqual([recent]);
  expect(historyFor(chair, entries).uses).toEqual([]);
});

test('[GEAR-REVIEW] reject malformed history and duplicate answers, accept legacy backups', () => {
  expect(decodeLibrary(base)).toEqual(base);
  expect(decodeLibrary({ version: 1, items: [chair] })).toEqual({ version: 1, items: [chair] });
  const r = review(1, 'used');
  for (const bad of [{ rows: [] }, { rows: [...r.rows, ...r.rows] }, { date: '2026-02-29' },
    { rows: [{ ...r.rows[0], outcome: 'maybe' }] }, { rows: [{ ...r.rows[0], kg: -2 }] },
    { rows: [{ ...r.rows[0], gearId: 'other' }] }]) {
    expect(decodeLibrary({ ...base, reviews: [{ ...r, ...bad }] })).toBeNull();
  }
});

test('[GEAR-REVIEW] backup conflicts keep the right gear association and a repeat import is idempotent', () => {
  const incoming = { ...base, items: [{ ...chair, maker: 'Other' }], reviews: [review(1, 'unused')] };
  let n = 0;
  const merged = mergeLibrary(base, incoming, () => 'copy' + ++n)!;
  expect(merged.reviews).toHaveLength(2);
  expect(historyFor(merged.items[0]!, merged.reviews!).uses).toHaveLength(1);
  expect(historyFor(merged.items[1]!, merged.reviews!).unused).toBe(1);
  expect(mergeLibrary(merged, incoming, () => 'copy' + ++n)).toEqual(merged);
});
