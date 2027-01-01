import { expect, test } from 'vitest';
import { flatRoute } from '../../../fixtures/build.ts';
import { rideAdvice } from '../../../../src/core/finch/history.ts';
import { intent } from '../../../../src/core/finch/talk.ts';
import { planStages } from '../../../../src/core/route/stages.ts';
import { effortBetween } from '../../../../src/core/engines/pace.ts';

const today = '2026-03-16';
const rides = [160, 180, 200, 400].map((minutes, i) => ({
  date: '2026-03-1' + i, km: 40, up: 250, minutes, loaded: true,
}));

test('[FINCH-HISTORY] whole-trip questions and personal follow-ups in both languages keep other topics separate', () => {
  for (const q of ['Schaffe ich die ganze Tour?', 'Passt die Tour zu meinem Tempo?', 'Ist die Strecke für mich machbar?',
    'Welche Etappe ist für mich am anstrengendsten?', 'Wie lange brauche ich für die Tour in meinem Tempo?',
    'Is this trip realistic for me?', 'Can I manage the whole ride?', 'How long would this trip take at my usual pace?',
    'Which stage is hardest for me?', 'Compare this trip with my past rides']) {
    const first = intent(q);
    expect(first.subject, q).toBe('personal');
    expect(intent('Und Etappe zwei?', first)).toMatchObject({ subject: 'personal', stage: 2 });
    expect(intent('And tomorrow?', first)).toMatchObject({ subject: 'personal', tomorrow: true });
    for (const other of ['Wetter morgen?', 'Shorten stage 2', 'Längste Etappe?', 'Rain?', 'Wie teuer war meine letzte Tour?'])
      expect(intent(other, first).subject, other).not.toBe('personal');
  }
  for (const q of ['Ist diese Tour sicher für mich?', 'Kann ich die Tour vor dem Regen schaffen?', 'Which stage is hardest?',
    'How do I export my ride?', 'Can I manage my saved trips?', 'Schaffe ich die Tour mit meinem Akku?',
    'Can I manage this trip before the storm?', 'Was ist mein Tempo?', 'Show me my previous trips'])
    expect(intent(q).subject, q).not.toBe('personal');
});

test('[FINCH-HISTORY] choose the most demanding stage across the whole trip and explain the time, spread and shorter option', () => {
  const route = flatRoute(140, { stageEnds: [30, 110] });
  const history = [...rides, ...[today, '2026-03-17'].map(date => ({ ...rides[0]!, date, minutes: 700 }))];
  const before = structuredClone({ route, history });
  const advice = rideAdvice(route, null, history, true, today, false)!;
  expect(advice).toMatchObject({ day: 2, less: 30 });
  expect(advice.answer).toMatch(/140 km.*532 min.*Stage 2.*304 min.*350 min/s);
  expect(advice.answer).toMatch(/288.+320 min/);
  expect(advice.answer).toMatch(/60 ?%/);
  expect(advice.answer).toMatch(/3 riding days/);
  expect(advice.request).toEqual({ day: 2, distanceKm: 50, extraDays: 0 });
  const extended = rideAdvice(flatRoute(160, { stageEnds: [80] }), null, rides, true, today, false)!;
  expect(extended.request).toEqual({ day: 1, distanceKm: 50, extraDays: 2 });
  expect(extended.answer).toMatch(/4 riding days instead of 2/);
  expect(advice.answer).not.toMatch(/2026|700 min|guarantee|you can do it/i);
  const easy = rideAdvice(route, 3, history, true, today, true)!;
  expect(easy.day).toBe(3);
  expect(easy.less).toBeUndefined();
  expect(easy.answer).toMatch(/Etappe 3.*114 min/s);
  expect(easy.answer).not.toMatch(/532 min|Etappe 2/);
  expect({ route, history }).toEqual(before);
  expect(rideAdvice(route, null, history, false, today, true)).toBeNull();
});

test('[FINCH-HISTORY] prefer a shorter climbing day to a longer flat one and find the cut on the actual profile', () => {
  const route = flatRoute(110, { stageEnds: [50] });
  for (const p of route.points) p.ele = Math.min(1000, p.km * 50);
  route.ascentM = 1000;
  const stages = planStages(route, { flatKph: 25, pace: 'sporting', nights: 1 });
  expect(stages.basis).toBe('effort');
  route.stages[0]!.ascentM = 1000;
  const result = rideAdvice(route, null, rides, true, today, true)!;
  expect(result.day).toBe(1);
  expect(result.answer).toMatch(/Etappe 1.*1000 m/s);
  const cut = 50 - result.less!;
  expect(effortBetween(route, 0, cut)).toBeCloseTo(50, 0);
});

test('[FINCH-HISTORY] unknown heights and limited evidence are explicit, with no fabricated range or target', () => {
  const route = flatRoute(150, { stageEnds: [50], ele: null });
  const unknown = rideAdvice(route, null, rides, true, today, true)!;
  expect(unknown.answer).toMatch(/Höhenmeter fehlen/);
  expect(unknown.answer).not.toMatch(/570 min|0 m ↑|\d %/);
  expect(unknown.less).toBeUndefined();
  const one = rideAdvice(flatRoute(20), null, rides.slice(0, 1), true, today, false)!;
  expect(one.answer).toMatch(/one ride/i);
  expect(one.answer).not.toMatch(/range|usual|typical|\d %/i);
  expect(rideAdvice(route, 9, rides, true, today, true)).toBeNull();
});

test('[FINCH-HISTORY] report a tie at the precision shown, without arbitrarily calling one day harder', () => {
  const route = flatRoute(120, { stageEnds: [60.01] });
  const en = rideAdvice(route, null, rides, true, today, false)!;
  expect(en.answer).toMatch(/2 stages.*tied|tie.*2 stages/i);
  expect(en.day).toBe(1);
  expect(rideAdvice(route, 2, rides, true, today, true)!.answer).not.toContain('gleichauf');
});
