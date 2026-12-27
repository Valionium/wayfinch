import type { Gear, Use } from './library.ts';

export const outcomes = ['used', 'unused', 'leave', 'missing'] as const;
export type Outcome = typeof outcomes[number];
// Measurements are per piece, frozen at review time. An unknown size stays unknown.
export type ReviewRow = {
  gearId: string | null; name: string; kg: number | null; litres: number | null; outcome: Outcome;
};
export type Review = Use & { id: string; notes: string; rows: ReviewRow[] };
export const newest = (a: Use, b: Use) => b.date.localeCompare(a.date);
export const sameTrip = (a: Use, b: Use) => a.date === b.date && a.trip.trim().toLowerCase() === b.trip.trim().toLowerCase();

export function recap(review: Review) {
  const { rows } = review;
  const leave = rows.filter(r => r.outcome === 'leave');
  const sum = (key: 'kg' | 'litres') => Number(leave.reduce((total, r) => total + (r[key] ?? 0), 0).toFixed(3));
  return {
    used: rows.filter(r => r.outcome === 'used').length,
    unused: rows.filter(r => r.outcome === 'unused').length + leave.length,
    missing: rows.filter(r => r.outcome === 'missing').map(r => r.name),
    leave: leave.map(r => r.name), kg: sum('kg'), litres: sum('litres'),
    measured: leave.filter(r => r.kg !== null && r.litres !== null).length,
  };
}

// A review and a manual log may describe the same use. A positive report wins
// over a conflicting imported answer. Skipped and missing items give no evidence.
export function historyFor(item: Gear, reviews: Review[]) {
  const events = item.uses.map(use => ({ ...use, used: true }));
  for (const review of reviews) {
    const row = review.rows.find(r => r.gearId === item.id);
    if (!row || row.outcome === 'missing') continue;
    const event = events.find(e => sameTrip(e, review));
    if (event) event.used ||= row.outcome === 'used';
    else events.push({ date: review.date, trip: review.trip, used: row.outcome === 'used' });
  }
  events.sort(newest);
  const uses = events.filter(e => e.used).map(({ trip, date }) => ({ trip, date }));
  const unused = events.filter(e => !e.used && (!uses[0] || e.date > uses[0].date)).length;
  return { uses, unused };
}
