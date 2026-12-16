import { expect, test } from 'vitest';
import { cadenceAtSpeed } from '../../../../src/core/climb/gearing.ts';

test('[CC-GEAR] cadence uses measured development and the rider’s own speed', () => {
  expect(cadenceAtSpeed(1.6, 6)).toBeCloseTo(62.5);
  expect(cadenceAtSpeed(1.6, 3)).toBeCloseTo(31.25);
  expect(cadenceAtSpeed(0.8, 6)).toBeCloseTo(125);
  expect(cadenceAtSpeed(1.6, 0)).toBe(0);
  for (const [development, speed] of [[0, 6], [1.6, -1], [1.6, Infinity], [NaN, 6]] as const) {
    expect(cadenceAtSpeed(development, speed)).toBeNull();
  }
});
