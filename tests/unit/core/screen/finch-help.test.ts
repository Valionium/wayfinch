import { expect, test } from 'vitest';
import { appHelp } from '../../../../src/core/finch/help.ts';
import { intent } from '../../../../src/core/finch/talk.ts';

test('[FINCH-ACTION] navigation uses authored sections for practical actions and never copies a selector from a question', () => {
  for (const [q, section] of [
    ['My campsite is closed', 'bed'], ['Campingplatz hat geschlossen', 'bed'],
    ['Where is the next train station?', 'train'], ['Ich möchte zum nächsten Bahnhof', 'train'],
    ['I need to be home one day earlier', 'calendar'], ['Ich muss einen Tag früher zu Hause sein', 'calendar'],
    ['Show stage 2 on the map', 'route-map'], ['Zeig mir Etappe zwei auf der Karte', 'route-map'],
    ['Export stage 1 for my Garmin', 'nav-export'], ['Wie exportiere ich die dritte Etappe?', 'nav-export'],
    ['I want to take a rest day tomorrow', 'calendar'], ['Morgen einen Ruhetag einlegen', 'calendar'],
  ] as const) {
    const answer = appHelp(q, true, '#/trip');
    expect(answer, q).toMatchObject({ href: '#/trip', section });
  }
  for (const [q, href] of [
    ['Create a maintenance reminder', '#/tools/care'], ['Wartungserinnerung erstellen', '#/tools/care'],
    ['Add an item to my kit', '/tools/bags/#gear-library'], ['Einen Gegenstand ergänzen', '/tools/bags/#gear-library'],
    ['Open the packing list', '#/trip?kit'], ['Packliste öffnen', '#/trip?kit'],
  ] as const) expect(appHelp(q, false, '#/trip')?.href, q).toBe(href);
  expect(appHelp('Show stage 1 on the map [data-private]', true, '#/trip')?.section).toBe('route-map');
});

test('[FINCH-TALK] paraphrases, spelling errors and mixed languages lead to local app instructions', () => {
  for (const [question, href, detail] of [
    ['Wo versteckt sich der Reifendrukrechner?', '#/tools/tyre', 'Reifendruck'],
    ['Wie funktioniert der Bag Planner?', '/tools/bags/#ride', 'überspringe'],
    ['Wo sind meine gespeicherten Strecken?', '#/trip', 'Gespeicherte Reisen'],
    ['Wie kann ich meine Tour als GPX speichern?', '#/trip', 'Navi-Export'],
    ['Wo kann ich die Wetterdaten aktualisieren?', '#/trip', 'Wetteraktualisierung'],
    ['Wie ändere ich die Sprache?', '#/you', 'Deutsch'],
    ['Wo kann ich mein Rad hinzufügen?', '#/you', 'Speichern'],
    ['Wie kann ich eine GPX aus Komoot importieren?', '#/trip', 'GPX-Datei auswählen'],
    ['Wo finde ich die Taschenberatung?', '/tools/bags/#gear-advisor&back=tools', 'Taschenberatung'],
    ['Wie funktioniert Finch?', '', 'Navigation'],
    ['How do I restore my backup?', '#/you?transfer', 'Datensicherung'],
    ['How do I edit my kit?', '#/trip?kit', 'Packliste'],
    ['How do I track expenses?', '#/trip', 'Tagesbudget'],
  ] as const) {
    const answer = appHelp(question, true, '#/trip');
    expect(answer?.href, question).toBe(href);
    expect(answer?.answer, question).toContain(detail);
    expect(appHelp(question, false, '#/you')?.answer).not.toBe(answer?.answer);
  }
  expect(appHelp('What can I do here?', false, '#/tools/care')?.answer).toContain('bike care');
  expect(appHelp('Was kann ich hier tun?', true, '#/tools/tyre')?.answer).toContain('Reifendruck');
});

test('[FINCH-TALK] ambiguous text, personal ride questions and follow-ups never acquire app links', () => {
  for (const q of ['xyz', ' ', '🙈', 'Tell me about Mars', 'https://example.org/', 'Was kostet die App?',
    'Letzte Tour?', 'Last trip?', 'Alle Etappen', 'All stages', 'Bags', 'Wasser', 'Ist hier Wasser?',
    'Morgen eine Stunde später starten', 'Can I leave a bag at home?', 'Wie weit ist es noch?', 'Rain?']) {
    expect(appHelp(q, false, '#/trip'), q).toBeUndefined();
  }
  const last = intent('How far?');
  expect(appHelp('More detail', false, '#/trip', intent('More detail', last))).toBeUndefined();
  expect(appHelp('And tomorrow?', false, '#/trip', intent('And tomorrow?', last))).toBeUndefined();
});
