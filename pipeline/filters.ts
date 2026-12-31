// osmium tags-filter expressions: every tag set of section 6.0, and the objects that only support others
// (stops, shelters, platforms, bike parking, cemeteries, rescue points).
import { PLACE_FILTERS } from '../src/core/places/filters.ts';

export const placeFilterArgs = (): string[] => PLACE_FILTERS.map(({ key, values }) => `nwr/${key}=${values.join(',')}`);

// Boundaries in two steps: all administrative relations, then only the levels the country table uses.
export const boundaryFilterArgs = (): string[] => ['r/boundary=administrative'];
export const boundaryLevelArgs = (): string[] => ['r/admin_level=2,3,4,6'];

// osmium merge expects non-history inputs to represent the very same snapshot.
export function mergeExtractArgs(base: string, supplement: string, out: string, first: string, second: string): string[] {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(first) || first !== second) {
    throw new Error('Cannot combine extracts from different or unknown replication timestamps');
  }
  return ['merge', base, supplement, '-o', out, '--output-header=osmosis_replication_timestamp=' + first];
}
