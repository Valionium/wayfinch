// Plan bags for this trip's controls and refusals (Contract 2) load with the handoff, outside the first screen.
// The same rules as en.ts hold: the banned-words test reads this object too (tests/unit/core/wording-handoff.test.ts).

export const HO = {
  appHandoffButton: 'Pack for this trip',
  appHandoffNote: 'Uses this route and keeps your bags.',
  appHandoffFailed: 'Planner unavailable.',
  appHandoffHelp: 'What will be sent?',
  appHandoffTooManyPoints: 'This route has more than 200,000 points, more than the bag planner reads. Add a simplified version of it to plan bags.',
  appHandoffTooLarge: 'This route is over 20 MB as a file, more than the bag planner reads. Add a simplified version of it to plan bags.',
  appHandoffStorageFull: "This phone's storage is full, so the route could not be passed on. Free some space, then try again.",
  appHandoffNotKept: 'The route could not be passed on to the bag planner. Try again.',
};
