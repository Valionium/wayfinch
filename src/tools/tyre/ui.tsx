// The tyre screen (spec section 7.2): inputs on top of a figure that is recomputed on every change. It renders what `resolve` and
// `tyreEstimate` give and computes no pressure itself. It reads Load Check's records and never writes them.
import { effect } from '@preact/signals';
import { parseDecimal as parseNumber } from '../../core/number.ts';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { T } from '../../core/wording/en-tyre.ts';
import { W } from '../../core/wording/en.ts';
import { TK } from '../../core/wording/en-tyre-card.ts';
import { TS } from '../../core/wording/en-tyre-screen.ts';
import { TF } from '../../core/wording/en-tyre-labels.ts';
import { TN } from '../../core/wording/en-tyre-notes.ts';
import { TQ } from '../../core/wording/en-tyre-fields.ts';
import { HN } from '../../core/wording/en-hint.ts';
import { TZ } from '../../core/wording/en-tyre-figures.ts';
import { ToolBack } from '../../ui/back-bar/back-bar.tsx';
import { FitLine } from '../../ui/bike/fit-line.tsx';
import { noteSeen } from '../../ui/bike/hint-seen.ts';
import { Card, Notice } from '../../ui/card.tsx';
import { InfoHelp } from '../../ui/info-help.tsx';
import { fillText, germanTripText, language, useGermanTripText } from '../../ui/language.ts';
import type { LocalizedWords } from '../../ui/language.ts';
import { savedDay } from '../../ui/saved-day.ts';
import { choiceMadeIn, choiceVersion, noteBikeChoice } from '../../ui/tools/bike-choice.ts';
import { checkLimit, tyreEstimate } from './core.ts';
import type { Bars, Casing, Limit, LimitWording, RimType, Setup, Surface, Unit, Wheel } from './core.ts';
import { resolve } from './model.ts';
import type { Context, Details, FieldName, Source } from './model.ts';
import { savedBikeIds, toolBike } from './choice.ts';
import type { HostData } from './host.ts';
import { DEFAULT_KEY, entryOf, readStore, saveEntry } from './storage.ts';
import type { LastResult } from './storage.ts';
import { SRAM_URL, sramList } from './sram.ts';
import { WHEELS } from './tables.ts';
import './tyre.css';

// The services live in their own module, so the Tools card can read them without loading this screen (a lazy chunk).
export { browserServices } from './services.ts';
export type { TyreServices } from './services.ts';
import type { TyreServices } from './services.ts';
import { TC } from '../../core/wording/en-tyre-calc.ts';

const ASSUMED_WORDS: Record<FieldName, string> = {
  riderKg: TF.tyreAssumedRider, bikeKg: TF.tyreAssumedBike, bars: TF.tyreAssumedBars, wheelBsdMm: TQ.tyreAssumedWheel, frontMm: TF.tyreAssumedFront,
  rearMm: TF.tyreAssumedRear, casing: TF.tyreAssumedCasing, setup: TQ.tyreAssumedSetup, rimType: TN.tyreAssumedRimType, rimInnerMm: TF.tyreAssumedRim,
  surface: TQ.tyreAssumedSurface, carriedKg: TQ.tyreAssumedNoLuggage,
};

const englishWords: LocalizedWords = { lang: 'en', say: fillText };
function tyreWords(): LocalizedWords {
  const german = language.value === 'de' ? germanTripText.value : null;
  return german ? { lang: 'de', say: german.tyre } : englishWords;
}
const germanDecimal = (value: string): string => value.replace('.', ',');

// ---- small pieces --------------------------------------------------------------------------------------------------------------

// Block a stale result while the text in a field cannot be used. The last valid details stay intact.
type Pending = (id: string, label: string | null) => void;

/** Leave fields mounted so folding a group never drops edits. Help stays available on the heading. */
function Adjustment({ name, title, help, note, children }: {
  name: string; title: string; help?: ComponentChildren; note?: ComponentChildren; children: ComponentChildren;
}) {
  const { say } = tyreWords();
  const [open, setOpen] = useState(false);
  const id = `tyre-more-${name}`;
  const heading = say(title);
  return (
    <section class="card tyre-more" data-group={name}>
      <h2>
        <button type="button" aria-controls={id} aria-expanded={open} aria-label={help ? say('Change %1', heading) : undefined}
          onClick={() => setOpen(!open)}>{heading}</button>
      </h2>
      {help ? <InfoHelp title={heading} closeLabel={say(W.appAheadClose)}>{typeof help === 'string' ? say(help) : help}</InfoHelp> : null}
      {note}
      <div id={id} hidden={!open}>{children}</div>
    </section>
  );
}

function SourceLine({ source, plan }: { source: Source; plan?: string }) {
  const { say } = tyreWords();
  if (source === 'bike') return <>{say(TS.tyreFromBike)}</>;
  if (source === 'plan') return <>{plan ?? ''}</>;
  if (source === 'you') return <>{say(TQ.tyreFromYou)}</>;
  return null;
}

/** A field that starts from somewhere else shows its value, where it came from, and Change; once changed it is an ordinary field. */
function Field({ label, source, plan, valueText, editor, onReset, id, resetLabel, needed }: {
  label: string; source: Source; plan?: string; valueText: string; editor: ComponentChildren; onReset?: () => void; id: string; resetLabel: string; needed?: string;
}) {
  const { say } = tyreWords();
  const [editing, setEditing] = useState(false);
  const fromElsewhere = source === 'bike' || source === 'plan' || source === 'you';
  return (
    <div class="tyre-field" data-source={source} data-needed={needed}>
      {fromElsewhere && !editing ? (
        <div class="tyre-from">
          <span class="tyre-label" id={`${id}-label`}>{say(label)}</span>
          <span class="tyre-value">{say(valueText)}</span>
          <span class="muted"><SourceLine source={source} plan={plan} /></span>
          <button type="button" class="btn" onClick={() => setEditing(true)} aria-describedby={`${id}-label`}>{say(TS.tyreChange)}</button>
        </div>
      ) : (
        <>
          {editor}
          {source === 'entered' && onReset ? <button type="button" class="btn" onClick={() => { onReset(); setEditing(false); }}>{say(resetLabel)}</button> : null}
        </>
      )}
    </div>
  );
}

function NumberInput({ id, label, value, onCommit, onPending, unit, assumed, signed = false, required, placeholder }: {
  id: string; label: string; value: number | undefined; onCommit: (n: number | undefined) => void;
  onPending: Pending; unit?: string; assumed?: number; signed?: boolean; required?: boolean; placeholder?: string;
}) {
  const { say } = tyreWords();
  const [text, setText] = useState(value === undefined ? '' : String(value));
  const [bad, setBad] = useState(false);
  // Block the previous figures before paint. A delayed value sync could also overwrite the next keystroke.
  useLayoutEffect(() => {
    if (!bad) return;
    onPending(id, say(label));
    return () => onPending(id, null);
  }, [bad]);
  useLayoutEffect(() => {
    // The value changed from outside (another bike chosen, or reset): follow it, unless it is what was just typed.
    setText((t) => (parseNumber(t, signed) === (value ?? null) ? t : value === undefined ? '' : String(value)));
    setBad(false);
  }, [value]);
  return (
    <label class="tyre-input" for={id}>
      <span class="tyre-label">{say(label)}</span>
      <input
        id={id} type="text" inputMode="decimal" autoComplete="off" value={text} required={required} placeholder={placeholder}
        aria-invalid={bad ? 'true' : undefined}
        aria-describedby={bad ? `${id}-err` : undefined}
        onInput={(e) => {
          const t = (e.currentTarget as HTMLInputElement).value;
          setText(t);
          const n = parseNumber(t, signed);
          setBad(t.trim() !== '' && n === null);
          if (t.trim() === '') onCommit(undefined);
          else if (n !== null) onCommit(n);
        }}
      />
      {unit && !label.includes(`(${unit}`) ? <span class="muted tyre-unit">{unit}</span> : null}
      {value === undefined && text.trim() === '' && assumed !== undefined ? <span class="muted">{say('assumed %1', `${assumed}${unit ? ' ' + unit : ''}`)}</span> : null}
      {bad ? <span class="tyre-error" id={`${id}-err`} role="alert">{say(TF.tyreNotANumber)}</span> : null}
    </label>
  );
}

function Choice<V extends string>({ id, label, value, options, onChange, source, needed }: {
  id: string; label: string; value: V | undefined; options: readonly { value: V; label: string }[]; onChange: (v: V) => void; source?: Source; needed?: string;
}) {
  const { say } = tyreWords();
  return (
    <fieldset class="tyre-choice" data-needed={needed}>
      <legend id={`${id}-label`} class="tyre-label">{say(label)}{source === 'bike' ? <span class="muted"> · {say(TS.tyreFromBike)}</span> : null}</legend>
      <div class="tyre-options">
        {options.map((o) => (
          <label key={o.value} class="tyre-option">
            <input type="radio" name={id} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span>{say(o.label)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A pressure limit: the number, its unit, and the "Did you mean 65 psi?" question. Anything not accepted clears the limit, so no figure shows. */
function LimitInput({ id, label, required, value, min, onCommit, onPending, needed }: {
  id: string; label: string; required: boolean; value: Limit | null | undefined; min?: Limit | null; onCommit: (l: Limit | null) => void; onPending: Pending; needed?: string;
}) {
  const { say, lang } = tyreWords();
  const limitWords: LimitWording | undefined = lang === 'de' ? {
    tyreLimitNotNumber: say(TC.tyreLimitNotNumber),
    tyreDidYouMean: (value) => say('Did you mean %1 psi?', germanDecimal(value)),
    tyreDidYouMeanBar: (value) => say('Did you mean %1 bar?', germanDecimal(value)),
    tyreLimitTooHighBar: (value) => say('%1 bar is not a tyre pressure: no tyre goes above 11 bar. If you meant psi, enter it in psi.', germanDecimal(value)),
    tyreLimitTooHighPsi: (value) => say('%1 psi is above 160 psi, higher than any tyre limit.', germanDecimal(value)),
    tyreLimitTooLow: say(TN.tyreLimitTooLow),
    tyreLimitBelowMin: say(TC.tyreLimitBelowMin),
  } : undefined;
  const [text, setText] = useState(value ? String(value.value) : '');
  const [unit, setUnit] = useState<Unit>(value?.unit ?? 'bar');
  const [note, setNote] = useState<{ kind: 'reject' | 'ask'; text: string; alt?: Limit } | null>(null);
  // While a question stands or a value is refused, the screen shows no figure for it.
  useEffect(() => {
    onPending(id, note ? label : null);
    // A question opened here may have been scrolled out of sight by a figure appearing; bring it back.
    if (note) document.getElementById(`${id}-note`)?.scrollIntoView?.({ block: 'nearest' });
    return () => onPending(id, null);
  }, [note]);
  const evaluate = (t: string, u: Unit, keepAsBar: boolean, keepAsPsi = false): void => {
    const n = parseNumber(t);
    if (t.trim() === '') { setNote(null); onCommit(null); return; }
    if (n === null) { setNote({ kind: 'reject', text: say(TC.tyreLimitNotNumber) }); onCommit(null); return; }
    const c = checkLimit(n, u, { keepAsBar, keepAsPsi, min }, limitWords);
    if (c.status === 'ok') { setNote(null); onCommit(c.limit); }
    else if (c.status === 'ask') { setNote({ kind: 'ask', text: c.question, alt: c.alt }); onCommit(null); }
    else { setNote({ kind: 'reject', text: c.reason }); onCommit(null); }
  };
  return (
    <div class="tyre-limit" data-needed={needed}>
      <label class="tyre-input" for={id}>
        <span class="tyre-label">{label}{required ? <span class="tyre-needed-tag" aria-hidden="true">{say(T.tyreNeededTag)}</span> : null}</span>
        <input id={id} type="text" inputMode="decimal" autoComplete="off" value={text} required={required}
          aria-invalid={note?.kind === 'reject' ? 'true' : undefined} aria-describedby={note ? `${id}-note` : required ? 'tyre-max-help' : undefined}
          onInput={(e) => { const t = (e.currentTarget as HTMLInputElement).value; setText(t); evaluate(t, unit, false); }} />
      </label>
      <div class="tyre-options" role="group" aria-label={say('Unit for %1', label)}>
        {(['bar', 'psi'] as const).map((u) => (
          <label key={u} class="tyre-option">
            <input type="radio" name={`${id}-unit`} checked={unit === u} onChange={() => { setUnit(u); evaluate(text, u, false); }} />
            <span>{u === 'bar' ? TQ.tyreUnitBar : TQ.tyreUnitPsi}</span>
          </label>
        ))}
      </div>
      {note ? (
        <div class="tyre-note" id={`${id}-note`} role="alert">
          <span>{note.text}</span>
          {note.kind === 'ask' && note.alt ? (
            <span class="tyre-ask">
              {note.alt.unit === 'psi' ? (
                <>
                  <button type="button" class="btn btn-primary" onClick={() => { setUnit('psi'); evaluate(text, 'psi', false, true); }}>{say('Yes, %1 psi', lang === 'de' ? germanDecimal(String(note.alt.value)) : note.alt.value)}</button>
                  <button type="button" class="btn" onClick={() => evaluate(text, 'bar', true)}>{say(TQ.tyreAskNoBar)}</button>
                </>
              ) : (
                <>
                  <button type="button" class="btn btn-primary" onClick={() => { setUnit('bar'); evaluate(text, 'bar', true); }}>{say('Yes, %1 bar', lang === 'de' ? germanDecimal(String(note.alt.value)) : note.alt.value)}</button>
                  <button type="button" class="btn" onClick={() => evaluate(text, 'psi', false, true)}>{say(TC.tyreAskNoPsi)}</button>
                </>
              )}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Both weighed wheel loads, or neither: one alone cannot give a split. */
function MeasuredFields({ value, onCommit, onPending }: { onPending: Pending; value: Details['measured']; onCommit: (m: { frontKg: number; rearKg: number } | undefined) => void }) {
  const { say } = tyreWords();
  const [front, setFront] = useState<number | undefined>(value?.frontKg);
  const [rear, setRear] = useState<number | undefined>(value?.rearKg);
  const commit = (f: number | undefined, r: number | undefined): void => {
    setFront(f);
    setRear(r);
    onCommit(f !== undefined && r !== undefined ? { frontKg: f, rearKg: r } : undefined);
  };
  return (
    <>
      <p class="muted">{say(T.tyreMeasuredHelp)}</p>
      <NumberInput onPending={onPending} id="tyre-mfront" label={TS.tyreMeasuredFrontLabel} value={front} onCommit={(n) => commit(n, rear)} unit="kg" />
      <NumberInput onPending={onPending} id="tyre-mrear" label={TS.tyreMeasuredRearLabel} value={rear} onCommit={(n) => commit(front, n)} unit="kg" />
    </>
  );
}

const fmtPct = (share: number): [string, string] => [String(Math.round(share * 100)), String(100 - Math.round(share * 100))];

function WheelFigure({ label, w }: { label: string; w: Wheel }) {
  const { say, lang } = tyreWords();
  const bar2 = (n: number): string => lang === 'de' ? germanDecimal(n.toFixed(2)) : n.toFixed(2);
  const hiN = w.heat?.advise ? Math.min(w.windowBar[1], w.heat.pumpToBar) : w.windowBar[1];
  const lo = bar2(Math.min(w.windowBar[0], hiN));
  const hi = bar2(hiN);
  return (
    <div class="tyre-wheel">
      <h3>{label}</h3>
      <p class="tyre-big">{TZ.tyreFrontBackBar(bar2(w.bar))}</p>
      <p class="tyre-psi">{TZ.tyrePsiValue(String(w.psi))}</p>
      {w.heat?.advise ? <p class="tyre-heat"><strong>{say('Pump to at most %1 bar (%2 psi).', bar2(w.heat.pumpToBar), w.heat.pumpToPsi)}</strong></p> : null}
      {w.heat?.advise ? null : <p class="muted">{lo === hi ? say('Aim for %1 bar', hi) : say('Aim for %1–%2 bar', lo, hi)}</p>}
    </div>
  );
}

// ---- the screen ----------------------------------------------------------------------------------------------------------------

export function TyreScreen({ services }: { services: TyreServices }) {
  useGermanTripText();
  const { say, lang } = tyreWords();
  // The bikes the bag planner has saved, read with the rest: a removed bike is never offered or chosen (see choice.ts).
  const read = (): { host: HostData; saved: string[] } => ({ host: services.host(), saved: savedBikeIds(services.storage) });
  const [snap, setSnap] = useState(read);
  const { host, saved } = snap;
  // The one chosen bike (sub-project 11): what the rider picked here or in Tools, else the bike in use (choice.ts).
  const start = toolBike(services.storage, host, saved);
  // Set when the rider picks a bike or types in the tool: "Without a bike" that only meant "no bike was saved" is not a pick.
  const touched = useRef(start.picked);
  // Set when the rider picks a bike or types here (not by a choice that was already there): a choice made elsewhere then only offers a switch.
  const acted = useRef(false);
  const [offer, setOffer] = useState<string | null>(null);
  const [offerFrom, setOfferFrom] = useState<'copilot' | 'load-check' | null>(null);   // where the offered bike was chosen, for its words
  const [gone, setGone] = useState<'next' | 'none' | null>(null);
  // A place seen, for the first-run bike hint (wish 17).
  useEffect(() => noteSeen('p'), []);
  const load = (k: string): { key: string; details: Details } => {
    const r = readStore(services.storage);
    return { key: k, details: r.ok ? entryOf(r.store, k).details : {} };
  };
  // The tool opens on the bike in use. After that only the rider's own choice changes the bike, with one exception: a bike removed in
  // the bag planner moves the box to the bike now in use (or to none), and a line says so.
  const [session, setSession] = useState(() => load(start.id ?? DEFAULT_KEY));
  const { key, details } = session;
  const [kept, setKept] = useState(true);
  const [pending, setPending] = useState<Record<string, string>>({});
  const onPending = (id: string, label: string | null): void => {
    if (label !== null) { touched.current = true; acted.current = true; }
    setPending((p) => {
      if ((p[id] ?? null) === label) return p;
      const next = { ...p };
      if (label === null) delete next[id]; else next[id] = label;
      return next;
    });
  };
  const [blockedId, blockedBy = null] = Object.entries(pending)[0] ?? [];
  const checkField = (): void => {
    if (!blockedId) return;
    const field = document.getElementById(blockedId);
    field?.closest('.tyre-more')?.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')?.click();
    // Let the group open before focusing the field. The rider's text is still there.
    requestAnimationFrame(() => field?.focus());
  };

  // The bag planner may change its bikes while this is open (another tab) or while the phone was elsewhere: read them again when told,
  // and when the page shows again.
  const latest = useRef(key);
  latest.current = key;
  useEffect(() => {
    const reread = (): void => {
      const next = read();
      setSnap((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
      const now = latest.current;
      if (now === DEFAULT_KEY && !touched.current && next.saved.length > 0) {
        // Opened with no saved bike and nothing done yet: the first bike saved is the choice.
        setGone(null);
        setSession(load(toolBike(services.storage, next.host, next.saved).id ?? DEFAULT_KEY));
      } else if (now !== DEFAULT_KEY && !next.saved.includes(now)) {
        const use = toolBike(services.storage, next.host, next.saved).id;
        setGone(use ? 'next' : 'none');
        setPending({});
        setSession(load(use ?? DEFAULT_KEY));
      }
    };
    const onStorage = (e: Event): void => { const k = (e as StorageEvent).key; if (k === null || k.startsWith('loadcheck:')) reread(); };
    const onVisible = (): void => { if (document.visibilityState !== 'hidden') reread(); };
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', reread);
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.removeEventListener('storage', onStorage); window.removeEventListener('pageshow', reread); document.removeEventListener('visibilitychange', onVisible); };
  }, [services]);

  // A choice made while this is open (a ?bike= address, Tools, the bag planner): it is the rider's pick, so it moves the box.
  useEffect(() => {
    let first = true;
    return effect(() => {
      void choiceVersion.value;
      if (first) { first = false; return; }
      const next = read();
      const chosen = toolBike(services.storage, next.host, next.saved);
      if (!chosen.picked) return;
      const target = chosen.id ?? DEFAULT_KEY;
      if (target === latest.current) { setOffer(null); return; }
      // The rider has picked or typed here: their answers stay, and one line offers the other bike.
      if (acted.current) { setSnap((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next)); setOffer(target); setOfferFrom(choiceMadeIn((k) => services.storage.getItem(k))); return; }
      touched.current = true;
      setSnap((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
      setGone(null);
      setPending({});
      setSession(load(chosen.id ?? DEFAULT_KEY));
    });
  }, [services]);

  const bike = host.bikes.find((b) => b.id === key) ?? null;
  // The plan's load belongs to the plan's bike: another bike has its own weights.
  const usePlan = host.summary !== null && (key === host.planBikeId || (host.summary.bikeId === null && key === DEFAULT_KEY));
  const ctx: Context = { riderKg: host.riderKg, summary: usePlan ? host.summary : null, bike };
  const resolved = resolve(details, ctx);
  const fallback = resolve({}, ctx).sources;
  const result = resolved.input ? tyreEstimate(resolved.input) : null;

  const change = (patch: Partial<Details>): void => {
    touched.current = true;
    acted.current = true;
    const next = { ...details, ...patch };
    for (const k of Object.keys(next) as (keyof Details)[]) if (next[k] === undefined) delete next[k];
    setSession({ key, details: next });
    // The last figures are whatever storage holds now, never a copy read earlier.
    const now = readStore(services.storage);
    setKept(saveEntry(services.storage, key, { details: next, last: now.ok ? entryOf(now.store, key).last : null }, services.now()));
  };

  // The last figures, for the Tools tab: kept while a figure is shown, gone when it is not.
  const front = result?.front ?? null;
  const rear = result?.rear ?? null;
  const showFigures = Boolean(front && rear && !result?.incompatible && blockedBy === null && result?.refused.length === 0);
  const pumped = (w: Wheel): number => (w.heat?.advise ? Math.min(w.bar, w.heat.pumpToBar) : w.bar);
  const shown = showFigures && front && rear ? { f: pumped(front), r: pumped(rear) } : null;
  // Keep the Tools summary in sync even if the rider leaves as soon as the figures disappear.
  useLayoutEffect(() => {
    const read = readStore(services.storage);
    if (!read.ok) return;
    const entry = entryOf(read.store, key);
    if (shown) {
      if (entry.last && entry.last.frontBar === shown.f && entry.last.rearBar === shown.r && entry.last.bike === bike?.name) return;
      const last: LastResult = { frontBar: shown.f, rearBar: shown.r, at: services.now().toISOString(), ...(bike ? { bike: bike.name } : {}) };
      saveEntry(services.storage, key, { details: entry.details, last }, services.now());
    } else if (entry.last) {
      saveEntry(services.storage, key, { details: entry.details, last: null }, services.now());
    }
  }, [shown?.f, shown?.r, key]);

  // Recompute on every digit, but never scroll the field away while the rider is typing.
  const resultRef = useRef<HTMLHeadingElement>(null);
  const viewResult = (): void => {
    resultRef.current?.focus({ preventScroll: true });
    resultRef.current?.scrollIntoView?.({ block: 'start' });
  };

  const src = resolved.sources;
  const v = resolved.values;
  const needsWidth = v.rimType === 'hookless' || v.rimType === 'unset';
  const follows = resolved.rearFollowsFront && src.frontMm !== 'assumed' && !pending['tyre-front'] && !pending['tyre-rear'];
  const own = (field: FieldName, value: number): number | undefined => (src[field] === 'assumed' ? undefined : value);
  const planDate = host.summary ? (savedDay(host.summary.at) ?? '') : '';
  const planNote = lang === 'de' ? say('saved from your bag plan %1', planDate) : TQ.tyreFromPlan(planDate);
  const bikeKey = (name: string) => `tyre-${name}`;
  const changeHeat = (patch: NonNullable<Details['heat']>): void => {
    const heat = { ...details.heat, ...patch };
    for (const k of Object.keys(heat) as (keyof typeof heat)[]) if (heat[k] === undefined) delete heat[k];
    change({ heat: Object.keys(heat).length ? heat : undefined });
  };
  const resetter = (...fields: (keyof Details)[]) => () => change(Object.fromEntries(fields.map((f) => [f, undefined])) as Partial<Details>);

  const resetFor = (field: FieldName): string => {
    const f = fallback[field];
    return f === 'bike' ? TS.tyreBackToBike : f === 'plan' ? TF.tyreBackToPlan : f === 'you' ? TF.tyreBackToYou : TC.tyreClear;
  };
  const choiceValue = <T extends string>(field: FieldName, value: T | 'unset'): T | undefined => (src[field] === 'assumed' || value === 'unset' ? undefined : value);
  const notes = result?.warningItems ?? [];
  const nearFigure = notes.filter((n) => n.code === 'rimUnset' || n.code === 'widthUnset');
  const listed = notes.filter((n) => !['rimUnset', 'widthUnset', 'heatPump'].includes(n.code));
  const resultLine = (text: string) => {
    const translated = say(text);
    return <span lang={translated === text ? 'en' : lang}>{translated}</span>;
  };

  return (
    <div class="tyre">
      <ToolBack />
      <div class="with-info" lang={lang}>
        <h2 class="tyre-title">{say(TS.tyreTitle)}</h2>
        <InfoHelp title={say(TS.tyreTitle)} closeLabel={say(W.appAheadClose)}><p>{say(T.tyreIntro)}</p><p>{say(TN.tyreSavedHere)}</p></InfoHelp>
      </div>

      <div class="tyre-picker" lang={lang}>
        <label class="tyre-input" for="tyre-bike">
          <span class="visually-hidden">{say(TK.tyreBikeLabel)}</span>
          <select id="tyre-bike" value={key} onChange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; touched.current = true; acted.current = true; setOffer(null); setGone(null); setPending({}); setSession(load(v)); noteBikeChoice(v === DEFAULT_KEY ? null : v, services.now(), services.storage); }}>
            {host.bikes.filter((b) => saved.includes(b.id)).map((b) => <option key={b.id} value={b.id}>{b.name}{b.id === host.planBikeId ? say(TK.tyreBikeInPlan) : ''}</option>)}
            <option value={DEFAULT_KEY}>{say(saved.length ? T.tyreBikeWithout : TS.tyreBikeNone)}</option>
          </select>
        </label>
        {key !== DEFAULT_KEY && <strong data-active-bike>{host.bikes.find(b => b.id === key)?.name}</strong>}
        {saved.length === 0 ? <FitLine before={HN.hintFitTyre} after={HN.hintFitTyreAfter} back="tyre" compact say={say} /> : null}
      </div>
      {offer && (offer === DEFAULT_KEY || host.bikes.some((b) => b.id === offer)) && offer !== key ? (
        <Notice>{offer === DEFAULT_KEY ? say(T.tyreBikeWithout) : host.bikes.find((b) => b.id === offer)?.name} {say(offerFrom === 'load-check' ? T.tyreChosenInPlanner : T.tyreChosenElsewhere)}{' '}
          <button type="button" class="btn" onClick={() => { touched.current = true; setOffer(null); setGone(null); setPending({}); setSession(load(offer)); }}>{say(T.tyreChosenSwitch)}</button>
        </Notice>
      ) : null}
      {gone ? <Notice>{say(gone === 'next' ? T.tyreBikeGoneNext : T.tyreBikeGoneNone)}</Notice> : null}
      {!kept ? <Notice>{say(TN.tyreNotSaved)}</Notice> : null}

      {/* The three things a figure needs, first and together, and marked (the owner's device check, 5 November 2026). Every optional
          field follows the result. */}
      <section class="card tyre-needed card-with-info" aria-labelledby="tyre-needed-title" lang={lang}>
        <h2 id="tyre-needed-title">{say(T.tyreNeededTitle)}</h2>
        <InfoHelp title={say(T.tyreNeededTitle)} closeLabel={say(W.appAheadClose)}><p>{say(T.tyreNeededIntro)}</p><p>{say(TN.tyreLimitHint)}</p></InfoHelp>
        <LimitInput key={`max-${key}`} id="tyre-max" label={say(TS.tyreLimitMaxLabel)} required needed="max" value={details.tyreMax} min={details.tyreMin} onPending={onPending}
          onCommit={(l) => change({ tyreMax: l ?? undefined })} />
        <p class="muted" id="tyre-max-help">{say(TC.tyreLimitBothWheels)}</p>
        <details class="tyre-help" data-tyre-help="pressure">
          <summary>{say('Where can I find the maximum pressure?')}</summary>
          <p>{say('Look for the pressure markings on the tyre sidewall.')} {say(TN.tyreLimitHint)}</p>
        </details>
        {bike?.unreadFront && src.frontMm === 'assumed' ? <p class="muted">{say('Couldn\'t read "%1" from your bike: enter the width.', bike.unreadFront)}</p> : null}
        {bike?.unreadRear && src.rearMm === 'assumed' ? <p class="muted">{say('Couldn\'t read "%1" from your bike: enter the width.', bike.unreadRear)}</p> : null}
        <div class="tyre-widths">
          <Field key={`front-${key}`} id={bikeKey('front')} label={say(TS.tyreFrontWidthLabel)} source={src.frontMm} needed="front" valueText={`${v.front.printedMm} mm`} resetLabel={say(resetFor('frontMm'))} onReset={resetter('frontMm')}
            editor={<NumberInput onPending={onPending} id="tyre-front" label={say(TS.tyreFrontWidthLabel)} required={needsWidth} value={own('frontMm', v.front.printedMm)}
              assumed={needsWidth ? undefined : v.front.printedMm} onCommit={(n) => change({ frontMm: n })} unit="mm" />} />
          <Field key={`rear-${key}`} id={bikeKey('rear')} label={say(TS.tyreRearWidthLabel)} source={src.rearMm} needed="rear" valueText={`${v.rear.printedMm} mm`} resetLabel={say(resetFor('rearMm'))}
            onReset={resolved.rearFollowsFront ? undefined : resetter('rearMm')}
            editor={<NumberInput onPending={onPending} id="tyre-rear" label={say(TS.tyreRearWidthLabel)} required={needsWidth && !resolved.rearFollowsFront}
              value={resolved.rearFollowsFront ? undefined : own('rearMm', v.rear.printedMm)} placeholder={follows ? String(v.rear.printedMm) : undefined}
              assumed={needsWidth || follows ? undefined : v.rear.printedMm} onCommit={(n) => change({ rearMm: n })} unit="mm" />} />
        </div>
        {follows ? <p class="muted">{say(TF.tyreRearLabelShort)} · {say(TC.tyreSameAsFront)}</p>
          : src.frontMm === 'assumed' || src.rearMm === 'assumed' ? <p class="muted">{say(TS.tyreWidthExample)}</p> : null}
        <Choice<RimType> id="tyre-rimtype" label={say(TQ.tyreRimTypeLabel)} source={src.rimType} needed="rim" value={choiceValue('rimType', v.rimType)} onChange={(x) => change({ rimType: x })}
          options={[{ value: 'hooked', label: say(TQ.tyreRimHooked) }, { value: 'hookless', label: say(TQ.tyreRimHookless) }, { value: 'tubular', label: say(TQ.tyreRimTubular) }]} />
        {v.rimType === 'unset' ? <p class="muted">{say(TS.tyreUnknownRim)}</p> : null}
        <details class="tyre-help" data-tyre-help="rim">
          <summary>{say('Where can I find the rim type?')}</summary>
          <p>{say('Look up the rim model in the wheel manufacturer’s specifications. Leave this blank if unsure.')}</p>
        </details>
        {src.rimType === 'entered' || showFigures ? (
          <div class="tyre-actions">
            {src.rimType === 'entered' ? <button type="button" class="btn tyre-reset" aria-describedby="tyre-rimtype-label" onClick={resetter('rimType')}>{say(resetFor('rimType'))}</button> : null}
            {showFigures ? <button type="button" class="btn btn-primary tyre-view" onClick={viewResult}>{say(TS.tyreView)}</button> : null}
          </div>
        ) : null}
      </section>

      <section class={showFigures ? 'card tyre-result card-with-info' : 'card tyre-result'} aria-live="polite" aria-labelledby="tyre-result-title" lang={lang}>
        <h2 id="tyre-result-title" ref={resultRef} tabIndex={-1}>{say(TF.tyreResultTitle)}</h2>
        {showFigures ? <InfoHelp title={say(TF.tyreResultTitle)} closeLabel={say(W.appAheadClose)}>
          <p>{say(TN.tyreRoundedNote)}</p>
          {result?.split ? <p>{say(TN.tyreSplitSensitivity)}</p> : null}
        </InfoHelp> : null}
        {!resolved.input && blockedBy === null ? <p>{say(TS.tyreNeedMax)}</p> : null}
        {blockedBy !== null ? <button type="button" class="btn tyre-correct" onClick={checkField}>{say('Check “%1” to see your pressures.', blockedBy)}</button> : null}
        {blockedBy === null && result?.needsWidth ? <p class="notice">{say(resolved.sources.rimType === 'assumed' ? TC.tyreNeedTwo : TC.tyreNeedWidthOnly)}</p> : null}
        {blockedBy === null && result && result.refused.length ? (
          <>
            <h3>{say(TF.tyreRefusedTitle)}</h3>
            <ul>{result.refused.map((t) => <li key={t}>{resultLine(t)}</li>)}</ul>
          </>
        ) : null}
        {blockedBy === null && result && result.incompatible ? <h3>{say(result.warningCodes.includes('rimUnset') ? TN.tyreNeedRimTitle : TS.tyreIncompatibleTitle)}</h3> : null}
        {showFigures && front && rear ? (
          <div class="tyre-wheels">
            <WheelFigure label={say(TQ.tyreFront)} w={front} />
            <WheelFigure label={say(TQ.tyreRear)} w={rear} />
          </div>
        ) : null}
        {blockedBy === null && nearFigure.map((n) => (
          <p class="tyre-cap-note" key={n.code}>
            {resultLine(n.text)}
            {n.code === 'rimUnset' ? <> <button type="button" class="btn" onClick={() => change({ rimType: 'hooked' })}>{say(TC.tyreMyRimHooked)}</button> <span class="muted">{say(TC.tyreRimUnsure)}</span></> : null}
          </p>
        ))}
        {blockedBy === null && listed.length ? (
          <>
            <h3>{say(TQ.tyreHeadingWarnings)}</h3>
            <ul class="tyre-warnings">{listed.map((n) => <li key={n.code + n.text}>{resultLine(n.text)}</li>)}</ul>
          </>
        ) : null}
        {showFigures && !front?.heat?.advise && !rear?.heat?.advise ? <p class="muted">{say(TS.tyreRangeHint)}</p> : null}
        {blockedBy === null && result?.split ? (
          <p class="tyre-split"><strong>{say('Weight split: %1% front, %2% rear.', ...fmtPct(result.split.share))}</strong> {resultLine(result.split.why)}</p>
        ) : null}
        {blockedBy === null && result && result.decided.length ? (
          <>
            <h3>{say(TS.tyreHeadingWhy)}</h3>
            <ul>{result.decided.map((t) => <li key={t}>{resultLine(t)}</li>)}</ul>
          </>
        ) : null}
        {resolved.input && blockedBy === null && resolved.assumed.length ? (
          <details class="tyre-assumed">
            <summary>{say(TZ.tyreAssumedList('%1'), resolved.assumed.length)}</summary>
            <ul>{resolved.assumed.map((f) => <li key={f}>{resultLine(ASSUMED_WORDS[f])}</li>)}</ul>
          </details>
        ) : null}
        {showFigures ? <p class="muted">{say(TN.tyreEstimateNote)}</p> : null}
      </section>

      <Card title={say(TC.tyreLimitsMoreTitle)}>
        <LimitInput key={`min-${key}`} id="tyre-min" label={say(TS.tyreLimitMinLabel)} required={false} value={details.tyreMin} onPending={onPending}
          onCommit={(l) => change({ tyreMin: l })} />
        <LimitInput key={`rim-${key}`} id="tyre-rimmax" label={say(TS.tyreLimitRimLabel)} required={false} value={details.rimMax} min={details.tyreMin} onPending={onPending}
          onCommit={(l) => change({ rimMax: l })} />
      </Card>

      <Card title={say(TS.tyreSectionRider)}>
        <Field id={bikeKey('rider')} label={say(TS.tyreRiderLabel)} source={src.riderKg} valueText={`${v.riderKg} kg`} resetLabel={resetFor('riderKg')}
          onReset={resetter('riderKg')}
          editor={<NumberInput onPending={onPending} key={`rider-${key}`} id="tyre-rider" label={say(TS.tyreRiderLabel)} value={own('riderKg', v.riderKg)} assumed={v.riderKg} onCommit={(n) => change({ riderKg: n })} unit="kg" />} />
        <Field id={bikeKey('bikekg')} label={say(TS.tyreBikeKgLabel)} source={src.bikeKg} plan={planNote} valueText={`${v.bikeKg} kg`} resetLabel={resetFor('bikeKg')}
          onReset={resetter('bikeKg')}
          editor={<NumberInput onPending={onPending} key={`bikekg-${key}`} id="tyre-bikekg" label={say(TS.tyreBikeKgLabel)} value={own('bikeKg', v.bikeKg)} assumed={v.bikeKg} onCommit={(n) => change({ bikeKg: n })} unit="kg" />} />
        <Field id={bikeKey('load')} label={say(TS.tyreLoadLabel)} source={src.carriedKg} plan={planNote} valueText={`${ctx.summary?.carriedKg ?? 0} kg`} resetLabel={resetFor('carriedKg')}
          onReset={resetter('carriedKg')}
          editor={<>
            <NumberInput onPending={onPending} key={`load-${key}`} id="tyre-load" label={say(TS.tyreLoadLabel)} value={details.carriedKg} onCommit={(n) => change({ carriedKg: n })} unit="kg" />
            <p class="muted">{say(src.carriedKg === 'entered' ? TN.tyreLoadEnteredNote : TN.tyreLoadNone)}</p>
          </>} />
      </Card>

      <Adjustment name="bars" title={TS.tyreSectionBars}>
        <Field id={bikeKey('bars')} label={TS.tyreBarsLabel} source={src.bars} valueText={({ drop: TQ.tyreBarsDrop, flat: TQ.tyreBarsFlat, other: TQ.tyreBarsOther })[v.bars]} resetLabel={resetFor('bars')}
          onReset={resetter('bars')}
          editor={<Choice<Bars> id="tyre-bars" label={TS.tyreBarsLabel} value={choiceValue('bars', v.bars)} onChange={(x) => change({ bars: x })}
            options={[{ value: 'drop', label: TQ.tyreBarsDrop }, { value: 'flat', label: TQ.tyreBarsFlat }, { value: 'other', label: TQ.tyreBarsOther }]} />} />
      </Adjustment>

      <Adjustment name="tyres" title={TS.tyreSectionTyres}>
        <Choice<Casing> id="tyre-casing" label={TQ.tyreCasingLabel} source={src.casing} value={choiceValue('casing', v.casing)} onChange={(x) => change({ casing: x })}
          options={[{ value: 'supple', label: TQ.tyreCasingSupple }, { value: 'standard', label: TQ.tyreCasingStandard }, { value: 'reinforced', label: TQ.tyreCasingReinforced }]} />
        <Choice<Setup> id="tyre-setup" label={TS.tyreSetupLabel} source={src.setup} value={choiceValue('setup', v.setup)} onChange={(x) => change({ setup: x })}
          options={[{ value: 'butyl', label: TQ.tyreSetupButyl }, { value: 'latex', label: TQ.tyreSetupLatex }, { value: 'tpu', label: TQ.tyreSetupTpu }, { value: 'tubeless', label: TQ.tyreSetupTubeless }]} />
      </Adjustment>

      <Adjustment name="rim" title={TS.tyreSectionRim}>
        <Field id={bikeKey('wheel')} label={TS.tyreWheelLabel} source={src.wheelBsdMm} valueText={WHEELS.find((w) => w.bsdMm === (v.wheelBsdMm))?.label ?? ''} resetLabel={resetFor('wheelBsdMm')} onReset={resetter('wheelBsdMm')}
          editor={
            <label class="tyre-input" for="tyre-wheel">
              <span class="tyre-label">{say(TS.tyreWheelLabel)}</span>
              <select id="tyre-wheel" value={String(v.wheelBsdMm)} onChange={(e) => change({ wheelBsdMm: Number((e.currentTarget as HTMLSelectElement).value) })}>
                {WHEELS.map((w) => <option key={w.bsdMm} value={String(w.bsdMm)}>{w.label}</option>)}
              </select>
            </label>} />
        <Field id={bikeKey('rim')} label={TF.tyreRimInnerLabel} source={src.rimInnerMm} valueText={`${v.rimInnerMm} mm`} resetLabel={resetFor('rimInnerMm')} onReset={resetter('rimInnerMm')}
          editor={<NumberInput onPending={onPending} key={`rim-${key}`} id="tyre-rim" label={TF.tyreRimInnerLabel} value={own('rimInnerMm', v.rimInnerMm)} assumed={v.rimInnerMm} onCommit={(n) => change({ rimInnerMm: n })} unit="mm" />} />
      </Adjustment>

      <Adjustment name="surface" title={TS.tyreSectionSurface}>
        <Choice<Surface> id="tyre-surface" label={TQ.tyreSurfaceLabel} source={src.surface} value={choiceValue('surface', v.surface)} onChange={(x) => change({ surface: x })}
          options={[{ value: 'paved', label: TQ.tyreSurfacePaved }, { value: 'rough', label: TF.tyreSurfaceRough }, { value: 'unpaved', label: TQ.tyreSurfaceUnpaved }]} />
        <label class="tyre-check">
          <input type="checkbox" checked={details.wet ?? false} onChange={(e) => change({ wet: (e.currentTarget as HTMLInputElement).checked })} />
          <span>{say(TF.tyreWetLabel)}</span>
        </label>
      </Adjustment>

      <Adjustment name="heat" title={TS.tyreSectionHeat} help={T.tyreHeatIntro}
        note={!v.heat ? <p class="notice">{say(TS.tyreHeatSkipped)}</p> : null}>
        <NumberInput onPending={onPending} key={`hp-${key}`} id="tyre-heat-pump" label={TS.tyreHeatPumpLabel} signed value={details.heat?.pumpC} onCommit={(n) => changeHeat({ pumpC: n })} unit="°C" />
        <NumberInput onPending={onPending} key={`hm-${key}`} id="tyre-heat-max" label={TS.tyreHeatMaxLabel} signed value={details.heat?.maxC} onCommit={(n) => changeHeat({ maxC: n })} unit="°C" />
        <NumberInput onPending={onPending} key={`hh-${key}`} id="tyre-heat-pumph" label={TN.tyrePumpHeightLabel} signed value={details.heat?.pumpHeightM} onCommit={(n) => changeHeat({ pumpHeightM: n })} unit="m" />
        <NumberInput onPending={onPending} key={`hv-${key}`} id="tyre-heat-high" label={TS.tyreHighestLabel} signed value={details.heat?.highestM} onCommit={(n) => changeHeat({ highestM: n })} unit="m" />
        {v.heat && showFigures && front && rear && !front.heat?.advise && !rear.heat?.advise ? <p class="muted">{say(TN.tyreHeatFits)}</p> : null}
      </Adjustment>

      <Adjustment name="measured" title={TS.tyreSectionMeasured} help={T.tyreCaliperHelp}>
        <MeasuredFields onPending={onPending} key={`m-${key}`} value={details.measured} onCommit={(m) => change({ measured: m })} />
        <NumberInput onPending={onPending} key={`cf-${key}`} id="tyre-cfront" label={TS.tyreCaliperFrontLabel} value={details.caliperFrontMm ?? undefined} onCommit={(n) => change({ caliperFrontMm: n ?? null })} unit="mm" />
        <NumberInput onPending={onPending} key={`cr-${key}`} id="tyre-crear" label={TF.tyreCaliperRearLabel} value={details.caliperRearMm ?? undefined} onCommit={(n) => change({ caliperRearMm: n ?? null })} unit="mm" />
      </Adjustment>

      {resolved.input && blockedBy === null ? (
        <Adjustment name="sram" title={TF.tyreSramTitle} help={<>
          <p>{say(TN.tyreSramIntro)}</p>
          <p>{say(TS.tyreSramNothingSent)} {say(TN.tyreSramDiffer)}</p>
        </>}>
          <ul class="tyre-sram" lang="en">
            {sramList(v).map((row) => <li key={row.label}><strong>{row.label}:</strong> {row.value}</li>)}
          </ul>
          <p><a class="btn btn-primary" href={SRAM_URL} target="_blank" rel="noopener noreferrer">{say(TN.tyreSramLink)}</a></p>
        </Adjustment>
      ) : null}
      {resolved.input ? <button type="button" class="btn tyre-return" onClick={viewResult}>{say(TS.tyreBackResult)}</button> : null}
    </div>
  );
}
