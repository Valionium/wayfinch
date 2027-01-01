import { expect, test } from 'vitest';
import { rideProposal } from '../../../../src/core/finch/query.ts';
import { journeyPreview } from '../../../../src/core/finch/journey.ts';
import { validJourney } from '../../../../src/core/route/journey-record.ts';
import { costsOf } from '../../../../src/core/route/trip-budget.ts';
import { DEFAULT_SETTINGS } from '../../../../src/store/rules.ts';
import { campsite, flatRoute, hut, shop, tap } from '../../../fixtures/build.ts';

const today = '2027-01-02';
test('[FINCH-PLAN] extract only towns from a multi-day request and ask for an exact date', () => {
  const de = 'Ich möchte im August von Heidelberg nach Barcelona fahren. Ich habe zwei Wochen Zeit, möchte möglichst wenig Geld ausgeben und überwiegend zelten.';
  expect(rideProposal(de, today)).toMatchObject({ towns: ['Heidelberg', 'Barcelona'], date: '', back: '',
    plan: { month: 8, days: 14, stay: 'camping', cheap: true } });
  expect(rideProposal('Plan a trip from York to Edinburgh in August for two weeks, camping on a budget, back by train', today))
    .toMatchObject({ towns: ['York', 'Edinburgh'], back: 'rail', plan: { month: 8, days: 14, stay: 'camping', cheap: true } });
  expect(rideProposal('Plane eine Reise von München nach Verona für 5 Tage mit Hotels', today))
    .toMatchObject({ towns: ['München', 'Verona'], plan: { days: 5, stay: 'accommodation' } });
  expect(rideProposal('Plan a ride from Bath to Bristol tomorrow for 3 days', today))
    .toMatchObject({ date: '2027-01-03', plan: { days: 3 } });
  expect(rideProposal('Reise von Köln nach Bonn für fünf Tage', today))
    .toMatchObject({ towns: ['Köln', 'Bonn'], plan: { days: 5 } });
  expect(rideProposal('Plan a trip from St. Ives to Bath for ten days', today))
    .toMatchObject({ towns: ['St. Ives', 'Bath'], plan: { days: 10 } });
  for (const raw of ['Tour von Ulm nach Bonn über Köln für 2 Tage', 'Plan a trip from Bath to York, email me the hotel address',
    'Reise von Bonn nach Köln für ein paar Tage', 'Reise von Köln nach Bonn in einigen Wochen',
    'Reise von Ulm nach Köln für 2 oder 4 Tage', 'Plan a trip from York to Bath for 0 days',
    'Reise von Bonn nach Köln. Buche das Hotel für mich', 'Tour von Ulm nach Rom für 2 Tage ohne Zelt',
    'Plan a trip from Bath to York tomorrow in August', 'Tour von Ulm nach Rom für 3 Tage. Mein Passwort ist geheim'])
    expect(rideProposal(raw, today), raw).toBeUndefined();
});

test('[FINCH-PLAN] the preview aligns stages with stays, transport, supplies and the exact budget, without mutating inputs', () => {
  const route = flatRoute(120);
  const old = structuredClone(route);
  const places = [campsite({ name: 'Birken' }).atKm(62), hut({ name: 'Alm' }).atKm(59),
    tap({ name: 'Wasser' }).atKm(25), tap({ waterClass: 'D' }).atKm(80),
    shop(null, { name: 'Shop' }).atKm(100), shop(null, { tags: { access: 'private' } }).atKm(10)];
  const p = journeyPreview(route, DEFAULT_SETTINGS, { date: today, days: 2, stay: 'camping', arrive: true, back: 'rail' }, places);
  expect(route).toEqual(old);
  expect(validJourney(p.trip, 2)).toBe(true);
  expect(p.trip.journey?.days?.[0]).toMatchObject({ arriveBy: 'train', night: { name: 'Birken', status: 'suggested' } });
  expect(p.trip.journey?.days?.[1]).toMatchObject({ returnBy: 'train' });
  expect(p.trip.journey?.days?.[1]?.night).toBeUndefined();
  expect(p.trip.route.stages[0]?.endKm).toBeCloseTo(62, 1);
  expect(p.days[0]?.beds.map(b => b.name)).toEqual(['Birken', 'Alm']);
  expect(p.days[1]?.beds).toEqual([]);
  expect(p.days[0]?.water?.name).toBe('Wasser');
  expect(p.days[0]?.shop).toBeUndefined();
  expect(p.days[1]?.water).toBeUndefined();
  expect(p.days[1]?.shop?.name).toBe('Shop');
  expect(costsOf(p.budget, 2).planned).toBe(2 * p.budget.plan.food! + p.budget.plan.night!);
  expect(p.budget.plan.travel).toBeNull();
});

test('[FINCH-PLAN] a short time allowance never hides the recommended duration or invents places', () => {
  const route = flatRoute(350);
  const request = { date: today, back: 'one', cheap: true };
  const p = journeyPreview(route, DEFAULT_SETTINGS, { ...request, days: 1 }, []);
  expect(p.recommended).toBeGreaterThan(1);
  expect(p.days).toHaveLength(1);
  expect(p.days[0]?.beds).toEqual([]);
  expect(p.days[0]?.water).toBeUndefined();
  expect(p.trip.journey?.days?.[0]?.returnBy).toBeUndefined();
  expect(journeyPreview(route, DEFAULT_SETTINGS, request, []).days).toHaveLength(p.recommended);
  for (const days of [0, -2, 1.5, 32, NaN]) expect(() => journeyPreview(route, DEFAULT_SETTINGS, { ...request, days }, [])).toThrow();
});
