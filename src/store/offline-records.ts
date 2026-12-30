// Shape checks shared by Trip's offline overview and the inputs for riding. Never alter the stored record.
import { forecastPointOnRoute } from '../core/engines/weather-windows.ts';
import type { PlaceHours, Route, StoredForecast } from '../core/types.ts';
import { goodInstant as date } from './rules.ts';

const finite = Number.isFinite;

/** Spans cover the window in order. "Unknown" is a valid answer, never proof the shop opens. */
export function readableHours(h: PlaceHours) {
  if (!date(h?.windowStart) || !date(h.windowEnd) || h.windowEnd <= h.windowStart || !Array.isArray(h.spans)) return false;
  let previous = h.windowStart;
  for (const s of h.spans) {
    if (!date(s?.from) || !date(s.to) || +s.from !== +previous || s.to <= s.from ||
      !['open', 'closed', 'unknown', 'possibly-closed'].includes(s.state)) return false;
    previous = s.to;
  }
  return +previous === +h.windowEnd;
}

export function readableForecast(f: StoredForecast | undefined): f is StoredForecast {
  return !!f && date(f.fetchedAt) && Array.isArray(f.runs) && Array.isArray(f.grid) && f.grid.every(g =>
    finite(g?.km) && finite(g.lat) && finite(g.lon) && Array.isArray(g.hours) && g.hours.every(h => date(h?.at))
    && (!f.has15 || g.rain15 === undefined || Array.isArray(g.rain15) && g.rain15.every(r => date(r?.at))));
}

/** A date can still tell when an old forecast expired, even if it no longer covers the route. */
export function forecastWindow(f: StoredForecast | undefined, route: Route, now: Date) {
  let forecastTo: Date | null = null;
  let weatherOK = false;
  if (readableForecast(f) && f.grid.length && f.grid.every(g => g.hours.length)) {
    forecastTo = f.grid.reduce((end, g) => {
      const last = g.hours.at(-1)!.at;
      return last < end ? last : end;
    }, f.grid[0]!.hours.at(-1)!.at);
    weatherOK = f.grid.length === route.sampleGrid.length && f.grid.every((g, i) =>
      g.km === route.sampleGrid[i] && forecastPointOnRoute(g, route) && g.hours[0]!.at <= now &&
      g.hours.every((h, j) => (!j || +h.at - +g.hours[j - 1]!.at === 3600000)
        && [h.t, h.mm, h.code, h.gustMs, h.windMs, h.windFrom].every(finite)));
  }
  return { forecastTo, weatherOK };
}
