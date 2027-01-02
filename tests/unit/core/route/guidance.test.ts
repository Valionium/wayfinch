import { expect, test } from 'vitest';
import { navigation, routeCue } from '../../../../src/core/route/guidance.ts';
import { pointAtRouteKm } from '../../../../src/core/geo/project.ts';
import { buildRoute } from '../../../../src/core/route/profile.ts';
import type { Route } from '../../../../src/core/types.ts';
import { flatRoute, pointAtKm } from '../../../fixtures/build.ts';
import { loadFixtureRoute } from '../../../fixtures/packs/index.ts';

const point = (km: number, north = km, east = 0) => ({ ...pointAtKm(north, Math.abs(east), east < 0 ? 'west' : 'east'), km, ele: null });
const corner = (east: number): Route => ({ ...flatRoute(2), points: [point(0), point(1), point(2, 1, east)] });
const fix = (km: number, east = 0, seconds = 0, accuracyM = 5) => ({
  ...point(km, km, east), at: new Date(1_800_000_000_000 + seconds * 1000), accuracyM,
});

test('[AH-GUIDANCE] follow the direction of the track, ignore tiny kinks and retire a passed turn', () => {
  expect(routeCue(corner(1000), .87)).toEqual({ kind: 'right', km: 1 });
  expect(routeCue(corner(-1000), .87)).toEqual({ kind: 'left', km: 1 });
  expect(routeCue(corner(-1000), 1.01).kind).toBe('finish');
  expect(routeCue({ ...flatRoute(2), points: [point(0), point(.96), point(1, 1, 2), point(1, 1, 2), point(1.02), point(2)] }, .83).kind).toBe('finish');
  expect(routeCue({ ...flatRoute(2), points: [point(0), point(1), point(2, 0)] }, .9).kind).toBe('reverse');
  expect(routeCue({ ...corner(1000), stages: flatRoute(2, { stageEnds: [1, 2] }).stages }, .91)).toEqual({ kind: 'stage', km: 1 });
});

test('[AH-GUIDANCE] a break ends guidance on this section. Never project onto the missing link', () => {
  const route = { ...flatRoute(2), points: [point(0), point(1), point(1, 1, 2000), point(2, 2, 2000)] };
  expect(routeCue(route, .85)).toEqual({ kind: 'gap', km: 1 });
  expect(navigation(route).update(fix(1, 600))).toMatchObject({ kind: 'off', distance: 600 });
  expect(navigation(route).update(fix(1))).toMatchObject({ kind: 'on', cue: { kind: 'gap' } });
  expect(navigation(route).update(fix(1, 2000))).toMatchObject({ kind: 'on', cue: { kind: 'finish' } });
});

test('[AH-GUIDANCE] [LOC-AMBIG] ask at repeated passes, follow the rider’s choice and reject implausible switches', () => {
  const route = { ...flatRoute(4), points: [point(0), point(2), point(4, 0)] };
  const session = navigation(route);
  const choice = session.update(fix(.5));
  expect(choice.kind).toBe('ask');
  if (choice.kind !== 'ask') throw Error();
  expect(choice.options[0]).toBeCloseTo(.5);
  expect(choice.options[1]).toBeCloseTo(3.5);
  expect(session.update(fix(.5), choice.options[1])).toMatchObject({ kind: 'on', cue: { kind: 'finish' } });
  const next = session.update(fix(.49, 0, 3));
  expect(next.kind).toBe('on');
  if (next.kind === 'on') expect(next.km).toBeCloseTo(3.51);
  const turnaround = navigation(route);
  expect(turnaround.update(fix(2)).kind).toBe('on');
  // Immediately after the turn the same line can be ridden in either direction.
  // Choosing the lower kilometre here would send the rider back to the turn.
  expect(turnaround.update(fix(1.95, 0, 9)).kind).toBe('ask');
});

test('[AH-GUIDANCE] follow the return leg through close hairpins even when no fix lands on the turn', async () => {
  for (const [id, start] of [['heidelberg-strasbourg', 72.3], ['multi-day-800', 433.4]] as const) {
    const data = await loadFixtureRoute(id);
    const route = await buildRoute(data.points, data.name, 'gpx');
    const nav = navigation(route);
    for (let i = 0; i < 17; i++) {
      const km = start + i * .05;
      const p = pointAtRouteKm(route, km);
      const result = nav.update({ ...fix(0, 0, i * 8), lat: p.lat + Math.sin(i) * .00002, lon: p.lon + Math.cos(i) * .00002 });
      expect(result.kind).toBe('on');
      if (result.kind === 'on') expect(result.km).toBeCloseTo(km, 2);
    }
  }
});

test('[AH-GUIDANCE] [LOC-OFFROUTE] warn before the 300 m limit, show direction to the track and clear on rejoining', () => {
  const nav = navigation(flatRoute(5));
  expect(nav.update(fix(1))).toMatchObject({ kind: 'on' });
  expect(nav.update(fix(1, 20, 2))).toMatchObject({ kind: 'on' });
  expect(nav.update(fix(1, 80, 8))).toMatchObject({ kind: 'near', direction: 6, distance: 80 });
  expect(nav.update(fix(1, 300, 24)).kind).toBe('near');
  const off = nav.update(fix(1, 325, 29));
  expect(off).toMatchObject({ kind: 'off', direction: 6, distance: 325 });
  if (off.kind === 'off') expect(off.trail.length).toBeGreaterThanOrEqual(3);
  expect(nav.update(fix(1, 8, 48))).toMatchObject({ kind: 'on', rejoined: true });
  expect(nav.update(fix(1, 9, 49))).toMatchObject({ kind: 'on', rejoined: false });
  expect(nav.update(fix(1, -455, 120))).toMatchObject({ kind: 'off', direction: 2, trail: [] });
  expect(nav.update(fix(1, 6000, 180)).kind).toBe('far');
});

test('[AH-GUIDANCE] preserve the last close match, shorten a retraced detour and forget it after a lost fix', () => {
  const nav = navigation(flatRoute(4));
  nav.update(fix(1));
  nav.update(fix(1, 25, 4));
  nav.update(fix(1, 60, 10));
  nav.update(fix(1.04, 60, 16));
  const away = nav.update(fix(1.08, 60, 22));
  expect(away).toMatchObject({ kind: 'near', distance: 60, trailM: 140 });
  const back = nav.update(fix(1.04, 60, 28));
  expect(back).toMatchObject({ kind: 'near', trailM: 100 });
  if (back.kind === 'near') expect(back.trail).toEqual([fix(1), fix(1, 25, 4), fix(1, 60, 10), fix(1.04, 60, 16)]);
  expect(nav.update(fix(1, 60, 34))).toMatchObject({ kind: 'near', trailM: 60 });
  expect(nav.update(fix(1, 55, 36, 90))).toMatchObject({ kind: 'weak' });
  expect(nav.update(fix(1, 54, 38))).toMatchObject({ kind: 'near', trail: [], trailM: 0 });
});

test('[AH-GUIDANCE] GPS uncertainty, invalid fixes and a sustained reversal suppress turn instructions', () => {
  const nav = navigation(flatRoute(6));
  for (const p of [fix(1, 311, 1, 400), fix(1, 0, 2, 90), fix(1, 0, 3, -1), { ...fix(1), lat: NaN }, { ...fix(1), lat: 0, lon: 0 }]) {
    expect(nav.update(p).kind).toBe('weak');
  }
  expect(nav.update(fix(2, 0, 5)).kind).toBe('on');
  expect(nav.update(fix(1.99, 0, 7)).kind).toBe('on');
  expect(nav.update(fix(1.9, 0, 15)).kind).toBe('wrong');
  expect(nav.update(fix(1.95, 0, 22)).kind).toBe('on');
});
