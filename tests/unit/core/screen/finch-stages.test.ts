import { expect, test } from 'vitest';
import { appHelp } from '../../../../src/core/finch/help.ts';
import { rideFacts } from '../../../../src/core/finch/ride.ts';
import { intent, reply } from '../../../../src/core/finch/talk.ts';
import { flatRoute, testTrip } from '../../../fixtures/build.ts';
import { inputsOf } from './screen-helpers.ts';

const now = '2026-10-17 07:30';
const facts = rideFacts(inputsOf({ now }), null);
const stages = [
  { number: 1, date: '2026-10-17', km: 95.25, up: 240, hours: 5.25 },
  { number: 2, date: '2026-10-19', km: 84.5, up: 800, hours: 6 },
  { number: 3, date: '2026-10-20', km: 52.3, up: 950, hours: 4 },
];
const plan = { ...facts, stages };
const ask = (text: string, de = true, last?: string) => {
  const question = intent(text, last ? intent(last) : undefined);
  expect(question.topic, text).toBe('plan');
  expect(appHelp(text, de, '#/trip', question), text).toBeUndefined();
  return reply(plan, question, de);
};

test('[FINCH-TALK] distance, time in the saddle and ascent can each give a different stage', () => {
  for (const [q, number] of [
    ['Welche Etappe ist die längste?', 1], ['Auf welcher Etappe fahre ich am weitesten?', 1],
    ['Welche Etappe dauert am längsten?', 2], ['Welche Etappe ist am anstrengendsten?', 2],
    ['Welche Etappe hat die meisten Höhenmeter?', 3], ['Wo geht es am meisten bergauf?', 3],
    ['Welche Etappe hat am wenigsten Hoehenmeter?', 1], ['Kürzeste Etappe?', 3],
  ] as const) {
    const answer = ask(q);
    expect(answer, q).toContain('Etappe ' + number);
    expect(answer.match(/Etappe \d/g), q).toHaveLength(1);
  }
  expect(ask('Welche Etappe ist am anstrengendsten?')).toContain('Fahrzeit');
  expect(ask('Which stage takes the longest?', false)).toContain('Stage 2');
  expect(ask('Which stage has the most climbing?', false)).toContain('Stage 3');
  expect(ask('Which stage has the least elevation gain?', false)).toContain('Stage 1');
  expect(ask('Welche Etappe hat die meisten km?')).toContain('Etappe 1');
  expect(ask('Welche Etappe kostet am meisten Zeit?')).toContain('Etappe 2');
  expect(ask('Welche dauert am längsten?', true, 'Alle Etappen')).toContain('Etappe 2');
  expect(ask('Wo sind die meisten Höhenmeter?')).toContain('Etappe 3');
  expect(ask('Longest stage?', false)).toContain('95.3 km');
  expect(ask('Und die kürzeste?', true, 'Alle Etappen')).toContain('Etappe 3');
  expect(ask('And the shortest?', false, 'Longest stage?')).toContain('Stage 3');
  expect(ask('Und die wenigsten?', true, 'Welche Etappe hat die meisten Höhenmeter?')).toContain('Etappe 1');
});

test('[FINCH-TALK] compare complete planned stages in the requested order, with signed differences and valid stage numbers', () => {
  const answer = ask('Vergleiche Etappe 1 und Etappe 2');
  expect(answer).toContain('Etappe 1 · 2026-10-17 · 95,3 km · 240 m ↑ · 5 h 15 min');
  expect(answer).toContain('Etappe 2 · 2026-10-19 · 84,5 km · 800 m ↑ · 6 h');
  expect(answer).toContain('2 − 1');
  expect(answer).toContain('-10,8 km · +560 m ↑ · +45 min');
  expect(ask('Compare stages 2 and 1', false)).toContain('+10.8 km · -560 m ↑ · -45 min');
  expect(ask('Vergleiche Etappen 2 und 3')).toContain('3 − 2');
  expect(ask('Etappe 2 vs. Etappe 1')).toContain('1 − 2');
  expect(ask('Stage 1 vs stage 3', false)).toContain('3 − 1');
  expect(ask('Wie lang ist die 2. Etappe?')).toContain('84,5 km');
  expect(ask('Etappe 1')).not.toContain('Etappe 2');
  for (const invalid of ['Etappe 0', 'Etappe 4', 'Vergleiche Etappen 1 und 8']) {
    const error = ask(invalid);
    expect(error).toContain('1–3');
    expect(error).not.toContain(' km');
  }
  expect(ask('Compare stages 1 and 1', false)).toContain('different stages');
  expect(ask('Etappe 3')).toContain('4 h');
  expect(ask('Mehr Details', true, 'Etappe 3')).toContain('52,3 km');
});

test('[FINCH-TALK] ties remain visible, missing elevation never wins and a rest day does not count as a stage', () => {
  const trip = testTrip({ route: flatRoute(60, { stageEnds: [30, 60], ele: null }), departureDate: '2026-10-16' });
  trip.journey = { id: 'a', days: [true, false, true].map((ride, i) => ({ id: String(i), ride })) };
  const rest = rideFacts(inputsOf({ now, trip }), null);
  const tie = reply(rest, intent('Longest stage?'), false);
  expect(tie).toContain('Stage 1 · 2026-10-16');
  expect(tie).toContain('Stage 2 · 2026-10-18');
  expect(tie).not.toContain('2026-10-17');
  expect(reply(rest, intent('Most climbing?'), false)).toContain('Ascent unknown');
  trip.departureDate = null;
  const undated = rideFacts(inputsOf({ now, trip }), null);
  const output = reply(undated, intent('Vergleiche Etappe 1 mit 2'), true);
  expect(output).toContain('Höhenmeter fehlen');
  expect(output).not.toMatch(/2026|m ↑|null|NaN/);
  const partial = { ...plan, stages: [...stages, { ...stages[0]!, number: 4, up: null }] };
  expect(reply(partial, intent('Most climbing?'), false)).toContain('Ascent unknown');
  expect(reply(partial, intent('Most climbing?'), false)).not.toContain('Stage 3');
  expect(reply({ ...plan, stages: [] }, intent('Longest stage?'), false)).toContain('No planned stages');
});

test('[FINCH-TALK] a near tie cannot produce a signed zero or rank two equal displayed distances differently', () => {
  const close = { ...plan, stages: stages.slice(0, 2).map((s, i) => ({ ...s, km: 50 + i * 0.001 })) };
  const tie = reply(close, intent('Longest stage?'), false);
  expect(tie).toContain('Stage 1');
  expect(tie).toContain('Stage 2');
  expect(reply(close, intent('Compare stages 1 and 2'), false)).toContain('2 − 1 · 0 km');
  expect(reply(close, intent('Compare stages 2 and 1'), false)).toContain('1 − 2 · 0 km');
  expect(intent('Where is the longest climb?').stages).toBeUndefined();
  expect(intent('Wo ist der längste Anstieg?').stages).toBeUndefined();
});

test('[FINCH-TALK] preserve live, journal, app explanations and confirmation flows', () => {
  for (const [q, topic] of [
    ['Wie lange fahre ich heute?', 'ride'], ['Vergleich mit der letzten Tour', 'history'],
    ['Regen auf Etappe 2?', 'rain'], ['Water on stage 1?', 'water'], ['Bags for stage 1', 'bags'],
    ['Welche Etappe fahre ich morgen?', 'ride'], ['What about tomorrow?', 'ride'],
  ]) expect(intent(q!, intent('Longest stage?')).topic, q).toBe(topic);
  expect(appHelp('How are the stages calculated?', false, '#/trip')?.id).toBe('calc-stages');
  expect(appHelp('Wieso sind die Etappen unterschiedlich lang?', true, '#/trip')?.id).toBe('calc-stages');
});
