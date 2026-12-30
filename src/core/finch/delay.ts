import { addDaysIso, formatHm, instantAt, localIsoDate } from '../answers/time.ts';
import { routeZoneAt } from '../engines/leaveby.ts';
import { tripStamp } from '../packing/transfer.ts';
import { goodStartTime } from '../route/journey-record.ts';
import { startOn, travel } from '../route/travel.ts';
import { buildScreen } from '../screen/screen.ts';
import type { ScreenInputs, Trip } from '../types.ts';

export const stamp = (trip: Trip) => JSON.stringify([tripStamp(trip), trip.journey?.starts]);

export function shifted(trip: Trip, { date, time }: { date: string; time: string }): Trip {
  const journey = { ...trip.journey, id: trip.journey?.id ?? trip.route.id };
  const starts = { ...journey.starts, [date]: time };
  if (time === trip.startTime) delete starts[date];
  if (Object.keys(starts).length) journey.starts = starts;
  else delete journey.starts;
  return { ...trip, journey };
}

// Only a deliberate, narrow request produces a proposal. Relative changes
// are resolved once, never replayed against a later version of the trip.
export function delay(text: string, input: ScreenInputs, reset = false) {
  const q = text.toLowerCase().replace(/[.,!?]/g, '').trim().replace(/\s+/g, ' ');
  if (!reset && !/^(ich (möchte|will) |bitte |i (want to |would like to )?|please )?(morgen (eine|1) stunde (länger schlafen|später (starten|losfahren))|(sleep in (an|one|1) hour|start (an|one|1) hour later) tomorrow)$/.test(q)) return null;
  const { trip } = input;
  const zone = routeZoneAt(input, 0);
  const date = addDaysIso(localIsoDate(input.now, zone), 1);
  if (!travel(trip, date).stage) return null;
  const before = startOn(trip, date);
  const time = reset ? trip.startTime : String(Number(before.slice(0, 2)) + 1).padStart(2, '0') + before.slice(2);
  if (before === time || !goodStartTime(time)) return null;
  const { screen: { ride, cards }, parts, faults } = buildScreen({ ...input, trip: shifted(trip, { date, time }),
    now: instantAt(date, '03:00', zone), positions: [], planTomorrow: null, waterLeft: null, dayStarts: [] });
  const end = parts.schedule.atKm(ride.stopKm);
  const finishZone = routeZoneAt(input, ride.stopKm);
  if (faults.length || ride.date !== date || ride.noRide || ride.pause || localIsoDate(end, finishZone) !== date) return null;
  return { date, time, before, guard: stamp(trip), arrival: formatHm(end, finishZone), light: cards.daylight.status };
}
export type Change = NonNullable<ReturnType<typeof delay>>;
