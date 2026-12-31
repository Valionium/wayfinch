import { expect, test } from 'vitest';
import { appHelp } from '../../../../src/core/finch/help.ts';

test('[FINCH-KNOW] year and print help remain distinct from logging a ride and reading old trips', () => {
  for (const q of ['Wo finde ich den Jahresrückblick?', 'Wie kann ich mein Tagebuch als PDF speichern?',
    'Kann ich mein Reisetagebuch drucken?', 'How do I print my travel journal?', 'Where is my year in review?', 'Can I export my diary to PDF?']) {
    const german = /^(Wo|Wie|Kann) /.test(q);
    const reply = appHelp(q, german, '#/trip');
    expect(reply?.answer, q).toContain(german ? 'Jahresrückblick' : 'Year in review');
    expect(reply?.answer, q).toContain('PDF');
    expect(reply?.section).toBe('diary');
    expect(reply?.href).toBe('#/trip');
  }
  expect(appHelp('Where is the journal?', false, '#/trip')?.section).toBe('journal');
  expect(appHelp('Wo trage ich gefahrene Kilometer ein?', true, '#/trip')?.section).toBe('journal');
});
