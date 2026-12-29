import type { Manifest, CargoRow } from '../../core/packing/departure.ts';
import type { Preview } from './kit-request.ts';
import { names } from './pack-names.ts';

// Only physical positions and selected items leave the planning context.
// Several units can share a position, so keep the position weight only once.
export function manifest(p: Preview): Manifest {
  const { result: r, checklist, byChecklist } = p;
  const bags: Manifest['bags'] = [];
  for (const s of r.plan.slots) {
    const existing = bags.find(b => b.pos === s.pos);
    if (existing) existing.litres += s.cap;
    else bags.push({ pos: s.pos, litres: s.cap, kg: r.plan.byPositionKg[s.pos] ?? 0 });
  }
  if (r.waterL) bags.push({ pos: 'bottle', kg: r.waterL, litres: r.waterL });
  const rows: CargoRow[] = r.items.map(({ id, count, kg, litres }) => {
    const row = Object.keys(byChecklist).find(key => byChecklist[key]?.includes(id)) ?? 'kit_' + id;
    const def = p.catalog.find(x => x.id === id);
    const pos = new Set(r.plan.slots.filter(s => s.items.some(x => x.id === id)).map(s => String(s.pos)));
    if (r.plan.overflow.some(o => o.id === id)) pos.add('out');
    if (r.pockets[id]) pos.add('pocket');
    if (r.deck.includes(id)) pos.add('deck');
    const pairs = p.required.find(x => x.id === 'socks')?.count;
    return { id, row, ...(p.packed?.[id] === true ? { packed: true } : {}), name: def?.name ?? id, group: def?.cat ?? 'Person', pos: [...pos].join(',') || 'other',
      count: id === 'socks' ? Math.min(count * 2, pairs || count * 2) : count, kg, litres };
  });
  // Unlinked requests (including rider additions) still need an answer. Don't
  // reinsert a shared item assigned to someone else or an intentionally skipped item.
  for (const { id } of [...p.required, ...checklist.extra]) {
    if (checklist.skipped.includes(id) || rows.some(r => r.row === id) || (byChecklist[id]?.length && id !== 'water')) continue;
    rows.push({ id: 'list_' + id, row: id, name: names[id] || p.labels.get(id) || id,
      pos: id === 'water' && r.waterL ? 'bottle' : 'other', count: 1, kg: 0, litres: 0, group: 'Person' });
  }
  return { v: 1, rows, bags };
}
