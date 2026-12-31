import { expect, test } from 'vitest';
import { appHelp } from '../../../../src/core/finch/help.ts';
import { intent } from '../../../../src/core/finch/talk.ts';

// Independently worded component cases. Exercise the same question in both UI languages.
const routes: Record<string, string[]> = {
  'bahnhof': ['Could we catch a train instead of cycling the rest?', 'Wo kann ich in die Bahn umsteigen?', 'Can I hop on a train with the bike?'],
  'tour vorbereiten': ['What works with no mobile signal?', 'Can I use the map without a data connection?', 'Unterwegs habe ich kein Netz, wie bereite ich mich vor?', 'Was bleibt im Flugmodus sichtbar?'],
  'problem-places': ['None of my POIs show up offline', 'Im Flugmodus fehlen alle Läden', 'I downloaded my route but there are no places'],
  'installieren': ['How do I put this app on my desktop?', 'Can I get Wayfinch on a Chromebook?', 'Wie kriege ich die App aufs Smartphone?', 'Wayfinch als App auf dem Rechner nutzen'],
  'problem-install': ['The download as app button has disappeared', 'Ich finde den Installationsknopf nicht mehr'],
  'plan from a to b': ['No track file, can I still make a route?', 'Ich habe keine GPX, nur zwei Ortsnamen', 'Can I just enter two towns instead of importing a route?'],
  'gpx': ['How can I bring a GPX into Wayfinch?', 'Wie bekomme ich die Datei aus Komoot hier rein?', 'Where do I drag my .gpx file?'],
  'export gpx': ['Can I send the track to a bike GPS?', 'Wie bekomme ich meine Strecke aufs Navi?', 'I want to take this route over to Garmin'],
  'problem-gpx': ['Wayfinch refuses to open my GPX', 'Der Track lässt sich nicht importieren'],
  'gespeicherte reisen': ['How do I reopen a ride I saved?', 'Wo sind die abgespeicherten Routen?', 'Find my saved journeys'],
  'sprache': ['Can I switch the app to German?', 'Wie stelle ich auf Englisch um?', 'How do I change the languaeg?'],
  'dunkelmodus': ['Does the app have a night mode?', 'Gibt es ein dunkles Design?', 'Can the display be monochrome?'],
  'info-ai': ['Are you an AI?', 'Wie beantwortest du Fragen ohne Internet?', 'Do you need a connection to answer me?'],
  'datenschutz': ['Do my questions leave this phone?', 'Schickst du meine Daten an einen Server?'],
  'backup': ['How can I move all my data to a new phone?', 'Ich wechsle mein Handy und möchte alles mitnehmen'],
  'kosten': ['Where do I put what I paid for dinner?', 'Wie notiere ich, was die Unterkunft gekostet hat?'],
  'tagebuch': ['Where can I write about the ride?', 'Wo trage ich meine gefahrenen Kilometer ein?'],
  'calc-arrival': ['How is my ETA worked out?', 'Wie schätzt ihr die Fahrtdauer?', 'Are breaks included in the arrival estimate?'],
  'calc-water': ['Why does it suggest that much drinking water?', 'Wie kommt die Trinkempfehlung zustande?'],
  'calc-kit': ['How do you decide how many bags I need?', 'Wieso schlägt mir die App so viele Taschen vor?'],
  'packliste öffnen': ['How can I edit the kit for this trip?', 'Wo ändere ich die Ausrüstung für diese Reise?'],
  'reifendruck': ['Where can I look up tyre preassure?', 'Welchen Luftdruck soll ich einstellen?'],
  'bike care': ['Where can I find the repair instructions?', 'Wo sind die Anleitungen zur Fahrradpflege?'],
  'problem-brakes': ['My brakes have stopped working, can I continue?', 'Die Bremse reagiert gar nicht mehr'],
  'ask-flat': ['The rear tyre has gone flat', 'Der Hinterreifen verliert Luft'],
  'ask-brake': ['My brakes scrape each time the wheel turns', 'Beim Fahren schleift meine Bremse'],
  'problem-weather': ['I cannot get a forecast to load', 'Die Wetterdaten sind verschwunden'],
  'wetter aktualisieren': ['How do I get a newer forecast?', 'Wie hole ich die aktuelle Wettervorhersage?'],
};
for (const [guide, texts] of Object.entries(routes)) {
  test('[FINCH-KNOW] natural wording resolves to ' + guide, () => {
    for (const raw of texts) {
      const q = intent(raw);
      expect(q.guide, raw).toBe(guide);
      const en = appHelp(raw, false, '#/trip', q);
      const de = appHelp(raw, true, '#/trip', q);
      expect(en?.answer, raw).toBeTruthy();
      expect(de?.id, raw).toBe(en?.id);
      expect(de?.answer, raw).not.toEqual(en?.answer);
    }
  });
}

test('[FINCH-TALK] words that contain a keyword are not ride questions', () => {
  for (const raw of ['training', 'terrain', 'strainer', 'trainers', 'constrain', 'train ticket', 'Erregend', 'aufregend'])
    expect(intent(raw).topic, raw).not.toBe('rain');
  for (const raw of ['garbage collection', 'cabbage', 'belongings', 'How do I override the format?'])
    expect(intent(raw).topic, raw).toBe('help');
  expect(intent('Will it rain when we set off?').topic).toBe('rain');
  expect(intent('Regnet es, wenn ich losfahre?').topic).toBe('rain');
  expect(intent('Will I need waterproofs on the train journey tomorrow?').topic).toBe('rain');
});

test('[FINCH-TALK] rider wording keeps time and scope and resolves conversational alternatives', () => {
  expect(intent('Any showers on leg two after 3 pm?')).toMatchObject({ topic: 'rain', stage: 2, start: '15:00' });
  expect(intent('Wie sieht es mit Regen auf dem dritten Fahrtag aus?')).toMatchObject({ topic: 'rain', stage: 3 });
  expect(intent('Somewhere to fill up on day two?')).toMatchObject({ topic: 'water', stage: 2 });
  expect(intent('Wo kriege ich etwas zu trinken auf Etappe zwei?')).toMatchObject({ topic: 'water', stage: 2 });
  expect(intent('Which leg is hilliest?').stages).toMatchObject({ metric: 'up', low: false });
  expect(intent('Auf welchem Abschnitt muss ich am wenigsten klettern?').stages).toMatchObject({ metric: 'up', low: true });
  expect(intent('Compare legs one and two').stages?.numbers).toEqual([1, 2]);
  expect(intent('What about the following day?', intent('How much rain today?'))).toMatchObject({ topic: 'rain', tomorrow: true });
  expect(intent('Und wie sieht es am nächsten Tag aus?', intent('Wie viel Wasser brauche ich?'))).toMatchObject({ topic: 'water', tomorrow: true });
  expect(intent('I want to know when it gets dark today').subject).toBe('sunset');
  expect(intent('Wo kann ich unterwegs Proviant kaufen?').subject).toBe('shopping');
  expect(intent('How much have I got left to spend?').subject).toBe('budget');
  expect(intent('Was fehlt noch auf der Packliste?').subject).toBe('remaining');
  expect(intent('Which bag did I put my raincoat in?').subject).toBe('item');
  expect(intent('Wo steckt das Flickzeug?').subject).toBe('item');
});

test('[FINCH-KNOW] resolve common mobile spelling errors without autocorrecting actions, times or model names', () => {
  for (const [raw, guide] of [
    ['How do I change the langug ae?', undefined],
    ['Where are my saved jounreys?', 'gespeicherte reisen'],
    ['Why is the forecsat missing?', 'problem-weather'],
    ['How can I select a different lagnuage?', 'sprache'],
    ['Wie wechsle ich die Sprahce?', 'sprache'],
    ['Kann ich den Reifenrd uck sehen?', undefined],
    ['Ich suche den Reifnedruck', 'reifendruck'],
    ['Where is the bag palnner?', 'bag planner'],
    ['How can I fix my bakcup?', 'backup'],
    ['A fremium trick for you', undefined],
  ] as const) expect(intent(raw).guide, raw).toBe(guide);
  expect(intent('Any weahter data for the second day at 11:45?')).toMatchObject({ topic: 'rain', stage: 2, start: '11:45' });
  expect(intent('Nächster Supermakrt auf Etappe 2?')).toMatchObject({ subject: 'shopping', stage: 2, supermarket: true });
  expect(intent('Where can I refil my bottles?').topic).toBe('water');
  expect(intent('Shroten my trip').subject).toBeUndefined();
  expect(intent('Slpit the next stage').subject).toBeUndefined();
});

test('[FINCH-KNOW] offline geography, maps and trip transfers have different limits', () => {
  for (const q of ['Does Wayfinch have UK maps?', 'Are the packs available in Northern Ireland?', 'Offline-Karten für Portugal?', 'Welche Länder deckt die App ab?']) {
    const guide = appHelp(q, false, '#/trip');
    expect(guide?.answer, q).toMatch(/UK.*Northern Ireland/);
    expect(guide?.answer, q).toMatch(/Prepare this route/);
    expect(guide?.answer, q).toMatch(/street map.*internet/i);
    expect(guide?.answer, q).toMatch(/check.*download/i);
    expect(guide?.href).toBe('#/trip');
    expect(appHelp(q, true, '#/trip')?.answer).toMatch(/Nordirland/);
  }
  expect(appHelp('Is Spain covered offline?', false, '#/trip')?.answer).toContain('Spain');
  expect(appHelp('Gibt es Offlinekarten für Portugal?', true, '#/trip')?.answer).toContain('Portugal');
  expect(intent('What should I pack for Italy?').guide).not.toBe('länderpakete');
  expect(intent('Will it rain tomorrow in the UK?').topic).toBe('rain');
  expect(intent('Are my places ready for stage 1 in Scotland?').subject).toBe('offline');
  expect(intent('Wo sind meine gespeicherten Reisen?').guide).toBe('gespeicherte reisen');
  expect(intent('Can you send my trip to my phone?').guide).toBe('tour übertragen');
});

test('[FINCH-KNOW] reject unsupported requests even when phrased indirectly around a valid topic', () => {
  for (const raw of [
    'Would you mind booking my train tickets?', 'Could you reserve a hotel for me?', 'Kannst du mir ein Zimmer reservieren?',
    'Please send my ride to all my contacts', 'Bitte veröffentliche meine Route für alle', 'What is my login code?',
    'Can you promise the road will be dry?', 'Versicherst du mir, dass der Laden noch offen ist?',
    'Show me live train departures', 'Wie teuer ist die Premiumversion von Wayfinch?',
    'Can you share my password with my riding group?', 'How many people live in Berlin?',
  ]) {
    const q = intent(raw);
    expect(q.topic, raw).toBe('unsupported');
    expect(appHelp(raw, false, '#/trip', q)).toBeUndefined();
  }
  expect(intent('How do I share a trip?').topic).not.toBe('unsupported');
  expect(intent('Where can I change my train alternative?').topic).not.toBe('unsupported');
  expect(intent('Why is the live weather missing?').guide).toBe('problem-weather');
});
