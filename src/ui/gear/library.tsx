import { render } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import {
  blankItem, categories, decodeLibrary, effectiveVolume, libraryKey, normalName, planMatches, validUse,
  type Gear, type Kit, type Plan,
} from '../../core/gear/library.ts';
import { historyFor, sameTrip, type Review } from '../../core/gear/reviews.ts';
import { ReviewEditor, Reviews } from './reviews.tsx';
import { takeReview } from './review-seed.ts';
import { decimal, Editor, labels } from './editor.tsx';
import { read, restore, write, type Snapshot, type StorageHost } from './storage.ts';

type Source = Kit & { selected: boolean; added: boolean; original: string; blocked: string };
type Host = StorageHost & {
  de: boolean; startReview: boolean; kit: Source[]; defaults: Kit[]; plans: Plan[]; bikes: string[];
  apply: (item: Kit, existing?: string) => boolean;
  count: (n: number) => void;
};
const icons = {
  Sleep: 'M2 20 12 4l10 16H2Zm6 0 4-7 4 7',
  Wear: 'm8 3-6 4 3 5 2-1v10h10V11l2 1 3-5-6-4a4 4 0 0 1-8 0Z',
  Cook: 'M5 10h14v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-8Zm-3 3h3m14 0h3M8 3v3m4-4v4m4-3v3',
  Repair: 'M21 5a6 6 0 0 1-7 8l-8 8a2 2 0 0 1-3-3l8-8a6 6 0 0 1 8-7l-4 4 2 2 4-4Z',
  Power: 'M14 2 4 14h7l-1 8 10-12h-7l1-8Z',
  Person: 'M9 5V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1M5 21V10a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v11H5Zm3 0v-7h8v7M10 9h4',
};
function Icon({ item }: { item: Pick<Gear, 'cat'> & { photo?: string } }) {
  return item.photo ? <img alt="" src={item.photo} loading="lazy" /> :
    <span class="gl-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d={icons[item.cat]} /></svg></span>;
}
const measures = (i: Pick<Kit, 'kg' | 'L' | 'rigid'>, de: boolean) =>
  decimal(i.kg, de) + ' kg · ' + decimal(i.L, de) + ' L' + (i.rigid ? ' · ' + decimal(i.rigid, de) + ' cm' : '');
const toKit = (i: Gear): Kit => ({ id: i.origin, name: i.name, cat: i.cat, kg: i.kg, L: effectiveVolume(i), rigid: i.rigid });
const findKit = (i: Gear, kit: Source[]) => kit.find(k => k.id === i.origin && !k.added)
  ?? kit.find(k => normalName(k.name) === normalName(i.name) || normalName(k.original) === normalName(i.name));
const same = (i: Gear, k: Kit) => k.kg === i.kg && k.L === effectiveVolume(i) && (k.rigid || 0) === i.rigid;
const today = () => {
  const d = new Date();
  return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

function Unused({ item, reviews, de }: { item: Gear; reviews: Review[]; de: boolean }) {
  const { unused } = historyFor(item, reviews);
  return unused < 2 ? null : <small>{unused}× {de ? 'in Folge unbenutzt' : 'unused in a row'}</small>;
}

function Detail({ item, host, update, reviews, open }: {
  item: Gear; host: Host; update: (i: Gear) => boolean; reviews: Review[]; open: (id: string) => void;
}) {
  const { de } = host;
  const t = labels(de);
  const { uses, unused } = historyFor(item, reviews);
  const plans = host.plans.filter(p => planMatches(item, p, host.defaults));
  const [invalid, setInvalid] = useState(false);
  const lines = [
    [de ? 'Hersteller' : 'Brand', item.maker],
    [de ? 'Volumen' : 'Volume', item.actual !== null && decimal(item.litres, de) + ' L'],
    [de ? 'Gemessen' : 'Measured', item.actual !== null && decimal(item.actual, de) + ' L'],
    [de ? 'Zustand' : 'Condition', item.condition && t[item.condition]],
    [de ? 'Saison' : 'Seasons', item.seasons.map(s => t[s]).join(', ')],
    [de ? 'Passende Räder' : 'Fits', item.bikes],
    [de ? 'Gekauft' : 'Purchased', [item.year, item.price !== null && decimal(item.price, de) + ' €'].filter(Boolean).join(' · ')],
    [de ? 'Notizen' : 'Notes', item.notes],
  ].filter(([, value]) => value);
  return <>
    <div class="gl-bar gl-detail"><Icon item={item} /><div>{t[item.cat]}<strong>{measures(toKit(item), de)}</strong></div></div>
    {!!lines.length && <dl>{lines.map(([label, value]) => <div key={String(label)}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    <details>
      <summary>{de ? 'Passende Packpläne' : 'Matching plans'} · {plans.length}</summary>
      <p>{de ? 'Gespeicherte Pläne mit diesem Gegenstand und denselben Maßen.' : 'Saved plans with this item and matching measurements.'}</p>
      {plans.map((p, index) => <strong key={index}>{p.name}</strong>)}
    </details>
    {!!unused && <p class="gl-recap">{de ? 'Zuletzt unbenutzt auf ' + unused + (unused === 1 ? ' Tour.' : ' Touren.')
      : 'Unused on the last ' + unused + (unused === 1 ? ' reviewed trip.' : ' reviewed trips.')}</p>}
    <details>
      <summary>{de ? 'Tatsächlich benutzt' : 'Actually used'} · {uses.length}</summary>
      {uses.filter(u => !item.uses.some(manual => sameTrip(u, manual))).map(use => {
        const review = reviews.find(r => sameTrip(r, use) && r.rows.some(row => row.gearId === item.id && row.outcome === 'used'))!;
        return <div key={review.id} class="gl-row">
          <div><strong>{use.trip}</strong><small>{use.date}</small></div>
          <button onClick={() => open(review.id)}>{de ? 'Auswertung' : 'Review'}</button>
        </div>;
      })}
      {item.uses.map((use) => <div class="gl-row" key={use.date + use.trip}>
        <div><strong>{use.trip}</strong><small>{use.date}</small></div>
        <button aria-label={(de ? 'Eintrag entfernen ' : 'Remove entry ') + use.trip}
          onClick={() => update({ ...item, uses: item.uses.filter(u => u !== use) })}>×</button>
      </div>)}
      {item.uses.length < 100 && <form class="gl-stack" onSubmit={e => {
        e.preventDefault();
        const form = e.currentTarget;
        const fields = new FormData(form);
        const use = { date: String(fields.get('date')), trip: String(fields.get('trip')).trim() };
        const bad = !validUse(use) || use.date > today() || uses.some(u => sameTrip(u, use));
        setInvalid(bad);
        if (!bad && update({ ...item, uses: [use, ...item.uses] })) form.reset();
      }}>
        <label>{de ? 'Auf welcher Tour?' : 'Which trip?'}<input name="trip" maxLength={100} required /></label>
        <label>{de ? 'Datum' : 'Date'}<input name="date" type="date" defaultValue={today()} max={today()} required /></label>
        {invalid && <p role="alert">{de ? 'Prüfe Tour und Datum. Jeder Eintrag zählt nur einmal.' : 'Check trip and date. Each entry counts once.'}</p>}
        <button>{de ? 'Nutzung eintragen' : 'Log use'}</button>
      </form>}
    </details>
  </>;
}

type Screen = 'reviews' | 'review' | 'list' | 'pick' | 'detail' | 'edit' | 'delete' | 'replace';
function LibraryView({ dialog, host, initial }: { dialog: HTMLDialogElement; host: Host; initial: Snapshot | null }) {
  const { de, kit } = host;
  const t = labels(de);
  const [snapshot, setSnapshot] = useState(initial);
  const [screen, setScreen] = useState<Screen>(host.startReview ? 'review' : 'list');
  const [seed, setSeed] = useState(() => host.startReview ? takeReview() : null);
  const [editing, setEditing] = useState<Review | undefined>(() =>
    seed && validUse({ date: seed.date, trip: seed.trip }) ? initial?.library.reviews?.find(r => sameTrip(r, seed)) : undefined);
  const [expanded, expand] = useState('');
  const reviews = snapshot?.library.reviews ?? [];
  const packed = kit.filter(k => k.selected && !k.blocked);
  const [query, search] = useState('');
  const [filter, setFilter] = useState('');
  const [id, select] = useState('');
  const [draft, setDraft] = useState<Gear | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const title = useRef<HTMLHeadingElement>(null);
  const items = snapshot?.library.items ?? [];
  const item = items.find(i => i.id === id);
  const picking = screen === 'pick';
  const listing = screen === 'list' || picking;
  const selected = item && findKit(item, kit);
  const navigate = (next: Screen) => {
    setScreen(next); setNotice(''); setError('');
    if (picking || next === 'pick') { search(''); setFilter(''); }
  };
  const back = () => navigate(screen === 'review' ? 'reviews' : screen === 'delete' || screen === 'replace' || (screen === 'edit' && item) ? 'detail' : 'list');
  const details = (i: Gear) => { select(i.id); navigate('detail'); };
  const edit = (i: Gear) => { select(i.id); setDraft(i); navigate('edit'); };
  useLayoutEffect(() => {
    if (screen === 'review' || screen === 'reviews') dialog.returnValue = 'review';
    dialog.scrollTop = 0;
    title.current?.focus({ preventScroll: true });
  }, [dialog, screen]);
  const openReview = (id: string) => { expand(id); navigate('reviews'); };
  function persist(next: Gear[], history = reviews) {
    if (!snapshot) return false;
    // A deleted item's historical measurements stay in the review, detached from the library.
    const ids = new Set(next.map(i => i.id));
    const retained = history.map(r => ({ ...r, rows: r.rows.map(row =>
      row.gearId && !ids.has(row.gearId) ? { ...row, gearId: null } : row) }));
    const saved = write(host, snapshot, { version: 1, items: next, reviews: retained });
    if (typeof saved === 'string') {
      setError(saved === 'stale' ? (de ? 'Daten geändert. Bitte schließe die Bibliothek und öffne sie erneut.' : 'Data changed. Close and reopen My gear.')
        : (de ? 'Nicht gespeichert. Speicherplatz oder Limit erreicht. Entferne ein Foto oder einen Eintrag.' : 'Not saved. Storage or library limit reached. Remove a photo or item.'));
      return false;
    }
    setSnapshot(saved); setError(''); host.count(next.length);
    return true;
  }
  const update = (i: Gear) => persist(items.map(old => old.id === i.id ? i : old));
  function apply(i: Gear, confirmed = false) {
    const k = findKit(i, kit);
    if (k?.blocked) { setError(k.blocked); return; }
    if (k && k.cat !== i.cat) { setError(de ? 'Name in anderer Kategorie belegt. Bitte benenne den Gegenstand um.' : 'Name used in another category. Rename the item first.'); return; }
    if (k && !same(i, k) && !confirmed) { select(i.id); navigate('replace'); return; }
    if (host.apply(toKit(i), k?.id)) dialog.close('pack');
    else setError(de ? 'Packplan nicht geändert. Lade die Seite neu und prüfe die Packliste.' : 'Plan unchanged. Reload the page and check the kit list.');
  }
  function take(i: Gear) {
    const k = findKit(i, kit);
    const on = k?.selected && !k.blocked && k.cat === i.cat && same(i, k);
    return on ? <span class="gl-taken">✓ {de ? 'Im Plan' : 'In plan'}</span> :
      <button onClick={() => apply(i)}>{de ? 'Mitnehmen' : 'Pack'}</button>;
  }
  const heading = ({
    reviews: de ? 'Auswertungen' : 'Trip reviews', review: editing ? de ? 'Bearbeiten' : 'Edit review' : de ? 'Tour auswerten' : 'Review trip',
    list: de ? 'Meine Ausrüstung' : 'My gear', pick: de ? 'Aus Packliste' : 'From kit list',
    detail: item?.name, edit: item ? de ? 'Bearbeiten' : 'Edit item' : de ? 'Neuer Gegenstand' : 'New item',
    delete: de ? 'Eintrag löschen?' : 'Delete item?', replace: de ? 'Maße übernehmen?' : 'Use new measurements?',
  })[screen];
  const matches = (i: Gear | Source) => (!filter || i.cat === filter) &&
    normalName(i.name + ('maker' in i ? ' ' + i.maker + ' ' + i.bikes : '')).includes(normalName(query));
  const results = picking ? kit.filter(k => !k.blocked && matches(k)).sort((a, b) => Number(b.selected) - Number(a.selected))
    : items.filter(matches);
  return <>
    <header>
      {screen !== 'list' && <button aria-label={de ? 'Zurück' : 'Back'} onClick={back}>←</button>}
      <h2 id="gl-heading" tabIndex={-1} ref={title}>{heading}</h2>
      <button aria-label={de ? 'Schließen' : 'Close'} onClick={() => dialog.close()}>×</button>
    </header>
    {error && <p role="alert" class="gl-error">{error}</p>}
    <div class="gl-body gl-stack">
      {!snapshot ? <p role="alert">{de ? 'Gespeicherte Ausrüstung nicht lesbar. Die Daten bleiben unverändert.' : 'Cannot read saved gear. Data has been left unchanged.'}</p> :
      screen === 'reviews' ? <Reviews de={de} reviews={reviews} expanded={expanded}
        edit={r => { setSeed(null); setEditing(r); navigate('review'); }} save={next => persist(items, next)} /> :
      screen === 'review' ? <ReviewEditor de={de} reviews={reviews} editing={editing} packed={packed} items={items}
        today={today()} seed={seed} save={next => persist(items, next)} done={openReview} /> :
      listing ? <>
        {!picking && <>
          {!items.length && <div class="gl-empty"><Icon item={{ cat: 'Person' }} />
            <strong>{de ? 'Einmal erfassen, immer wieder einpacken.' : 'Save it once, pack it again.'}</strong>
            <p>{de ? 'Lege etwas neu an oder übernimm einen Gegenstand aus deiner Packliste.' : 'Start from scratch or copy an item from your kit list.'}</p>
          </div>}
          <div class="gl-two">
            <button class="gl-primary" onClick={() => edit(blankItem(crypto.randomUUID()))}>{de ? '+ Neu' : '+ New'}</button>
            <button onClick={() => navigate('pick')}>{de ? 'Aus Packliste' : 'From kit list'}</button>
          </div>
          <button class="gl-review-link" onClick={() => {
            if (reviews.length) openReview('');
            else { setEditing(undefined); navigate('review'); }
          }}>
            <span>{reviews.length ? (de ? 'Tourauswertungen' : 'Trip reviews') + ' · ' + reviews.length :
              de ? 'Tour auswerten' : 'Review a trip'}</span><span aria-hidden="true">→</span>
          </button>
          {notice && <small role="status">{notice}</small>}
        </>}
        {(picking || !!items.length) && <>
          <div class="gl-two">
            <input type="search" aria-label={de ? 'Suchen' : 'Search'} placeholder={de ? 'Suchen' : 'Search'} value={query} onInput={e => search(e.currentTarget.value)} />
            <select aria-label={de ? 'Kategorie' : 'Category'} value={filter} onChange={e => setFilter(e.currentTarget.value)}>
              <option value="">{de ? 'Alle' : 'All'}</option>
              {categories.map(c => <option value={c} key={c}>{t[c]}</option>)}
            </select>
          </div>
          {!results.length && <p>{de ? 'Keine Treffer. Ändere Suche oder Kategorie.' : 'No results. Try a different name or category.'}</p>}
          <div>{results.map(i => 'selected' in i ?
            <button class="gl-row gl-open" key={i.id} onClick={() => edit({ ...blankItem(crypto.randomUUID()), name: i.name,
              cat: i.cat, kg: i.kg, litres: i.L, rigid: i.rigid ?? 0, origin: i.added ? '' : i.id })}>
              <Icon item={i} /><span><strong>{i.name}</strong><small>{measures(i, de)}</small></span>
              {i.selected && <span class="gl-taken">✓ {de ? 'Im Plan' : 'In plan'}</span>}
            </button> :
            <div class="gl-row" key={i.id}>
              <button class="gl-open" onClick={() => details(i)}><Icon item={i} />
                <span><strong>{i.name}</strong><small>{measures(toKit(i), de)}</small>
                  {reviews.length > 0 && <Unused item={i} de={de} reviews={reviews} />}
                  {i.condition === 'check' && <small class="gl-warn">{t.check}</small>}</span>
              </button>{take(i)}
            </div>)}</div>
        </>}
      </> : screen === 'edit' && draft ? <Editor initial={draft} items={items} de={de} bikes={host.bikes} cancel={back}
        save={i => {
          if (!(item ? update(i) : persist([i, ...items]))) return;
          search(''); setFilter(''); navigate('list');
          setNotice(de ? 'Gespeichert. Dein Packplan bleibt unverändert.' : 'Saved. Your plan stays as it was.');
        }} /> : item && <>
        {screen === 'detail' ? <>
          <Detail item={item} host={host} update={update} reviews={reviews} open={openReview} />
          <div class="gl-bar">
            {take(item)}
            <button class="gl-primary" onClick={() => edit(item)}>{de ? 'Bearbeiten' : 'Edit'}</button>
            <button class="gl-warn" onClick={() => navigate('delete')}>{de ? 'Löschen' : 'Delete'}</button>
          </div>
        </> : screen === 'delete' ? <>
          <p>{item.name} · {de ? 'Nur aus deiner Ausrüstung entfernen? Deine Packpläne bleiben erhalten.' : 'Remove from My gear? Your plans will stay as they are.'}</p>
          <div class="gl-two"><button onClick={back}>{de ? 'Abbrechen' : 'Cancel'}</button>
            <button class="gl-warn" onClick={() => { if (persist(items.filter(i => i.id !== id))) navigate('list'); }}>{de ? 'Löschen' : 'Delete'}</button>
          </div>
        </> : selected && <>
          <strong>{item.name}</strong>
          <p>{de ? 'Bisher' : 'Current'} · {measures(selected, de)}</p>
          <p>{de ? 'Neu' : 'New'} · {measures(toKit(item), de)}</p>
          <small>{de ? 'Nur der aktuelle Packplan ändert sich. Der Haken für „gepackt“ wird entfernt.' : 'Only the current plan changes. The item will be marked unpacked.'}</small>
          <div class="gl-two"><button onClick={back}>{de ? 'Abbrechen' : 'Cancel'}</button>
            <button class="gl-primary" onClick={() => apply(item, true)}>{de ? 'Übernehmen' : 'Use sizes'}</button></div>
        </>}
      </>}
    </div>
  </>;
}

function open(dialog: HTMLDialogElement, host: Host) {
  let initial: Snapshot | null = null;
  try { initial = read(); } catch { /* Leave unreadable records untouched. */ }
  dialog.returnValue = '';
  dialog.onclose = () => render(null, dialog);
  render(<LibraryView dialog={dialog} initial={initial} host={host} />, dialog);
  dialog.showModal();
}
Object.assign(window, { WayfinchGear: { libraryKey, open, read, restore, decodeLibrary } });
