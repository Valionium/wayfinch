// Words only Trip's own chunks show: the trip settings' field names (the departure date, the nights and the trip details,
// src/ui/trip/settings.tsx), the route's summary and its credits (summary.tsx, credit.tsx), Add a route (add-route.tsx) and Prepare this route's
// storage line (getready.tsx). Moved from en.ts as
// they were, to make room on the first screen for Remove this trip (owner's wish, 9 November 2026). They follow the same rules as
// en.ts: the banned-words test reads this object too (tests/unit/core/wording-remove.test.ts).

export const appAbHelp = 'Choosing start and end points';
export const appTripPrepareHelp = 'What gets saved for offline use?';
export const appTripJump = 'Route profile and days';
export const OFFLINE = {
  title: 'Use En route offline',
  body: 'Save water, food, sleep stops and weather.',
  until: 'Until then, En route uses only your route data.',
};

export const TF = {
  appTripDeparture: 'Departure date',
  appTripStartTime: 'Daily start time',
  appTripNights: 'Nights',
  appTripNightsSuggested: (n: number): string => `Suggested: ${n + 1} ${n === 0 ? 'day' : 'days'} · ${n} ${n === 1 ? 'night' : 'nights'}`,
  appTripNightsUseSuggested: 'Use the suggestion',
  appTripDepartureNone: 'No date yet. Without one, En route gives distances only and says why.',
  appTripDateClear: 'Clear the date',
  // Other nights choose their stops again (TRIP-DAY-STOPS), said once beside the nights (review of PR 101, M4), planned around the
  // rider's own stops, which are named, with where to change one (the owner's rulings of 14 Nov 2026, TRIP-STOPS-KEEP). `kept`,
  // `dropped`: the stops' words (appTripStopNight), joined, or '' for none; `uneven`: the days' words (appTripDayUneven), joined. A day
  // ride (0) names only what goes.
  appTripStopsNewNights: (n: number, kept: string, dropped: string, uneven: string): string => (n < 1
    ? `A day ride has no nights, so your stops are not kept: ${dropped}.`
    : `New stops for ${n} ${n === 1 ? 'night' : 'nights'}${kept ? `, keeping yours: ${kept}` : ''}.${dropped ? ` Not kept: ${dropped}.` : ''}`
      + `${uneven ? ` Around your stops, ${uneven}.` : ''}${kept || dropped ? ' To change a stop, use Change stop under its day in Your route.' : ''}`),
  // one own stop: its name ("No stop" for the rider's No stop) and its night, the new one, or the old one (`was`; review of PR 163, m-1)
  appTripStopNight: (name: string | null, night: number, was?: boolean): string => `${name ?? 'No stop'} (${was ? 'was ' : ''}night ${night})`,
  appTripDayUneven: (day: number, km: string, long: boolean): string => `day ${day} (${km} km) is much ${long ? 'longer' : 'shorter'} than an even day`,
  // the line after a route is added, only Add a route's chunk says it (moved word for word from en.ts to keep the first screen at main's figure)
  appTripNextGetReady: 'Save offline to find food and water in En route.',
  appTripPace: 'Pace',
  appTripFlatKph: 'Flat speed, unloaded (km/h)',
  appTripStay: 'Stay type',
  appTripCampWater: 'Camp water per night (L)',
  appTripSummaryTitle: 'Your route',
  appTripProfileLabel: (low: number | string, high: number | string): string => `Elevation profile: lowest ${low} m, highest ${high} m`,
  appTripOsmLead: 'Places and routes: ',
  appTripStopsLabel: 'Stops along the route',
  appTripStorage: (mb: string): string => `Wayfinch uses ${mb} MB on this device (all trips).`,
  appTripNothingSaved: 'Nothing is saved on this device for this route yet.',
  appTripHeightsCredit: 'Heights looked up from Copernicus data through Open-Meteo.',
  appTripAddTitle: 'Add a route',
  appTripReplaceHeading: 'Use another route',
  // at the top of the Route step opened with a trip (the owner's ruling B of 15 Nov 2026, TRIP-ROUTE-KEPT)
  appTripRouteKept: (name: string): string => `Your route: ${name} (kept)`,
  appTripReplacedNoDate: (name: string): string => `Replaced with “${name}”, but its departure date was not saved. Set the date in Trip details.`,
  appTripSameRoute: 'That is the route you already have. Nothing was changed.',
  appTripAdded: (name: string): string => `Added “${name}”.`,
  appTripReplaced: (name: string): string => `Replaced with “${name}”.`,
  appTripPickGpx: 'Choose a GPX file',
  appTripReading: 'Reading the file…',
  appTripReplaceBody: (oldName: string, newName: string, km: string, departure = 'today'): string => `“${newName}” (${km} km) would replace “${oldName}”. The places, forecast, positions, departure date and nights saved for the old route are removed. The new departure date is ${departure}. The stage model suggests the number of nights. Your pace, speed, start time, stay and camp water stay the same.`,
  // Moved word for word from en.ts, as only Trip's chunks say them, to keep the first screen at main's figure with the date and
  // the nights in Trip details' folded line (the owner's ruling A of 15 Nov 2026)
  appTripUnnamed: 'Unnamed route',
  appTripReplaceYes: 'Replace route',
  appTripReplaceCancel: 'Cancel',
  appTripLicences: 'Licences',
  appTripStepsOk: 'Steps that went through',
  appTripOsmLink: '© OpenStreetMap contributors',
  appTripGeoNamesLink: 'GeoNames',
  appTripGeoNamesLicence: ', CC BY 4.0',
};

export const keepFreshLabel = 'Keep trip data fresh when online';
export const appTripDaysLater = 'The days update when Wayfinch can load again.';
