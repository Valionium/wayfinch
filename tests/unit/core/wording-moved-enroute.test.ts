import { expect, test } from 'vitest';
import { W } from '../../../src/core/wording/en.ts';
import { MP } from '../../../src/core/wording/en-position-picker.ts';
import { RF } from '../../../src/core/wording/en-route-file.ts';
import { WE } from '../../../src/core/wording/en-water-entry.ts';
import { WL } from '../../../src/core/wording/en-water-day.ts';
import { TZ } from '../../../src/core/wording/en-tyre-figures.ts';
import { YR } from '../../../src/core/wording/en-ride-refuse.ts';
import { bannedHits } from '../../fixtures/banned.ts';

// Wording loaded with each control is checked with the same banned-words rule as the shell.
const SAMPLES: Record<string, unknown[]> = {
  appAheadWaterLitres: ['0.75'],
  appAheadWaterYes: ['0.6'],
  appAheadManualStripValue: ['80', '165'],
  appAheadManualTownOption: ['Rastatt', '112'],
  appAheadManualNewer: ['141'],
  tyreDidYouMean: ['65'], tyreRefuseTemp: ['The highest temperature on the trip'], tyreRefuseHeight: ['The highest point of the trip'],
  tyreFrontBackBar: ['4.1'], tyrePsiValue: ['59'], tyreAssumedList: ['no luggage, 700C wheels'],
};

test('[HON-BANNED] no word moved out of en.ts for En route\'s fixes uses a banned word, and none is also in en.ts', () => {
  const all = { ...RF, ...WL, ...TZ, ...YR, ...MP, ...WE };
  expect(Object.keys(all)).toHaveLength(28);
  for (const [key, value] of Object.entries(all)) {
    expect(key in W, key).toBe(false);
    const text = typeof value === 'function' ? (value as (...a: unknown[]) => string)(...SAMPLES[key]!) : value;
    expect(typeof text).toBe('string');
    expect(text.trim()).not.toBe('');
    expect(bannedHits(text, false), `${key}: ${text}`).toEqual([]);
  }
});
