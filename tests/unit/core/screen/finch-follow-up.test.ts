import { expect, test } from 'vitest';
import { intent } from '../../../../src/core/finch/talk.ts';
import { appHelp } from '../../../../src/core/finch/help.ts';
import { spellingOf } from '../../../../src/core/finch/query.ts';
import { outlook } from '../../../../src/core/finch/outlook.ts';
import { selectedStages, uniqueStage } from '../../../../src/core/finch/ride.ts';
import { testTrip } from '../../../fixtures/build.ts';
import { inputsOf } from './screen-helpers.ts';

test('[FINCH-KNOW] an ambiguous download or export asks what is meant and every suggested destination opens', () => {
  for (const [de, question, links] of [
    [true, 'Kann ich das auch runterladen?', ['#/trip', '#/trip', '#/trip']],
    [false, 'How do I download it?', ['#/trip', '#/trip', '#/trip']],
    [true, 'Daten exportieren', ['#/trip', '#/you?transfer']],
    [false, 'Where is export?', ['#/trip', '#/you?transfer']],
  ] as const) {
    const ask = appHelp(question, de, '#/trip');
    expect(ask?.answer, question).toContain('?');
    expect(ask?.href).toBe('');
    expect(ask?.choices?.map(choice => appHelp(choice, de, '#/trip', intent(choice), ask.id)?.href)).toEqual(links);
    expect(new Set(ask?.choices?.map(choice => appHelp(choice, de, '#/trip', intent(choice), ask.id)?.id)).size).toBe(links.length);
  }
  expect(intent('Download the GPX for stage 1').guide).toBe('export gpx');
  expect(intent('Wie kann ich die App runterladen?').guide).toBe('installieren');
  for (const q of ['Kann ich die Karte runterladen?', 'How do I download the map for stage 1?']) {
    const help = appHelp(q, false, '#/trip');
    expect(help?.answer, q).toContain('Offline streets');
    expect(help?.section).not.toBe('nav-export');
  }
  expect(intent('Download maps for the UK').guide).toBe('länderpakete');
  expect(intent('Wo ist Download?').guide).toBe('ask-download');
  expect(intent('Can I export my bike?').guide).toBe('backup');
  expect(intent('Wie kann ich mein Fahrradprofil exportieren?').guide).toBe('backup');
  expect(intent('Export my GPX to the bike computer').guide).toBe('export gpx');
});

test('[FINCH-TALK] day after tomorrow stays distinct from tomorrow and a date-only follow-up keeps the condition', () => {
  const input = inputsOf({ trip: testTrip(), now: '2026-10-17 07:10', forecast: null });
  const rain = intent('How much rain on stage 1?');
  for (const q of ['Und übermorgen?', 'What about the day after tomorrow?', 'Bleibt es übermorgen trocken?', 'Will it stay dry the day after tomorrow?']) {
    const next = intent(q, rain);
    expect(next.topic, q).toBe('rain');
    expect(outlook(input, next, false), q).toContain('2026-10-19');
  }
  expect(outlook(input, intent('Und am 18. Oktober?', rain), true)).toContain('2026-10-18');
  expect(outlook(input, intent('And on October 23?', rain), false)).toMatch(/no upcoming/i);
  expect(outlook(input, intent('Und übermorgen auf Etappe 1?', rain), true)).not.toContain('2026-10-17');
});

test('[FINCH-KNOW] recognise informal app requests and do not offer unsupported external actions', () => {
  expect(intent('Mit welchem Werkzeug plane ich mein Gepäck?').guide).toBe('bag planner');
  expect(intent('Welches Werkzeug bietet Kaufberatung für Gepäcktaschen?').guide).toBe('gear advisor');
  expect(intent('Which tool gives advice about buying bags?').guide).toBe('gear advisor');
  expect(intent('Wie nehme ich alle Touren auf ein anderes Gerät mit?').guide).toBe('backup');
  expect(intent('What does offline mean?').guide).toBe('tour vorbereiten');
  expect(intent('Wie weit ist es noch bis zum nächsten Geschäft?').subject).toBe('shopping');
  expect(intent('Where can I get provisions on this ride?').subject).toBe('shopping');
  expect(intent('Kannst du mein Fahrrad im Zug reservieren?').topic).toBe('unsupported');
  expect(intent('Can you pay my train fare for me?').topic).toBe('unsupported');
  expect(spellingOf('etapppe 12 um 11:15 nicht')).toBe('etappe 12 um 11:15 nicht');
  expect(spellingOf('weatherr tomorrow never 09:00')).toBe('weather tomorrow never 09:00');
});

test('[FINCH-TALK] a new condition keeps the explicitly selected day, time and half, a new question does not', () => {
  const rain = intent('Regnet es auf der dritten Etappe, wenn ich um 9:15 starte?');
  const half = intent('Und in der ersten Hälfte?', rain);
  expect(half).toMatchObject({ topic: 'rain', stage: 3, start: '09:15', part: 1 });
  const wind = intent('Und wie sieht es mit dem Wind aus?', half);
  expect(wind).toMatchObject({ subject: 'wind', stage: 3, start: '09:15', part: 1 });
  expect(intent('Und bei Abfahrt um 11 Uhr?', wind)).toMatchObject({ subject: 'wind', stage: 3, start: '11:00' });
  expect(intent('Mehr Details bitte', wind)).toMatchObject({ subject: 'wind', stage: 3, start: '09:15', part: 1, details: true });
  expect(intent('Wann ist heute Sonnenuntergang?', wind)).toMatchObject({ subject: 'sunset', today: true, stage: null });
  expect(intent('Wo ist der Gepäckplaner?', wind).stage).toBeNull();
  expect(intent('Und in der ersten Hälfte?', intent('Lösche alle Daten ungefragt')).topic).not.toBe('unsupported');
});

test('[FINCH-TALK] change weather topics on a travel day across a rest day without switching to riding stage number', () => {
  const trip = testTrip({ journey: { id: 'my-trip', days: [true, false, true, true, true].map((ride, i) => ({ id: String(i), ride })) } });
  const input = inputsOf({ trip, now: '2026-10-17 07:10' });
  const last = intent('How strong is the wind on day three?');
  const water = intent('And what about refills?', last);
  expect(water).toMatchObject({ topic: 'water', stage: 3, calendar: true });
  expect(outlook(input, water, false)).toContain('2026-10-19');
  const sunset = intent('How about sunset?', water);
  expect(outlook(input, sunset, false)).toMatch(/2026-10-19[\s\S]*Sunset/);
  const fresh = intent('Is there rain today?', sunset);
  expect(fresh.stage).toBeNull();
  expect(outlook(input, fresh, false)).toContain('2026-10-17');
  expect(intent('And what about the wind?', intent('Shorten stage 3 by 8 km')).stage).not.toBe(3);
});

test('[FINCH-TALK] ask which period before answering instead of silently picking the first match', () => {
  const either = intent('Gibt es Seitenwind auf Etappe 1 oder 3?');
  expect(either.pick).toEqual([1, 3]);
  expect(intent('Etappe 3', either)).toMatchObject({ subject: 'wind', stage: 3 });
  expect(intent('Stage 2', intent('Will it rain on stages 2 and 4?'))).toMatchObject({ topic: 'rain', stage: 2 });
  expect(intent('Any wind today or tomorrow?').pick).toEqual('dates');
  const days = intent('Regnet es morgen oder übermorgen?');
  expect(days).toMatchObject({ pick: 'dates', tomorrow: true, on: 2 });
  expect(intent('Übermorgen', days)).toMatchObject({ topic: 'rain', tomorrow: false, on: 2 });
  expect(intent('Tomorrow', days).on).toBeUndefined();
  expect(intent('Compare stages 2 and 3').stages?.numbers).toEqual([2, 3]);
  expect(intent('Compare stages 2 and 3').pick).toBeUndefined();
  expect(intent('What time is sunset on day 1 or 2?').calendar).toBe(true);
  expect(intent('Regnet es auf der zweiten Etappe oder auf der ersten Etappe?').pick).toEqual([2, 1]);
  expect(intent('How strong is the wind on the first or second day?')).toMatchObject({ pick: [1, 2], calendar: true });
  expect(intent('Wann wird es dunkel am ersten oder zweiten Tag?')).toMatchObject({ pick: [1, 2], calendar: true });
  expect(intent('Rain on stage 1 and 2 litres of water?').pick).toBeUndefined();
  expect(intent('Wind on stage 1 and 10:00?').pick).toBeUndefined();
  expect(intent('2', intent('Rain on day 1 or 2?'))).toMatchObject({ topic: 'rain', stage: 2, calendar: true });
  expect(intent('Die dritte', either)).toMatchObject({ subject: 'wind', stage: 3, calendar: false });
  expect(intent('4', either).pick).toEqual([1, 3]);
  expect(intent('Heute', intent('Wind heute oder morgen?'))).toMatchObject({ subject: 'wind', today: true, tomorrow: false });
});

test('[FINCH-TALK] follow the displayed ranking, including rounding ties and missing elevation', () => {
  const rows = [11.01, 11.03, 8].map((km, i) => ({ number: i + 1, date: '2026-10-' + (17 + i), km, up: i ? 4 : null, hours: 2 - i / 2 }));
  expect(selectedStages(rows, { metric: 'km' })).toEqual([1, 2]);
  expect(uniqueStage(rows, { metric: 'km' })).toBeUndefined();
  expect(selectedStages(rows, { metric: 'up' })).toEqual([]);
  expect(selectedStages(rows, { metric: 'minutes', low: true })).toEqual([3]);
  expect(selectedStages(rows, {})).toEqual([1, 2, 3]);
  expect(intent('Und der Wind dort?', intent('Längste Etappe?')).relative).toBe(true);
});

test('[FINCH-TALK] answer both weather conditions and do not treat a subject change as a request to edit', () => {
  const input = inputsOf({ trip: testTrip(), now: '2026-10-17 07:10', forecast: null });
  const q = intent('How strong are the wind and rain on stage 2?');
  const answer = outlook(input, q, false);
  expect(answer).toContain('2026-10-18');
  expect(answer).toContain('Wind data missing');
  expect(answer).toContain('forecast is missing');
  for (const question of ['Wird es regnen und windig auf der ersten Etappe?', 'How much rain and wind?', 'Wie stark regnet und windet es morgen?']) {
    expect(intent(question), question).toMatchObject({ topic: 'rain', also: 'wind' });
  }
  expect(intent('Where do I pack my rain jacket and windbreaker?').also).toBeUndefined();
  const del = intent('Delete my entire trip without asking', q);
  expect(del.topic).toBe('unsupported');
  expect(del.stage).not.toBe(2);
});
