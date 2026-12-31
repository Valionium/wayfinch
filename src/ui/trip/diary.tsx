import { useEffect, useState } from 'preact/hooks';
import { highlights } from '../../core/route/diary.ts';
import { onChanged } from '../../store/changed.ts';
import { readDiary } from '../../store/diary.ts';
import { recapRevision } from './recap-panel.tsx';
import './diary.css';

type Chapters = Awaited<ReturnType<typeof readDiary>>;
type Locate = Awaited<ReturnType<typeof import('../../data/boundaries.ts').loadZoneAt>>;

export function Diary({ de }: { de: boolean }) {
  const t = (en: string, german: string) => de ? german : en;
  const [book, set] = useState<Chapters | null>();
  const [year, when] = useState<string>();
  const [id, which] = useState('');
  const [include, show] = useState(false);
  const [busy, wait] = useState(true);
  const [locate, geo] = useState<Locate>();
  const revision = recapRevision.value;
  useEffect(() => onChanged(key => {
    if (key === 'profile' || key === 'trip' || key === 'all') recapRevision.value++;
  }), []);
  useEffect(() => {
    let live = true;
    void import('../../data/boundaries.ts').then(m => m.loadZoneAt(fetch)).then(at => {
      if (live) geo(() => at);
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  useEffect(() => {
    let live = true;
    wait(true);
    void readDiary(include ? { id, year: year ?? '' } : undefined).then(v => {
      if (live) { set(v); wait(false); }
    }, () => { if (live) set(null); });
    return () => { live = false; };
  }, [include, revision]);
  if (!book) return <p role="status">{book === null ? t('Could not read the journal.', 'Tagebuch nicht lesbar.') : '…'}</p>;
  if (!book.length) return <p>{t('Add your first day in Travel journal to start your review.',
    'Trage im Reisetagebuch deinen ersten Tag ein, um deinen Rückblick zu beginnen.')}</p>;
  const locale = de ? 'de-DE' : 'en-GB';
  const date = (d: string) => new Date(d).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const num = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 1 });
  const money = (n: number, currency: string) => (n / 100).toLocaleString(locale, { style: 'currency', currency });
  const years = [...new Set(book.flatMap(b => b.days.map(d => d.date.slice(0, 4))))].sort().reverse();
  const y = year ?? years[0]!;
  const trips = book.filter(b => !id || b.id === id).map(b => ({ ...b, days: b.days.filter(d => d.date.startsWith(y)) }))
    .filter(b => b.days.length);
  const days = trips.flatMap(b => b.days);
  const { km, up, rides, longest, hardest, spent, nights } = highlights(days);
  const stays: Record<string, string> = { camping: t('Camping', 'Zelt'), accommodation: t('Lodging', 'Unterkunft'),
    private: t('Private', 'Privat'), 'in-transit': t('In transit', 'Unterwegs'), mixed: t('Open', 'Offen') };
  const tracks = trips.filter(b => b.days.some(d => d.km) && b.line.length);
  const areas = new Set<string>();
  let west = 180, east = -180, north = -90, south = 90;
  for (const b of tracks) for (const { lat, lon } of b.line) {
    west = Math.min(west, lon); east = Math.max(east, lon);
    north = Math.max(north, lat); south = Math.min(south, lat);
    const zone = locate?.(lat, lon);
    if (zone) areas.add(zone.holidayZone || zone.country);
  }
  const scale = Math.cos((north + south) * Math.PI / 360);
  const w = (east - west) * scale, h = north - south;
  const pad = Math.max(w, h, .001) / 18;
  return <section class="diary">
    <div class="diary-tools">
      <div><label for="diary-year">{t('Year', 'Jahr')}</label>
      <select id="diary-year" value={y} onChange={e => { show(false); when(e.currentTarget.value); }}>
        {years.map(v => <option value={v}>{v}</option>)}<option value="">{t('All years', 'Alle Jahre')}</option>
      </select></div>
      <div><label for="diary-trip">{t('Trip', 'Reise')}</label>
      <select id="diary-trip" value={id} onChange={e => { show(false); which(e.currentTarget.value); }}>
        <option value="">{t('All trips', 'Alle Reisen')}</option>
        {book.map(b => <option value={b.id}>{b.name} · {date(b.days[0]!.date)}</option>)}
      </select></div>
      <label class="choice-option"><input type="checkbox" checked={include}
        onChange={e => { when(y); show(e.currentTarget.checked); }} />
        {t('Include private notes and photos', 'Private Notizen und Fotos zeigen')}</label>
      <button type="button" class="btn" disabled={busy || !days.length} onClick={() => window.print()}>{t('Print / PDF', 'Drucken / PDF')}</button>
    </div>
    {!days.length ? <p role="status">{t('No entries that year.', 'Keine Einträge in diesem Jahr.')}</p> :
    <div class="diary-sheet">
      <header>
        <span>WAYFINCH · {y || t('All years', 'Alle Jahre')}</span>
        <h2>{trips.length === 1 ? trips[0]!.name : t('My cycling year', 'Mein Radjahr')}</h2>
        <strong>{km !== null && num(km) + ' km'} {up !== null && '↑ ' + num(up) + ' m'}</strong>
        <p>{t('Trips', 'Reisen')} {trips.length} · {t('Riding days', 'Fahrtage')} {rides}</p>
      </header>
      {!!tracks.length && <figure>
        <svg role="img" aria-label={t('Route outlines', 'Streckenübersicht')} viewBox={[-pad, -pad, w + 2 * pad, h + 2 * pad].join(' ')}>
          {tracks.map(b => <path d={b.line.map((p, i) => (!i || p.break ? 'M' : 'L') + (p.lon - west) * scale + ' ' + (north - p.lat)).join('')} />)}
        </svg>
        <figcaption>{t('Planned routes and approximate regions, not GPS recordings.',
          'Geplante Strecken und ungefähre Regionen, keine GPS-Aufzeichnung.')} {[...areas].join(' · ')}</figcaption>
      </figure>}
      {longest && <p>{t('Longest ride', 'Längste Fahrt')} · {date(longest.date)} · {num(longest.km!)} km</p>}
      {hardest && <p>{t('Most demanding ride', 'Anstrengendste Fahrt')} · {date(hardest.date)} · {num(hardest.km!)} km ↑ {num(hardest.up!)} m
        <small>{t('Each 100 m climbed counts as 4 extra km. Only days with both values count.',
          '100 Höhenmeter zählen wie 4 zusätzliche Kilometer. Nur Tage mit beiden Werten zählen.')}</small></p>}
      {Object.keys(nights).length > 0 && <p>{t('Planned nights', 'Geplante Nächte')} · {Object.entries(nights).map(([k, n]) => stays[k] + ' ' + n).join(' · ')}</p>}
      {Object.entries(spent).map(([code, value]) => <p>{t('Spent on logged days', 'Ausgaben an erfassten Tagen')} · {money(value, code)}</p>)}
      {trips.map(b => <section>
        <h3>{b.name}</h3>
        {b.kg !== undefined && <p>{t('Saved bag contents', 'Gespeicherter Tascheninhalt')} · {num(b.kg)} kg</p>}
        {b.days.map(d => <article>
          <time dateTime={d.date}>{date(d.date)}</time>
          {d.title && <h4>{d.title}</h4>}
          <div>{[d.km !== null && num(d.km) + ' km', d.up !== null && '↑ ' + num(d.up) + ' m',
            d.speed && num(d.speed) + ' km/h', d.paid !== null && money(d.paid, d.currency!)].filter(Boolean).join(' · ')}</div>
          {include && d.note && <p>{d.note}</p>}
          {include && d.photos.map(src => <img src={src} alt={d.title || date(d.date)} />)}
        </article>)}
      </section>)}
    </div>}
  </section>;
}
