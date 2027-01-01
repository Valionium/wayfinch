import type { Route, Trip } from '../core/types.ts';
import type { StreetPlan } from '../core/route/street-map.ts';
import { CURRENT, inExistingTx, inTx, ROUTE_META_PREFIX } from './db.ts';

// Separate from place packs. Route removal and replacement already clear
// route metadata in the same transaction. Each day owns its own copies.
export function streetStore(route: Route, day: number) {
  const prefix = ROUTE_META_PREFIX + 'streets:' + day + ':';
  const range = IDBKeyRange.bound(prefix, prefix + '\uffff');
  const write = (plan?: StreetPlan, cell?: string, bytes?: Uint8Array) =>
    inExistingTx(['trip', 'meta'], async tx => {
      const current = (await tx.objectStore('trip').get(CURRENT) as Trip | undefined)?.route;
      const stage = current?.stages[day - 1], expected = route.stages[day - 1];
      if (!current || current.id !== route.id || current.hash !== route.hash || !stage ||
        stage.startKm !== expected?.startKm || stage.endKm !== expected.endKm) throw Error();
      const meta = tx.objectStore('meta');
      if (!cell) {
        await meta.delete(range);
        if (plan) await meta.put(plan, prefix);
      } else {
        const active = await meta.get(prefix) as StreetPlan | undefined;
        if (!active || active.tiles[cell]?.[1] !== plan?.tiles[cell]?.[1]) throw Error();
        await meta.put({ cell, bytes }, prefix + cell);
      }
    });
  return {
    start: (plan: StreetPlan) => write(plan),
    remove: () => write(),
    save: (plan: StreetPlan, cell: string, bytes: Uint8Array) => write(plan, cell, bytes),
    read: () => inTx(['meta'], 'readonly', async tx => {
      const meta = tx.objectStore('meta');
      const plan = await meta.get(prefix) as StreetPlan | undefined;
      if (!plan) return;
      const tiles: Record<string, Uint8Array> = {};
      for (const { cell, bytes } of await meta.getAll(IDBKeyRange.bound(prefix, prefix + '\uffff', true)))
        tiles[cell] = bytes;
      return { plan, tiles };
    }),
  };
}
