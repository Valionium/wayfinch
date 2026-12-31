import { expect, test } from 'vitest';
import { flatRoute, testTrip, campsite, shelter, lodging } from '../../fixtures/build.ts';
import { inputsOf } from '../core/screen/screen-helpers.ts';
import { stamp } from '../../../src/core/finch/delay.ts';
import { intent } from '../../../src/core/finch/talk.ts';
import { stagesEndingAt } from '../../../src/core/route/stages.ts';
import { suggestions, type Thread } from '../../../src/ui/finch/split.ts';

test('[TRIP-REPLAN] a request for less ascent compares the same route, never invents a flatter course', async () => {
  const input = example();
  const before = structuredClone(input.trip);
  for (const text of ['Auf Etappe 2 möchte ich möglichst wenig Höhenmeter fahren', 'I want less climbing on stage two']) {
    const question = intent(text);
    expect(question.subject, text).toBe('flatter');
    const first = await suggestions(input, question, undefined, true);
    expect(first.answer).toMatch(/Gesamtanstieg.*gleich/);
    expect(first.answer).toMatch(/Etappe 2.*1000 m.*A · 80 km · 800 m.*B · 90 km · 900 m/s);
    expect(first.review).toBeUndefined();
    const picked = await suggestions(input, intent('Which has less climbing?'), { ...first, question }, false);
    expect(picked.review).toBeTypeOf('function');
    expect(picked.answer).toMatch(/A · 80 km · 800 m/);
  }
  expect(input.trip).toEqual(before);
  const fixed = inputsOf({ trip: testTrip({ route: flatRoute(120, { stageEnds: [60], ele: null }) }) });
  const result = await suggestions(fixed, intent('Plan less climbing on stage 1'), undefined, false);
  expect(result.answer).toMatch(/unknown|missing/i);
  expect(result.choices).toBeUndefined();
  expect(result.review).toBeUndefined();
  for (const text of ['Which stage has less climbing?', 'Welche Etappe hat weniger Höhenmeter?', 'Do not plan less climbing today'])
    expect(intent(text).subject).not.toBe('flatter');
});

test('[FINCH-ACTION] shortening compares the selected stage to smaller distances and keeps the finish where possible', async () => {
  const input = example();
  const before = structuredClone(input.trip);
  for (const q of ['Kannst du die zweite Etappe etwas verkürzen?', 'Can you shorten stage 2 a little?', 'Etappe 2 etwas kürzer machen']) {
    const question = intent(q);
    const answer = await suggestions(input, question, undefined, true);
    expect(answer.answer, q).toMatch(/Etappe 2.*100 km.*A · 80 km · 800 m.*B · 90 km · 900 m/s);
    expect(answer.answer).toMatch(/gleich|unverändert/);
    const next = await suggestions(input, intent('Option A'), { ...answer, question }, true);
    expect(next.answer).toContain('80 km');
    expect(next.answer).not.toContain('50 km');
    expect(next.review).toBeTypeOf('function');
    expect(answer.review).toBeUndefined();
  }
  expect(input.trip).toEqual(before);
  for (const q of ['Do not shorten stage 2', 'Die Etappe nicht verkürzen', 'Which stage is shorter?', 'How do I shorten my bag straps?'])
    expect(intent(q).subject).not.toBe('shorten');
});

test('[FINCH-ACTION] never offer a shorter ride for a rest day or a conflicting date', async () => {
  const input = example();
  input.trip.departureDate = '2026-10-17';
  input.now = new Date('2026-10-17T06:00:00Z');
  input.trip.journey = { id: 'my-trip', days: [true, false, true, true].map((ride, i) => ({ id: String(i), ride })) };
  for (const text of ['Kannst du meine morgige Etappe etwas verkürzen?', "Can you shorten tomorrow's stage?",
    'Shorten stage 3 tomorrow', 'Shorten stage 3 today']) {
    const q = intent(text);
    expect(q.subject, text).toBe('shorten');
    const result = await suggestions(input, q, undefined, false);
    expect(result.split, text).toBeUndefined();
    expect(result.review).toBeUndefined();
  }
});

test('[TRIP-REPLAN] distinguish a reduction by kilometres from an absolute distance, keep the same target through option and camping questions', async () => {
  const input = example();
  input.trip.departureDate = '2026-10-16';
  input.now = new Date('2026-10-17T06:00:00Z');
  const before = structuredClone(input.trip);
  for (const text of ['Ich möchte heute 20 km weniger fahren', 'I want to ride 20km less today', 'Etappe 2 um 20 Kilometer verkürzen', 'Shorten stage two by 20 km']) {
    const question = intent(text);
    expect(question.subject, text).toBe('shorten');
    const first = await suggestions(input, question, undefined, true);
    expect(first.answer).toMatch(/Etappe 2.*A · 80 km.*B · 90 km/s);
    const select = intent('Option A');
    const picked = await suggestions(input, select, { ...first, question }, true);
    expect(picked.review).toBeTypeOf('function');
    expect(picked.answer).toMatch(/80 km.*\d\d:\d\d/);
    const camp = await suggestions(input, intent('Kann ich dort zelten?'), { ...picked, question: select }, true);
    expect(camp.answer).toMatch(/A · 80 km/);
  }
  const exact = await suggestions(input, intent('Etappe 2 um 16,5 km verkürzen'), undefined, true);
  expect(exact.answer).toMatch(/A · 83,5 km/);
  const unsafe = await suggestions(input, intent('Shorten stage 2 by 105 km'), undefined, false);
  expect(unsafe.split).toBeUndefined();
  for (const text of ['Heute nicht 20 km weniger fahren', 'Etappe 2 auf 20 km verkürzen', 'Etappe 2 ist 20 km kürzer als Etappe 1',
    'ride 0 km less today', 'Can you shorten stage 2 to 25 km?', 'Shorten stage 2 by 10 km or 20 km'])
    expect(intent(text).subject, text).not.toBe('shorten');
  expect(input.trip).toEqual(before);
});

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
