import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { germanStopDetails, type StopDetailPattern } from '../../../src/core/wording/de-stop-details.ts';
import { fillText } from '../../../src/core/wording/template.ts';
import type { Answer } from '../../../src/core/types.ts';

test('[AH-RIDE-DETAILS] German stop details translate arrival and opening hours without changing contact controls', () => {
  const { stopDetails } = JSON.parse(readFileSync(new URL('../../../public/locales/de-gpx.json', import.meta.url), 'utf8')) as {
    stopDetails: StopDetailPattern[];
  };
  const website = { kind: 'web', shown: 'Website', href: 'https://example.test', label: 'Camp', secondary: false } as const;
  const camp = { label: 'Camp', stamp: null, status: 'fine', detail: '3.5 km ahead · open for tonight · Website', links: [website] } as const;
  const answer: Answer = {
    topic: 'sleep', title: 'Camp', status: 'fine', stamp: null, detail: '', items: [{ ...camp, links: [website] }],
    basis: [], freshness: { dataDates: {}, stale: false }, missing: [],
  };
  const localize = germanStopDetails(fillText, stopDetails);
  expect(localize(answer)?.items).toEqual([
    { ...camp, detail: '3,5 km voraus · geöffnet für heute Nacht · Website' },
  ]);
  expect(localize({ ...answer, topic: 'food', items: [{ ...camp, detail: 'open at arrival, closes 18:30', links: [website] }] })?.items[0]?.detail)
    .toBe('bei Ankunft geöffnet, schließt um 18:30 Uhr');
  expect(localize({ ...answer, topic: 'food', title: 'Stop idea: tonight, +3.5 km, about 18:30' })?.title)
    .toBe('Stoppvorschlag: tonight · in 3,5 km · gegen 18:30 Uhr');
});
