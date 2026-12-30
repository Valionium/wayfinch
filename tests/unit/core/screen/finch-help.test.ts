import { expect, test } from 'vitest';
import { appHelp } from '../../../../src/core/finch/help.ts';
import { intent } from '../../../../src/core/finch/talk.ts';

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
