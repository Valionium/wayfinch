import { expect, test } from 'vitest';
import { appHelp } from '../../../../src/core/finch/help.ts';

test('[TRIP-COPY] Finch explains what scanning does and which file must still move', () => {
  for (const [q, de] of [['Wie schicke ich meine Tour per QR-Code aufs Handy?', true], ['Where is the QR code to transfer my trip?', false],
    ['Wie kann ich den QR Code für meine Tour scannen?', true], ['How do I receive a trip on my phone?', false]] as const) {
    const reply = appHelp(q, de, '#/trip');
    expect(reply?.answer, q).toContain('Wayfinch-private.json');
    expect(reply?.answer, q).toContain('QR');
    expect(reply?.section).toBe('private-trip');
  }
});
