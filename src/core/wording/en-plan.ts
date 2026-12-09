// Plan from A to B's own words beyond en-trip.ts, imported by plan.tsx alone, so they travel in its chunk (sweep of 14 Nov 2026, #8).
// They follow the same rules as en.ts: tests/unit/ui/trip-plan-form.test.tsx reads them.

export const AB = {
  appAbPlan: 'Plan the route',
  appAbName: (a: string, b: string): string => `${a} to ${b}`,
  appAbWhatIsSent: 'What is sent?',
};
