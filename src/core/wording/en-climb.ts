// Climb check on Trip (the owner's idea of 14 November 2026), in a module of its own that only the route summary's chunk and the
// climb list's chunk load, so the first screen does not carry it. The same rules as en.ts hold: the banned-words test reads this
// object too (tests/unit/core/wording-climb.test.ts). Every figure is an estimate and says so; no gear and no health advice.

import { fillText } from './template.ts';

/** Metres up as Trip shows climbing: to 10 m, with the locale's thousands separator. */
const shownUp = (m: number, separator: string): string => String(Math.round(m / 10) * 10).replace(/\B(?=(\d{3})+(?!\d))/g, separator);

export const CC = {
  appClimbButton: 'Climb check',
  appClimbAbout: 'Hardest climbs first, with estimated times.',
  appClimbHelp: 'About the climb check',
  appClimbLead: (kph: string, say = fillText): string =>
    say("Estimates from the route's heights and your flat speed of %1 km/h with a loaded bike. Short ramps can be steeper than these figures, and heights from a phone recording or a map can make a stretch look steeper than it is (bridges, tunnels).", kph),
  appClimbEbike: 'Your bike has a motor, so Climb check does not judge whether a climb is a walk: that depends on its assist.',
  appClimbNoHeights: "Climb check needs the route's heights. Prepare this route looks them up.",
  appClimbNone: 'No climb on this route gains 100 m at 3% or more.',
  appClimbListLabel: 'Climbs, the hardest first',
  appClimbWhere: (first: number | null, last: number | null, from: string, to: string, say = fillText): string => {
    const distance = say('km %1 to %2', from, to);
    if (first === null) return distance;
    return last === null || last === first
      ? say('Day %1 · %2', first, distance)
      : say('Days %1 to %2 · %3', first, last, distance);
  },
  appClimbDayEnd: (day: number, km: string, say = fillText): string => say('Day %1 ends at km %2, partway up this climb.', day, km),
  appClimbFigures: (km: string, upM: number, avg: string, steepest: string, say = fillText, separator = ','): string =>
    say('%1 km · %2 m up · average %3% · steepest 500 m %4%', km, shownUp(upM, separator), avg, steepest),
  appClimbTime: (min: number, say = fillText): string => {
    const h = Math.floor(min / 60);
    const m = min % 60;
    const time = [h > 0 ? say('%1 h', h) : '', h === 0 || m > 0 ? say('%1 min', m) : ''].filter(Boolean).join(' ');
    return say('About %1 of riding (estimate)', time);
  },
  appClimbNoTime: 'No time estimate: the flat speed in Trip details is outside 15 to 40 km/h.',
  appClimbSteady: 'A steady climb. Start easy and keep a pace you could hold to the top.',
  appClimbSteep: 'Steep in places: a slow climb in low gears with a loaded bike.',
  appClimbWalk: 'Likely a walk in places with a loaded bike. Pushing is slow too: allow more time than the estimate.',
  appClimbMore: (n: number, say = fillText): string => say(n === 1 ? '%1 smaller climb is not listed.' : '%1 smaller climbs are not listed.', n),
};
