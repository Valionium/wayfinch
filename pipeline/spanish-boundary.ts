// Geofabrik clips out a few closed rings at Ceuta and off the North African
// coast. Restore only missing geometry still referenced by Spain. The pack's
// own versions always win, including nodes shared with a neighbouring way.
export function missingBorderGeometry(relation: string, ids: string, source: string): string {
  const members = relation.split(' M')[1]?.split(',') ?? [];
  const ways = new Set(members.filter(m => /^w\d+@outer$/.test(m)).map(m => m.split('@')[0]!));
  if (!ways.size) throw Error('Spain has no outer ways');
  const records = source.trim().split('\n').map(line => ({ id: line.split(' ')[0]!, line }));
  const present = new Set<string>();
  const relevant = new Set([...ways, ...records.map(r => r.id)]);
  // Read only IDs, never the full geometry of the several million other nodes.
  for (const [id] of ids.matchAll(/^[nw]\d+$/gm)) if (relevant.has(id)) present.add(id);
  const needed = new Set([...ways].filter(id => !present.has(id)));
  for (const { id, line } of records) {
    if (!needed.has(id) || !id.startsWith('w')) continue;
    const refs = line.split(' N')[1]?.split(',');
    if (!refs?.length) throw Error('Invalid border way ' + id);
    for (const ref of refs) if (!present.has(ref)) needed.add(ref);
  }
  const lines = records.filter(r => needed.delete(r.id)).map(r => r.line);
  if (needed.size) throw Error('Missing border geometry for Spain: ' + [...needed].join(', '));
  return lines.length ? lines.join('\n') + '\n' : '';
}
