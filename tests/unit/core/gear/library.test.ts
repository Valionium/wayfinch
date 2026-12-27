import { expect, test } from 'vitest';
import { blankItem, decodeLibrary, effectiveVolume, maxItems, mergeLibrary, numberField, planMatches, type Library } from '../../../../src/core/gear/library.ts';

const stove = { ...blankItem('abc123'), name: 'Kocher', cat: 'Cook' as const, kg: 0.53, litres: 2, actual: 1.8 };
const base: Library = { version: 1, items: [stove] };

test('[GEAR-LIBRARY] actual volume takes precedence, blank and explicit zero differ, accept decimal commas', () => {
  expect(effectiveVolume(stove)).toBe(1.8);
  expect(effectiveVolume({ ...stove, actual: null })).toBe(2);
  expect(effectiveVolume({ ...stove, actual: 0 })).toBe(0);
  expect(numberField('0,35', 100)).toBe(0.35);
  expect(numberField(' 0 ', 100)).toBe(0);
  for (const bad of ['', '-', '-1', 'Infinity', '1e2', '1,0,3', '100.1']) expect(numberField(bad, 100)).toBeNull();
});
test('[GEAR-LIBRARY] reject invalid libraries as a whole without dropping rows or accepting remote media', () => {
  expect(decodeLibrary(base)).toEqual(base);
  for (const bad of [{ cat: 'Unknown' }, { name: '  ' }, { kg: 101 }, { actual: -1 }, { id: '__proto__' }, { rigid: 201 },
    { price: 2.555 }, { year: 1800 }, { photo: 'https://example.invalid/x' }, { seasons: ['autumn', 'autumn'] },
    { uses: [{ date: '2025-02-29', trip: 'A' }] }]) {
    expect(decodeLibrary({ version: 1, items: [stove, { ...stove, id: 'item002', ...bad }] })).toBeNull();
  }
  expect(decodeLibrary({ ...base, version: 2 })).toBeNull();
  expect(decodeLibrary({ ...base, items: [stove, stove] })).toBeNull();
});
test('[GEAR-LIBRARY] a conflicting backup preserves both versions and importing twice adds nothing', () => {
  const other: Library = { version: 1, items: [{ ...stove, kg: 0.7 }] };
  const joined = mergeLibrary(base, other, () => 'copy456')!;
  expect(joined.items.map(i => i.kg)).toEqual([0.53, 0.7]);
  expect(joined.items[1]?.id).toBe('copy456');
  expect(mergeLibrary(joined, other, () => 'copy789')).toEqual(joined);
  expect(base.items).toHaveLength(1);
});
test('[GEAR-LIBRARY] count only selected, matching measurements in saved plans, not proof of actual use', () => {
  const plan = { kit: { x_stove: true }, addedKit: [{ id: 'x_stove', name: 'Kocher', cat: 'Cook' as const, L: 1.8, kg: 0.53, rigid: 0 }] };
  expect(planMatches(stove, plan)).toBe(true);
  expect(planMatches(stove, { ...plan, kit: {} })).toBe(false);
  expect(planMatches(stove, { ...plan, custom: { x_stove: { L: 0.9, kg: 0.53 } } })).toBe(false);
  expect(planMatches({ ...stove, name: 'Kochtopf' }, plan)).toBe(false);
  const builtIn = [{ id: 'stove', name: 'Stove', cat: 'Cook' as const, L: 1.8, kg: 0.53 }];
  expect(planMatches({ ...stove, origin: 'stove' }, { kit: { stove: true } }, builtIn)).toBe(true);
});

test('[GEAR-LIBRARY] reaching the storage limit never drops old items to make room for an import', () => {
  const full: Library = { version: 1, items: Array.from({ length: maxItems }, (_, index) =>
    ({ ...stove, id: 'gear' + index, name: 'Stove ' + index })) };
  expect(decodeLibrary(full)?.items).toHaveLength(maxItems);
  expect(mergeLibrary(full, base, () => 'copy')).toBeNull();
  expect(full.items).toHaveLength(maxItems);
  const photo = 'data:image/jpeg;base64,/9j/' + 'a'.repeat(22000);
  expect(decodeLibrary({ version: 1, items: full.items.map(i => ({ ...i, photo })) })).toBeNull();
});
