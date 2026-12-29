import { resolveBikeSpec } from '../../core/bike/index.ts';
import { quantity, type Manifest } from '../../core/packing/departure.ts';
import { packingList } from '../../core/route/packing-list.ts';
import type { ScreenInputs, Trip } from '../../core/types.ts';
import { readLoadSummary } from '../../store/loadcheck-read.ts';
import type { Checklist } from '../../store/packing-list.ts';
import type { SupplyRates } from '../../store/stage-packing.ts';
import { bikeSource } from '../bike/live.ts';

// Both screens count the same checklist, including suggestions from an existing bag setup.
export function planForList(trip: Trip, now: Date, inputs: ScreenInputs, cold: boolean, cook: boolean, rates?: SupplyRates) {
  const { bike, summary } = bikeSource.value;
  return packingList({
    trip, now, forecast: inputs.forecast, routeZones: inputs.routeZones, saved: inputs, ...(rates && { rates }), cold, cook,
    bikeId: bike?.id, bikeType: bike ? resolveBikeSpec(bike, null).type.value : undefined,
    tyres: bike?.tyres, drive: bike?.drive, shifting: bike?.shifting,
    ebike: bike?.look?.ebike ?? inputs.profile.ebike, bags: readLoadSummary('loadcheck:trip-kit:' + (trip.journey?.id ?? trip.route.id)) ?? summary,
  });
}

export function PackProgress({ list, items, load, de }: {
  list: Checklist; items: { id: string }[]; load: Manifest | undefined; de: boolean;
}) {
  const entries = [...items, ...list.extra].filter(i => !list.skipped.includes(i.id));
  const done = entries.filter(i => list.checked.includes(i.id)).length;
  const left = load?.rows.reduce((n, r) => list.skipped.includes(r.row) ? n : n + r.count - quantity(list, r), 0);
  return <strong role="status" data-pack-progress>
    {de ? `${done} von ${entries.length} Listeneinträgen erledigt` : `${done} of ${entries.length} checklist entries done`}{' '}
    {left !== undefined && <small>{left} {de ? (left === 1 ? 'Einzelteil offen' : 'Einzelteile offen')
      : left === 1 ? 'individual item left' : 'individual items left'}</small>}
  </strong>;
}
