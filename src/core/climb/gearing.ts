/** Distance per pedal turn is measured with the bike loaded and in the rider's chosen gear. */
export function cadenceAtSpeed(developmentM: number, speedKph: number): number | null {
  if (!Number.isFinite(developmentM) || developmentM <= 0 || !Number.isFinite(speedKph) || speedKph < 0) return null;
  const rpm = speedKph / (0.06 * developmentM);
  return Number.isFinite(rpm) ? rpm : null;
}
