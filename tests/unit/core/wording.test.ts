import { describe, expect, test } from 'vitest';
import { W as APP } from '../../../src/core/wording/en.ts';
import { overDrinkCaution } from '../../../src/core/wording/en-you.ts';
import { WB } from '../../../src/core/wording/en-bike.ts';
import { TRIP_SUMMARY_WORDS } from '../../../src/core/wording/en-trip-summary.ts';

// The bike's words live in en-bike.ts (so the bag planner's bike.js carries only them); every check here covers them as part of W.
const W = { ...APP, ...WB, ...TRIP_SUMMARY_WORDS };
import { bannedHits } from '../../fixtures/banned.ts';

// Every key starts with the area it belongs to. Weather and stop strings get the stricter list of banned words.
const AREAS = [
  'water', 'weather', 'rain', 'shelter', 'stop', 'wait', 'food', 'daylight', 'climb', 'sleep', 'help', 'emergency',
  'share', 'call', 'leaveby', 'time', 'route', 'bike', 'ask', 'ready', 'demo', 'about', 'honesty', 'app', 'tyre',
];
const STRICT_AREAS = ['weather', 'rain', 'shelter', 'stop', 'wait'];
const areaOf = (key: string): string | undefined =>
  AREAS.find((a) => key === a || (key.startsWith(a) && /[A-Z0-9]/.test(key.charAt(a.length))));

// Test values for each template function. A new template without an entry here fails the test below.
const TEMPLATE_ARGS: Record<string, unknown[][]> = {
  appTripReplaceBody: [['Old loop', 'New loop', '165.2']],
  appTripAdded: [['Heidelberg to Strasbourg']],
  appTripReplaced: [['Heidelberg to Strasbourg']],
  appTripReplacedNoDate: [['Heidelberg to Strasbourg']],
  appTripDistance: [['165.2']],
  appTripClimbing: [['1,240']],
  appTripDayRow: [[1, '78.4']],
  appTripLineStarts: [['Sat 14 Nov', 0], ['Sat 14 Nov', 1], ['Sat 14 Nov', 6]],
  appTripLineDay: [[2, 3]],
  appTripLineEnded: [['Sun 15 Nov']],
  appTripRouteDone: [['165', '1,240', 2], ['82.4', null, 1]],
  appTripStepNo: [[1]],
  appTripDetailsLine: [['Sporting', '25', 'Camping', '08:30'], ['Sporting', '25', 'Camping', '08:30', 'Sat 21 Nov', 2], ['Steady', '22', 'Camping', '08:00', 'No date yet', 1], ['Steady', '22', 'Camping', '08:00', 'Sat 21 Nov', 0]],
  appTripDayLeaveBy: [['about 13:45']],
  appTripDayDetail: [['5.9', '1,130'], ['5.9', null]],
  appTripProfileLabel: [[112, 641]],
  appTripMapDate: [['28 Oct', true], ['28 Oct', false]],
  appTripNightsSuggested: [[2]],
  appTripPlaces: [['1,214'], ['1']],
  appTripWeatherTo: [['Friday']],
  appTripFetched: [['2 h ago']],
  appTripWeatherEnded: [['Sunday']],
  appTripStorage: [['41.5']],
  appAbChange: [['Start']],
  // Ahead (sub-project 5, group 6).
  appAheadManualBadKm: [['165']],
  appAheadStripLabel: [['Today', '125', '165']],
  appAheadIconWater: [['131']],
  appAheadIconFood: [['131']],
  appAheadIconSleep: [['163']],
  appAheadIconCover: [['127']],
  appAheadIconMore: [[3]],
  appAheadBandLabel: [['Rain likely', '125–137'], ['Rain possible', '140'], ['Thunderstorm', '82.2', true]],
  appWideStripAt: [['42.5']],
  appWideStripSet: [['42.5']],
  appWideStripSliderValue: [['42.5', '165']],
  appStretchSaved: [['50', '70', 12], ['50', '70', 1]],
  appPrepTilesFailed: [[1], [4]],
  appPrepNoPlaceData: [['30–44'], ['0–12, 140–165']],
  appPrepStorageFull: [[6, 14], [0, 3]],
  appPrepWait: [['17:05']],
  appStretchPartial: [['70–90', 12], ['70–90', 1]],
  appStretchFailed: [['50', '70']],
  weatherIncomplete: [['07:10'], [null]],
  appStretchKeptPart: [['50–70']],
  appStretchEmpty: [['50', '70']],
  appStretchWait: [['18:00']],
  weatherNoSignal: [['07:10'], [null]],
  weatherNoAnswer: [['07:10'], [null]],
  weatherNewest: [['10:00', '14:30'], [null, null]],
  weatherSpaced: [['07:10', '07:40'], [null, '07:40']],
  weatherNotKept: [['07:10'], [null]],
  tyreFrontBackBar: [['5.00']],
  tyrePsiValue: [['72']],
  tyreWindow: [['4.50','5.00']],
  tyreWindowOne: [['2.50']],
  tyreCouldntRead: [['28 x 1 1/2']],
  tyreSplit: [['45','55']],
  tyreAssumedList: [['rider weight 75 kg']],
  tyreAskYesPsi: [['65']],
  tyreFromPlan: [['28 Oct']],
  tyreCardLast: [['2.1','2.4']],
  tyreBagCardLine: [[3,10.2],[1,2]],
  tyreBagCardAge: [['28 Oct']],
  tyreRefuseTemp: [['The highest temperature on the trip']],
  tyreRefuseHeight: [['The highest point of the trip']],
  tyreSramWidthBoth: [['42']],
  tyreSramWidthEach: [['42','45']],
  tyreUnitFor: [['Tyre maximum']],
  tyreDidYouMeanBar: [['5']],
  tyrePendingLimit: [['Rim maximum']],
  tyreAssumedTag: [['75 kg']],
  tyreAskYesBar: [['5']],
  tyreHeatPumpLine: [['4.60','66']],
  tyreCardBike: [['Trail Bike']],
  tyreDidYouMean: [['65']],
  tyreLimitTooHighBar: [['65']],
  tyreLimitTooHighPsi: [['165']],
  tyreRefuseNumber: [['Rider weight']],
  tyreRefuseWidth: [['Front','17.9']],
  tyreRefuseCaliper: [['Front']],
  tyreRefuseRim: [['65']],
  tyreRefuseLimit: [['The tyre maximum']],
  tyreWarnBelowSidewallMin: [['Front']],
  tyreWarnBelowOneBar: [['Front']],
  tyreWarnNoStep: [['Front']],
  tyreDecidedEstimate: [['Front','40.1','30.4','5.18']],
  tyreDecidedCap: [['Front','your tyre']],
  tyreDecidedFloor: [['Front','the minimum']],
  tyreLimitHooklessWidth: [['45']],
  tyreFloorIso: [['3.0']],
  routePositionKm: [['80','165']],
  routePositionNear: [['Rheinstetten']],
  routePositionOff: [['1.5']],
  routeAccuracyM: [['12']],
  routeAccuracyKm: [['1.2']],
  routeAccuracyApproximate: [['±800 m']],
  routeAsOf: [['14:20','40 min ago']],
  routeAgeMin: [['40']],
  routeAgeHours: [['3']],
  routeAgeDays: [['3']],
  routeRejoinNote: [['1.3']],
  routeStripTomorrow: [['Sun 18 Oct'],['']],
  routeStripKm: [['40']],
  routeStripEndText: [['40 km','about 16:35']],
  helpNearest: [['bike shop','Velo','78']],
  helpUnnamed: [['halt']],
  helpSpecialist: [['psychiatry']],
  helpFromNow: [['00:25']],
  helpNone: [['pharmacy']],
  helpNoneAhead: [['station']],
  helpNoneBehind: [['station']],
  helpToiletsAt: [['Cafe']],
  helpValves: [['presta']],
  helpOpenUntil: [['18:00']],
  helpSunset: [['18:42']],
  helpBeforeSunrise: [['07:55']],
  emergencyMetres: [[600]],
  emergencyKilometres: [['1.4']],
  helpAfterSunset: [['18:42']],
  helpAccess: [['customers']],
  helpFeeAmount: [['0.50 EUR']],
  helpFromNoPosition: [['78']],
  emergencyNumbersBasis: [['2 Nov 2026']],
  emergencyPositionAt: [['14:20','5 min ago']],
  emergencyOldPosition: [['14:20','40 min ago']],
  emergencyPositionAtNoAge: [['14:20']],
  emergencyAgeMin: [[40]],
  emergencyAgeHours: [[2,5]],
  emergencyAgeDays: [[3]],
  emergencyTimeUtc: [['14:20']],
  emergencyRouteKm: [['78']],
  emergencySettlement: [['Ettlingen','1.2 km south-west']],
  emergencyApproximateSign: [['800']],
  emergencyApproximate: [['800']],
  emergencyManual: [['78']],
  emergencyRescuePoint: [['KA-145']],
  emergencyRescueOnRoute: [['77.4']],
  emergencyRescueBack: [['77.4','600 m']],
  emergencyRescueAhead: [['77.4','600 m']],
  sharePositionNoTimeAccurate: [['12']],
  sharePositionAt: [['14:20']],
  sharePositionAtAccurate: [['14:20','12']],
  shareRescue: [['KA-145','600 m north-east']],
  shareRescueUnder50: [['KA-145','under 50 m']],
  leavebyPlaceCloses: [['bakery at km 5', '19:00']],
  leavebyLimitLine: [['Leave by about 14:00', 'to reach km 150 before sunset (18:42)']],
  leavebyPlaceAtKm: [['bakery', '12']],
  leavebyManyUnknown: [[3]],
  leavebyNotIncluded: [['3 shops with unknown hours']],
  leavebyNoFoodBefore: [["today's ride", 'Sunday']],
  leavebyNoFoodTonight: [["today's ride"]],
  leavebyCantTogether: [['bakery', '80', '11:00', 'the water plan']],
  leavebyStamp: [['150', '72']],
  leavebyLeaveBy: [['about 14:00']],
  leavebyLeaveByLower: [['about 14:00']],
  leavebyDayOne: [['Sat 17 Oct']],
  leavebyTomorrowDated: [['Sat 24 Oct']],
  leavebyBeforeFirstLight: [['07:58']],
  leavebyMinBeforeUsual: [[40]],
  leavebyUsualStart: [['08:30']],
  leavebyUsualStartItem: [['08:30']],
  leavebyToReach: [['150', '18:42']],
  leavebyToReachBare: [['150']],
  leavebyLastShop: [['Sunday', 'supermarket at km 64', '13:00']],
  leavebyPlaceBefore: [['bakery at km 215', 'Sunday', '12:00']],
  leavebyTonight: [['bakery at km 5', '19:00']],
  leavebyWaterTitle: [['bakery at km 12', '12:00']],
  leavebyWaterLine: [['bakery at km 12', '12:00']],
  leavebyNeeded: [['about 14:00', 'to reach km 150 before sunset']],
  leavebyNeededAt: [['about 14:00', 'bakery at km 5']],
  leavebyLeavingNow: [['about 18:55', 'lights on from 18:42'], ['about 18:55', '']],
  leavebyAfterDark: [['150', 'dark from 19:17']],
  leavebyEven: [['at 04:00', '222', 'about 17:30', '18:42'], ['now', '222', 'about 17:30', null]],
  leavebyAtTime: [['04:00']],
  leavebyHereBy: [['about 15:40']],
  leavebyBasis: [['25 km/h flat', 'km 76']],
  leavebyPaceNamed: [['sporting', '25']],
  leavebyPaceBare: [['25']],
  leavebyFromKm: [['76']],
  leavebyFromPosition: [['76', '19:10']],
  leavebyYesterday: [['19:10']],
  leavebyMapDate: [['28 Oct']],
  daylightArrival: [['150', 'about 14:30', 'before sunset (18:42)']],
  daylightBeforeSunset: [['18:42']],
  daylightSunsetItem: [['150', '18:42', '19:17'], ['150', '18:42', null]],
  waitMissing: [['bakery', '12', '12:00']],
  stopIdeaShort: [["Café Lindenhof","open until 18:00"]],
  stopSpanHours: [[2,10],[2,0]],
  stopSpanMinutes: [[50]],
  stopNoFoodNext: [["42","2 h 10 min"]],
  stopNoFoodAfter: [["42","fuel-station shop at km 81","2 h 40 min"]],
  stopStockUpThere: [["+2 km","about 14:10","open 24/7","toilets not mapped"]],
  stopStockUpAt: [["supermarket at km 72","+2 km","about 14:10","closes 20:00","toilets not mapped"]],
  stopClosesAt: [["20:00"]],
  stopLastOpen: [["kiosk at km 90"]],
  stopWordIn: [["supermarket","Ettlingen"]],
  stopLastShop: [["Sunday","supermarket in Ettlingen","+9 km","about 17:40","20:00"],["Sunday","supermarket at km 69","+9 km","about 17:40",null]],
  stopNothingAfter: [["Monday 07:00"],[null]],
  stopLastTonight: [["kiosk at km 90","+9 km","about 17:40","20:00"],["kiosk at km 90","+9 km","about 17:40",null]],
  stopNoSeatedBeforeHeat: [["13:00"]],
  stopMealClose: [["Café Lindenhof"]],
  stopWaitItOut: [["about 15:00"]],
  stopNearestOpen: [["Bakery, +3 km, about 15:15."]],
  stopNextOpen: [["Bakery","+3 km","about 15:15","open at arrival, closes 20:00"]],
  stopOpenAtArrivalCloses: [["20:00"]],
  stopHoursUnknown: [[4],[1]],
  waitAtCover: [['131']],
  waitCould: [['about 15:00', '35', 'here', 'about 17:15', '16:35', 'before sunset (18:42)'], ['about 15:00', '35', 'here', 'about 17:15', '16:35', '']],
  waitLaterThanLeaveBy: [['about 15:40']],
  waitAfterDark: [['dark from 17:31']],
  routePastStop: [['today', 93.4], ['tomorrow', 150]],
  routeFromTonightNoPosition: [[150]],
  routeFromStageStart: [[20.4]],
  routeTonightIsEnd: [[108.5]],
  daylightLightsOnFrom: [['18:42']],
  daylightDarkFrom: [['19:17']],
  daylightLeft: [['3 h 30 min']],
  daylightFromSunrise: [['10 h 47 min', '07:55']],
  daylightSunSet: [['18:42', '07:20'], ['18:42', null]],
  shelterMappedAs: [['a weather shelter'], ['a bus stop'], ['bike parking']],
  callAsMapped: [['28 Oct'], ['3 Jan']],
  weatherScenariosShowRain: [[7, '14:30'], [3, '09:00']],
  timeWeekday: [[0], [6]],
  timeMonth: [[0], [11]],
  timeShortDay: [['Saturday', 17, 'Oct']],
  timeDayMonth: [[28, 'Oct']],
  timeDayAt: [['Fri 16 Oct', '11:20']],
  timeWeekdayAt: [['Friday', '11:00']],
  rainKm: [[55, 100], [140, 140]],
  weatherSeasonalBasis: [['2021–2025']],
  rainFrom: [['about 14:00']],
  rainDryAgain: [['about 16:00']],
  rainHours: [['15:00', '18:00']],
  rainDayPart: [['Saturday', 'morning']],
  rainChance: [[7]],
  rainAmount: [['1.3']],
  stopOpenUntil: [['18:00']],
  stopMapDate: [['28 Oct']],
  stopKm: [['96']],
  stopKmOff: [['96', '120']],
  stopNoCover: [['95', 'about 14:40'], ['95', null]],
  stopNoCoverInBand: [['95', 'about 14:40'], ['95', null]],
  waterTomorrowAbout: [['about 08:45']],
  waterDayAbout: [['Mon 19 Oct', 'about 08:45']],
  stopCoverClose: [['Café Lindenhof', '93.2', 'about 14:30']],
  stopCoverCloseMapped: [['Mapped as a weather shelter, not checked · km 93.2.']],
  stopNoPlaceData: [['95']],
  stopCoverBehind: [['Café', '70', '15', 'about 14:40']],
  stopOpenBehind: [['Café', '70', '15', 'about 14:40']],
  stopOpenBefore: [['Café', '131', '18:00'], ['Café', '131', null]],
  stopCouldShelter: [['Café', '88', 'about 13:40', ['open until 18:00']]],
  shelterNearest: [['96']],
  rainLikely: [['from about 14:00']],
  rainPossible: [['km 55–60', 'from about 14:00']],
  rainShowersLikely: [['km 55–60', '10:00–12:00']],
  rainShowersPossible: [['km 55–60', '10:00–12:00']],
  rainHeavy: [['km 55–60', 'from about 14:00']],
  weatherThunder: [['km 55–60', '10:00–12:00']],
  weatherThunderNight: [['150', 'tonight', '22:00–01:00'], ['78', 'on the night of Sat 17 Oct', null]],
  weatherOnTheNightOf: [['Sat 17 Oct']],
  weatherRainHereUntil: [['about 15:00']],
  weatherGustsTitle: [['70', '130', 'about 14:55']],
  weatherLow: [['-2', '150']],
  weatherLowUnknown: [['150']],
  weatherSummary: [["today's ride", '8–14 °C'], ["today's ride", '']],
  weatherTemps: [['8', '14'], ['8', '8'], ['−1', '1']],
  weatherPackWarm: [['−1']],
  weatherHeadwind: [['3']],
  weatherTailwind: [['3']],
  weatherGustsUpTo: [['40']],
  weatherStampHere: [['14:20']],
  weatherStampAhead: [['17']],
  weatherBasis: [['11:20', '10:00'], ['Fri 16 Oct, 11:20', null]],
  weatherDetailRange: [['Friday 11:00', 'Monday']],
  weatherNoForecastFrom: [['30']],
  weatherNoForecastFor: [["today's ride"]],
  weatherSeasonalFromKm: [['30']],
  weatherSeasonalTitle: [[' from km 30', '15', '6', '9'], ['', '15', '6', '9']],
  waterGentleSchedule: [[0.8], [1.42]],
  waterNotEnough: [['Kehl', '1.2'], ['the route end', '0.5']],
  waterFillUp: [['Kehl', '40', '1.5']],
  waterBottlesHold: [['2.75', '1.5', 'Kehl']],
  waterRefill: [['Kehl', '+3 km · about 14:05', '2.5'], ['Kehl', '0.3 km back', '2.5']],
  waterAhead: [['3.2']],
  waterBack: [['0.3']],
  waterRefreshOrCarry: [['120', '35']],
  waterEnoughToReach: [['Kehl', 'Bühl']],
  waterEnoughToComeBack: [['Turn']],
  waterNoSource: [['42']],
  waterStillAbout: [['0.6']],
  waterToNext: [['Ditsch (bakery, km 0.4)', '0.1', '0.1']],
  waterToPoint: [['the route end', '1.8', '2.5']],
  waterPlaceAt: [['Ditsch', 'bakery', '0.4']],
  waterAtKm: [['76.3']],
  waterUnverifiedSince: [['2021']],
  waterSeasonal: [['Apr–Oct']],
  sleepTitleOpen: [['Camping Rheinaue', '150']],
  sleepTitleUnknown: [['Camping Rheinaue', '150']],
  sleepNightOf: [['Sat 17 Oct']],
  sleepOpen: [['tonight', null], ['tonight', 'Apr–Oct']],
  sleepClosedSeason: [['Nov–Mar']],
  sleepClosedDay: [['tonight']],
  sleepHoursUnknown: [['tonight']],
  sleepReservation: [['required']],
  sleepFee: [['yes']],
  sleepLocked: [['yes']],
  callCall: [['+49 7221 123456']],
  callAlso: [['+49 171 1234567']],
  callAsk: [['112'], ['+497221123456']],
  callNow: [['112'], ['+497221123456']],
  callDigits: [['1 1 2'], ['+ 4 9, 7 2 2 1, 1 2 3 4 5 6']],
  callText: [['Tel. 07221 123456']],
  callWebsite: [['camping-rheinaue.de']],
  callLabel: [['Camping Rheinaue', '+49 7221 123456']],
  callTextLabel: [['Camping Rheinaue', 'Tel. 07221 123456']],
  callWebsiteLabel: [['Camping Rheinaue', 'camping-rheinaue.de']],
  shareProgressMessage: [['Sat 17 Oct, 14:20', 'at km 112 of 165.']],
  shareProgressStarting: [['Fri 16 Oct', 'near Heidelberg (km 0 of 165)', 'about 08:30'], [null, 'km 0 of 165', null]],
  shareProgressNearTown: [['Rastatt', 'km 112 of 165']],
  shareProgressKmOfLength: [['112', '165']],
  shareProgressAtKm: [['at', '112', '165', ''], ['around', '112', '165', ' (position approximate)'], ['near', '112', '165', ', off my route']],
  shareProgressWhere: [['at km 112 of 165', 'Rastatt'], ['at km 112 of 165', null]],
  shareProgressPlanStop: [['near Kehl (km 150)', 'about 16:30'], ['at km 150', null]],
  shareProgressStopNear: [['Kehl', '150']],
  shareProgressStopAt: [['150']],
  shareProgressStopped: [['near Rheinstetten (km 80 of 165)']],
  shareProgressTomorrow: [['near Kehl (km 150)']],
  shareProgressReachedEnd: [['Strasbourg', '165'], [null, '165']],
  shareProgressStoppedAtEnd: [['Strasbourg', '165'], [null, '165']],
  shareProgressMap: [['48.857', '8.205']],
  appListMore: [[3]],
  // Your bike (sub-project 5, group 7).
  bikeLabel: [[['touring bike', '700 × 40 mm tyres', 'drop bars']]],
  bikeKind: [['touring', false], ['trekking', true]],
  bikeTyres: [['700', '40']],
  bikeTyresTwo: [['700', '28', '32']],
  bikeColourFrame: [['Green']],
  bikeFrameStyle: [['sloping', 'M'], ['step-through', null]],
  bikeFrameSize: [['L']],
  bikeTyresEtrto: [[['40-622']], [['40-622', '45-622']]],
  bikeTyresWidth: [['45']],
  bikeWheels: [['650b']],
  bikeDrawnFrom: [[['sloping frame (M)', '40-622 tyres', 'panniers']], [['size L frame']]],
  bikeTypical: [['gravel bike']],
  bikeTypicalWith: [['touring bike', 'panniers']],
  bikeTapName: [['Your bike: gravel bike.', 'Make it yours']],
};

function everyString(): { key: string; text: string }[] {
  const out: { key: string; text: string }[] = [];
  for (const [key, value] of Object.entries(W)) {
    if (typeof value === 'string') out.push({ key, text: value });
    else if (typeof value === 'function') {
      const sets = TEMPLATE_ARGS[key];
      if (!sets) throw new Error(`template ${key} has no test values in wording.test.ts`);
      for (const args of sets) out.push({ key, text: (value as (...a: unknown[]) => string)(...args) });
    } else throw new Error(`${key} is neither a string nor a template function`);
  }
  return out;
}

describe('wording', () => {
  test('[WX-KM-ROUND] a rain range clipped to the route end shows at most one decimal place', () => {
    expect(W.rainKm(100, 101.29403082622724)).toBe('km 100–101.3');
    expect(W.rainKm(100, 100.04)).toBe('km 100');
  });

  test('[HON-FIXED] the safety-relevant sentences are fixed, byte for byte', () => {
    expect(overDrinkCaution).toBe(
      "You reported drinking more than you were likely losing. Drink to thirst and don't finish heavier than you started.");
    expect(W.weatherNoLightningProtection).toBe('Roofs, shelters and huts give no protection from lightning.');
    expect(W.weatherCantForecastExact).toBe("Exact places and times can't be forecast.");
    expect(W.shelterMappedAs('a weather shelter')).toBe('Mapped as a weather shelter, not checked.');
    expect(W.weatherNoOfficialWarnings).toBe('Official weather warnings are not included.');
    expect(W.sleepFreePitchesUnknown).toBe('Free pitches and rooms are not known to the app.');
    expect(W.helpGiveNumberAndCoordinates).toBe('Give this number and your coordinates when you call.');
    expect(W.leavebyExclusions).toBe('Wind, weather and extra stops are not included.');
  });

  test('[HON-FIXED] the other fixed templates of section 8', () => {
    expect(W.shelterMappedAs('a bus stop')).toBe('Mapped as a bus stop, not checked.');
    expect(W.callAsMapped('28 Oct')).toBe('As mapped in OpenStreetMap (28 Oct), not checked.');
    expect(W.weatherScenariosShowRain(7, '14:30')).toBe('7 in 10 forecast scenarios show rain here around 14:30.');
    expect(W.demoBasis).toBe('Demo, recorded data');
  });

  test('every key names its area, and every template has test values', () => {
    for (const key of Object.keys(W)) expect(areaOf(key), `key ${key}`).toBeDefined();
    expect(everyString().length).toBeGreaterThanOrEqual(Object.keys(W).length);
  });

  test('[HON-BANNED] the matcher catches what it should, so the test below can fail', () => {
    for (const bad of ['safe', 'This is Safe to drink', 'Dehydration risk', 'hyponatremia', 'heat stroke', 'heat illness',
      'prevents', 'guaranteed', 'no rain today', 'it will be dry', 'all clear', 'you need to eat', 'calories', '300 kcal']) {
      expect(bannedHits(bad), bad).not.toEqual([]);
    }
    expect(bannedHits('Rain likely until about 15:00')).toEqual([]);
    expect(bannedHits('live radar', true)).toEqual(['live']);
    expect(bannedHits('live radar', false)).toEqual([]);
    expect(bannedHits('a dry spell', true)).toEqual(['dry']);
    expect(bannedHits('likely dry again from about 16:00', true)).toEqual([]);
    expect(bannedHits('mostly dry', true)).toEqual([]);
    expect(bannedHits('a dry day, then likely dry', true)).toEqual(['dry']);
  });

  test('[HON-BANNED] no string of the wording module uses a banned word', () => {
    const strings = everyString();
    expect(strings.length).toBeGreaterThan(8);
    for (const { key, text } of strings) {
      const strict = STRICT_AREAS.some((a) => key.startsWith(a));
      expect(bannedHits(text, strict), `${key}: ${text}`).toEqual([]);
    }
  });
});
