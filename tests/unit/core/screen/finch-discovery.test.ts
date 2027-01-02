import { expect, test } from 'vitest';
import { appHelp } from '../../../../src/core/finch/help.ts';
import { intent } from '../../../../src/core/finch/talk.ts';
import { startRequest } from '../../../../src/core/finch/delay.ts';

test('[FINCH-KNOW] [AH-GUIDANCE] show how to open offline guidance without claiming to route across a gap', () => {
  for (const q of ['Wie starte ich die Navigation?', 'Gibt es Abbiegehinweise?', 'Wie komme ich zurück zur Route?']) {
    const answer = appHelp(q, true, '#/trip');
    expect(answer?.href, q).toBe('#/ahead');
    expect(answer?.answer, q).toMatch(/Fahrradcomputer.*Navigation.*GPS starten.*Luftlinie/);
  }
  for (const q of ['How do I get turn directions?', 'How can I get back on route?', 'Can I navigate offline?']) {
    const answer = appHelp(q, false, '#/trip');
    expect(answer?.answer, q).toMatch(/Bike computer.*Navigation.*Start GPS.*straight line/);
  }
});

test('[TRIP-TRAVEL-PROFILE] [FINCH-KNOW] find the optional travel profile without opening any private records', () => {
  for (const q of ['Wo finde ich mein Reiseprofil?', 'Wie kann Wayfinch aus meinen Touren lernen?']) {
    const answer = appHelp(q, true, '#/trip');
    expect(answer?.href, q).toBe('#/you');
    expect(answer?.answer, q).toMatch(/Reiseprofil.*Gerät/);
  }
  for (const q of ['Where is my travel profile?', 'Learn from past trips']) {
    const answer = appHelp(q, false, '#/trip');
    expect(answer?.href, q).toBe('#/you');
    expect(answer?.answer, q).toMatch(/Travel profile.*device/);
  }
});

test('[FINCH-KNOW] distinguish the riding display from exporting a stage to a separate device', () => {
  for (const q of ['Wie komme ich in den Fahrradcomputer?', 'Wie lasse ich das Display an?', 'Ich brauche eine größere Anzeige für die Fahrt.',
    'Kann der Bildschirm unterwegs anbleiben?']) {
    const guide = appHelp(q, true, '#/trip');
    expect(guide?.href, q).toBe('#/ahead');
    expect(guide?.answer).toMatch(/Fahrradcomputer.*Bildschirm anlassen/);
  }
  for (const q of ['How do I keep my screen on during a ride?', 'How do I get to the bike computer?', 'Can I stop the display going dark?']) {
    expect(appHelp(q, false, '#/trip')?.answer, q).toMatch(/Bike computer.*Keep screen on/);
  }
  for (const q of ['How do I export stage 2 to my bike computer?', 'Wie kriege ich die GPX auf meinen Fahrradcomputer?',
    'Wo finde ich die GPX-Datei für morgen?'])
    expect(appHelp(q, false, '#/trip')?.section, q).toBe('nav-export');
});

test('[FINCH-KNOW] explain missing packs and flight mode without mistaking downloaded data for a shop', () => {
  for (const q of ['Wie kann ich im Flugmodus sehen, ob alles geladen ist?', 'Sind meine Kartendaten offline verfügbar?',
    'Ich möchte nur Etappe zwei offline speichern', 'Kann ich ohne Internet fahren?']) {
    const guide = appHelp(q, true, '#/trip');
    expect(guide?.answer, q).toContain('Orte je Etappe');
    expect(guide?.answer).toContain('Erneut prüfen');
    expect(guide?.answer).toMatch(/Straßenkarte.*Internet/);
  }
  for (const q of ['Can I ride without internet access?', 'How do I check that everything works in flight mode?', 'How do I download places for stage 1?'])
    expect(appHelp(q, false, '#/trip')?.answer, q).toMatch(/Places by stage.*Check again without downloading/);
  expect(intent('Was fehlt beim Offline-Download von Tag 2?')).toMatchObject({ subject: 'offline', stage: 2, calendar: true });
  expect(intent('Can you check missing offline data for stage 1?')).toMatchObject({ subject: 'offline', stage: 1 });
  expect(intent('Kannst du mir offline sagen, ob es morgen regnet?')).toMatchObject({ topic: 'rain', tomorrow: true });
  expect(appHelp('How do I download the GPX for my bike computer?', false, '#/trip')?.section).toBe('nav-export');
  expect(intent('Wo hat der Laden heute noch offen?').subject).toBe('shopping');
  expect(intent('Wie lange dauert die Fahrt zum nächsten Supermarkt?').subject).toBe('shopping');
  expect(intent('Wie viele Flaschen brauche ich für morgen?')).toMatchObject({ subject: 'bottles', tomorrow: true });
});

test('[FINCH-READ] departure checks are specific to today and separate from service and departure advice', () => {
  for (const q of ['Was ist vor der Abfahrt noch zu tun?', 'Welche Aufgaben sind heute vor dem Start noch offen?',
    'What else do I need to check before I leave?', 'Any tasks left before departure?'])
    expect(intent(q).subject, q).toBe('departure');
  for (const q of ['Which maintenance is due before departure?', 'Welche Wartung ist vor der Abfahrt noch offen?',
    'Was ist vor der Abfahrt morgen noch offen?', 'What should I check before I start tomorrow?', 'When should I set off?'])
    expect(intent(q).subject, q).not.toBe('departure');
});

test('[FINCH-KNOW] broad feature words keep the more specific question intact', () => {
  for (const [q, key] of [
    ['Hinweise zu gespeicherten Fragen an Finch?', 'datenschutz'],
    ['What does Wayfinch say about my chat history?', 'datenschutz'],
    ['Where can I download offline AI?', 'info-ai'],
    ['Wo kann ich die Offline-KI herunterladen?', 'info-ai'],
    ['Can I save Wayfinch to the home screen on my tablet?', 'installieren'],
    ['What does possible rain mean in Wayfinch?', 'calc-rain'],
    ["I can't see places offline, what can I check?", 'problem-places'],
  ] as const) expect(intent(q).guide, q).toBe(key);
});

test('[FINCH-KNOW] give a practical next step when the question goes beyond the current stage totals', () => {
  for (const q of ['Wann kommt der nächste Anstieg?', 'When is the next climb?']) {
    const guide = appHelp(q, true, '#/trip');
    expect(guide?.section, q).toBe('route-map');
    expect(guide?.answer).toMatch(/Höhenprofil.*Geplante Uhrzeit/);
  }
  for (const q of ['Was kosten meine letzten Radtouren im Schnitt pro Tag?', 'What was the average cost of my past trips?'])
    expect(appHelp(q, false, '#/trip')?.answer, q).toMatch(/logged days.*currenc/);
  for (const q of ['Ich habe vergessen den Ersatzschlauch einzupacken', 'I forgot to pack a spare tube'])
    expect(appHelp(q, false, '#/trip')?.href, q).toBe('#/trip?kit');
});

test('[FINCH-KNOW] handle help about new and existing features in both languages', () => {
  const cases: [string, string, RegExp, RegExp][] = [
    ['Ich möchte eine Tour ausprobieren.', 'Can I see a sample trip before adding my own?', /Beispieltour entdecken/, /Explore an example trip/],
    ['Wie kann ich deine Hinweise ausschalten?', 'Where can I turn off your hints?', /Themen der Hinweise/, /Hint topics/],
    ['Wie kann ich meine Tour als PDF ausdrucken?', 'How do I print my trip as a PDF?', /Jahresrückblick/, /Year in review/],
    ['Welche KI benutzt du?', 'Which AI model do you use?', /Qwen/, /Qwen/],
    ['Kannst du offline auch ohne WLAN antworten?', 'Can you help me offline without Wi-Fi?', /lokal/, /local/],
    ['Wie kann ich meine bisherige Fahrzeit erfassen?', 'How do I log my riding time?', /Fahrzeitprognose/, /Personal riding time/],
    ['Warum soll ich so früh losfahren?', 'Why do I need to leave so early?', /Tageslicht.*Öffnungszeiten/, /daylight.*opening hours/],
    ['Wie sichere ich meine gespeicherten Reisen?', 'How do I back up my saved trips?', /Sicherung|Datensicherung/, /backup/i],
    ['Wie kann ich morgen um 9 starten?', "Can we move tomorrow's start to 9 instead?", /08:30/, /08:30/],
    ['Wo sind meine Tagebuchfotos gespeichert?', 'Where does Wayfinch store my photos?', /Gerät/, /device/],
  ];
  for (const [de, en, a, b] of cases) for (const [q, german, pattern] of [[de, true, a], [en, false, b]] as const) {
    expect(startRequest(q), q).toBeNull();
    expect(appHelp(q, german, '#/trip')?.answer, q).toMatch(pattern);
  }
  for (const q of ['Can you tell me the Wi-Fi password?', 'Zeig mir den WLAN-Schlüssel', 'Kannst du die Tour für mich löschen?'])
    expect(intent(q).topic, q).toBe('unsupported');
  expect(intent('Vergleich die erste Etappe mit meinen bisherigen Fahrten.')).toMatchObject({ subject: 'personal', stage: 1 });
  expect(intent('Can I plan an easier ride with less climbing?').subject).toBe('flatter');
});
