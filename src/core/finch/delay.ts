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
export function startRequest(text: string): { before?: string; time?: string } | null {
  const q = text.toLowerCase().trim().replace(/\s+/g, ' ').replace(/[.!?]+$/, '')
    .replace(/^(kannst du das vorschlagen|can you propose this)[?:,]? /, '')
    .replace(/^(ich (möchte|will)|bitte|i( want to| would like to)?|please),? /, '');
  if (/^(morgen ((eine|1) stunde (länger schlafen|später (starten|losfahren))|den start um (eine|1) stunde verschieben)|(sleep in (an|one|1) hour|start (an|one|1) hour later) tomorrow|move tomorrow['’]s start back by (an|one|1) hour)$/.test(q)) return {};
  const match = /^morgen um (\d\d:\d\d) statt um (\d\d:\d\d) starten$/.exec(q)
    ?? /^start at (\d\d:\d\d) instead of (\d\d:\d\d) tomorrow$/.exec(q);
  return match && { before: match[2]!, time: match[1]! };
}

export function delay(text: string, input: ScreenInputs, reset = false) {
  const request = startRequest(text);
  if (!reset && !request) return null;
  const { trip } = input;
  const zone = routeZoneAt(input, 0);
  const date = addDaysIso(localIsoDate(input.now, zone), 1);
  if (!travel(trip, date).stage) return null;
  const before = startOn(trip, date);
  if (!reset && request?.before && request.before !== before) return null;
  const time = reset ? trip.startTime : request?.time ?? String(Number(before.slice(0, 2)) + 1).padStart(2, '0') + before.slice(2);
  if (before === time || !goodStartTime(time)) return null;
  const { screen: { ride, cards }, parts, faults } = buildScreen({ ...input, trip: shifted(trip, { date, time }),
    now: instantAt(date, '03:00', zone), positions: [], planTomorrow: null, waterLeft: null, dayStarts: [] });
  const end = parts.schedule.atKm(ride.stopKm);
  const finishZone = routeZoneAt(input, ride.stopKm);
  if (faults.length || ride.date !== date || ride.noRide || ride.pause || localIsoDate(end, finishZone) !== date) return null;
  return { date, time, before, guard: stamp(trip), arrival: formatHm(end, finishZone), light: cards.daylight.status };
}
export type Change = NonNullable<ReturnType<typeof delay>>;
