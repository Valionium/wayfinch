import { expect, test } from 'vitest';
import { W } from '../../../src/core/wording/en.ts';
import { HO } from '../../../src/core/wording/en-handoff.ts';
import { bannedHits } from '../../fixtures/banned.ts';

// The handoff's controls and refusals load together and keep the same language checks as en.ts.
test('[HON-BANNED] the handoff wording has its own keys and no banned words', () => {
  expect(Object.keys(HO)).toEqual([
    'appHandoffButton', 'appHandoffNote', 'appHandoffFailed', 'appHandoffHelp',
    'appHandoffTooManyPoints', 'appHandoffTooLarge', 'appHandoffStorageFull', 'appHandoffNotKept',
  ]);
  for (const [key, text] of Object.entries(HO)) {
    expect(text.trim()).not.toBe('');
    expect(bannedHits(text), `${key}: ${text}`).toEqual([]);
    expect(key in W, key).toBe(false);
  }
  expect(HO.appHandoffStorageFull).toBe("This phone's storage is full, so the route could not be passed on. Free some space, then try again.");
});
