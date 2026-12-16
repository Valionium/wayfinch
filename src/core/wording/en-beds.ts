// A place to sleep near each day's end on Trip's days (TRIP-DAY-BEDS, owner's wish of 9 November 2026), in a module of its own that
// only the route summary's chunk loads, so the first screen does not carry it. The same rules as en.ts hold: the banned-words test
// reads this object too (tests/unit/core/wording-beds.test.ts). The days stay the stage model's; these lines only name a place.

export const BD = {
  appTripBedsAfter: 'Prepare the route to find overnight stops.',
  // Days that end where you can sleep (TRIP-DAY-STOPS, the owner's ruling of 9 Nov 2026).
  appTripDayTo: (day: number | string, km: string, name: string): string => `Day ${day} · ${km} km to ${name}`,
  appTripStopBy: (town: string): string => `by ${town}`,
  appTripStopNone: (windowKm: string): string => `No stop mapped within ${windowKm} km. Using the planned end.`,
  appTripStopSplit: 'No stop chosen. Split by effort.',
  appTripStopChange: 'Change stop',
  appTripBedWebsite: 'Website',
  // Review of PR 101: a stop closed that night, or gone from the map data, is said; Change stop names its day and stop.
  appTripStopClosed: 'Closed this night. Choose another stop.',
  appTripStopGone: (was: string): string => `${was} is no longer mapped. Using the stop above.`,
  // The visible words first, so a spoken command finds it (axe: label-content-name-mismatch).
  appTripStopChangeLabel: (day: number | string, name: string | null): string => `Change stop for day ${day}${name === null ? '' : `, now ${name}`}`,
  appTripStopCurrent: 'now',
  appTripStopPick: (name: string, km: string): string => `${name}, km ${km}`,
  appTripStopNo: 'No stop: split by effort',
  appTripStopUndo: 'Undo',
  appTripStopChanged: (day: number | string): string => `Day ${day} ends at the stop you chose.`,
  appTripStopNoChoice: 'No other mapped stops nearby.',
  appTripBedNear: (name: string, km: string, town: string | null): string => `Overnight at ${name}, km ${km}${town ? `, by ${town}` : ''}`,
  appTripBedTown: (name: string, km: string, windowKm: string): string => `No overnight stop mapped within ${windowKm} km. Nearest town ${name}, km ${km}.`,
  appTripBedNone: (windowKm: string): string => `No overnight stop mapped within ${windowKm} km.`,
};
