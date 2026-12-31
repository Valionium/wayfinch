import { expect, test } from 'vitest';
import { rideFacts } from '../../../../src/core/finch/ride.ts';
import { at, flatRoute, pos, testTrip } from '../../../fixtures/build.ts';
import { inputsOf } from './screen-helpers.ts';
import { intent, reply } from '../../../../src/core/finch/talk.ts';
import { experience } from '../../../../src/core/finch/history.ts';
import { tripRecap } from '../../../../src/core/route/trip-recap.ts';
import { delay, shifted } from '../../../../src/core/finch/delay.ts';
import { buildScreen } from '../../../../src/core/screen/screen.ts';
import { journeyFields, validJourney } from '../../../../src/core/route/journey-record.ts';
import { hint } from '../../../../src/core/finch/hint.ts';

const now = '2026-10-17 07:30';
const facts = () => rideFacts(inputsOf({ now }), null);

test('[FINCH-READ] the current plan and only relevant ride facts reach the conversation', () => {
  const data = inputsOf({ now, positions: [pos({ km: 12, at: '2026-10-17 07:27' })] });
  const result = rideFacts(data, null);
  expect(result).toMatchObject({ day: { km: 66, up: 0, date: '2026-10-17', live: true }, next: { km: 72 } });
  expect(result.day?.arrival).toMatch(/^\d\d:\d\d$/);
  expect(JSON.stringify(result)).not.toMatch(/"(lat|lon|route|points|positions|profile|phone|notes|places|bikeId)"/);
  expect(facts().day?.km).toBe(78);
});

test('[FINCH-READ] no fabricated forecast, stage, or ascent on a rest day or an undated route', () => {
  expect(rideFacts(inputsOf({ now, forecast: null }), null).day?.weather).toBeNull();
  const trip = testTrip({ route: flatRoute(60, { stageEnds: [30, 60], ele: null }), departureDate: null });
  const result = rideFacts(inputsOf({ now, trip }), null);
  expect(result.day).toBeNull();
  expect(result.stages[0]).toMatchObject({ km: 30, up: null, date: null });
  trip.departureDate = '2026-10-16';
  trip.journey = { id: 'a', days: [true, false, true].map((ride, i) => ({ id: String(i), ride })) };
  expect(rideFacts(inputsOf({ now, trip }), null)).toMatchObject({ day: null, next: { date: '2026-10-18' } });
});

test('[FINCH-TALK] clarify, carry the topic across turns and never invent a rain-free arrival', () => {
  const rain = intent('Schaffe ich es heute noch vor dem Regen zum Campingplatz?');
  expect(rain.topic).toBe('rain');
  expect(intent('Und morgen?', rain)).toMatchObject({ topic: 'rain', tomorrow: true });
  expect(intent('how far to go?').topic).toBe('ride');
  expect(intent('Kann ich eine Tasche zu Hause lassen?').topic).toBe('bags');
  expect(intent('What about water?').topic).toBe('water');
  expect(intent('Und dann?').topic).toBe('help');
  expect(intent('tomorrow?').topic).toBe('help');
  expect(intent('wie viele Kilometer morgen?')).toMatchObject({ topic: 'ride', tomorrow: true });
  const result = facts();
  const day = result.day!;
  const wet = { ...result, day: { ...day, weather: 'thunder' as const } };
  expect(reply(wet, rain, true)).toContain('Gewitter');
  expect(reply(wet, intent('morgen?', rain), true)).not.toContain('Gewitter');
  expect(reply({ ...result, day: { ...day, weather: null } }, rain, false)).toContain('forecast');
  expect(reply(result, intent('more detail', intent('how far?')), false)).toContain('m ↑');
});

test('[FINCH-HISTORY] only past ridden days with actual distances count, no titles, corrections or imaginary causes', () => {
  const trip = testTrip({ departureDate: '2026-10-10' });
  const row = (date: string, km: number | null, up: number | null = null) => ({ date, km, up, title: 'Private' });
  const today = '2026-10-17';
  const recent = tripRecap(trip, [row('2026-10-10', 88, 870), row('2026-10-11', 37.5),
    row('2026-10-09', 0), row('2026-10-20', 190, 999)]);
  const old = tripRecap(trip, [row('2026-09-10', 10)]);
  expect(experience([old, recent], today)).toEqual({ km: 125.5, up: null, delta: -24.5, average: 62.8, days: 2, date: '2026-10-11' });
  expect(experience([tripRecap(trip, [row(today, 12), row('2026-10-10', null, 70)])], today)).toBeNull();
  expect(intent('Warum war meine letzte Tour so anstrengend?').topic).toBe('history');
  expect(intent('What about my last ride?').topic).toBe('history');
});

test('[FINCH-ACTION] recognise a precise change in either language, require the quoted old time and refuse mixed instructions', () => {
  const trip = testTrip({ journey: { id: 'my-trip' } });
  const input = inputsOf({ now, trip });
  for (const q of ['Kannst du das vorschlagen? Morgen den Start um eine Stunde verschieben.',
    'Bitte morgen den Start um 1 Stunde verschieben', 'Can you propose this? Sleep in one hour tomorrow!',
    'Please move tomorrow’s start back by an hour.', "Move tomorrow's start back by 1 hour"])
    expect(delay(q, input), q).toMatchObject({ date: '2026-10-18', before: '08:30', time: '09:30' });
  for (const q of ['Morgen um 10:15 statt um 08:30 starten', 'Please start at 10:15 instead of 08:30 tomorrow.']) {
    const change = delay(q, input)!;
    expect(change, q).toMatchObject({ date: '2026-10-18', before: '08:30', time: '10:15' });
    expect(delay(q, { ...input, trip: shifted(trip, { ...change, time: '09:00' }) })).toBeNull();
  }
  for (const q of ['Do not move tomorrow’s start back by an hour', 'Morgen den Start um eine Stunde verschieben und speichern',
    'Morgen um 10:15 statt um 08:30 nicht starten', 'Start at 09:00 instead of 07:30 tomorrow',
    'Start at 08:30 instead of 08:30 tomorrow', 'Morgen um 10:61 statt um 08:30 starten', 'Start at 0.9:15 instead of 08:30 tomorrow',
    'Start at 14:01 instead of 08:30 tomorrow', 'Morgen um 03:59 statt um 08:30 starten', 'Can you propose this?'])
    expect(delay(q, input), q).toBeNull();
  expect(trip.journey).toEqual({ id: 'my-trip' });
});

test('[FINCH-ACTION] preview one date, reject negatives, rest days and invalid times. Leave all other days alone', () => {
  const trip = testTrip({ journey: { id: 'my-trip' } });
  const input = inputsOf({ now, trip });
  const request = 'Ich möchte morgen eine Stunde länger schlafen';
  const change = delay(request, input)!;
  expect(change).toMatchObject({ date: '2026-10-18', before: '08:30', time: '09:30' });
  expect(delay('sleep in an hour tomorrow', input)).toEqual(change);
  for (const text of ['Morgen nicht später', 'morgen zwei Stunden länger schlafen', 'hello', 'do not sleep in an hour tomorrow'])
    expect(delay(text, input)).toBeNull();
  expect(delay(request, { ...input, trip: { ...trip, startTime: '13:30' } })).toBeNull();
  expect(delay(request, { ...input, trip: { ...trip, departureDate: null } })).toBeNull();
  const after = shifted(trip, change);
  expect(after.startTime).toBe('08:30');
  expect(journeyFields(after).journey).toEqual(after.journey);
  expect(validJourney(after, 4)).toBe(true);
  expect(validJourney(shifted(trip, { ...change, time: '30:00' }), 4)).toBe(false);
  expect(shifted(after, { ...change, date: '2026-10-19' }).journey?.starts).toEqual({
    '2026-10-18': '09:30', '2026-10-19': '09:30',
  });
  for (const [date, time] of [['2026-10-17', '08:30'], ['2026-10-18', '09:30'], ['2026-10-19', '08:30']] as const) {
    const data = inputsOf({ now: date + ' 06:00', trip: after });
    expect(buildScreen(data).screen.ride.departure).toEqual(at(date + ' ' + time));
  }
  expect(trip.journey).toEqual({ id: 'my-trip' });
});

test('[FINCH-HINT] one current warning, no stale weather or advice about a different riding day', () => {
  const { screen } = buildScreen(inputsOf({ now: '2026-10-17 10:00', positions: [pos({ km: 22, at: '2026-10-17 09:59' })] }));
  for (const card of Object.values(screen.cards)) card.status = 'fine';
  expect(hint(screen, '2026-10-17')).toBeNull();
  screen.cards.water.status = 'warning';
  screen.cards.weather.status = 'warning';
  screen.cards.weather.freshness.stale = false;
  expect(hint(screen, '2026-10-17')).toBe('weather');
  expect(hint(screen, '2026-10-17', ['water'])).toBe('water');
  expect(hint(screen, '2026-10-17', [])).toBeNull();
  screen.cards.weather.freshness.stale = true;
  expect(hint(screen, '2026-10-17')).toBe('water');
  expect(hint(screen, '2026-10-18')).toBeNull();
  screen.ride.noRide = true;
  expect(hint(screen, '2026-10-17')).toBeNull();
});
