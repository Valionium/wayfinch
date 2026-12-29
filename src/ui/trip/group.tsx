import { useEffect, useRef, useState } from 'preact/hooks';
import { decodeLibrary, effectiveVolume, libraryKey, normalName } from '../../core/gear/library.ts';
import { distribute, groupOf, loads, withoutRider, type Group } from '../../core/route/group.ts';
import { ridingDaysFor, type Pace } from '../../core/route/stages.ts';
import type { Trip } from '../../core/types.ts';
import { readGroup, saveGroup } from '../../store/trip-library.ts';
import { language, type Translate } from '../language.ts';
import './group.css';

type Props = { say: Translate; trip: Trip; pace: Pace };
type Mode = { kind: 'riders' | 'items' | 'meet'; index?: number };
type Actions = { distribute: () => void; edit: (mode: Mode) => void; update: (g: Group) => void };
const empty: Group = { riders: [], items: [], meet: '' };
const title = 'Group & luggage';
const unassigned = 'Unassigned';
const partName = 'Shared item';
const person = 'Rider name';
const amount = (n: number) => (n / 1000).toLocaleString(language.value);
const eur = (n: number) => (n / 100).toLocaleString(language.value, { style: 'currency', currency: 'EUR' });
export const slowest = (g: Group) => Math.min(...g.riders.map((r) => r.speed));

export function GroupView({ data, say, trip, pace, actions, saving }: Props & { data: Group; actions?: Actions; saving?: boolean }) {
  const { riders, items, meet } = data;
  const rows = loads(data);
  const speed = slowest(data), paid = riders.reduce((n, r) => n + r.paid, 0);
  const names = items.map((item) => normalName(item.name));
  const edit = (kind: Mode['kind'], index?: number, label = 'Edit') => actions &&
    <button class="btn" type="button" onClick={() => actions.edit({ kind, index })}>{say(label)}</button>;
  return <div class="group-plan">
    {!actions && <h2>{say(title)}</h2>}
    {riders.length ? <>
      <div class="group-totals">
        <b>{say('Group size %1 · %2 kg shared', riders.length, amount(items.reduce((n, i) => n + i.grams, 0)))}</b>
        <span>{say('Slowest %1 km/h · riding days ~%2', speed, ridingDaysFor(trip.route, speed, trip.pace ?? pace))}</span>
        {paid > 0 && <span>{say('Split equally · %1', eur(paid))}</span>}
      </div>
      {riders.map((r, i) => {
        const { grams, ml, balance } = rows[i]!;
        const over = grams > r.grams || ml > r.ml;
        return <div class="group-row" key={i} role="group" aria-label={r.name}>
          <div class="group-line"><b>{r.name}</b>{edit('riders', i)}</div>
          <span>{[r.bike, r.speed + ' km/h'].filter(Boolean).join(' · ')}</span>
          <div class="group-meter" data-over={over}>
            <span>{amount(grams)} / {amount(r.grams)} kg</span><span>{amount(ml)} / {amount(r.ml)} L</span>
            <progress aria-label={say('Weight')} max={r.grams || 1} value={grams} />
            <progress aria-label={say('Volume')} max={r.ml || 1} value={ml} />
          </div>
          {over && <strong class="group-warn">{say('Over capacity · move an item')}</strong>}
          {paid > 0 && <span>{say('Paid %1', eur(r.paid))}{balance !== 0 && ' · ' + say(balance > 0 ? 'gets %1' : 'owes %1', eur(Math.abs(balance)))}</span>}
          <span>{items.filter((it) => it.by === i).map((it) => (it.packed ? '✓ ' : '') + it.name).join(' · ')}</span>
        </div>;
      })}
    </> : <p>{say('Add riders and the space left after their own gear. Then divide shared items like a tent or stove.')}</p>}
    {edit('riders', undefined, 'Add rider')}
    {!!riders.length && <>
      <h3 tabIndex={-1}>{say('Shared packing list')}</h3>
      {!!items.length && <div role="status">{saving ? say('Saving') + '…' : say('%1 of %2 packed · %3 unassigned', items.filter((it) => it.packed).length, items.length, items.filter((it) => it.by === null).length)}</div>}
      {edit('items', undefined, 'Add shared item')}
      {actions && items.some((i) => i.by === null) && <button type="button" class="btn btn-primary"
        onClick={actions.distribute}>{say('Distribute unassigned items')}</button>}
      {items.map((it, i) => {
        function change(by: number | null, packed = false) {
          const next = items.slice();
          next[i] = { ...it, by, packed };
          actions?.update({ ...data, items: next });
        }
        return <div key={i} role="group" aria-label={it.name} class="group-row">
          <div class="group-line"><b>{it.name}</b>{edit('items', i)}</div>
          <span>{amount(it.grams)} kg · {amount(it.ml)} L</span>
          {names.indexOf(names[i]!) !== i && <span class="group-warn">{say('Listed twice · need both?')}</span>}
          {actions ? <div class="proposal-fields">
            <label>{say('Carried by')}
              <select value={it.by ?? ''} onChange={(e) => change(e.currentTarget.value === '' ? null : Number(e.currentTarget.value))}>
                <option value="">{say(unassigned)}</option>
                {riders.map((r, n) => <option value={n}>{r.name}</option>)}
              </select>
            </label>
            <label class="group-check"><input type="checkbox" disabled={it.by === null} checked={it.packed}
              onChange={(e) => change(it.by, e.currentTarget.checked)} />{say('Packed')}</label>
          </div> : <strong>{it.by === null ? say(unassigned) : riders[it.by]?.name}{it.packed && ' · ' + say('Packed')}</strong>}
        </div>;
      })}
      {meet && <blockquote>{meet}</blockquote>}
      {edit('meet', undefined, 'Meeting point & breaks')}
    </>}
  </div>;
}

function gear() {
  try {
    return decodeLibrary(JSON.parse(localStorage.getItem(libraryKey) ?? 'null'))?.items.map((it) => ({
      name: it.name, grams: Math.round(it.kg * 1000), ml: Math.round(effectiveVolume(it) * 1000),
    })) ?? [];
  } catch { return []; }
}

function Editor({ mode, data, say, cancel, save }: {
  mode: Mode; data: Group; say: Translate; cancel: () => void; save: (g: Group) => void;
}) {
  const { kind, index } = mode;
  const rider = kind === 'riders';
  const [library] = useState(() => kind === 'items' ? gear() : []);
  const [selected, select] = useState(-1);
  const [remove, confirm] = useState(false);
  const before = index === undefined ? undefined : data.riders[index];
  const initial = rider ? before : library[selected] ?? (index === undefined ? undefined : data.items[index]);
  const input = (key: string, label: string, n?: number, scale = 1000) => <label>{say(label)}
    <input name={key} maxLength={10} required={key !== 'paid'} inputMode="decimal" defaultValue={n === undefined ? '' : String(n / scale).replace('.', language.value === 'de' ? ',' : '.')} /></label>;
  return <form class="group-plan" onSubmit={(e) => {
    e.preventDefault();
    if (remove) return;
    const values = new FormData(e.currentTarget);
    const get = (k: string) => String(values.get(k) ?? '').trim();
    const num = (k: string, scale = 1000) => {
      const s = get(k).replace(',', '.');
      return /^\d+(\.\d{1,3})?$/.test(s) && (s.split('.')[1]?.length ?? 0) <= Math.log10(scale) ? Math.round(Number(s) * scale) : NaN;
    };
    const g = structuredClone(data);
    const fields = { name: get('name'), grams: num('kg'), ml: num('l') };
    if (kind === 'meet') g.meet = get('meet');
    else if (rider) g.riders[index ?? g.riders.length] = { ...fields, bike: get('bike'), speed: num('speed', 1), paid: get('paid') ? num('paid', 100) : 0 };
    else g.items[index ?? g.items.length] = { ...fields, by: index === undefined ? null : g.items[index]!.by, packed: false };
    save(g);
  }}>
    {kind === 'meet' ? <label>{say('Meeting point & breaks')}<textarea name="meet" rows={4} maxLength={300} defaultValue={data.meet} /></label> :
      <>
        {!!library.length && <label>{say('Copy from My gear')}<select value={selected} onChange={(e) => select(Number(e.currentTarget.value))}>
          <option value="-1">{say('Enter manually')}</option>
          {library.map((it, n) => <option value={n}>{it.name}</option>)}
        </select></label>}
        <div key={selected} class="group-plan">
          <label>{say(rider ? person : partName)}<input name="name" required maxLength={100} defaultValue={initial?.name} /></label>
          {rider && <>
            <label>{say('Bike (optional)')}<input name="bike" maxLength={80} defaultValue={before?.bike} /></label>
            {input('speed', 'Flat speed (5–40 km/h)', before?.speed, 1)}
          </>}
          <div class="proposal-fields">
            {input('kg', rider ? 'Free weight (kg)' : 'Weight (kg)', initial?.grams)}
            {input('l', rider ? 'Free space (L)' : 'Volume (L)', initial?.ml)}
          </div>
          {rider && input('paid', 'Paid for the group (€)', before?.paid, 100)}
        </div>
      </>}
    {remove && rider && <p>{say(data.riders.length === 1 ? 'Remove the whole group, including luggage and payments?' : 'Remove this rider and their payment? Their items will be unassigned.')}</p>}
    {!remove && <button class="btn btn-primary">{say('Save')}</button>}
    {index !== undefined && <button type="button" class="btn linky" onClick={() => {
      if (!remove) return confirm(true);
      save(rider ? withoutRider(data, index) : { ...data, items: data.items.filter((_, n) => n !== index) });
    }}>{say(remove ? 'Confirm removal' : 'Remove')}</button>}
    <button type="button" class="btn" onClick={() => remove ? confirm(false) : cancel()}>{say('Cancel')}</button>
  </form>;
}

export function GroupPlanner(props: Props & { received?: Group; saved: () => void; close: () => void; propose: (g: Group) => void }) {
  const { trip, received, say } = props;
  const [group, set] = useState<Group | null | undefined>(received);
  const [mode, edit] = useState<Mode>();
  const [suggestion, suggest] = useState<Group>();
  const [error, fail] = useState('');
  const [busy, lock] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const focus = (list = false) => requestAnimationFrame(() => {
    const target = list ? top.current?.querySelector('h3') : top.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  });
  const problem = say('Plan changed or unavailable. Close and reopen the group.');
  useEffect(() => {
    let active = true;
    if (!received) void readGroup(trip).then((g) => { if (active) set(g); }, () => fail(problem));
    return () => { active = false; };
  }, [trip, received]);
  async function update(data: Group) {
    if (busy) return;
    const next = data.riders.length ? groupOf(data) : null;
    if (!next && data.riders.length) return fail(say('Check names, speed and amounts. Use different rider names and positive values or zero.'));
    lock(true);
    // Keep the native control in sync immediately. Only report packed totals after the write commits.
    if (!mode && !suggestion) set(next);
    try {
      if (!received) {
        await saveGroup(trip, group ?? null, next ?? null);
        props.saved();
      }
      if (mode || suggestion) focus(mode?.kind === 'items' || !!suggestion);
      set(next); edit(undefined); suggest(undefined); fail('');
    } catch { set(group); fail(problem); }
    finally { lock(false); }
  }
  const data = group ?? empty;
  return <div ref={top} class="group-plan" tabIndex={-1}>
    <h2>{say(title)}</h2>
    <fieldset disabled={busy}>
      {mode ? <Editor {...{ mode, data, say, save: update }} cancel={() => { edit(undefined); fail(''); focus(mode.kind === 'items'); }} /> : group !== undefined && <>
        {received ? <p>{say('Editing a reply. Save the proposal file to keep these changes.')}</p> :
          <small>{busy ? say('Saving') + '…' : say('Saved on this device. Share updates by sending a new group proposal.')}</small>}
        {suggestion && <p>{say('Preview · items that do not fit stay unassigned.')}</p>}
        <GroupView {...props} saving={busy} data={suggestion ?? data} actions={suggestion ? undefined : { update, distribute: () => { suggest(distribute(data)); focus(); }, edit: (m) => { edit(m); focus(); } }} />
        {suggestion ? <>
          <button type="button" class="btn btn-primary" onClick={() => void update(suggestion)}>{say('Apply distribution')}</button>
          <button type="button" class="btn" onClick={() => suggest(undefined)}>{say('Cancel')}</button>
        </> : group && <>
          <button class="btn btn-primary" type="button" onClick={() => props.propose(group)}>{say('Propose trip with group')}</button>
        </>}
      </>}
      {!mode && !suggestion && <button class="btn linky" type="button" onClick={props.close}>{say('Close group')}</button>}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  </div>;
}
