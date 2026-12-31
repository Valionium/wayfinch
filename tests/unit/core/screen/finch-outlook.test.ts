import { expect, test } from 'vitest';
import { cafe, shop, sun, supermarket, tap, testTrip } from '../../../fixtures/build.ts';
import { inputsOf, type InputCase } from './screen-helpers.ts';
import { intent } from '../../../../src/core/finch/talk.ts';
import { outlook } from '../../../../src/core/finch/outlook.ts';
import { buildScreen } from '../../../../src/core/screen/screen.ts';
import { roundedLeaveBy, formatHm } from '../../../../src/core/answers/time.ts';

const now = '2026-10-17 07:30';
const data = (options?: InputCase) => inputsOf({ now, ...options });
const ask = (question: string, c?: InputCase, de = true) => outlook(data(c), intent(question), de)!;
const storms = { spells: [{ range: [122, 144] as [number, number],
  stamps: ['2026-10-18 12:00', '2026-10-18 13:00'], code: 95, windMs: 10 }] };

test('[FINCH-READ] simulate the requested start and section, use forecast age at the actual clock and never persist', () => {
  const inputs = data(storms);
  const copy = JSON.stringify(inputs);
  const full = 'Werde ich morgen auf der zweiten Hälfte der Etappe nass, wenn ich erst um 10 Uhr losfahre?';
  const answer = outlook(inputs, intent(full), true);
  expect(answer).toContain('10:00');
  expect(answer).toMatch(/Gewitter/);
  expect(answer).toMatch(/zweite Hälfte|2\. Hälfte/i);
  expect(JSON.stringify(inputs)).toBe(copy);
  expect(ask(full.replace('zweiten', 'ersten'), storms)).not.toMatch(/Gewitter/);
  expect(ask(full.replace('10 Uhr', '5 Uhr'), storms)).not.toMatch(/Gewitter/);
  expect(ask('Rain on Oct 18 at 10:00?', storms, false)).toMatch(/thunderstorm/i);
  expect(ask('Wie stark ist der Wind auf Etappe 2 um 10 Uhr?', storms)).toContain('36 km/h');
  for (const opts of [{ fetchedAt: '2026-10-16 17:00' }, { onlyKms: [5, 15] }, { until: '2026-10-17 22:00' }]) {
    const reply = ask(full, { ...storms, opts });
    expect(reply).toMatch(/fehl|keine Daten/i);
    expect(reply).not.toMatch(/Gewitter|kein Regen/i);
  }
  expect(ask('Rain and water tomorrow?', { forecast: null }, false)).toMatch(/forecast[\s\S]*refill/i);
});

test('[FINCH-READ] use named dates and actual calendar days, including breaks and missing stage numbers', () => {
  const trip = testTrip({ journey: { id: 'my-trip', days: [true, false, true, true, true].map((ride, i) => ({ id: String(i), ride })) } });
  for (const q of ['Rain tomorrow?', 'Rain on day 2?', 'Rain on October 18?'])
    expect(ask(q, { trip }, false), q).toMatch(/no .*stage/i);
  expect(ask('Water on the second stage?', { trip }, false)).toContain('2026-10-19');
  expect(ask('Water on stage 12?', { trip }, false)).toMatch(/no .*stage/i);
  expect(ask('Wetter am 29. Februar 2027?', { trip })).toMatch(/keine .*Etappe/i);
  expect(ask('Sonnenuntergang morgen?', { trip: testTrip({ departureDate: null }) })).not.toContain('18:42');
  expect(ask('Wann geht heute die Sonne unter?')).toContain('18:42');
  expect(ask('What time is sunset tomorrow?', { sun: sun({ sunset: null }) }, false)).not.toMatch(/18:42|19:17/);
  const day = buildScreen(inputsOf({ now: '2026-10-18 03:00' }));
  const time = formatHm(roundedLeaveBy(day.parts.lb!.unrounded!, 'Europe/Berlin'), 'Europe/Berlin');
  expect(ask('Wann sollte ich morgen am besten losfahren?')).toContain(time);
});

test('[FINCH-READ] time to the next open supermarket starts at departure and includes the detour', () => {
  const spots = [{ b: shop('24/7', { name: 'Kiosk' }), km: 3 },
    { b: supermarket('24/7', { name: 'Markt' }), km: 21, off: 400 },
    { b: shop('24/7', { name: 'Shop' }), km: 90 }];
  const q = intent('Wie lange dauert die Fahrt zum nächsten Supermarkt?');
  for (const clock of [now, '2026-10-17 10:30']) {
    const input = data({ spots, now: clock });
    const { screen, parts } = buildScreen(input);
    const arrival = parts.schedule.atPlace(input.matches[1]!);
    const minutes = Math.round((arrival.getTime() - screen.ride.departure.getTime()) / 60_000);
    const de = outlook(input, q, true)!;
    expect(de).toContain('Markt');
    expect(de).not.toContain('Kiosk');
    expect(de).toContain(formatHm(arrival, 'Europe/Berlin'));
    expect(de).toContain(minutes + ' min');
    const en = outlook(input, intent('How long to the next supermarket?'), false)!;
    expect(en).toContain('Markt');
    expect(en).toContain(minutes + ' min');
    expect(outlook(input, intent('Und morgen?', q), true)).not.toContain('Shop');
  }
  const missing = outlook(data({ spots, hours: [] }), q, true)!;
  expect(missing).toMatch(/keine .*Öffnungs/i);
  expect(missing).toMatch(/keine Fahrzeit/i);
  expect(missing).not.toMatch(/\d+ min|Markt|Kiosk/);
  expect(ask('Where is the next shop?', { spots }, false)).toContain('Kiosk');
});

test('[FINCH-READ] food must be a shop open on arrival before the stage ends and water must be a mapped refill', () => {
  const spots = [{ b: cafe('24/7', { name: 'Cafe' }), km: 9 }, { b: shop('24/7', { name: 'Dorfmarkt' }), km: 32 },
    { b: supermarket('24/7', { name: 'Super' }), km: 79 }, { b: tap(), km: 42 }, { b: tap(), km: 90 }];
  const q = 'Kann ich vor dem Campingplatz noch einkaufen?';
  expect(ask(q, { spots })).toContain('Dorfmarkt');
  expect(ask(q, { spots })).not.toMatch(/Cafe|Super\b/);
  expect(ask(q, { spots, hours: [] })).not.toContain('Dorfmarkt');
  expect(ask(q, { spots, hours: [] })).toMatch(/keine .*Öffnungs/i);
  expect(ask('Where can I buy food tomorrow?', { spots }, false)).toContain('Super');
  // An open supermarket already counts as a water source. With only
  // taps, use the next day's tap even when today's is closer.
  expect(ask('Wo fülle ich morgen Wasser nach?', { spots })).toMatch(/km 79\b/);
  const taps = { spots: spots.slice(-2) };
  expect(ask('Wo fülle ich morgen Wasser nach?', taps)).toMatch(/km 90\b/);
  const bottles = 'Reichen meine zwei Flaschen bis zur nächsten Quelle?';
  expect(ask(bottles, taps)).toMatch(/km 42\b/);
  expect(ask(bottles, taps)).toMatch(/\d+(?:,\d+)? l\b/);
  expect(ask(bottles, { ...taps, litres: null })).toMatch(/nicht .*bestätigen/);
  expect(ask(bottles)).toMatch(/keine bestätigte Wasserstelle/i);
  expect(ask(bottles)).toMatch(/nicht .*bestätigen/);
  expect(ask('Will I need water tomorrow?', { spots: [], forecast: null }, false)).toMatch(/no data.*refill/i);
});
