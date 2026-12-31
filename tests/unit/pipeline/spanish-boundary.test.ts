import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { missingBorderGeometry } from '../../../pipeline/spanish-boundary.ts';

const relation = 'r1311341 v955 dV TISO3166-1=ES Mn123@label,w20@outer,w21@outer,r40@subarea';
const patch = 'n11 v2 x1 y2\nn12 v2 x3 y4\nn13 v1 x5 y6\nw20 v4 Nn11,n12\nw21 v3 Nn12,n13\n';

test('[PIPE-ZONE-01] fill only absent Spanish outer ways and their absent nodes, never stale copies', () => {
  expect(missingBorderGeometry(relation, 'n11\nn12\nw20\n', patch)).toBe('n13 v1 x5 y6\nw21 v3 Nn12,n13\n');
  expect(missingBorderGeometry(relation, 'w20\nw21\n', patch)).toBe('');
  expect(missingBorderGeometry(relation, 'w21\nn11\nn12\n', patch)).toBe('w20 v4 Nn11,n12\n');
  expect(missingBorderGeometry(relation.replace('w21@outer,', ''), 'w20\n', patch)).toBe('');
});

test('[PIPE-ZONE-01] reject a changed source or incomplete repair', () => {
  expect(() => missingBorderGeometry(relation.replace('w20', 'w99'), '', patch)).toThrow('w99');
  expect(() => missingBorderGeometry(relation, '', patch.slice(patch.indexOf('n12')))).toThrow('n11');
  expect(() => missingBorderGeometry('r1311341', '', patch)).toThrow();
});

test('[PIPE-ZONE-01] the recorded gaps consist of geometry only and predate the verified extract', () => {
  const source = readFileSync('pipeline/spain-outer.opl', 'utf8');
  const ids = source.trim().split('\n').map(line => {
    expect(line).toMatch(/^[nw]\d+ v\d+ t[0-9T:Z-]+ (x[-.\d]+ y[-.\d]+|Nn\d+(,n\d+)+)$/);
    expect(Date.parse(line.split(' ')[2]!.slice(1))).toBeLessThan(Date.parse('2026-12-30T21:21:26Z'));
    return line.split(' ')[0]!;
  });
  const ways = ids.filter(k => k.startsWith('w'));
  expect(ways).toHaveLength(8);
  expect(new Set(ids).size).toBe(530);
  expect(missingBorderGeometry('r1311341 M' + ways.map(w => w + '@outer').join(','), '', source)).toBe(source);
});
