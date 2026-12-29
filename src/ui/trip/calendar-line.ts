import type { Trip } from '../../core/types.ts';
import type { Translate } from '../language.ts';

export function durationLine(trip: Trip, say: Translate) {
  const rides = trip.route.stages.length;
  const count = trip.journey?.days?.length ?? rides;
  return [say(count === 1 ? '1 travel day' : '%1 travel days', count),
    say(rides === 1 ? '1 riding day' : '%1 riding days', rides),
    say(count === 2 ? '%1 night' : '%1 nights', count - 1)].join(' · ');
}
