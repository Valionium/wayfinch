// Only the manual position picker uses these words, after the rider opens it.
export const MP = {
  appAheadManualTitle: 'Set your position by hand',
  appAheadManualStrip: 'Along the route',
  appAheadManualStripValue: (km: string, length: string): string => `km ${km} of ${length}`,
  appAheadManualKm: 'Route kilometre',
  appAheadManualTown: 'Town on the route',
  appAheadManualTownPick: 'Choose a town',
  appAheadManualTownOption: (name: string, km: string): string => `${name} (km ${km})`,
  appAheadManualNoTowns: 'No towns are saved for this route yet.',
  appAheadManualSet: 'Use this position',
  /** Beside a picker holding the rider's typed value after a newer position arrives. */
  appAheadManualNewer: (km: string): string => `Newer position: km ${km}`,
};
