import { expect, test } from 'vitest';
import { quantity, checkPiece, readManifest } from '../../../../src/core/packing/departure.ts';

test('[TRIP-LEAVE] expected quantities are never counted as packed, editing one bag preserves the others', () => {
  const a = { id: 'socks', row: 'socks', count: 3, pos: 'seat', kg: .12, litres: .6, name: 'Socks', group: 'clothes' };
  const b = { ...a, id: 'tent', row: 'tent', count: 1 };
  const list = { checked: [] as string[], pieces: [] as { id: string; row: string; n: number }[] };
  expect(quantity(list, a)).toBe(0);
  expect(quantity(list, { ...a, packed: true })).toBe(3);
  checkPiece(list, a, 2, [a, b]);
  expect(quantity(list, { ...a, packed: true })).toBe(2);
  checkPiece(list, b, 1, [a, b]);
  expect(list.checked).toEqual(['tent']);
  expect(quantity(list, { ...a, count: 4 })).toBe(2);
  checkPiece(list, a, 3, [a, b]);
  expect(list.checked).toEqual(['tent', 'socks']);
  expect(quantity(list, { ...a, count: 4 })).toBe(3);
  expect(() => checkPiece(list, a, 4, [a, b])).toThrow();
  expect(readManifest({ v: 1, rows: [a], bags: [] })?.rows).toEqual([a]);
  for (const bad of [[a, a], [{ ...a, kg: -1 }], [{ ...a, count: 1.5 }], [{ ...a, id: '__proto__' }]])
    expect(() => readManifest({ v: 1, rows: bad, bags: [] })).toThrow();
});
