import { expect, test, vi } from 'vitest';
import { flatRoute, testTrip } from '../../fixtures/build.ts';
import { inputsOf } from '../core/screen/screen-helpers.ts';
import { intent } from '../../../src/core/finch/talk.ts';
import { readTimes } from '../../../src/store/ride-times.ts';
import { personal, suggestions } from '../../../src/ui/finch/details.ts';

vi.mock('../../../src/store/ride-times.ts', () => ({ readTimes: vi.fn() }));

test('[FINCH-HISTORY] respect rest days and reject a different stage, route or date before reading any private time', async () => {
  const trip = testTrip({ route: flatRoute(120, { stageEnds: [48] }),
    journey: { id: 'my-trip', days: [true, false, true].map((ride, i) => ({ id: String(i), ride })) } });
  const input = inputsOf({ trip });
  const consent = (s: string) => personal(input, intent(s), false);
  const question = intent('Is stage 2 realistic for me?');
  const first = await consent('Is stage 1 too hard for me?');
  expect(first.consent).toBeTruthy();
  for (const q of ['Can I manage the ride tomorrow?', 'Ist Tag 2 realistisch für mich?', 'Is stage 3 too long for me?',
    'Schaffe ich die Etappe?', 'Is this stage too long for me?', 'Schaffe ich Etappe 1 und 2?']) {
    expect(intent(q).subject).toBe('personal');
    expect((await consent(q)).consent).toBeUndefined();
  }
  const third = await consent('Is day 3 too hard for me?');
  expect(third.answer).toContain('Stage 2');
  expect((await personal(input, question, false, true, first.consent)).answer).toMatch(/changed/);
  trip.route.hash = 'updated';
  expect((await personal(input, question, false, false, third.consent)).answer).toMatch(/changed/);
  expect(readTimes).not.toHaveBeenCalled();
});

test('[FINCH-HISTORY] same distance on a replacement route cannot reuse a personal preview, even by exact label', async () => {
  const input = inputsOf({ trip: testTrip({ route: flatRoute(120, { stageEnds: [48] }) }) });
  const question = intent('Persönliche Tourberatung');
  const { consent } = await personal(input, question, true);
  vi.mocked(readTimes).mockResolvedValueOnce(['12', '13'].map(day => ({
    date: '2026-10-' + day, km: 42.6, up: 0, minutes: 125, loaded: true,
  })));
  const result = await personal(input, question, true, true, consent);
  expect(result.choices?.[0]).toContain('29,4 km weniger');
  const shorten = intent(result.choices![0]!);
  expect(shorten).toMatchObject({ stage: 2, less: 29.4, subject: 'shorten' });
  expect(intent(result.choices![1]!)).toMatchObject({ stage: 2, subject: 'split' });
  input.trip.route.id = 'other';
  const stale = await suggestions(input, shorten, { question, ...result }, true);
  expect(stale.answer).toMatch(/geändert/);
  expect(stale.review).toBeUndefined();
});

test('[FINCH-HISTORY] offer a four-day preview before departure and never send a past stage to the editor', async () => {
  const trip = testTrip({ route: flatRoute(160, { stageEnds: [80] }) });
  const question = intent('Can I manage the whole ride?');
  for (const now of ['2026-10-16 14:20', '2026-10-18 14:20']) {
    const input = inputsOf({ trip, now });
    const { consent } = await personal(input, question, false);
    vi.mocked(readTimes).mockResolvedValueOnce(['12', '13'].map(day => ({
      date: '2026-10-' + day, km: 50, up: 0, minutes: 170, loaded: true,
    })));
    const result = await personal(input, question, false, true, consent);
    expect(result.answer).toContain('4 riding days');
    expect(!!result.review).toBe(now.startsWith('2026-10-16'));
  }
});
