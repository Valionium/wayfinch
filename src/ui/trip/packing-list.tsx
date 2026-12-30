import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Preview } from './kit-request.ts';
import { manifest } from './manifest.ts';
import { planForList, PackProgress } from './pack-progress.tsx';
import { groups, packingList, type PackItem } from '../../core/route/packing-list.ts';
import type { ScreenInputs, Trip } from '../../core/types.ts';
import { readInputs } from '../../store/inputs.ts';
import { editChecklist, EXTRA_LIMIT, MAX_EXTRA, readChecklist, type Checklist, type ListEdit } from '../../store/packing-list.ts';
import { readSupplyRates, type SupplyRates } from '../../store/stage-packing.ts';
import { bikeSource } from '../bike/live.ts';
import type { AppLanguage, Translate } from '../language.ts';
import { names } from './pack-names.ts';
import { LastReview, ReviewButton } from './review.tsx';
import './packing-list.css';

const stays = { camping: 'Camping', mixed: 'Camping and indoors', accommodation: 'Indoors' };
const missing = {
  undated: 'Set a date to include the weather.', stale: 'Forecast too old to use.',
  partial: 'Forecast covers part of the ride.', missing: 'No forecast for the ride.',
};
type Props = { trip: Trip; now: Date; say: Translate; lang: AppLanguage; preview: Preview | undefined; refresh: () => void;
  jacket?: number; handled?: (reset: number) => void };
type Plan = ReturnType<typeof packingList>;
type Data = { inputs: ScreenInputs; rates: SupplyRates; list: Checklist };

function openNotes() {
  const panel = document.querySelector<HTMLDetailsElement>('[data-stage-packing]');
  if (!panel) return;
  panel.open = true;
  panel.querySelector('summary')?.focus();
  panel.scrollIntoView({ block: 'start' });
}

function Provisions({ stages, say, number }: { stages: Plan['stages']; say: Translate; number: Intl.NumberFormat }) {
  const [picked, pick] = useState(0);
  const s = stages[picked] ?? stages[0];
  if (!s) return null;
  const amount = [
    s.water !== null && number.format(s.water) + ' L',
    s.food !== null && (s.food === 1 ? say('1 portion') : say('%1 portions', number.format(s.food))),
  ].filter(Boolean).join(' · ');
  return <details data-pack-supply>
    <summary>{say('Food and water by stage')}</summary>
    {stages.length > 1 && <select class="btn" aria-label={say('Stage to pack for')} value={s.day}
      onChange={(e) => pick(e.currentTarget.selectedIndex)}>
      {stages.map((day) => <option key={day.day} value={day.day}>{say('Day %1', day.day)}</option>)}
    </select>}
    {amount && <p><small>{say('Estimated use during the ride')}</small><strong>{amount}</strong></p>}
    {s.waterGap !== null && s.foodGap !== null
      ? <p><small>{say('Longest distances without a saved stop')}</small>
        <strong>{say('Water')} {number.format(s.waterGap)} km</strong>
        <strong>{say('Food')} {number.format(s.foodGap)} km</strong></p>
      : <small>{say('Not enough data for distances between stops.')}</small>}
    <button type="button" class="btn linky" onClick={openNotes}>{say('Edit amounts in packing notes')}</button>
  </details>;
}

export function PackingList({ trip, now, say, lang, preview, refresh, jacket, handled }: Props) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, fail] = useState(false);
  const [saveError, warn] = useState(false);
  const [editing, edit] = useState(false);
  const [onlyOpen, filter] = useState(false);
  const [confirm, ask] = useState(false);
  const [removing, removeItem] = useState('');
  const [draft, typeName] = useState('');
  const [adding, add] = useState(false);
  const extraGroup = useRef<HTMLDetailsElement>(null);
  const source = bikeSource.value;
  useEffect(() => {
    let current = true;
    const load = async () => {
      const [inputs, rates, list] = await Promise.all([readInputs(now), readSupplyRates(trip.route.id), readChecklist(trip)]);
      if (!current) return;
      if (!inputs || inputs.trip.route.id !== trip.route.id || inputs.trip.route.hash !== trip.route.hash
        || inputs.trip.departureDate !== trip.departureDate || JSON.stringify(inputs.trip.journey) !== JSON.stringify(trip.journey)) { fail(true); return; }
      fail(false);
      setData({ inputs, rates, list });
    };
    void load().catch(() => { if (current) fail(true); });
    return () => { current = false; };
  }, [trip, now]);
  const { inputs, rates, list } = data ?? {};
  // Wait for the lazy editor and its saved ticks. A hidden jacket can be restored only by the rider.
  useEffect(() => {
    if (!jacket || !list) return;
    if (!editing && list.skipped.includes('rain')) { edit(true); return; }
    const target = document.querySelector<HTMLElement>('[data-item=rain] :enabled');
    const group = target?.closest('details');
    if (group && target) {
      group.open = true;
      target.focus();
      target.scrollIntoView({ block: 'center' });
    }
    handled?.(0);
  }, [jacket, list, editing, handled]);
  const cold = list?.cold;
  const cook = list?.cook;
  const plan = useMemo(() => {
    if (!inputs || cold === undefined || cook === undefined) return null;
    return planForList(trip, now, inputs, cold, cook, rates);
  }, [inputs, rates, cold, cook, source, trip, now]);
  // A tick can reuse the quantities. A different trip or selection needs a new preview.
  const load = useMemo(() => {
    if (!list || preview?.trip !== trip) return;
    const selection = (l: Checklist) => JSON.stringify([l.cold, l.cook, l.skipped, l.extra]);
    if (selection(list) === selection(preview.checklist)) return manifest(preview);
  }, [preview, trip, list]);
  const number = useMemo(() => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }), [lang]);

  function save(change: ListEdit) {
    warn(false);
    if (change.type === 'add') add(true);
    void editChecklist(trip, change).then((next) => {
      if (change.type !== 'tick') refresh();
      setData((prior) => prior && { ...prior, list: next });
      if (change.type === 'remove') removeItem('');
      if (change.type === 'add') {
        typeName('');
        add(false);
        if (extraGroup.current) extraGroup.current.open = true;
      }
    }, () => { warn(true); add(false); });
  }
  if (failed) return <p role="alert">{say('Could not open this list. Reopen the trip.')}</p>;
  if (!list || !plan) return <p role="status">{say('Loading packing list…')}</p>;
  const { days, weather, bags } = plan;
  const items: PackItem[] = [...plan.items, ...list.extra.map(({ id }) => ({ group: 'personal' as const, id }))];
  const checked = (i: PackItem) => list.checked.includes(i.id);
  const visible = (i: PackItem) => !list.skipped.includes(i.id);
  const active = items.filter(visible);
  const done = active.filter(checked).length;
  const hints: Record<string, string | undefined> = {
    power: days === 1 ? say('For a long ride') : undefined,
    filter: say('From your bag plan'),
    reservoir: bags && bags.water.extraL ? number.format(bags.water.extraL) + ' L' : undefined,
    rain: say(weather.rain ? 'Rain possible' : 'As a precaution'),
    warm: say('For cool hours'), wind: say('Windy'),
  };
  const temperatures = [weather.min, weather.max].map((t) => t === null ? '' : number.format(Math.round(t)));
  const context = [
    days === 1 ? say('Day ride') : say('%1 days', days), days > 1 && !trip.journey?.days && say(stays[trip.stay]),
    weather.min !== null && [...new Set(temperatures)].join('–') + ' °C',
    weather.rain && say('Rain possible'), weather.wind && say('Windy'),
  ].filter(Boolean).join(' · ');
  return <div class="pack-list">
    <div class="pack-head">
      <PackProgress list={list} items={plan.items} load={list.manifest ?? load} de={lang === 'de'} />
      <div class="pack-track" aria-hidden="true"><div style={{ width: (100 * done / (active.length || 1)) + '%' }} /></div>
      <div>{context}</div>
      {weather.status !== 'covered' && <small>{say(missing[weather.status])}</small>}
      {bags ? <small>{bags.bags.count === 1 ? say('1 bag') : say('%1 bags', bags.bags.count)} · {say('Water capacity')} {number.format(bags.water.totalL)} L</small>
        : !preview && source.summary && !('empty' in source.summary) && <small>{say('No bag plan matches these details.')}</small>}
    </div>
    <LastReview de={lang === 'de'} active={active.map(i => list.extra.find(x => x.id === i.id)?.name ?? say(names[i.id]!))}
      add={name => save({ type: 'add', name })} disabled={adding || !!draft || list.extra.length >= MAX_EXTRA} />
    <Provisions stages={plan.stages} number={number} say={say} />
    <div class="pack-controls">
      <label><input type="checkbox" checked={onlyOpen} disabled={editing} onChange={(e) => filter(e.currentTarget.checked)} />{say('Only unpacked')}</label>
      <button type="button" class="btn linky" aria-pressed={editing} onClick={() => { edit(!editing); ask(false); filter(false); removeItem(''); }}>
        {say(editing ? 'Done editing' : 'Customise')}
      </button>
    </div>
    {editing && <div class="pack-options">
      <label><input type="checkbox" checked={list.cold} onChange={(e) => save({ type: 'cold', value: e.currentTarget.checked })} />{say('I get cold easily')}</label>
      {days > 1 && <label><input type="checkbox" checked={list.cook} onChange={(e) => save({ type: 'cook', value: e.currentTarget.checked })} />{say('I cook my own meals')}</label>}
      {list.checked.length > 0 && (confirm ? <>
        <p>{say('Clear all ticks? Your items stay.')}</p>
        <button type="button" class="btn" onClick={() => ask(false)}>{say('Keep ticks')}</button>
        <button type="button" class="btn linky" onClick={() => { save({ type: 'reset' }); ask(false); }}>{say('Uncheck all')}</button>
      </> : <button type="button" class="btn linky" onClick={() => ask(true)}>{say('Uncheck all')}</button>)}
      <small>{say('Hide suggestions with − and restore them with +.')}</small>
    </div>}
    {saveError && <p role="alert">{say('Could not save your change. Please try again.')}</p>}
    {!active.length && !editing && <p>{say('All suggestions hidden. Use Customise to bring them back.')}</p>}
    {groups.map((group) => {
      const own = group === 'personal';
      const suggested = items.filter((i) => i.group === group);
      const included = suggested.filter(visible);
      const shown = editing ? suggested : included.filter((i) => !onlyOpen || !checked(i));
      if (!shown.length) return null;
      const packed = included.filter(checked).length;
      return <details key={group} data-kit={group} open={group === 'essentials' || own} ref={own ? extraGroup : undefined}>
        <summary><span>{say(names[group]!)}</span><b>{included.length > 0 && packed === included.length ? '✓' : packed + '/' + included.length}</b></summary>
        {shown.map((item) => {
          const { id } = item;
          const name = own ? list.extra.find((x) => x.id === id)!.name : say(names[id]!);
          const title = item.count && item.count > 1 ? item.count + ' × ' + name : name;
          const remove = own ? 'Remove %1' : visible(item) ? 'Hide %1' : 'Show %1 again';
          if (own && removing === id) return <div key={id} role="group" aria-label={name}>
            <p>{say('Remove %1 from your list?', name)}</p>
            <button type="button" class="btn" onClick={() => removeItem('')}>{say('Keep item')}</button>
            <button type="button" class="btn linky" onClick={() => save({ type: 'remove', id })}>{say('Delete item')}</button>
          </div>;
          return <div key={id} class="pack-row" data-item={id}>
            <label>
              <input type="checkbox" checked={checked(item)} disabled={!visible(item)}
                onChange={(e) => save({ type: 'tick', id, value: e.currentTarget.checked })} />
              <span>{title}{!visible(item) ? <small>{say('Hidden')}</small> : hints[id] && <small>{hints[id]}</small>}</span>
            </label>
            {editing && <button type="button" class="btn" aria-label={say(remove, name)}
              onClick={() => own ? removeItem(id) : save({ type: 'skip', id, value: visible(item) })}>
              {own ? '×' : visible(item) ? '−' : '+'}
            </button>}
          </div>;
        })}
      </details>;
    })}
    {list.extra.length < MAX_EXTRA && <form class="field" onSubmit={(e) => {
      e.preventDefault();
      if (draft.trim() && !adding) save({ type: 'add', name: draft });
    }}>
      <label for="pack-extra">{say('Add an item')}</label>
      <div><input id="pack-extra" type="text" value={draft} maxLength={EXTRA_LIMIT} disabled={adding}
        placeholder={say('e.g. glasses')} onInput={(e) => typeName(e.currentTarget.value)} />
        <button type="submit" class="btn" disabled={!draft.trim() || adding} aria-label={say('Add')}>+</button>
      </div>
    </form>}
    <ReviewButton trip={trip} lang={lang} say={say} />
  </div>;
}
