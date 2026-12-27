import { useState } from 'preact/hooks';
import { effectiveVolume, normalName, validUse, type Gear, type Kit } from '../../core/gear/library.ts';
import { newest, recap, sameTrip, type Outcome, type Review, type ReviewRow } from '../../core/gear/reviews.ts';
import { decimal } from './editor.tsx';
import type { ReviewSeed } from './review-seed.ts';

type Candidate = Omit<ReviewRow, 'outcome'>;
type Props = {
  de: boolean; items: Gear[]; packed: Kit[]; reviews: Review[]; seed: ReviewSeed | null;
  today: string; save: (reviews: Review[]) => boolean; done: (id: string) => void; editing?: Review;
};
const keyOf = (item: Candidate) => item.gearId ? 'item:' + item.gearId : 'name:' + normalName(item.name);
const dateText = (date: string, de: boolean) => new Date(date + 'T12:00:00').toLocaleDateString(de ? 'de-DE' : 'en-GB', { dateStyle: 'medium' });
const label = (de: boolean) => ({
  used: de ? 'Benutzt' : 'Used', unused: de ? 'Unbenutzt' : 'Unused',
  leave: de ? 'Nächstes Mal zu Hause lassen' : 'Leave at home next time', missing: de ? 'Gefehlt' : 'Missing',
});

function counts(totals: ReturnType<typeof recap>, de: boolean) {
  const { used, unused, missing } = totals;
  return de ? used + ' benutzt · ' + unused + ' unbenutzt · ' + missing.length + (missing.length === 1 ? ' fehlt' : ' fehlen')
    : used + ' used · ' + unused + ' unused · ' + missing.length + ' missing';
}

function Savings({ review, de }: { review: Review; de: boolean }) {
  const sums = recap(review);
  return <div class="gl-recap">
    {sums.leave.length > 0 && <>
      <strong>{de ? 'Nächstes Mal weglassen' : 'Leave behind next time'}</strong>
      <p>{sums.leave.join(', ')}</p>
      {!!sums.measured && <strong class="gl-taken">{de ? 'Mögliche Ersparnis' : 'Potential saving'} · {decimal(sums.kg, de)} kg · {decimal(sums.litres, de)} L</strong>}
      {sums.measured < sums.leave.length && <small>{de ? 'Für einige Stücke fehlen Maße. Sie sind nicht eingerechnet.' : 'Items without measurements are excluded.'}</small>}
    </>}
    {!!sums.missing.length && <><strong>{de ? 'Nächstes Mal mitnehmen' : 'Pack next time'}</strong><p>{sums.missing.join(', ')}</p></>}
  </div>;
}

export function Reviews({ reviews, de, edit, save, expanded }: Pick<Props, 'reviews' | 'de' | 'save'> & {
  edit: (review?: Review) => void; expanded: string;
}) {
  const [remove, setRemove] = useState('');
  const t = label(de);
  return <>
    <button class="gl-primary" onClick={() => edit()}>{de ? '+ Tour auswerten' : '+ Review a trip'}</button>
    {!reviews.length && <p>{de ? 'Was hast du benutzt? Was hat gefehlt? Halte es für die nächste Tour fest.' : 'Record what you used and what you missed for your next trip.'}</p>}
    {[...reviews].sort(newest).map(r => {
      const totals = recap(r);
      return <details key={r.id} class="gl-report" open={r.id === expanded}>
        <summary>{r.trip} · {dateText(r.date, de)}
          <small>{counts(totals, de)}</small>
        </summary>
        <Savings review={r} de={de} />
        {(['used', 'unused'] as const).map(value => {
          const names = r.rows.filter(row => row.outcome === value || value === 'unused' && row.outcome === 'leave').map(row => row.name);
          return !!names.length && <p key={value}><strong>{t[value]}</strong>{names.join(', ')}</p>;
        })}
        {r.notes && <p class="gl-review-note">{r.notes}</p>}
        {remove === r.id ? <>
          <p>{de ? 'Diese Auswertung und die zugehörigen Nutzungen löschen?' : 'Delete this review and the uses it recorded?'}</p>
          <div class="gl-two">
            <button onClick={() => setRemove('')}>{de ? 'Abbrechen' : 'Cancel'}</button>
            <button class="gl-warn" onClick={() => { if (save(reviews.filter(v => v.id !== r.id))) setRemove(''); }}>{de ? 'Löschen' : 'Delete'}</button>
          </div>
        </> : <div class="gl-two">
          <button onClick={() => edit(r)}>{de ? 'Bearbeiten' : 'Edit'}</button>
          <button class="gl-warn" onClick={() => setRemove(r.id)}>{de ? 'Löschen' : 'Delete'}</button>
        </div>}
      </details>;
    })}
  </>;
}

function choices(items: Gear[], packed: Kit[], seed: ReviewSeed | null) {
  const gear: Candidate[] = items.map(i => ({ gearId: i.id, name: i.name, kg: i.kg, litres: effectiveVolume(i) }));
  const byName = (name: string) => gear.filter(i => normalName(i.name) === normalName(name));
  const plan: Candidate[] = packed.map(k => {
    const matches = items.filter(i => i.origin ? i.origin === k.id : normalName(i.name) === normalName(k.name) && i.cat === k.cat);
    const same = matches.filter(i => i.kg === k.kg && effectiveVolume(i) === k.L && i.rigid === (k.rigid ?? 0));
    return { gearId: same.length === 1 ? same[0]!.id : null, name: k.name, kg: k.kg, litres: k.L };
  });
  const checked = (seed?.checked ?? []).map(name => {
    const matches = byName(name);
    return matches.length === 1 ? matches[0]! : { gearId: null, name, kg: null, litres: null };
  });
  return { gear, plan, checked };
}

export function ReviewEditor({ de, seed, editing, done, save, reviews, items, packed, today }: Props) {
  const t = label(de);
  const [groups] = useState(() => choices(items, packed, seed));
  const [tabs] = useState(() => [
    { title: de ? 'Bewertet' : 'Reviewed', list: editing?.rows ?? [] },
    { title: de ? 'Tour-Packliste' : 'Trip checklist', list: groups.checked },
    { title: de ? 'Meine Ausrüstung' : 'My gear', list: groups.gear },
    { title: de ? 'Aktueller Packplan' : 'Current bag plan', list: groups.plan },
  ].filter(g => g.list.length));
  const [tab, change] = useState(0);
  const [q, search] = useState('');
  const [shown, show] = useState(5);
  const [rows, setRows] = useState(editing?.rows ?? []);
  const [extra, setExtra] = useState('');
  const [problem, warn] = useState('');
  const [trip, name] = useState(editing?.trip ?? seed?.trip ?? '');
  const [date, setDate] = useState(editing?.date ?? (seed?.date && seed.date <= today ? seed.date : today));
  const [notes, note] = useState(editing?.notes ?? '');
  const [id] = useState(() => editing?.id ?? crypto.randomUUID());
  const draft: Review = { id, trip: trip.trim(), date, notes: notes.trim(), rows };
  const answered = (i: Candidate) => rows.find(r => keyOf(r) === keyOf(i));
  function mark(i: Candidate, value?: Outcome) {
    warn('');
    const other = rows.filter(r => keyOf(r) !== keyOf(i));
    if (value && other.some(r => normalName(r.name) === normalName(i.name))) {
      warn(de ? 'Diesen Namen hast du schon bewertet. Ändere zuerst die vorige Auswahl.' : 'Already reviewed by name. Change your earlier choice first.');
      return;
    }
    const original = editing?.rows.find(r => keyOf(r) === keyOf(i)) ?? i;
    setRows(value ? [...other, { ...original, outcome: value }] : other);
  }
  function submit() {
    if (!validUse(draft) || date > today) return warn(de ? 'Tourname und Datum bis heute eingeben.' : 'Enter a trip name and a date up to today.');
    if (extra.trim()) return warn(de ? 'Füge den neuen Gegenstand hinzu oder leere das Feld.' : 'Add the new item or clear the field.');
    if (!rows.length) return warn(de ? 'Bewerte mindestens einen Gegenstand.' : 'Review at least one item.');
    if (reviews.some(r => r.id !== id && sameTrip(r, draft)))
      return warn(de ? 'Diese Tour ist bereits ausgewertet. Öffne sie zum Bearbeiten.' : 'This trip already has a review. Open it to edit.');
    if (save([draft, ...reviews.filter(r => r.id !== id)])) done(id);
  }
  const visible = new Map((tabs[tab]?.list ?? []).map(i => [keyOf(i), i]));
  const filtered = [...visible.values()].filter(i => normalName(i.name).includes(normalName(q)));
  // A rider can also rate something they never entered in either planner.
  if (!filtered.length && q.trim()) {
    const found = groups.gear.find(i => normalName(i.name) === normalName(q));
    const candidate = found ?? { gearId: null, name: q.trim(), kg: null, litres: null };
    visible.set(keyOf(candidate), candidate);
    filtered.push(candidate);
  }
  const other = rows.filter(r => !visible.has(keyOf(r)));
  const totals = recap(draft);
  function add() {
    const value = extra.trim();
    if (!value) return;
    if (rows.some(r => normalName(r.name) === normalName(value))) {
      warn(de ? 'Gegenstand schon bewertet.' : 'Already reviewed.');
      return;
    }
    const match = groups.gear.filter(i => normalName(i.name) === normalName(value));
    mark(match.length === 1 ? match[0]! : { gearId: null, name: value, kg: null, litres: null }, 'missing');
    setExtra('');
  }
  return <div class="gl-stack gl-review">
    <label>{de ? 'Tourname' : 'Trip name'}<input value={trip} maxLength={100} onInput={e => name(e.currentTarget.value)} /></label>
    <label>{de ? 'Tourdatum' : 'Trip date'}<input type="date" value={date} max={today} onInput={e => setDate(e.currentTarget.value)} /></label>
    <div class="gl-stack gl-missing">
      <form class="gl-extra" onSubmit={e => { e.preventDefault(); add(); }}>
        <label>{de ? 'Was hat gefehlt?' : 'What was missing?'}<input maxLength={80} value={extra} placeholder={de ? 'z. B. Ohrstöpsel' : 'e.g. Earplugs'} onInput={e => setExtra(e.currentTarget.value)} /></label>
        <button aria-label={de ? 'Fehlenden Gegenstand hinzufügen' : 'Add missing item'} disabled={!extra.trim()}>+</button>
      </form>
      {other.map(row => <div class="gl-row" key={keyOf(row)}>
        <span>{row.name}<small>{t[row.outcome]}</small></span>
        <button aria-label={(de ? 'Bewertung entfernen ' : 'Clear answer ') + row.name} onClick={() => mark(row)}>×</button>
      </div>)}
    </div>
    <>
      {!!tabs.length && <label>{de ? 'Was hast du gebraucht?' : 'What did you use?'}
        <select value={tab} onChange={e => { change(Number(e.currentTarget.value)); search(''); show(5); }}>
          {tabs.map((g, index) => <option key={index} value={index}>{g.title} ({g.list.length})</option>)}
        </select>
      </label>}
      <small>{de ? 'Du kannst Dinge überspringen oder eigene ergänzen.' : 'Skip items or enter your own.'}</small>
      <input type="search" maxLength={100} aria-label={de ? 'Gegenstand suchen oder ergänzen' : 'Find or enter an item'}
        value={q} placeholder={de ? 'Suchen oder ergänzen' : 'Find or enter an item'} onInput={e => { search(e.currentTarget.value); show(5); }} />
      <div class="gl-answers">
        {filtered.slice(0, shown).map(i => {
          const current = answered(i)?.outcome;
          return <div role="group" aria-label={i.name} key={keyOf(i)} class="gl-answer">
            <strong>{i.name}</strong>
            <div class="gl-rate">
              {(['used', 'unused', 'missing'] as const).map(v => {
                const pressed = current === v || v === 'unused' && current === 'leave';
                return <button key={v} aria-pressed={pressed} onClick={() => mark(i, pressed ? undefined : v)}>{t[v]}</button>;
              })}
            </div>
            {(current === 'unused' || current === 'leave') && <label class="gl-omit">
              <input type="checkbox" checked={current === 'leave'} onChange={e => mark(i, e.currentTarget.checked ? 'leave' : 'unused')} />
              {t.leave}
            </label>}
          </div>;
        })}
      </div>
      {filtered.length > shown && <button onClick={() => show(shown + 10)}>
        {de ? 'Weitere anzeigen' : 'Show more'} · {filtered.length - shown}
      </button>}
    </>
    <label>{de ? 'Notiz fürs nächste Mal' : 'Note for next time'}<textarea maxLength={500} value={notes} onInput={e => note(e.currentTarget.value)} /></label>
    <Savings review={draft} de={de} />
    <small>{de ? 'Bleibt bei deiner Ausrüstung und in deiner persönlichen Sicherung.' : 'Kept with your gear and in your personal backup.'}</small>
    <div class="gl-bottom gl-stack">
      {problem && <p role="alert">{problem}</p>}
      <small role="status">{counts(totals, de)}</small>
      <button class="gl-primary" onClick={submit}>{de ? 'Auswertung speichern' : 'Save review'}</button>
    </div>
  </div>;
}
