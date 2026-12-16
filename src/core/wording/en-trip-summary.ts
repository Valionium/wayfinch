// Route summary and saved-route distance wording, loaded with the corresponding Trip sections.
export const TRIP_SUMMARY_WORDS = {
  appTripDistance: (km: string): string => `${km} km`,
  appTripClimbing: (m: string): string => `${m} m up`,
  appTripClimbingUnknown: 'Climbing unknown',
  appTripByDistance: 'Climbing is unknown, so the days are split by distance.',
  appTripDayRow: (day: number | string, km: string): string => `Day ${day} · ${km} km`,
  appTripDayLeaveBy: (about: string): string => `leave by ${about}`,
  appTripDayDetail: (hours: string, up: string | null): string => `${hours} h riding${up === null ? '' : `, ${up} m up`}`,
};
