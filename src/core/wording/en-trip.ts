// Trip's words that only its own chunks show (Add a route, Plan from A to B, Prepare this route's step, the trip settings, the
// route's summary), in their own module so that the first screen does not carry them (after the launch, part 4, 8 Nov 2026: room
// for En route's Emergency link and its answers from km 0). Moved from en.ts as they were. They follow the same rules as en.ts:
// the banned-words test reads this object too (tests/unit/core/wording-trip.test.ts).

export const appTripStepPlaces = 'Map data and places';
export const appTripSectionConflict = 'A saved GPX or trip has different breaks between the same points. Your trip is unchanged. Export the sections as separate GPX files.';
export const appTripStepSave = 'Saving';
export const english = (text: string): string => text;
export const appTripProgress = (n: number, total: number, name: string, done = 0, parts = 0, say = english): string =>
  `${say('Step')} ${n} ${say('of')} ${total}: ${name}${parts > 1 ? ` — ${done} ${say('of')} ${parts}` : ''}`;

export const TR = {
  appTripOnDevice: 'On this device',
  appTripOfflineStart: 'Offline launch unconfirmed. Stay online. If this message persists, reload the page.',
  appTripOfflinePartial: 'Partial',
  appTripOfflineMissing: 'Not downloaded',
  appTripOfflineStored: 'Saved',
  appTripOfflineEmpty: 'No entries',
  appTripOfflineExpired: 'Expired',
  appTripOfflineRefresh: 'Update forecast',
  appTripOfflineUnknown: 'Could not check',
  appTripKeepFreshWhy: 'Updates only the weather, when the app opens with signal and a newer forecast exists. Places update only when you ask.',
  appAbNote: 'Open-Meteo searches towns. Photon (OpenStreetMap) searches addresses and places. Wayfinch discards queries. The bike router receives both points.',
  appAbHint: 'Search for a town, address or named place. Search needs a connection.',
  appAbList: 'Places found',
  appTripPrepareLine: 'Fetches places, opening hours, heights and weather for this route and keeps them on your phone, so En route works without signal.',
  appTripSettingsStageNote: 'Distance and pace suggest how many nights you need. Set 3 nights for 4 riding days.',
  appTripChooseHint: 'Use GPX for your exact route. Wayfinch helps with trip prep, bike repairs and stops.',
  appTripRouteOr: 'or sketch a route between towns',
  appTripGpxHint: 'Exported from Komoot, Strava, Ride with GPS or another planner.',
  appTripGpxHelp: 'How do I get a GPX file?',
  appTripGpxMeaning: 'A GPX file contains your exact route.',
  appTripGpxKomoot: 'In the Komoot app or website, open your saved route from Profile and select Download GPX file.',
  appTripGpxStrava: 'Strava website → your route → download arrow → GPX.',
  appTripGpxRideWithGps: 'Ride with GPS app → your route → three-dot menu → Export GPX.',
  appTripGpxFind: 'Check Downloads in your Files app. On iPhone: Save to Files.',
  appTripGpxImport: 'Tap Choose a GPX file, then Files if prompted.',
  appTripSavedRoutes: 'Imported GPX tracks',
  appTripSavedRoutesEmpty: 'Imported GPX routes appear here.',
  appTripSavedRoutesFailed: 'Routes unavailable. Reopen the list to retry.',
  appTripSavedRouteMissing: 'This saved route is unavailable.',
  appTripProfileNone: 'The elevation profile appears once heights are known.',
  appAbPick: 'Choose the place you mean',
  appAbTitle: 'Plan from A to B',
  appAbRouteHint: 'For a rough plan of a longer trip, start with two towns.',
  appAbSearching: 'Searching…',
  appAbPlanning: 'Planning…',
  appAbSearch: 'Search',
  appAbFrom: 'Start',
  appAbTo: 'End',
  appTripIphoneAsk: 'On an iPhone or iPad, first add Wayfinch to your home screen (Share, then Add to Home Screen), open it from there and use Prepare this route in that app. Safari can remove what a browser tab saved after seven days without a visit.',
  appTripPartial: 'Some steps did not finish. The answers use what was saved and name what is missing. Try again when you have signal.',
  appTripPrepSaved: 'Saved',
  appTripPrepMissing: 'Still to download',
  appTripPrepFindResults: 'See Your route in Trip or open En route for the ride.',
  appAbNone: 'No bike router answered, so no route was planned. Plan it in another app and add it as a GPX file.',
  appAbSearchFailed: "Search needs signal, and the search services did not answer. Check your connection and try again.",
  appAbNoResults: 'Nothing found. Try another spelling, add the town to an address, or search a larger town nearby.',
  appTripHeightsPending: 'This route has no heights. Prepare this route looks them up (Open-Meteo, Copernicus data).',
  appTripStepHeights: 'Heights',
  appTripStepHours: 'Opening hours',
  appTripStepWeather: 'Weather',
  appTripStepBaseline: 'Seasonal estimate',
  appTripReplaceTitle: 'Replace your route?',
  appAbChange: 'Change',
  appTripOsmSearch: 'Place names: ',
  appTripFileFailed: 'That file could not be read. Nothing was changed.',
  appTripUnchanged: 'Your current route is unchanged.',
};
