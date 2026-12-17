import { beforeEach, expect, test } from 'vitest';
import full from '../../../contracts/load-summary/full.json';
import { capacityOf, waterNow } from '../../../src/core/engines/water.ts';
import { buildScreen } from '../../../src/core/screen/screen.ts';
import { confirmCarry, readCarry } from '../../../src/store/carry.ts';
import { readInputs } from '../../../src/store/inputs.ts';
import { confirmWater } from '../../../src/store/positions.ts';
import { readProfile } from '../../../src/store/profile.ts';
import { saveTrip } from '../../../src/store/trip.ts';
import { writeProfile } from '../../../src/store/you.ts';
import { at, testTrip } from '../../fixtures/build.ts';
import { freshStore } from './helpers.ts';

const now = at('2026-10-17 09:00');
const key = 'loadcheck:summary:v1';
const pack = (summary: unknown) => localStorage.setItem(key, JSON.stringify(summary));
async function water() {
  const inputs = (await readInputs(now))!;
  return buildScreen(inputs).parts.leave;
}

beforeEach(async () => {
  freshStore();
  await saveTrip(testTrip());
  await readProfile();
  await writeProfile({ capacityL: 3 }, now);
});

test('[W-BAG-REACH] check actual bottles after packing without filling them, overwriting the profile or altering the bag plan', async () => {
  expect(capacityOf(await water())).toBe(3);
  pack(full);
  const plan = await readCarry();
  expect(plan.options.map((o) => [o.slot, o.litres])).toEqual([['st', 0.5], ['dt', 0.75]]);
  expect(capacityOf(await water())).toBeNull();
  expect(await confirmCarry(plan, ['dt'])).toBe(true);
  expect(capacityOf(await water())).toBe(0.75);
  expect(waterNow(await water())).toEqual({ confirmed: false, stillAbout: null });
  expect((await readProfile()).capacityL).toBe(3);
  expect(localStorage.getItem(key)).toBe(JSON.stringify(full));
  await confirmWater(0.4, now);
  expect(await confirmCarry(await readCarry(), ['dt', 'st'])).toBe(true);
  expect(capacityOf(await water())).toBe(1.25);
  expect(waterNow(await water())).toEqual({ confirmed: true, litres: 0.4 });
});

test('[W-BAG-REACH] a bike, bag or bottle change invalidates a check, re-saving or rearranging the list does not', async () => {
  pack(full);
  await confirmCarry(await readCarry(), ['st']);
  const old = await readCarry();
  pack({ ...full, at: 'later', bags: { ...full.bags, items: full.bags.items.slice().reverse() } });
  expect(capacityOf(await water())).toBe(0.5);
  for (const change of [
    { bikeId: 'other' },
    { bags: { ...full.bags, items: full.bags.items.map((item) => ({ ...item, L: item.L + 1 })) } },
    { water: { ...full.water, bottles: [{ slot: 'st', L: 0.75 }, { slot: 'dt', L: 0.5 }] } },
  ]) {
    pack({ ...full, ...change });
    expect(capacityOf(await water())).toBeNull();
    expect(await confirmCarry(old, ['st'])).toBe(false);
  }
});

test('[W-BAG-REACH] a zero or removed plan cannot silently reinstate an old profile value, and no reachable bottle is a valid choice', async () => {
  pack(full);
  expect(await confirmCarry(await readCarry(), [])).toBe(true);
  expect(capacityOf(await water())).toBeNull();
  for (const next of [{ ...full, water: { bottles: [], totalL: 0, cageL: 0, extraL: 0 } },
    { app: 'load-check', kind: 'load-summary', v: 1, empty: true, at: 'now' }]) {
    pack(next);
    expect(capacityOf(await water())).toBeNull();
    expect(await confirmCarry(await readCarry(), ['profile'])).toBe(true);
    expect(capacityOf(await water())).toBe(3);
  }
});

test('[W-BAG-REACH] extra water is separate and malformed or duplicate selections never add litres', async () => {
  pack({ ...full, water: { totalL: 1.25 } });
  expect((await readCarry()).invalid).toBe(true);
  expect(capacityOf(await water())).toBeNull();
  pack({ ...full, water: { ...full.water, totalL: 2, extraL: 0.75 } });
  const plan = await readCarry();
  expect(await confirmCarry(plan, ['dt', 'dt'])).toBe(false);
  expect(await confirmCarry(plan, ['profile'])).toBe(false);
  expect(await confirmCarry(plan, ['st', 'extra'])).toBe(true);
  expect(await confirmCarry(plan, ['dt'])).toBe(false);
  expect(capacityOf(await water())).toBe(1.25);
  for (const bottles of [[null], [{ slot: 'dt', L: -1 }], [{ slot: 'st', L: 0.5 }, { slot: 'st', L: 0.75 }]]) {
    pack({ ...full, water: { ...full.water, bottles } });
    expect((await readCarry()).options).toEqual([]);
    expect(capacityOf(await water())).toBeNull();
  }
});
