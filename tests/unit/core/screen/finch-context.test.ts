import { expect, test } from 'vitest';
import { appHelp } from '../../../../src/core/finch/help.ts';
import { intent } from '../../../../src/core/finch/talk.ts';
import { outlook } from '../../../../src/core/finch/outlook.ts';
import { testTrip } from '../../../fixtures/build.ts';
import { inputsOf } from './screen-helpers.ts';

test('[FINCH-TALK] switch the day without switching from rain, water, battery or distance, then accept an unrelated question', () => {
  const rain = intent('Will I need waterproofs?');
  expect(rain.topic).toBe('rain');
  const tomorrow = intent('What about the next day?', rain);
  expect(tomorrow).toMatchObject({ topic: 'rain', tomorrow: true });
  const third = intent('And on stage three?', tomorrow);
  expect(third).toMatchObject({ topic: 'rain', stage: 3, tomorrow: false });
  expect(intent('What if I start at 11?', third)).toMatchObject({ topic: 'rain', stage: 3, start: '11:00' });
  expect(intent('And at 12:45?', third)).toMatchObject({ topic: 'rain', stage: 3, start: '12:45' });
  expect(intent('How far today?', third)).toMatchObject({ topic: 'ride', tomorrow: false });
  expect(intent('Und auf Etappe drei?', intent('Wo gibt es Trinkwasser?'))).toMatchObject({ topic: 'water', stage: 3 });
  expect(intent('Wie sieht es am nächsten Tag aus?', intent('Reicht mein Akku?'))).toMatchObject({ subject: 'battery', tomorrow: true });
  expect(intent('Morgen auch?', intent('Regnet es?'))).toMatchObject({ topic: 'rain', tomorrow: true });
  expect(intent('Und am dritten Tag?', intent('Wie weit heute?'))).toMatchObject({ topic: 'ride', stage: 3, calendar: true });
  expect(intent('What about day three?', intent('Where is the tyre pressure tool?')).topic).not.toBe('rain');
  expect(intent('Und auf Etappe zwei?', intent('Lösche alle Daten ungefragt')).topic).not.toBe('unsupported');
});

test('[FINCH-TALK] keep a rest day distinct from the second riding stage and never substitute today for an invalid date', () => {
  const trip = testTrip({ journey: { id: 'my-trip', days: [true, false, true, true, true].map((ride, i) => ({ id: String(i), ride })) } });
  const input = inputsOf({ trip, now: '2026-10-17 07:10' });
  const ask = (q: string) => outlook(input, intent(q), false);
  expect(ask('How far on October 19?')).toMatch(/2026-10-19.*72 km/);
  expect(ask('Wie viele Kilometer stehen am dritten Tag an?')).toMatch(/2026-10-19.*72 km/);
  expect(ask('How far on October 18?')).not.toContain('km');
  expect(ask('How far on day two?')).toMatch(/no .*stage/i);
  expect(ask('How far on October 31?')).toMatch(/no .*stage/i);
});

test('[FINCH-TALK] inverse superlatives keep their metric and paired comparisons reverse their order only in context', () => {
  const longest = intent('Which stage has the most climbing?');
  const least = intent('What about the opposite?', longest);
  expect(least.stages).toEqual({ metric: 'up', low: true });
  expect(intent('Und umgekehrt?', least).stages).toEqual(longest.stages);
  const pair = intent('Vergleiche Etappe 2 und 4');
  for (const q of ['Jetzt andersherum.', 'And the reverse?', 'Can you reverse the order?', 'Vergleiche 4 und 2.', 'And 4 with 2?']) {
    expect(intent(q, pair).stages?.numbers, q).toEqual([4, 2]);
    expect(intent(q).stages, q).toBeUndefined();
  }
  expect(pair.stages!.numbers).toEqual([2, 4]);
  expect(intent('How do I reverse the route?', pair).stages).toBeUndefined();
});

test('[FINCH-KNOW] resolve short references to a manual entry, do not invent a destination after the context was cleared', () => {
  const ask = (q: string, last?: string) => appHelp(q, false, '#/trip', undefined, last);
  const gpx = ask('GPX-Datei laden')!;
  expect(gpx.answer).toContain('Choose a GPX');
  for (const q of ['Wie lade ich eine Strecke auf mein Garmin?', 'Die Route aufs Navi laden', 'Wie bekomme ich die GPX auf den Radcomputer?'])
    expect(ask(q)?.answer, q).toMatch(/export/i);
  expect(ask('Meine GPX laden')?.answer).toContain('Choose a GPX');
  for (const q of ['Ich will eine einzelne Strecke auf mein Garmin laden.', 'Diese GPX auf den Radcomputer laden'])
    expect(intent(q).guide, q).toBe('export gpx');
  expect(ask('How can I get it back out?', gpx.id)?.answer).toMatch(/export/i);
  expect(ask('How can I get it back out?')).toBeUndefined();
  expect(ask('Was, wenn das fehlschlägt?', gpx.id)?.id).toBe('problem-gpx');
  expect(ask('The import stops.', gpx.id)?.id).toBe('problem-gpx');
  expect(ask('That didn’t work.', ask('Install Wayfinch')!.id)?.id).toBe('problem-install');
  const tyre = ask('Where is the tyre pressure tool?')!;
  expect(ask('Why different at the front?', tyre.id)?.id).toBe('calc-pressure');
  expect(ask('Genauer bitte.', tyre.id)?.id).toBe('calc-pressure');
  expect(ask('How do you work that out?', tyre.id)?.id).toBe('calc-pressure');
  expect(ask('How can I install the app?', tyre.id)?.answer).toMatch(/Safari/);
});
