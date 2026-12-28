import { expect, test } from 'vitest';
import { candidatesNear, dayBeds } from '../../../../src/core/engines/day-beds.ts';
import { waterAnswer } from '../../../../src/core/engines/water.ts';
import { chooseStops } from '../../../../src/core/route/day-stops.ts';
import { buildScreen } from '../../../../src/core/screen/screen.ts';
import { flatRoute, tap } from '../../../fixtures/build.ts';
import { placeAt } from '../../../fixtures/places.ts';
import { openAllYear } from '../engines/weather-helpers.ts';
import { inputsOf } from '../screen/screen-helpers.ts';

test('[TRIP-DAY-STOPS] a long trip indexes its places and opening hours once, not again per overnight stop', () => {
  const route = flatRoute(310, { stageEnds: Array.from({ length: 31 }, (_, i) => 10 * (i + 1)) });
  let placesRead = 0, hoursRead = 0;
  const place = { ...placeAt('lodging', 50, 8), get id() { placesRead++; return 'far'; } };
  const hours = [{ ...openAllYear('far'), get placeId() { hoursRead++; return 'far'; } }];
  const stops = chooseStops(route, route.stages, [place], [{ placeId: 'far', km: 1, offRouteM: 0 }], 'mixed',
    { departureDate: '2026-04-04', hours });
  expect(stops.days).toHaveLength(30);
  expect(stops.days.every(day => day.placeId === null)).toBe(true);
  expect(placesRead).toBeLessThanOrEqual(1);
  expect(hoursRead).toBeLessThanOrEqual(1);
});

test('[TRIP-DAY-BEDS] the automatic choice and full picker agree, including tied towns and two passes of one hotel', () => {
  const route = flatRoute(120, { stageEnds: [40, 80, 120] });
  const places = [
    placeAt('lodging', 50, 8, { id: 'inn', name: 'Inn' }), placeAt('lodging', 50, 8, { id: 'alt', name: 'Elsewhere' }),
    placeAt('settlement', 50, 8, { id: 'b', name: 'B' }), placeAt('settlement', 50, 8, { id: 'a', name: 'A' }),
  ];
  const matches = [...places.map(p => ({ placeId: p.id, km: p.id === 'alt' ? 41 : 40, offRouteM: 0 })),
    { placeId: 'inn', km: 80, offRouteM: 0 }];
  const stops = chooseStops(route, route.stages, places, matches, 'mixed');
  const beds = dayBeds(route, places, matches, 'mixed');
  for (const [i, stage] of route.stages.slice(0, -1).entries()) {
    const choices = candidatesNear(stage, places, matches, 'mixed');
    expect(choices.map(c => c.placeId)).toEqual(i ? ['inn'] : ['inn', 'alt']);
    expect(beds[i]!.bed).toEqual(choices[0]);
    expect(stops.days[i]).toMatchObject({ placeId: 'inn', town: 'A', km: stage.endKm });
  }
});

test('[PERF-SCREEN] the water card agrees with a separate calculation on each new screen', () => {
  for (const spots of [[], [{ b: tap(), km: 42 }, { b: tap(), km: 58 }]]) {
    const { screen, parts, faults } = buildScreen(inputsOf({ spots }));
    expect(faults).toEqual([]);
    expect(parts.targets).not.toBeNull();
    expect(screen.cards.water).toEqual(waterAnswer(parts.water));
  }
});
