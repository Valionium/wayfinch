import { useState, useEffect } from 'preact/hooks';
import { readLog, localDay, due, type Log } from '../../store/service-log.ts';
import { readChecklist, editChecklist, type Checklist } from '../../store/packing-list.ts';
import { checkPiece, quantity, type Manifest, type CargoRow } from '../../core/packing/departure.ts';
import { kitNamesDE } from '../../core/wording/de-kit.ts';
import { useGermanTrip } from './gpx-words.ts';
import { makePreview } from './kit-request.ts';
import { readInputs } from '../../store/inputs.ts';
import { PackProgress, planForList } from './pack-progress.tsx';
import { manifest } from './manifest.ts';
import { travel } from '../../core/route/travel.ts';
import './departure.css';
import type { TripSnapshot } from './services.ts';
import type { BikeRecord } from '../../store/loadcheck-read.ts';

type Props = { snap: TripSnapshot; bike: BikeRecord | null; de: boolean; pack?: boolean; prepare?: () => void; clock: () => Date };

const words: Record<string, string[]> = {
  top: ['Top tube', 'Oberrohr'], bar: ['Handlebar', 'Lenker'], seat: ['Seat', 'Sattel'], rack: ['Pannier', 'Gepäckträger'],
  pack: ['Backpack', 'Rucksack'], fork: ['Fork', 'Gabel'], frame: ['Frame', 'Rahmen'], bottle: ['Bottles', 'Flaschen'],
  pocket: ['Pocket', 'Kleidung'], deck: ['Strapped on', 'Außen befestigt'], out: ['No space', 'Kein Platz'], other: ['Check', 'Prüfen'],
  Sleep: ['Sleep', 'Schlafen'], Wear: ['Wear', 'Kleidung'], Repair: ['Repair', 'Reparatur'],
  Person: ['Personal', 'Persönlich'], Power: ['Power', 'Elektronik'], Cook: ['Food', 'Verpflegung'],
};

function jump(selector: string) {
  const panel = document.querySelector<HTMLDetailsElement>(selector);
  if (panel) { panel.open = true; panel.querySelector('summary')?.focus(); }
}

function Bike(props: Props) {
  const { bike, snap, de, pack, clock } = props;
  const t = (a: string, b: string) => de ? b : a;
  const trip = snap.trip!;
  const [today, setDay] = useState(() => localDay(clock()));
  useEffect(() => {
    const update = () => setDay(localDay(clock()));
    const timer = setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, [clock]);
  const end = travel(trip).end || today;
  const [service, set] = useState<Log | null>();
  const [failed, fail] = useState(false);
  const tasks = [t('Brakes', 'Bremsen'), bike?.drive === 'belt' ? t('Belt', 'Riemen') : t('Chain', 'Kette'),
    t('Gears', 'Schaltung'), t('Lights', 'Licht'), t('Tyres and pressure', 'Reifen und Druck')];
  if (bike?.look?.ebike) tasks.push(t('Battery', 'Akku'));
  const key = 'copilot:inspection:v1:' + JSON.stringify([trip.journey?.id ?? trip.route.id, bike?.id, bike?.drive, !!bike?.look?.ebike, today]);
  const [record, show] = useState({ key: '', ticks: '' });
  const ticks = record.key === key ? record.ticks : '';
  useEffect(() => {
    let live = true;
    set(undefined);
    if (bike) void readLog(bike.id).then(log => { if (live) set(log); }, () => fail(true));
    try { show({ key, ticks: localStorage.getItem(key) || '' }); } catch { fail(true); }
    return () => { live = false; };
  }, [key]);
  function flip(i: number) {
    const now = localDay(clock());
    if (now !== today) { setDay(now); return; }
    try {
      if ((localStorage.getItem(key) || '') !== ticks) throw Error();
      const next = ticks.includes(String(i)) ? ticks.replace(String(i), '') : ticks + i;
      localStorage.setItem(key, next);
      show({ key, ticks: next });
    } catch { fail(true); }
  }
  const open = tasks.filter((_, i) => !ticks.includes(String(i))).length;
  return <>
    {pack && <>
      <button type="button" class="btn" data-check-today onClick={() =>
        document.querySelector<HTMLElement>(open ? '[data-inspection] input:not(:checked)' : '#inspection-title')?.focus()}>
        {t('Bike checks today', 'Heute am Rad prüfen')} · {open} {t('open', 'offen')} ↓
      </button>
      <Pack {...props} />
    </>}
    <section data-inspection>
      <strong id="inspection-title" tabIndex={-1}>{pack ? t('Check before leaving today', 'Heute am Rad prüfen') : bike?.name || t('Bike check', 'Radcheck')}</strong>
      {bike && service !== undefined && !service?.tasks.length && <small>{t('No maintenance intervals saved', 'Keine Wartungsintervalle gespeichert')}</small>}
      {service?.tasks.map(task => {
        const now = due(task, service.km, today);
        return (now || due(task, service.km + trip.route.lengthKm, end)) && <p class="notice">
          {task.name} · {now ? t('Due now', 'Jetzt fällig') : t('Due by trip end', 'Bis Reiseende fällig')}
        </p>;
      })}
      {pack ? tasks.map((name, i) => <label class="choice-option">
        <input type="checkbox" checked={ticks.includes(String(i))} onChange={() => flip(i)} />{name}
      </label>) : <>
        <p>{tasks.join(' · ')}</p>
        <div class="trip-next">
          <a class="btn" href="#/tools/care">{t('Bike care', 'Fahrradpflege')}</a>
          <a class="btn" href="#/tools/tyre">{t('Tyre pressure', 'Reifendruck')}</a>
          {bike?.look?.ebike && <button class="btn" onClick={() => jump('[data-battery]')}>{t('Battery plan', 'Akkuplanung')}</button>}
        </div>
        <small>{t('Confirm the physical checks when you leave.', 'Beim Start die tatsächliche Kontrolle bestätigen.')}</small>
      </>}
      {failed && <p role="alert">{t('Check storage and reload.', 'Speicher prüfen und neu laden.')}</p>}
      {pack && <button type="button" data-back-to-pack class="btn linky" onClick={() =>
        document.querySelector<HTMLElement>('[data-check-today]')?.focus()}>{t('Back to packing', 'Zurück zum Packen')} ↑</button>}
    </section>
  </>;
}

type Load = { items: { id: string }[]; list: Checklist; load: Manifest; open: number };
function Pack({ snap, de, bike }: Props) {
  const t = (a: string, b: string) => de ? b : a;
  const german = useGermanTrip();
  const trip = snap.trip!;
  const [data, show] = useState<Load>();
  const [category, sort] = useState(false);
  const [filter, hide] = useState(false);
  const [failed, fail] = useState(false);
  const [busy, wait] = useState(false);
  useEffect(() => {
    let live = true;
    async function read() {
      const saved = await readChecklist(trip);
      const p = saved.manifest ? null : await makePreview(trip, snap.now);
      const list = p?.checklist ?? saved;
      const inputs = p?.inputs ?? await readInputs(snap.now);
      if (!inputs || inputs.trip.route.id !== trip.route.id || inputs.trip.route.hash !== trip.route.hash) throw Error();
      const { items } = planForList(trip, snap.now, inputs, list.cold, list.cook);
      if (live) show({ items, list, load: list.manifest ?? manifest(p!), open: p ? p.groupOpen.length + p.unresolved.length : 0 });
    }
    void read().catch(() => { if (live) fail(true); });
    return () => { live = false; };
  }, [trip, bike]);
  async function change(item: CargoRow, n: number, missing = false) {
    if (busy || !data) return;
    wait(true);
    try {
      // Reflect the native toggle immediately. Keep editing locked until
      // the transaction confirms it. Never claim a refused write was saved.
      const pending = structuredClone(data.list);
      checkPiece(pending, item, n, data.load.rows, missing);
      show({ ...data, list: pending });
      const list = await editChecklist(trip, { type: 'piece', item, rows: data.load.rows, before: quantity(data.list, item), n, missing,
        wasMissing: data.list.pieces?.find(p => p.id === item.id)?.missing });
      show({ ...data, list });
    } catch { fail(true); } finally { wait(false); }
  }
  if (failed) return <p role="alert">{t('Packing changed or unavailable. Reload to check.', 'Packstand geändert oder nicht verfügbar. Bitte neu laden.')}</p>;
  if (!data) return <p role="status">{t('Checking kit…', 'Ausrüstung wird geprüft…')}</p>;
  const { load, list } = data;
  const label = (id: string) => id.split(',').map(k => words[k]?.[de ? 1 : 0] ?? k).join(' + ');
  const key = (r: CargoRow) => category ? r.group : r.pos;
  const rows = load.rows.filter(r => !list.skipped.includes(r.row));
  const pending = (r: CargoRow) => r.count - quantity(list, r);
  const n = (v: number) => v.toLocaleString(de ? 'de' : 'en', { maximumFractionDigits: 2 });
  const missing = list.pieces?.filter(p => p.missing && rows.some(r => r.id === p.id && pending(r))) ?? [];
  const visible = rows.filter(r => !filter || pending(r));
  return <section data-actual-pack>
    {list.manifest && <p>{t('Copied load · check fit on this bike', 'Übernommenes Gepäck · Passform am Rad prüfen')}</p>}
    <PackProgress list={list} items={data.items} load={load} de={de} />
    {missing.length > 0 && <p class="notice">{t('Missing', 'Fehlt')} · {missing.map(p => de && kitNamesDE[p.id] || rows.find(r => r.id === p.id)?.name).join(', ')}</p>}
    <div>{load.bags.map(b => <div>{label(b.pos)} · {n(b.litres)} l · {n(b.kg)} kg</div>)}</div>
    {!!data.open && <small>{t('Still to check', 'Noch ungeklärt')} · {data.open}</small>}
    {rows.some(r => r.pos.includes('out')) && <p class="notice">{t('No space', 'Kein Platz')} · {rows.filter(r => r.pos.includes('out')).map(r => de && kitNamesDE[r.id] || r.name).join(', ')}</p>}
    <div class="trip-next">
      <button class="btn" aria-pressed={category} onClick={() => sort(!category)}>
        {category ? t('Sort by bag', 'Nach Tasche') : t('Sort by category', 'Nach Kategorie')}
      </button>
      <label class="choice-option"><input type="checkbox" checked={filter} onChange={() => hide(!filter)} />{t('Only open', 'Nur offene')}</label>
    </div>
    {[...new Set(visible.map(key))].map(group => <details key={group} data-load-group={group}>
      <summary>{label(group)} · {visible.filter(r => key(r) === group).reduce((a,r) => a + pending(r), 0)}</summary>
      {visible.filter(r => key(r) === group).map(r => {
        const name = de && (kitNamesDE[r.id] || (r.id.startsWith('list_') && german?.tripText(r.name))) || r.name;
        const amount = quantity(list, r);
        const absent = missing.some(p => p.id === r.id);
        return <div key={r.id} data-load-item={r.id}>
          <label class="choice-option"><input type="checkbox" checked={amount === r.count} disabled={busy}
            onChange={() => void change(r, amount === r.count ? 0 : r.count)} />{name}</label>
          {r.count > 1 && <div class="trip-next">
            <button type="button" class="btn" disabled={busy || !amount} aria-label={'− ' + name} onClick={() => void change(r, amount - 1)}>−</button>
            <span>{amount} / {r.count}</span>
            <button type="button" class="btn" disabled={busy || amount === r.count} aria-label={'+ ' + name} onClick={() => void change(r, amount + 1)}>+</button>
          </div>}
          <small>{category && label(r.pos) + ' · '}{r.kg ? n(r.kg) + ' kg' : t('Weight unknown', 'Gewicht offen')}</small>
          {!!pending(r) && <button class="btn linky" disabled={busy} aria-pressed={absent} onClick={() => void change(r, amount, !absent)}>
            {absent ? t('Missing · undo', 'Fehlt · zurücknehmen') : t('Mark missing', 'Als fehlend markieren')}
          </button>}
        </div>;
      })}
    </details>)}
  </section>;
}

export function Departure(props: Props) {
  const { snap, de } = props;
  const t = (a: string, b: string) => de ? b : a;
  if (!props.pack) return <Bike {...props} />;
  return <div class="departure">
    <Bike {...props} />
    <strong>{t('Offline on this device', 'Offline auf diesem Gerät')}</strong>
    <p>{t('Offline route map', 'Offline-Streckenkarte')} · {navigator.serviceWorker?.controller ? t('Test in flight mode', 'Im Flugmodus testen') : t('Check', 'Prüfen')}</p>
    <p>{t('Places', 'Orte')} · {snap.offline?.coverage === 'whole' ? t('Saved', 'Gespeichert') : snap.offline?.coverage === 'partial' ? t('Partial', 'Teilweise') : t('Check', 'Prüfen')}</p>
    <p>{t('Opening hours', 'Öffnungszeiten')} · {snap.offline?.hasHours ? t('Available', 'Vorhanden') : t('Check', 'Prüfen')}</p>
    <p>{t('Forecast', 'Vorhersage')} · {snap.forecastTo && snap.forecastTo > snap.now ? snap.forecastTo.toLocaleDateString(de ? 'de' : 'en') : t('Check', 'Prüfen')}</p>
    <button class="btn" onClick={props.prepare}>{t('Check offline data', 'Offline-Daten prüfen')}</button>
    <button class="btn" onClick={() => jump('[data-nav-export]')}>{t('GPS export', 'GPS-Export')}</button>
  </div>;
}
