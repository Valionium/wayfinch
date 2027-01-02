import { useEffect, useRef, useState } from 'preact/hooks';
import { parseTyre } from '../../core/bike/tyres.ts';
import type { BikeRecord } from '../../core/bike/normalise.ts';
import { costs, newPass, passIds, readPass, remaining, savePass, warranty, type Passport } from '../../store/bike-pass.ts';
import { NewerDataError, onChanged } from '../../store/changed.ts';
import { bikeDetailsHref } from '../../ui/bike/link.ts';
import { useService } from '../../ui/tools/service-status.ts';
import { PassEditor, type Draft } from './pass-editor.tsx';
import './passport.css';

type Props = { bike: BikeRecord | null; ids: string[]; de: boolean; mileage: () => void; now: () => Date };
type Text = (en: string, de: string) => string;

const printHead = '"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Wayfinch</title><style>body{font:16px/1.5 system-ui;max-width:45rem;margin:auto;padding:1rem;overflow-wrap:anywhere;white-space:pre-line}img{max-width:100%;max-height:70vh;display:block;margin:1rem 0}h2{break-after:avoid}</style>';

type Spare = { name: string; spec: string; tyre?: boolean };
function spares(b: BikeRecord | null, t: Text): Spare[] {
  return b ? [
    { name: t('Front tyre', 'Vorderreifen'), spec: b.frontTyre, tyre: true },
    { name: t('Rear tyre', 'Hinterreifen'), spec: b.rearTyre, tyre: true },
    { name: t('Chain', 'Kette'), spec: b.chainType },
    { name: t('Brake pads', 'Bremsbeläge'), spec: b.padType },
    { name: t('Hanger', 'Schaltauge'), spec: b.hangerType },
  ].filter((s) => !!s.spec) : [];
}

function compare(part: Spare, candidate: string, t: Text) {
  if (!part.tyre) return part.spec.toLowerCase() === candidate.toLowerCase() ?
    t('Same marking', 'Gleicher Aufdruck') : t('Different marking', 'Abweichender Aufdruck');
  const a = parseTyre(part.spec), b = parseTyre(candidate);
  if (!a || !b) return t('Ambiguous size', 'Größe nicht eindeutig');
  if (a.rimMm !== b.rimMm) return t('Different rim diameter', 'Anderer Felgendurchmesser');
  if (a.widthMm !== b.widthMm) return t('Different width', 'Andere Breite');
  return t('Same nominal size', 'Gleiche Nenngröße');
}

function Compare({ parts, t }: { parts: Spare[]; t: Text }) {
  const [index, choose] = useState<number>();
  const [value, enter] = useState('');
  const part = index === undefined ? undefined : parts[index];
  if (!parts.length) return null;
  if (!part) return <button class="btn" onClick={() => choose(0)}>{t('Compare a spare', 'Ersatzteil vergleichen')}</button>;
  return <div class="bp-row">
    <label>{t('Compare with', 'Vergleichen mit')}
      <select value={index} onChange={(e) => { choose(Number(e.currentTarget.value)); enter(''); }}>
        {parts.map((p, i) => <option value={i}>{p.name} · {p.spec}</option>)}
      </select>
    </label>
    <label>{t('Marking on the spare', 'Aufdruck am Ersatzteil')}
      <input maxLength={240} value={value} onInput={(e) => enter(e.currentTarget.value)} />
    </label>
    <b role="status">{value.trim() && compare(part, value.trim(), t)}</b>
    <small>{t('Checks markings only. Verify fit with the manufacturer.', 'Vergleicht nur den Aufdruck. Prüfe die Passform anhand der Herstellerangaben.')}</small>
  </div>;
}

export function PassportPanel(props: Props) {
  const { bike, ids, de } = props;
  const t: Text = (en, german) => de ? german : en;
  const [missing, setMissing] = useState<Pick<Passport, 'bike' | 'name' | 'serial'>[]>([]);
  const [archived, select] = useState('');
  const [tick, reload] = useState(0);
  const refresh = () => reload((n) => n + 1);
  const known = ids.join(',');
  useEffect(() => {
    let active = true;
    const stop = onChanged((key) => { if (key === 'profile' || key === 'all') refresh(); });
    void passIds().then((all) => Promise.all(all.filter((id) => !ids.includes(id)).map(readPass)))
      .then((list) => { if (active) setMissing(list.flatMap((p) => p ? [{ bike: p.bike, name: p.name, serial: p.serial }] : [])); }, () => { if (active) setMissing([]); });
    return () => { active = false; stop(); };
  }, [known, tick]);
  const orphan = missing.find((p) => p.bike === archived);
  const id = orphan?.bike ?? bike?.id;
  return <div class="bp">
    {!!missing.length && <label>{t('Passports without a bike profile', 'Pässe ohne Fahrradprofil')}
      <select value={orphan?.bike ?? ''} onChange={(e) => select(e.currentTarget.value)}>
        <option value="">{t('Current selection', 'Aktuelle Auswahl')}</option>
        {missing.map((p) => <option key={p.bike} value={p.bike}>{[p.name, p.serial].filter(Boolean).join(' · ')}</option>)}
      </select>
    </label>}
    {!id ? <div class="bp-box">
      <h3>{t('Your bike passport', 'Dein Fahrradpass')}</h3>
      <p>{t('Keep your frame number, photos and receipt together in case of theft.',
        'Sichere Rahmennummer, Fotos und Kaufbeleg für den Fall eines Diebstahls.')}</p>
      {ids.length ? <p>{t('Choose a bike above.', 'Wähle oben ein Fahrrad aus.')}</p> :
        <a class="btn btn-primary" href={bikeDetailsHref('new', 'care')}>{t('Add a bike', 'Fahrrad anlegen')}</a>}
    </div> : <RecordView key={id} {...props} bike={orphan ? null : bike} id={id} refresh={refresh} />}
  </div>;
}

function RecordView({ bike, id, now, de, mileage, refresh }: Props & { id: string; refresh: () => void }) {
  const { log, today, failed, retry } = useService(id, now);
  const [saved, show] = useState<Passport | null>();
  const [draft, edit] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [remove, setRemove] = useState<Passport>();
  const [preview, setPreview] = useState(false);
  const [purchase, include] = useState(false);
  const [error, fail] = useState('');
  const [notice, tell] = useState('');
  const [broken, setBroken] = useState(false);
  const [tick, load] = useState(0);
  const sheet = useRef<HTMLElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const t: Text = (en, german) => de ? german : en;
  const locale = de ? 'de-DE' : 'en-GB';
  const date = (s: string) => new Date(s + 'T12:00:00').toLocaleDateString(locale);
  const euro = (n: number) => (n / 100).toLocaleString(locale, { style: 'currency', currency: 'EUR' });
  const reload = () => load((n) => n + 1);
  useEffect(() => {
    let active = true;
    const stop = onChanged((key) => { if (key === 'profile' || key === 'all') reload(); });
    void readPass(id).then((p) => {
      if (active) { show(p); setBroken(false); }
    }, () => { if (active) setBroken(true); });
    return () => { active = false; stop(); };
  }, [id, tick]);

  if (broken || failed) return <button class="btn" onClick={() => { reload(); retry(); }}>{t('Try again', 'Erneut versuchen')}</button>;
  if (saved === undefined || log === undefined || (!saved && !bike)) return <p>…</p>;
  const p = saved ?? newPass(bike!, log);
  const km = log?.km ?? null;
  const stats = costs(p, km);
  const left = warranty(p.until, today);
  const profile = spares(bike, t);
  const parts = profile.map(({ name, spec }) => name + ' · ' + spec);
  const checks = p.parts.filter((part) => remaining(part, km) === 0).length;
  const warrantyLine = left === null ? '' : left < 0 ? t('Warranty ended ', 'Garantie abgelaufen am ') + date(p.until)
    : left === 0 ? t('Warranty ends today', 'Garantie endet heute') :
      t('Warranty until ', 'Garantie bis ') + date(p.until) + (left <= 30 ? ' · ' + left + (left === 1 ? t(' day left', ' Tag übrig') : t(' days left', ' Tage übrig')) : '');
  function view(d?: Draft, print = false) {
    fail(''); tell(''); edit(d); setRemove(undefined); setPreview(print); include(false);
    requestAnimationFrame(() => { top.current?.focus({ preventScroll: true }); top.current?.scrollIntoView({ block: d || print ? 'start' : 'nearest' }); });
  }
  const start = (page: Draft['page'], index?: number) => view({ page, index, original: saved, pass: bike ? { ...p, name: bike.name } : p });
  async function save(change: Passport | null) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await savePass(draft ? draft.original : remove ?? null, change);
      show(result);
      view();
      tell(result ? t('Saved on this device.', 'Auf diesem Gerät gespeichert.') : t('Passport deleted.', 'Pass gelöscht.'));
      refresh();
    } catch (e) {
      fail(e instanceof NewerDataError ? t('This passport has changed. Cancel and reopen it.', 'Der Pass hat sich geändert. Brich ab und öffne ihn erneut.') :
        t('Could not save. Check the entries and free space.', 'Speichern fehlgeschlagen. Prüfe Angaben und Speicherplatz.'));
      reload();
    } finally { setBusy(false); }
  }
  function download() {
    if (!sheet.current) return;
    const html = '<!doctype html><html lang="' + (de ? 'de' : 'en') + printHead +
      '<body>' + sheet.current.outerHTML + '</body></html>';
    const link = document.createElement('a');
    link.download = 'Wayfinch-' + t('bike-passport', 'Fahrradpass') + '.html';
    link.href = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }
  const name = bike?.name ?? p.name;
  const serial = t('Frame number', 'Rahmennummer');
  const label = t('Bike passport', 'Fahrradpass');
  const buy = t('Purchase & warranty', 'Kauf & Garantie');
  const title = t('Components & spares', 'Bauteile & Ersatzteile');
  const info = <>
    {p.bought && <p>{t('Purchased on ', 'Gekauft am ')}{date(p.bought)}</p>}
    {p.shop && <p>{p.shop}</p>}
    {p.price !== null && <p>{t('Purchase price', 'Kaufpreis')} · {euro(p.price)}</p>}
    {warrantyLine && <p>{warrantyLine}</p>}
  </>;
  const picture = (src: string, i: number) => <img key={i} src={src} alt={t('Bike photo ', 'Fahrradfoto ') + (i + 1)} />;
  const proof = p.receipt && <img class="bp-proof" src={p.receipt} alt={t('Receipt', 'Kaufbeleg')} />;
  const close = () => view();
  return <div ref={top} tabIndex={-1} class="bp-body">
    {notice && <small role="status">{notice}</small>}
    {draft ? <PassEditor {...{ draft, today, de, busy }} save={(next) => void save(next)} cancel={close} /> :
      preview && saved ? <div class="bp-box">
        <h3>{t('Theft or insurance', 'Diebstahl oder Versicherung')}</h3>
        <p>{t('Only the preview below goes into the file. Keep it private.', 'Nur die Vorschau unten kommt in die Datei. Bewahre sie privat auf.')}</p>
        <label class="bp-check"><input type="checkbox" checked={purchase} onChange={(e) => include(e.currentTarget.checked)} />
          {t('Include purchase details and receipt', 'Kaufdaten und Beleg einschließen')}</label>
        <div class="bp-actions">
          <button class="btn btn-primary" onClick={() => window.print()}>{t('Print / PDF', 'Drucken / PDF')}</button>
          <button class="btn" onClick={download}>{t('Save HTML', 'HTML speichern')}</button>
          <button class="btn linky" onClick={close}>{t('Back', 'Zurück')}</button>
        </div>
        <article class="bp-sheet" ref={sheet}>
          <b>Wayfinch · {label} · {date(today)}</b>
          <h2>{name}</h2>
          {p.model && <p>{p.model}</p>}
          <p>{serial} · <strong>{p.serial || '—'}</strong></p>
          {p.features && <p>{p.features}</p>}
          {p.photos.map(picture)}
          {(parts.length > 0 || p.parts.length > 0) && <><h2>{t('Components', 'Bauteile')}</h2>
            <ul>{[...parts, ...p.parts.map((a) => a.name)].map((s) => <li>{s}</li>)}</ul></>}
          {purchase && <><h2>{buy}</h2>{info}{proof}</>}
        </article>
      </div> : !saved ? <div class="bp-box">
        <h3>{name}</h3>
        <p>{t('Keep your frame number and photos handy in case of theft. Add purchase details and maintenance later.', 'Halte Rahmennummer und Fotos für den Diebstahlfall bereit. Kaufdaten und Wartungen kannst du später ergänzen.')}</p>
        {!!p.history.length && <small>{t('The latest service for each reminder will be included.', 'Die letzte Wartung jeder Erinnerung wird übernommen.')}</small>}
        <button class="btn btn-primary" onClick={() => start('identity')}>{t('Create passport', 'Pass anlegen')}</button>
      </div> : <>
        <section class="bp-card bp-box">
          {p.photos[0] && <img class="bp-cover" src={p.photos[0]} alt={name} />}
          <div class="bp-heading"><strong>{name}</strong>{km !== null && <span>{km} km</span>}</div>
          {p.model && <p>{p.model}</p>}
          <div class="bp-serial"><small>{serial}</small><b>{p.serial || t('Not entered', 'Noch offen')}</b></div>
          {p.features && <p>{p.features}</p>}
          {warrantyLine && <p class={left !== null && left <= 30 ? 'service-due' : 'muted'}>{warrantyLine}</p>}
          <div class="bp-actions">
            <button class="btn" onClick={() => start('identity')}>{t('Edit passport', 'Pass bearbeiten')}</button>
            <button class="btn btn-primary" onClick={() => view(undefined, true)}>{t('Export', 'Exportieren')}</button>
          </div>
        </section>
        <div class="bp-data">
          <details>
            <summary>{buy}{p.receipt && <span>{t('Receipt', 'Beleg')}</span>}</summary>
            {info}
            {p.since !== null && <p>{t('At purchase', 'Beim Kauf')} · {p.since} km</p>}
            {proof}
            <button class="btn" onClick={() => start('purchase')}>{t('Edit purchase', 'Kaufdaten bearbeiten')}</button>
          </details>
          <details>
            <summary>{title}<span>{p.parts.length + parts.length}</span>
              {!!checks && <strong class="service-due"> · {t('Check now', 'Jetzt prüfen')} ({checks})</strong>}
            </summary>
            {parts.length > 0 && <><small>{t('From your bike profile', 'Aus deinem Fahrradprofil')}</small>
              {parts.map((line) => <p>{line}</p>)}</>}
            {p.parts.map((part, i) => {
              const rest = remaining(part, km);
              return <div class="bp-row" key={i}>
                <b>{part.name}</b>
                {part.spare && <p>{t('Spare', 'Ersatz')} · {part.spare}</p>}
                {part.fitted !== null && <small>{t('Fitted at ', 'Einbau bei ')}{part.fitted} km</small>}
                {part.interval && <p class={rest === 0 ? 'service-due' : ''}>{rest === null ? t('Check odometer', 'Kilometerstand prüfen')
                  : rest ? t('Check in ', 'Prüfen in ') + rest + ' km' : t('Check now', 'Jetzt prüfen')}</p>}
                <button class="btn" onClick={() => start('part', i)}>{t('Edit', 'Bearbeiten')}</button>
              </div>;
            })}
            <Compare t={t} parts={[...profile, ...p.parts.filter((part) => part.spare).map((part) => ({ name: part.name, spec: part.spare }))]} />
            <button class="btn" onClick={() => start('part')}>{t('Add component', 'Bauteil hinzufügen')}</button>
            <small>{t('Record spares you know fit. Intervals are your own estimates.', 'Trage selbst ein, welcher Ersatz passt. Die Prüfintervalle legst du fest.')}</small>
          </details>
          <details>
            <summary>{t('Service history', 'Wartungsverlauf')}<span>{p.history.length}</span></summary>
            <button class="btn" onClick={() => start('work')}>{t('Log maintenance', 'Wartung eintragen')}</button>
            <small>{t('“Done today” in Care adds an entry here. Edit it to add costs.', '„Heute erledigt“ in der Pflege fügt hier einen Eintrag hinzu. Beim Bearbeiten kannst du Kosten ergänzen.')}</small>
            {p.history.map((h, i) => ({ h, i })).sort((a, b) => b.h.date.localeCompare(a.h.date) || b.i - a.i).map(({ h, i }) =>
              <div class="bp-row" key={i}><b>{h.name}</b>
                <p>{[date(h.date), h.km !== null && h.km + ' km', h.cost !== null && euro(h.cost)].filter(Boolean).join(' · ')}</p>
                <button class="btn" onClick={() => start('work', i)}>{t('Edit', 'Bearbeiten')}</button>
              </div>)}
          </details>
          <details>
            <summary>{t('Costs', 'Kosten')}{stats.perKm !== null && <span>{euro(stats.perKm)}/km</span>}</summary>
            <p>{t('Logged purchase and maintenance costs', 'Erfasster Kaufpreis und Wartungskosten')} · {stats.total === null ? '—' : euro(stats.total)}</p>
            <p>{stats.perKm !== null ? euro(stats.perKm) + '/km · ' + stats.distance + t(' km since purchase', ' km seit Kauf') :
              t('For cost per km, add costs, the reading at purchase and a higher current reading.', 'Für Kosten pro km brauchst du Kosten, den Stand beim Kauf und einen höheren aktuellen Kilometerstand.')}</p>
          </details>
        </div>
        <div class="bp-actions">
          {bike && <button class="btn" onClick={mileage}>{t('Update mileage', 'Kilometerstand ändern')}</button>}
          <button class="btn linky" onClick={() => setRemove(saved)}>{t('Delete passport', 'Pass löschen')}</button>
        </div>
        {remove && <div class="bp-box">
          <p>{t('Delete this passport, photos, receipt and history? Your bike and reminders stay.', 'Pass mit Fotos, Beleg und Verlauf löschen? Fahrrad und Erinnerungen bleiben erhalten.')}</p>
          <div class="bp-actions">
            <button class="btn" disabled={busy} onClick={() => void save(null)}>{t('Confirm deletion', 'Löschen bestätigen')}</button>
            <button class="btn" disabled={busy} onClick={close}>{t('Cancel', 'Abbrechen')}</button>
          </div>
        </div>}
      </>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
