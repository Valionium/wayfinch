// Bike care's step view (care pictures design of 7 November 2026, section 2; the owner's answers of 8 November): a roadside card or a Care
// task full screen, one step at a time, each with its picture where one is drawn. Back and Next only, no swiping (answer 4). Opening it adds
// one history entry, so the phone's back gesture closes it in one go. While a roadside card is open the screen is kept awake (answer 5).
import { useEffect, useRef, useState } from 'preact/hooks';
import { FinchButton } from '../../ui/finch/button.tsx';
import { fillText } from '../../ui/language.ts';
import type { LocalizedWords, Translate } from '../../ui/language.ts';
import type { BikeRecord } from '../../core/bike/normalise.ts';
import { careDetails, careFluid } from '../../core/care/fit.ts';
import { stepsShown, stepWords } from '../../core/care/lines.ts';
import { pictureDetails, picturesFor, type Shown } from '../../core/care/pictures.ts';
import { resolveBikeSpec } from '../../core/bike/spec.ts';
import { cardParts, linkSegments, STEP_PARTS } from '../../core/parts/links.ts';
import type { PartId } from '../../core/parts/guide.ts';
import type { CareTaskOverview, CareTaskSupplies, RoadCardOverview } from '../../core/care/types.ts';
import { riderType } from '../../core/care/type-order.ts';
import { C, CARRY, taskName, WHO_LABEL } from '../../core/wording/en-care.ts';
import { PART_SHORT } from '../../core/wording/en-part-names.ts';
import { IF_WORDS, KIND_WORDS, SWITCH_WORDS } from '../../core/wording/en-care-pictures.ts';
import { loadPictures, Picture, pictureReady, stepTitle } from './picture.tsx';
import { cachedCareNote, cachedCareSteps, cachedCareSupplies, loadCareSteps } from './task-steps.ts';

/** The All steps choice, remembered on the phone: '1' or '0'. A copilot:* key, so Delete co-pilot data removes it. */
export const ALL_STEPS_KEY = 'copilot:careAllSteps:v1';

export type StepSource =
  | { kind: 'road'; item: RoadCardOverview & { steps?: string[] } }
  | { kind: 'task'; item: CareTaskOverview & Partial<Omit<CareTaskSupplies, 'why'>> & { steps?: string[]; note?: string | null } };

const readAll = (): boolean => { try { return localStorage.getItem(ALL_STEPS_KEY) === '1'; } catch { return false; } };
const writeAll = (on: boolean): void => { try { localStorage.setItem(ALL_STEPS_KEY, on ? '1' : '0'); } catch { /* storage blocked: this visit only */ } };

type Sentinel = { released: boolean; release: () => Promise<void> };
type WakeLockish = { request: (kind: 'screen') => Promise<Sentinel> };

/** Keeps the screen awake while `on`: asked again when the page shows again (the phone lets go when it is hidden), let go at the end. */
function useAwake(on: boolean): void {
  useEffect(() => {
    if (!on) return undefined;
    const wake = (navigator as { wakeLock?: WakeLockish }).wakeLock;
    if (!wake) return undefined;
    let alive = true;
    let held: Sentinel | null = null;
    // An ask still open counts as held: the page showing again in that moment asks no second time (review of PR 72: a second lock
    // would overwrite the first, which then was never let go).
    let asking = false;
    const ask = async (): Promise<void> => {
      if (asking || document.visibilityState === 'hidden' || (held && !held.released)) return;
      asking = true;
      try {
        const s = await wake.request('screen');
        if (alive) held = s;
        else void s.release().catch(() => {});
      } catch { /* refused (battery saver, no permission): the steps work all the same */ } finally { asking = false; }
    };
    const onVisible = (): void => { void ask(); };
    void ask();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      if (held && !held.released) void held.release().catch(() => {});
    };
  }, [on]);
}

function suppliesOf(task: Extract<StepSource, { kind: 'task' }>['item']): CareTaskSupplies | null {
  const { signs, tools, minutes } = task;
  return signs !== undefined && tools !== undefined && minutes !== undefined ? { signs, tools, minutes } : cachedCareSupplies(task.id);
}

function Before({ source, say, supplies }: { source: StepSource; say: Translate; supplies: CareTaskSupplies | null }) {
  if (source.kind === 'road') {
    const c = source.item;
    const check = say(c.checkFirst);
    return (
      <>
        <p><strong>{say(C.careRoadCheckFirst)}:</strong> <span lang={check === c.checkFirst ? 'en' : undefined}>{check}</span></p>
        <strong>{say(C.careRoadCarry)}</strong>
        <ul class="care-kit-list">{c.carry.map((id) => <li key={id}>{say(CARRY.find((x) => x.id === id)!.name)}</li>)}</ul>
      </>
    );
  }
  const t = source.item;
  return (
    <>
      {supplies ? <p><strong>{say(C.careSigns)}:</strong> <span>{say(supplies.signs)}</span></p> : null}
      {t.alsoWet ? <p>{say(C.careAlsoWet)}</p> : null}
      {supplies ? <p><strong>{say(C.careTools)}:</strong> <span>{say(supplies.tools)}{supplies.minutes ? ` · ${supplies.minutes[0] === supplies.minutes[1] ? say('About %1 min', supplies.minutes[0]) : say('About %1–%2 min', ...supplies.minutes)}` : ''}</span></p> : null}
      <p><strong>{say(C.careWho)}:</strong> <span>{say(t.why ?? supplies?.why ?? WHO_LABEL[t.who])}</span></p>
    </>
  );
}

/**
 * A step's picture: one at a time (care pictures redo, answer 4). Where its kind depends on the bike, the bike's own kind shows (or, not
 * told, the most common modern one), and a row "Other kinds" offers each other kind with one tap; none until loaded.
 */
function Pictures({ shown, view, say }: { shown: Shown[]; view: string; say: Translate }) {
  const ready = shown.filter((p) => pictureReady(p.id));
  const [pick, setPick] = useState<string | null>(null);
  // the pressed button leaves the row as its picture shows (final review of PR 72, M1): focus goes to the one that switches back
  const [back, setBack] = useState<string | null>(null);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (back) row.current?.querySelector<HTMLButtonElement>(`button[data-pic="${back}"]`)?.focus();
  }, [back, pick]);
  if (ready.length === 0) return null;
  const now = ready.find((p) => p.id === pick) ?? ready[0]!;
  const others = ready.filter((p) => p !== now && p.kind);
  return (
    <div class="care-pics">
      {now.assumed && now.kind && IF_WORDS[now.kind] ? <p class="care-pic-if">{say(IF_WORDS[now.kind]!)}</p> : null}
      {now.id === 'pad-spacer' ? <p class="care-pic-warning">{say('Hydraulic disc brakes: do not squeeze the lever while the wheel is out.')}</p> : null}
      <Picture key={now.id} id={now.id} view={view} say={say} />
      {others.length > 0 ? (
        <div class="care-kinds" role="group" aria-label={say(SWITCH_WORDS.other)} ref={row}>
          <span class="care-kinds-label" aria-hidden="true">{say(SWITCH_WORDS.other)}:</span>
          {others.map((p) => (
            <button key={p.id} type="button" class="btn care-kind" data-pic={p.id} aria-label={say(SWITCH_WORDS.show('%1'), say(KIND_WORDS[p.kind!] ?? p.kind!))}
              onClick={() => { setBack(now.id); setPick(p.id); }}>{say(KIND_WORDS[p.kind!] ?? p.kind!)}</button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

type Sheet = typeof import('./bike-view.tsx').BikeView;
type OnPart = (part: PartId | null, from: HTMLButtonElement) => void;

/** Loads the bike view's chunk and its words once; the same promise for every caller (Bike care starts it while idle). */
let viewChunk: Promise<Sheet | null> | null = null;
export const loadBikeView = (): Promise<Sheet | null> => (viewChunk ??= import('./bike-view.tsx').then(
  async (m) => (await m.loadWords() ? m.BikeView : (viewChunk = null)),
  () => (viewChunk = null), // not loaded (offline before it was cached): the text stays, and the next tap tries again
));

/**
 * The button under a step's text (design 2.1; the owner's answer 6 (a)): the card's parts on a second line; it opens the bike view
 * with no part tapped yet. Same place on every screen of the card.
 */
function sayParts(parts: readonly PartId[], say: Translate): string {
  return parts.map((id, index) => {
    const short = PART_SHORT[id], label = say(short);
    return index && label === short ? short[0]!.toLowerCase() + short.slice(1) : label;
  }).join(', ');
}

function WhereButton({ parts, onPart, say }: { parts: readonly PartId[]; onPart: OnPart; say: Translate }) {
  if (parts.length === 0) return null;
  return (
    <button type="button" class="btn care-where" aria-haspopup="dialog" onClick={(e) => onPart(null, e.currentTarget)}>
      <svg class="care-where-bike" viewBox="0 0 28 16" aria-hidden="true" focusable="false">
        <circle cx="6" cy="10" r="5" /><circle cx="22" cy="10" r="5" /><path d="M6 10 L11 4 L19 4 L22 10 M11 4 L14 10 L19 4 M14 10 L6 10" />
      </svg>
      <span class="care-where-words"><span class="care-where-name">{say(C.careWhere)}</span><span class="care-where-parts">{sayParts(parts, say)}</span></span>
    </button>
  );
}

/**
 * A step's text with its part names as buttons that open the parts guide (design 4.2): the first mention of each, from the wording data
 * (STEP_PARTS), the text reading exactly as before.
 */
function StepText({ id, at, text, onPart, say }: { id: string; at: number; text: string; onPart: OnPart; say: Translate }) {
  const links = STEP_PARTS[id]?.[at] ?? [];
  const line = say(text);
  const localized = line !== text;
  const parts = localized ? links.map(([term, part]) => [say('care part:' + term.toLowerCase()), part] as const) : links;
  return (
    <p class="care-step-t" lang={localized ? undefined : 'en'}>
      {linkSegments(line, parts).map((seg, i) => (typeof seg === 'string' ? seg : (
        <button key={i} type="button" class="care-part" aria-haspopup="dialog" onClick={(e) => onPart(seg.part, e.currentTarget)}>{seg.text}</button>
      )))}
    </p>
  );
}

/** The end page's heading and words, or null where a task has nothing to add (its last step's Next then reads Done). */
function endOf(source: StepSource, say: Translate): { title: string; body: preact.ComponentChildren } | null {
  const unsure = source.item.critical ? <p class="care-unsure"><strong>{say(C.careUnsure)}</strong></p> : null;
  if (source.kind === 'road') {
    const advice = say(source.item.rideOn);
    return { title: say(C.careRideOn), body: <><p lang={advice === source.item.rideOn ? 'en' : undefined}>{advice}</p>{unsure}</> };
  }
  const t = source.item;
  const note = t.note === undefined ? cachedCareNote(t.id) : t.note;
  return note || t.critical ? { title: say(C.careStepsEnd), body: <>{note ? <p>{say(note)}</p> : null}{unsure}</> } : null;
}

/**
 * `bike`: the chosen bike (null for none): its details pick each picture's kind (care pictures redo, section 2) and which brake lines show
 * (T9), and the parts guide draws it with the part marked (the app's default bike when null).
 */
export function StepView({ source, bike = null, addHref = null, onClose, words }: {
  source: StepSource; bike?: BikeRecord | null; addHref?: string | null; onClose: () => void; words?: LocalizedWords;
}) {
  const say = words?.say ?? fillText;
  const box = useRef<HTMLDialogElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const [at, setAt] = useState(0);
  const [all, setAll] = useState(readAll);
  const [instructions, setInstructions] = useState(() => source.item.steps ?? cachedCareSteps(source.item.id));
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [, setReady] = useState(0);
  // The bike view: its own chunk, loaded with the first tap on a part name or the button (or before, while Bike care was idle); the name
  // or button tapped gets focus back when it closes. `part` is the tapped part, 'card' for the button (no part tapped yet), else null.
  const [part, setPart] = useState<PartId | 'card' | null>(null);
  const [BikeView, setView] = useState<Sheet | null>(null);
  const partFrom = useRef<HTMLButtonElement | null>(null);
  const openPart: OnPart = (id, from) => {
    partFrom.current = from;
    if (BikeView) { setPart(id ?? 'card'); return; }
    void loadBikeView().then((v) => { if (v) { setView(() => v); setPart(id ?? 'card'); } });
  };
  const closePart = (): void => { setPart(null); partFrom.current?.focus(); };
  // the steps that show for this bike, as indexes into the card's steps: pictures and part names keep their own step's index
  const shownSteps = stepsShown(source.item.id, instructions?.length ?? 0, careDetails(bike), pictureDetails(bike).rimBrake);
  // each step's words for the bike: its fluid and its gear shifting where a step says what the bike has (owner's wish of 14 November 2026)
  const facts = { fluid: careFluid(bike), shifting: careDetails(bike).shifting };
  const texts = (instructions ?? []).map((t, i) => stepWords(source.item.id, i, t, facts));
  const steps = shownSteps.map((i) => texts[i]!);
  const end = instructions ? endOf(source, say) : null;
  const roadAdvice = loadFailed && source.kind === 'road' ? endOf(source, say) : null;
  const last = end ? steps.length + 1 : steps.length;
  const name = say(source.kind === 'road' ? source.item.problem : taskName(source.item, careDetails(bike)));
  const titleId = `care-steps-title-${source.item.id}`;
  const details = pictureDetails(bike);
  const pictures = shownSteps.map((i) => picturesFor(source.item.id, i, details));
  const parts = cardParts(source.item.id, texts, shownSteps);
  // the rider's bike, for its type and where its motor is, and nothing else (the owner's answer 1)
  const own = bike ? resolveBikeSpec(bike, null) : null;
  const supplies = source.kind === 'road' ? null : suppliesOf(source.item);
  const tools = source.kind === 'road'
    ? source.item.carry.map((id) => CARRY.find((x) => x.id === id)?.name).filter(Boolean).join('; ')
    : supplies?.tools === 'none' ? '' : supplies?.tools ?? '';

  const close = (fromBack: boolean): void => {
    if (!fromBack) history.back();
    // Closed before it leaves the page: a modal dialog removed while open can take focus with it after the card has been given it back.
    const d = box.current;
    if (d?.open && typeof d.close === 'function') d.close();
    onClose();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    const d = box.current!;
    if (typeof d.showModal === 'function') d.showModal();
    else d.open = true;
    history.pushState({ careSteps: source.item.id }, '');
    // Only a pop that leaves this view's own entry closes it (a late popstate of the hash change before it opened does not).
    const onPop = (): void => { if ((history.state as { careSteps?: string } | null)?.careSteps !== source.item.id) closeRef.current(true); };
    window.addEventListener('popstate', onPop);
    return () => { window.removeEventListener('popstate', onPop); };
  }, []);
  useEffect(() => {
    if (instructions !== null) return;
    let alive = true;
    void loadCareSteps(source.item.id).then((steps) => {
      if (!alive) return;
      if (steps) setInstructions(steps);
      else setLoadFailed(true);
    });
    return () => { alive = false; };
  }, [instructions, attempt, source.item.id]);
  useEffect(() => {
    if (instructions === null) return;
    let alive = true;
    void loadPictures(pictures.flat().map((p) => p.id)).then(() => { if (alive) setReady((n) => n + 1); });
    return () => { alive = false; };
  }, [instructions]);
  useEffect(() => { head.current?.focus(); }, [at, all]);
  useAwake(source.kind === 'road');

  const go = (to: number): void => { if (to >= 0 && to <= last) setAt(to); };
  const onKey = (e: KeyboardEvent): void => {
    if (part !== null) return; // the sheet has the keys
    if (e.key === 'Escape') { e.preventDefault(); close(false); return; }
    // Alt or Ctrl with an arrow is the browser's own Back or Forward, and Shift or the Command key selects: let them pass.
    if (all || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(at + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(at - 1); }
  };
  // On the document, not the dialog: as a step changes, its heading is replaced, and a key pressed in that moment would land outside.
  const keyRef = useRef(onKey);
  keyRef.current = onKey;
  useEffect(() => {
    const listen = (e: KeyboardEvent): void => { keyRef.current(e); };
    document.addEventListener('keydown', listen);
    return () => { document.removeEventListener('keydown', listen); };
  }, []);
  const toggleAll = (): void => { writeAll(!all); setAll(!all); setAt(0); };

  const onStep = at >= 1 && at <= steps.length;
  const label = onStep ? say('Step %1 of %2', at, steps.length) : at === 0 ? say(C.careStepsBefore) : end!.title;
  const heading = onStep ? stepTitle(source.item.id, shownSteps[at - 1]!) : label;
  const pics = onStep ? pictures[at - 1]! : [];
  const hasPic = pics.some((p) => pictureReady(p.id));

  return (
    <dialog ref={box} class="care-steps" aria-labelledby={titleId} lang={words?.lang}
      onCancel={(e) => { e.preventDefault(); close(false); }}>
      <div class="care-steps-top">
        <button type="button" class="care-steps-icon" aria-label={say(C.careStepsClose)} onClick={() => close(false)}>✕</button>
        <div class="care-steps-where">
          <span id={titleId} class="care-steps-name">{name}</span>
          {all || !onStep ? null : <span class="care-steps-count">{label}</span>}
        </div>
        <button type="button" class="btn care-steps-all" aria-pressed={all} onClick={toggleAll}>{say(C.careStepsAll)}</button>
        <FinchButton />
      </div>
      {all ? null : (
        <div class="care-steps-progress" aria-hidden="true">
          {steps.map((_, i) => <span key={i} class={i < at ? 'on' : ''} />)}
        </div>
      )}
      <p class="visually-hidden" aria-live="polite">{all ? '' : label}</p>
      <div class="care-steps-body">
        {instructions === null ? (
          <p class="notice" role={loadFailed ? 'alert' : 'status'}>{say(loadFailed ? C.careStepsFailed : C.careStepsLoading)}</p>
        ) : null}
        {all ? (
          <div class="care-step care-step-list">
            <h2 ref={head} tabIndex={-1} class="care-step-h">{say(C.careStepsAll)}</h2>
            <section class="care-step-before"><h3>{say(C.careStepsBefore)}</h3><Before source={source} say={say} supplies={supplies} /><WhereButton parts={parts} onPart={openPart} say={say} /></section>
            {steps.map((s, i) => {
              const title = stepTitle(source.item.id, shownSteps[i]!);
              return (
                <section key={i} class="care-step-all">
                  <Pictures shown={pictures[i]!} view={`a${i}`} say={say} />
                  <h3 lang={title ? 'en' : undefined}>{title ? say(title) : say('Step %1', i + 1)}</h3>
                  <StepText id={source.item.id} at={shownSteps[i]!} text={s} onPart={openPart} say={say} />
                </section>
              );
            })}
            {end ? <section class="care-step-end"><h3>{end.title}</h3>{end.body}</section> : null}
          </div>
        ) : (
          <div key={at} class={`care-step${hasPic ? ' care-step-pic' : ''}`}>
            <Pictures shown={pics} view={`s${at}`} say={say} />
            <div class="care-step-words">
              <h2 ref={head} tabIndex={-1} class={heading ? 'care-step-h' : 'care-step-h visually-hidden'}
                lang={onStep && heading ? 'en' : undefined}>{heading ? say(heading) : say('Step %1', at)}</h2>
              {at === 0 ? <Before source={source} say={say} supplies={supplies} /> : onStep ? <StepText id={source.item.id} at={shownSteps[at - 1]!} text={steps[at - 1]!} onPart={openPart} say={say} /> : end!.body}
              <WhereButton parts={parts} onPart={openPart} say={say} />
            </div>
          </div>
        )}
        {roadAdvice ? <section class="care-step care-step-end"><h3>{roadAdvice.title}</h3>{roadAdvice.body}</section> : null}
      </div>
      <div class="care-steps-nav">
        {instructions === null ? (
          loadFailed
            ? <button type="button" class="btn btn-primary" onClick={() => {
              head.current?.focus();
              setLoadFailed(false);
              retry((n) => n + 1);
            }}>{say(C.careStepsRetry)}</button>
            : <button type="button" class="btn btn-primary" disabled>{say(C.careStepsNext)}</button>
        ) : all ? <button type="button" class="btn btn-primary" onClick={() => close(false)}>{say(C.careStepsDone)}</button> : (
          <>
            {at > 0 ? <button type="button" class="btn care-steps-back" onClick={() => go(at - 1)}>{say(C.careStepsBack)}</button> : null}
            {at < last
              ? <button type="button" class="btn btn-primary" onClick={() => go(at + 1)}>{say(C.careStepsNext)}</button>
              : <button type="button" class="btn btn-primary" onClick={() => close(false)}>{say(C.careStepsDone)}</button>}
          </>
        )}
      </div>
      {part !== null && BikeView ? (
        <BikeView key={part} tapped={part === 'card' ? null : part} type={riderType(own)} motor={own?.motor.mark === 'entered' ? own.motor.value : null} details={details}
          addHref={addHref} card={{ id: source.item.id, name, applies: source.item.applies, parts, tools }} onClose={closePart} />
      ) : null}
    </dialog>
  );
}
