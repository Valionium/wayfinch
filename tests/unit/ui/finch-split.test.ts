import { expect, test } from 'vitest';
import { flatRoute, testTrip, campsite, shelter, lodging } from '../../fixtures/build.ts';
import { inputsOf } from '../core/screen/screen-helpers.ts';
import { stamp } from '../../../src/core/finch/delay.ts';
import { intent } from '../../../src/core/finch/talk.ts';
import { stagesEndingAt } from '../../../src/core/route/stages.ts';
import { suggestions, type Thread } from '../../../src/ui/finch/split.ts';

function example() {
  const route = flatRoute(160, { stageEnds: [30, 130] });
  route.ascentM = 1600;
  route.points = route.points.map(p => ({ ...p, ele: 100 + p.km * 10 }));
  route.stages = stagesEndingAt(route, [30, 130], 25);
  const trip = testTrip({ route });
  return inputsOf({ trip, spots: [
    { b: campsite({ name: 'Feldsee' }), km: 70, off: 190 },
    { b: campsite({ name: 'Bergsee' }), km: 80, off: 250 },
    { b: lodging({ name: 'Hotel' }), km: 70 }, { b: shelter({ name: 'Dach' }), km: 70 },
  ] });
}

test('[FINCH-TALK] a unique longest stage, two actual repartitions, less climbing, and camping at that stop only', async () => {
  const input = example();
  const before = structuredClone(input.trip);
  const guard = stamp(input.trip);
  const first: Thread = { question: intent('Welche Etappe ist die längste?'), guard };
  const ask = async (q: string, last: Thread) => {
    const question = intent(q, last.question);
    const reply = await suggestions(input, question, last, true);
    return { question, guard, ...reply };
  };
  const split = await ask('Und wenn ich die aufteile?', first);
  expect(split.answer).toContain('Etappe 2');
  expect(split.answer).toMatch(/A.*50 km.*500 m/);
  expect(split.answer).toMatch(/B.*40 km.*400 m/);
  expect(split.answer).toMatch(/zusätzlich|weiterer/i);
  const lower = await ask('Welche davon hat weniger Höhenmeter am ersten Tag?', split);
  expect(lower.answer).toMatch(/B.*400 m/);
  expect(lower.answer).not.toContain('500 m');
  const camp = await ask('Und kann ich da zelten?', lower);
  expect(camp.answer).toContain('Feldsee');
  expect(camp.answer).toContain('190 m');
  expect(camp.answer).toMatch(/prüf|unbestätigt/);
  expect(camp.answer).not.toMatch(/Hotel|Dach|Bergsee/);
  const a = await ask('Variante A', camp);
  const other = await ask('Can I camp there?', a);
  expect(other.answer).toContain('Bergsee');
  expect(other.answer).not.toContain('Feldsee');
  expect(input.trip).toEqual(before);
});

test('[FINCH-TALK] never assume a tied stage or option, reuse a stale trip, infer ascent or claim an unlisted campsite', async () => {
  const input = inputsOf({ trip: testTrip({ route: flatRoute(120, { stageEnds: [60], ele: null }) }) });
  const guard = stamp(input.trip);
  const first = { question: intent('Which is the longest stage?'), guard };
  const ask = async (text: string, last: Thread = first) => {
    const question = intent(text, last.question);
    return { guard, question, ...await suggestions(input, question, last, false) };
  };
  expect((await ask('What if I split it?')).answer).toMatch(/which stage/i);
  const split = await ask('Split stage two');
  expect(split.answer).toContain('Stage 2');
  expect(split.answer).not.toMatch(/0 m ↑/);
  const lower = await ask('Which has less climbing on the first day?', split);
  expect(lower.answer).toMatch(/unknown|missing/i);
  expect((await ask('And can I camp there?', lower)).answer).toMatch(/A.*B/);
  const pick = await ask('Option A', split);
  expect((await ask('Can I camp there?', pick)).answer).toMatch(/no .*campsite/i);
  input.trip.flatKph = 24;
  expect((await ask('Can I camp there?', pick)).answer).toMatch(/changed/i);
  expect((await ask('What if I split it?', first)).answer).toMatch(/changed/i);
});

test('[FINCH-TALK] "there" in a supply question does not select a campsite after a split', () => {
  const last = intent('Option B');
  for (const q of ['Is there a supermarket before the campsite?', 'Gibt es dort am Campingplatz einen Supermarkt?'])
    expect(intent(q, last).subject).toBe('shopping');
  expect(intent('Is there water near the campsite?', last).subject).not.toBe('camp');
  expect(intent('Is there a campsite nearby?', last).subject).toBe('camp');
});

test('[FINCH-TALK] carry only an explicit stage and decline an infeasible change', async () => {
  const input = inputsOf({ trip: testTrip({ route: flatRoute(1.3) }) });
  const question = intent('Etappe 1 aufteilen');
  expect(question.subject).toBe('split');
  const answer = await suggestions(input, question, undefined, true);
  expect(answer.answer).not.toContain('Variante A');
  expect(answer.answer).toMatch(/nicht|kein/i);
  expect(intent('Wie verteile ich das Gruppengepäck?').subject).not.toBe('split');
  expect(intent('Split the group gear').subject).not.toBe('split');
});
