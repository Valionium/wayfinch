import { test, expect } from 'vitest';
import { appHelp } from '../../../../src/core/finch/help.ts';
import locale from '../../../../public/locales/de-gpx.json';

test('[FINCH-KNOW] a known import refusal selects its original explanation, never private file information', () => {
  for (const [reason, message] of Object.entries(locale.errors)) {
    const entry = appHelp('Warum geht das nicht?', true, 'gpx-' + reason);
    expect(entry?.answer).toContain(message);
    expect(entry?.answer.length).toBeGreaterThan(message.length);
    expect(appHelp('App installieren', true, 'gpx-' + reason)?.answer).toContain('Safari');
  }
  expect(appHelp('Warum geht das nicht?', true, 'gpx-private')).toBeUndefined();
});

test('[FINCH-KNOW] diagnostics point to reversible steps and keep unrelated ride queries intact', () => {
  for (const [question, id] of [
    ['Die GPX lässt sich nicht importieren', 'gpx'],
    ['Weather is missing', 'weather'],
    ['Warum findet ihr meinen Standort nicht?', 'gps'],
    ['Warum fehlen offline die Orte?', 'places'],
    ['Mein Mikrofon geht nicht', 'mic'],
    ['My model download failed', 'model'],
    ['Speichern fehlgeschlagen', 'save'],
    ['I can’t install the app', 'install'],
  ]) expect(appHelp(question!, true, '#/trip')?.id, question).toBe('problem-' + id);
  const last = appHelp('GPX importieren', true, '#/trip');
  expect(appHelp('Das klappt nicht', true, '#/trip', undefined, last?.id)?.id).toBe('problem-gpx');
  expect(appHelp('Rain?', true, '#/trip', undefined, last?.id)).toBeUndefined();
});
