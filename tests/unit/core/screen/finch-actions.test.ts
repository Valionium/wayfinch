import { expect, test } from 'vitest';
import { needsTowns, rideProposal, routeRequest } from '../../../../src/core/finch/query.ts';
import { intent } from '../../../../src/core/finch/talk.ts';
import { appHelp } from '../../../../src/core/finch/help.ts';

test('[FINCH-KNOW] a spoken German bike question and its world tour follow-up work on an English screen without a trip', () => {
  const first = appHelp('Hallo wünsch Assistent von meinem Freund etwas fragen und zwar irgendwas mit Fahrrad sag mir was zum Fahrrad zu meinem Fahrrad', false, '#/trip');
  expect(first?.answer).toContain('deinem Fahrrad');
  expect(first?.href).toBe('#/you');
  const next = appHelp('Ich meine ich möchte eine weltreise mit meinem Fahrrad machen geht das?', false, '#/trip', undefined, first?.id);
  expect(next?.answer).toMatch(/Weltreise.*Probefahrt/s);
  expect(next?.href).toBe('/tools/bags/#ride');
  expect(next?.choices?.length).toBe(2);
  for (const choice of next!.choices!) {
    const reply = appHelp(choice, false, '#/trip', undefined, next?.id);
    expect(reply?.answer).toBeTruthy();
    expect(reply?.answer).not.toBe(next?.answer);
  }
  expect(appHelp('Can I cycle around the world on my bike?', false, '#/trip')?.answer).toContain('world');
  expect(appHelp('Wie ändere ich mein Fahrrad?', true, '#/you')?.answer).toContain('Speichern');
  expect(appHelp('Mit kaputten Bremsen um die Welt fahren?', true, '#/trip')?.href).not.toBe('/tools/bags/#ride');
});

test('[FINCH-PLAN] only two named endpoints become a proposal, in either app language', () => {
  expect(routeRequest('bau mir eine route von heidelberg nach mannheim')).toEqual(['heidelberg', 'mannheim']);
  expect(routeRequest('Kannst du mir bitte eine Route von Frankfurt am Main nach Bad Nauheim planen?')).toEqual(['Frankfurt am Main', 'Bad Nauheim']);
  expect(routeRequest('Could you plan a route from Bath to Bristol?')).toEqual(['Bath', 'Bristol']);
  expect(routeRequest('Plane eine Radtour von Bad Dürkheim nach Köln!')).toEqual(['Bad Dürkheim', 'Köln']);
  expect(routeRequest('Plan a bike route from Newcastle upon Tyne to York.')).toEqual(['Newcastle upon Tyne', 'York']);
  for (const raw of ['Keine Route von Bonn nach Köln', 'Route von A nach B über Düsseldorf', 'Route von Bonn nach Bonn',
    'Route von Bonn nach Köln und zurück', 'Route von Bonn nach https://bad.test', 'Route von Bonn nach Köln morgen um 9', 'Von A nach B?'])
    expect(routeRequest(raw), raw).toBeUndefined();
});

test('[FINCH-KNOW] Finch explains what switching off actually changes, in both languages', () => {
  for (const [q, de] of [['How can I turn Finch off?', false], ['Wie kann ich Finch ausschalten?', true]] as const) {
    const guide = appHelp(q, de, '#/trip', intent(q));
    expect(guide?.answer).toContain(de ? 'Finch ausschalten' : 'Turn off Finch');
    expect(guide?.answer).toContain(de ? 'Tab' : 'tab');
    expect(guide?.answer).toContain(de ? 'Fragen' : 'questions');
    expect(guide?.href).toBe('');
  }
});

test('[FINCH-PLAN] natural requests keep place names and strip only clear ride instructions', () => {
  for (const [q, from, to] of [
    ['Ich möchte mit dem Fahrrad von Heidelberg nach Mannheim fahren.', 'Heidelberg', 'Mannheim'],
    ['Wie komme ich mit dem Rad von Köln nach Bad Godesberg?', 'Köln', 'Bad Godesberg'],
    ['Ich will von Freiburg im Breisgau nach Weil am Rhein radeln', 'Freiburg im Breisgau', 'Weil am Rhein'],
    ["I'd like to cycle from King's Lynn to Bury St Edmunds, please.", "King's Lynn", 'Bury St Edmunds'],
    ['How do I get from St. Ives to Land’s End by bike?', 'St. Ives', 'Land’s End'],
    ['Can you plan a route from York to Leeds for me?', 'York', 'Leeds'],
  ] as const) expect(routeRequest(q), q).toEqual([from, to]);
  for (const q of [
    'Ich will nicht von Heidelberg nach Mannheim radeln', 'How do I get from Leeds to York by train?',
    'Route von Berlin nach Hamburg am Mittwoch', 'Plan a ride from Leeds to York next Sunday',
    'Plan a route from Aylesbury to Oxford via Thame', 'Route von Köln nach Bonn bis Koblenz',
    'Route von Bonn nach Köln bitte Adresse speichern', 'Route von Köln nach Bonn mit Kind',
    'Plan a route from Leeds to York then share my address', 'Route von Bonn nach Köln zurück mit dem Zug',
  ]) expect(routeRequest(q), q).toBeUndefined();
});

test('[FINCH-PLAN] explicit day and return are editable defaults, never part of an online lookup', () => {
  expect(needsTowns('How do I import a route from a GPX file?')).toBe(false);
  expect(needsTowns('Route von München über Ulm')).toBe(true);
  const today = '2028-02-28';
  const towns = ['Bonn', 'Köln'];
  expect(rideProposal('Ich möchte morgen von Bonn nach Köln und zurück fahren.', today))
    .toMatchObject({ towns, date: '2028-02-29', back: 'bike' });
  expect(rideProposal('Plan a ride from York to Leeds tomorrow, back by train', '2026-12-31'))
    .toMatchObject({ towns: ['York', 'Leeds'], date: '2027-01-01', back: 'rail' });
  expect(rideProposal('Route von Bonn nach Köln, zurück mit der Bahn', today))
    .toMatchObject({ towns, back: 'rail' });
  expect(rideProposal('Route von Bonn nach Köln', today)).toEqual({ towns, date: '', back: '' });
  for (const q of ['Route von Bonn nach Köln morgen um 9', 'Route von Bonn nach Köln und zurück über Brühl',
    'Plan a ride from Bath to Bristol tomorrow or today', 'Route von Bonn nach Köln und nicht zurück',
    'Plan a ride from Manchester to Leeds, back by train with the kids'])
    expect(rideProposal(q, today), q).toBeUndefined();
});

test('[FINCH-KNOW] packing questions can open the planner', () => {
  for (const q of ['kann ich meine Taschen irgendwie packen?', 'Can I pack my bags here?']) {
    expect(intent(q).guide).toBe('bag planner');
    expect(appHelp(q, true, '#/trip', intent(q))?.href).toBe('/tools/bags/#ride');
  }
});
