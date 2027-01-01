import { quantity, type CargoRow } from '../packing/departure.ts';
import { kitNamesDE } from '../wording/de-kit.ts';

const locations: Record<string, string[]> = {
  bar: ['Handlebar', 'Lenker'], seat: ['Seat', 'Sattel'], top: ['Top tube', 'Oberrohr'], frame: ['Frame', 'Rahmen'],
  rack: ['Rack', 'Gepäckträger'], fork: ['Fork', 'Gabel'], pack: ['Backpack', 'Rucksack'], bottle: ['Bottle', 'Flasche'],
  deck: ['On top', 'Obenauf'], pocket: ['Pocket', 'Am Körper'], out: ['Unplaced', 'ohne Platz'], other: ['Unknown', 'Unbekannt'],
};
const synonyms: Record<string, string> = {
  stove: 'kocher|gas|stove', patch: 'patch kit|patches|flickzeug', rain: 'regenjacke|rain jacket|raincoat', change: 'wechselshirt|spare shirt',
  base1: 'wechselshirt|spare shirt', quilt: 'schlafsack|sleeping bag', bank: 'powerbank|power bank', pump: 'pumpe|pump',
};

// The lookup sees only the manifest, not custom gear notes, photos or the
// rider's other saved setups. A partial tick cannot hide an outstanding unit.
export function findGear(rows: CargoRow[], list: Parameters<typeof quantity>[0] & { skipped: string[] }, raw: string, de: boolean, brief = false) {
  const t = (en: string, german: string) => de ? german : en;
  const norm = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const search = ' ' + norm(raw) + ' ';
  const found: string[] = [];
  for (const r of rows) {
    if (list.skipped.includes(r.row)) continue;
    const label = de && kitNamesDE[r.id] || r.name;
    if (raw) {
      const keys = [r.name, kitNamesDE[r.id], ...(synonyms[r.id] || synonyms[r.row] || '').split('|')];
      if (keys.some(k => k && norm(k) && search.includes(' ' + norm(k) + ' '))) found.push(label + ' · ' +
        r.pos.split(',').map(p => locations[p]?.[+de] || p).join(', '));
    } else {
      const left = r.count - quantity(list, r);
      if (left) found[brief && r.row.startsWith('own-') ? 'unshift' : 'push'](left + ' × ' + label);
    }
  }
  if (brief && found.length > 4) found.splice(4, found.length, '+ ' + (found.length - 4) + t(' more', ' weitere'));
  return found.join('\n') || (raw ? t('No saved location found for this item. Check Bags.', 'Kein gespeicherter Packort für diesen Gegenstand. Prüfe deine Taschen.') :
    rows.length ? t('All listed items checked off.', 'Alle aufgeführten Teile abgehakt.') :
      t('No saved packing progress. Open the packing list.', 'Kein Packstatus gespeichert. Öffne deine Packliste.'));
}
