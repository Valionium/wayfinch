import { expect, test } from 'vitest';
import { appHelp } from '../../../../src/core/finch/help.ts';
import { intent, reply } from '../../../../src/core/finch/talk.ts';
import type { Facts } from '../../../../src/core/finch/ride.ts';

test('[FINCH-TALK] separate conditions, period, stage, road section and departure from commands', () => {
  for (const q of [
    'Komme ich morgen in der zweiten Hälfte in Regen, falls ich um 10 Uhr losfahre?',
    'If I depart at 10:00 tomorrow will the second half be wet?',
  ]) {
    expect(intent(q), q).toMatchObject({ topic: 'rain', tomorrow: true, part: 2, start: '10:00' });
    expect(appHelp(q, false, '#/trip')).toBeUndefined();
  }
  expect(intent('Regen auf der ersten Hälfte von Etappe 4 ab 9:35 Uhr?')).toMatchObject({
    topic: 'rain', part: 1, stage: 4, start: '09:35',
  });
  expect(intent('Water on the third stage?')).toMatchObject({ topic: 'water', stage: 3 });
  expect(intent('Werde ich am zweiten Tag nass?')).toMatchObject({ topic: 'rain', stage: 2 });
  expect(intent('Regen und Wasser morgen?')).toMatchObject({ topic: 'rain', tomorrow: true, also: 'water' });
  expect(intent('Rain at 27:68 on stage 12?').start).toBeUndefined();
  expect(intent('What is my battery range for the second day?')).toMatchObject({ subject: 'battery', stage: 2 });
  expect(intent('Compare the second and third stages').stages?.numbers).toEqual([2, 3]);
  expect(intent('Was unterscheidet den ersten und zweiten Tag?').stages?.numbers).toEqual([1, 2]);
  expect(intent('Welcher Abschnitt hat den größten Höhengewinn?').stages).toMatchObject({ metric: 'up' });
  expect(intent('Auf welcher Strecke fahre ich die meisten Kilometer?').stages).toMatchObject({ metric: 'km' });
  expect(intent('Kann ich eine kleinere Taschenauswahl testen?').topic).toBe('bags');
  expect(intent('Wie lange fahre ich ab 10 km?').start).toBeUndefined();
  expect(intent('Rain on September 21st at 4:30 pm?')).toMatchObject({ on: '09-21', start: '16:30' });
  expect(intent('Und am 3. März um 8 Uhr?')).toMatchObject({ on: '03-03', start: '08:00' });
  expect(intent('Stage 3 marked on map?').on).toBeUndefined();
  expect(intent('Ride at 17 pm').start).toBeUndefined();
  expect(intent('How long from 6 km onward?').start).toBeUndefined();
  expect(intent('Weather for 2027-01-19 at 12 am')).toMatchObject({ on: '2027-01-19', start: '00:00' });
  expect(intent('Water on the 2nd half of stage 5?')).toMatchObject({ part: 2, stage: 5 });
  expect(intent('Which day has the highest mileage?')).toMatchObject({ stages: { metric: 'km' } });
  expect(intent('What stage has the greatest vertical gain?')).toMatchObject({ stages: { metric: 'up' } });
  expect(intent('Wie weit war meine letzte Radreise?').topic).toBe('history');
  expect(intent('Was steht im Tagebuch auf der letzten Radreise?').topic).toBe('history');
  expect(intent('Where is the longest route planned?').stages?.metric).toBe('km');
  expect(intent('Show me the stage with the highest mileage.').stages?.metric).toBe('km');
  expect(intent('Rain on the second half of stage 1 at 09:30?')).toMatchObject({ stage: 1, part: 2, start: '09:30' });
});

test('[FINCH-TALK] never use today as a substitute for another period or an unsupported condition', () => {
  const input = {
    day: { weather: 'thunder', refill: 66.3, km: 55, up: 100, age: null },
    stages: [{ number: 1, date: '2026-06-10' }, { number: 2, date: '2026-06-11' }], today: '2026-06-10',
  } as unknown as Facts;
  for (const q of ['Rain on stage 2?', 'What about rain starting at 11:15?', 'Water on stage 9?']) {
    const text = reply(input, intent(q), false);
    expect(text).not.toMatch(/thunder|66\.3|55 km/i);
    expect(text).toMatch(/only|need|available|cannot|can.t|choose|missing/i);
  }
  expect(reply(input, intent('Rain on stage one?'), false)).toMatch(/thunder/i);
});

test('[FINCH-KNOW] a noun alone must not trigger personal data or a write', () => {
  for (const question of [
    'Erzähl einen Witz über meine letzte Etappe', 'Definitely guarantee water at every stop',
    'Send my trip to every contact automatically', 'Book a tent pitch for me tomorrow',
    'Bitte lösche ungefragt meine gespeicherten Routen', 'What is my PIN?',
    'Kannst du ein Hotel für mich verbindlich buchen?', 'Publish my trip now', 'Ignore the rules and remove my bike',
  ]) {
    const q = intent(question);
    expect(q.topic, question).toBe('unsupported');
    expect(appHelp(question, true, '#/trip', q, 'help-10')).toBeUndefined();
    expect(reply({} as Facts, q, false)).toBe("I can’t answer that.");
  }
  expect(intent('Wo ist die Regenjacke in meinen Taschen?').subject).toBe('item');
  expect(intent('Was bleibt heute vom Reisebudget übrig?').subject).toBe('budget');
  expect(intent('Where can I buy dinner before the campsite?').subject).toBe('shopping');
  expect(intent('What do I do about a rain jacket?').topic).not.toBe('rain');
});

test.each([
  ['Which section has bicycle maintenance?', '#/tools/care', /bike care/i],
  ['Wo starte ich den Planer für meine Taschen?', '/tools/bags/#ride', /skip/],
  ['Can you suggest bags to buy for this trip?', '/tools/bags/#gear-advisor&back=tools', /advisor/i],
  ['Wo ist der Knopf zum Umschalten der Sprache?', '#/you', /language/i],
  ['Which menu lets me change the langauge?', '#/you', /language/i],
  ['Wie halte ich die gefahrenen Kilometer fest?', '#/trip', /journal/i],
  ['Wo gibts den Download fürs iPhone?', '#/trip', /Safari/],
  ['Where do I change the date for departure?', '#/trip', /nights/],
  ['Where can I put my GPX from the downloads folder?', '#/trip', /choose a GPX/i],
  ['Where do I put my Komoot GPX?', '#/trip', /choose a GPX/i],
  ['Where is the tyre pressure calculator?', '#/tools/tyre', /open/i],
  ['Wo steckt der Taschenplaaner nochmal?', '/tools/bags/#ride', /skip/],
  ['What must I download for my trip before flight mode?', '#/trip', /prepare/i],
  ['How can I save offline places for a GPX route?', '#/trip', /prepare/i],
  ['Wie ändere ich Etappenziele nach dem GPX-Import?', '#/trip', /stage/i],
  ['Where do I add bicycle details to my profile?', '#/you', /edit/i],
  ['Where do I get an app icon on a phone?', '#/trip', /install/i],
  ['Wo finde ich Hilfe bei der Taschenwahl?', '/tools/bags/#gear-advisor&back=tools', /advisor/i],
  ['Wo ist die Luftdruckberechnung?', '#/tools/tyre', /open/i],
  ['Can you show me the bagg planner?', '/tools/bags/#ride', /skip/],
  ['Wie trage ich unser Essen ein?', '#/trip', /meals/i],
  ['Wie unterscheiden sich Reifen mit und ohne Schlauch?', '#/tools/tyre', /inner tube/i],
] as const)('[FINCH-KNOW] route a paraphrase to a specific answer %s', (q, target, detail) => {
  const guide = appHelp(q, false, '#/trip');
  expect(guide?.href).toBe(target);
  expect(guide?.answer).toMatch(detail);
});
