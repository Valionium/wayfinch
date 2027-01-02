import { ToolBack } from '../../ui/back-bar/back-bar.tsx';
// How a bike is built (design of 14 November 2026): a Tools page to learn the parts of a bike. The rider's chosen bike in its own look
// (else a typical gravel bike), a switch to a typical bike of another kind, the drawing to tap (drawing.tsx), the picked part's words and
// what it connects to, and every part as a button by group: the keyboard and screen-reader way in. Its own chunk, loaded from the Tools
// chunk; it reads the bag planner's bikes and the tools' bike choice, and writes nothing.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { fillText, language } from '../../ui/language.ts';
import type { AppLanguage, LocalizedWords, Translate } from '../../ui/language.ts';
import { bikeArt } from '../../core/bike/art.ts';
import { normaliseBike } from '../../core/bike/normalise.ts';
import type { BikeRecord } from '../../core/bike/normalise.ts';
import { resolveBikeSpec } from '../../core/bike/spec.ts';
import { GROUPS, groupOf, KINDS, kindBike, LEARN_PARTS, linksOf, ownBike, partsOf, stepLine, stepOf, stepParts, stepsOf, tagOf } from '../../core/parts/learn.ts';
import type { LearnBike, LearnGroup, LearnId, LearnKind, StepLine } from '../../core/parts/learn.ts';
import type { WorkTopic } from '../../core/parts/works.ts';
import { GROUP_NAMES, KIND_NAMES, LN, nameOf, STEP_NAMES, tagWords } from '../../core/wording/en-learn.ts';
import englishUrl from '../../core/wording/en-learn-parts.json?url';
import germanUrl from '../../core/wording/de-learn.json?url';
import { themeChoice } from '../../ui/theme-apply.ts';
import { bikeDetailsHref } from '../../ui/bike/link.ts';
import { InfoHelp } from '../../ui/info-help.tsx';
import { choiceVersion } from '../../ui/tools/bike-choice.ts';
import { savedBikeIds, toolBike } from '../tyre/choice.ts';
import type { ReadOnlyStore } from '../tyre/host.ts';
import type { TyreServices } from '../tyre/services.ts';
import { LearnDrawing } from './drawing.tsx';
import './learn.css';

/** The chosen bike's full record (the tools' one choice, else the bike in use), or null for No bike or no saved bike: as Bike care reads it. */
function chosenBike(services: TyreServices): BikeRecord | null {
  const kv: ReadOnlyStore = services.storage;
  const { id } = toolBike(kv, services.host(), savedBikeIds(kv));
  if (!id) return null;
  try {
    const list: unknown = JSON.parse(kv.getItem('loadcheck:bikeProfiles') ?? '[]');
    return Array.isArray(list) ? list.map(normaliseBike).find((b) => b?.id === id) ?? null : null;
  } catch {
    return null;
  }
}

// The look extras (patterns, fork, rims) are their own chunk, as on Trip: loaded only for a bike that has them.
let extras: typeof import('../../core/bike/paint.ts') | undefined;

/**
 * The theme the drawing is drawn for (its casing's tone follows it), as the bike drawing's useTheme reads it: the rider's choice, made in
 * either app, redraws at once. Read here rather than imported, so the first screen exports nothing more for this page.
 */
function themeNow(): 'dark' | 'light' {
  void themeChoice.value;
  const set = document.documentElement.getAttribute('data-theme');
  if (set === 'light' || set === 'dark') return set;
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/** The optional overview names the parts a beginner meets first. */
const MAIN: readonly LearnId[] = ['frame', 'fork', 'handlebar', 'saddle', 'chainring', 'chain', 'belt', 'cassette', 'hub-gears', 'tyre', 'caliper', 'rim-brake', 'pedal'];

type Shown = 'own' | LearnKind;
type Mode = 'explore' | 'build' | 'works';
const MODES: readonly Mode[] = ['explore', 'build', 'works'];
const MODE_NAMES: Readonly<Record<Mode, string>> = { explore: LN.explore, build: LN.build, works: LN.works };
const PART_LESSON: Partial<Record<LearnId, WorkTopic>> = {
  'bottom-bracket': 'cranks', pedal: 'cranks', crank: 'cranks', motor: 'cranks',
  chain: 'chain', belt: 'chain', chainring: 'chain',
  cassette: 'gears', derailleur: 'gears', 'front-derailleur': 'gears', 'hub-gears': 'gears', shifter: 'gears', 'gear-cable': 'gears',
  'brake-lever': 'brakes', 'brake-cable': 'brakes', caliper: 'brakes', disc: 'brakes', pads: 'brakes', 'rim-brake': 'brakes',
  tyre: 'pressure', rim: 'pressure', tube: 'pressure', valve: 'pressure', 'tubeless-valve': 'pressure',
};

// How it works (design of 14 Nov 2026, "How a bike works"): its topics and words are a chunk of their own, loaded on the first press.
type WorksChunk = typeof import('./works.tsx');
let worksChunk: WorksChunk | undefined;

// Like the parts guide, descriptions are precached separately. A failed request never blocks the drawing.
const WORDS = { en: englishUrl, de: germanUrl };
type Descriptions = Record<LearnId, string>;
type LessonData = { parts: Descriptions; build: Partial<Record<StepLine, string>>; words?: Record<string, string> };
type LessonWords = LessonData & { lang: AppLanguage; say: Translate };

async function descriptions(lang: AppLanguage): Promise<LessonWords | null> {
  try {
    const response = await fetch(WORDS[lang]);
    if (!response.ok) return null;
    const { parts, build, words } = await response.json() as LessonData;
    if (!parts || !LEARN_PARTS.every(({ id }) => typeof parts[id] === 'string')) return null;
    if (!build || Object.values(build).some((line) => typeof line !== 'string' || !line.trim()) || (lang === 'de' && !words)) return null;
    return { lang, parts, build, say: (text, ...values) => fillText(words?.[text] ?? text, ...values) };
  } catch { return null; }
}

const partsCount = (say: Translate, n: number) => say(n === 1 ? '1 part' : '%1 parts', n);
const buildHeading = (say: Translate, n: number, count: number, step: keyof typeof STEP_NAMES, takingApart: boolean) =>
  say(takingApart ? 'Take-apart step %1 of %2: %3' : 'Step %1 of %2: %3', n, count, say(STEP_NAMES[step]));

function PartList({ parts, now, onPick, say }: {
  parts: readonly LearnId[]; now: LearnId | null; onPick: (id: LearnId, button: HTMLButtonElement) => void; say: Translate;
}) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<LearnGroup[]>([]);
  const search = useRef<HTMLInputElement>(null);
  const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[-\s\p{M}]+/gu, '');
  const term = plain(query);
  const groups = GROUPS.map((g) => ({
    g, ids: parts.filter((id) => groupOf(stepOf(id)) === g &&
      [say(nameOf(id)), nameOf(id), id, say(GROUP_NAMES[g])].some((s) => plain(s).includes(term))),
  })).filter(({ ids }) => ids.length);
  const all = groups.every(({ g }) => expanded.includes(g));
  const total = groups.reduce((n, group) => n + group.ids.length, 0);
  return (
    <section class="bl-list" aria-labelledby="bl-list-title">
      <h3 id="bl-list-title" class="visually-hidden">{say(LN.list)}</h3>
      <div class="bl-search">
        <input ref={search} type="search" class="bl-find" aria-label={say(LN.find)} placeholder={say(LN.find)} autoComplete="off"
          value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
        {query ? (
          <button type="button" onClick={() => { setQuery(''); search.current?.focus(); }}>{say(LN.clear)}</button>
        ) : (
          <button type="button" onClick={() => setExpanded(all ? [] : [...GROUPS])}>{say(all ? LN.collapse : LN.expand)}</button>
        )}
      </div>
      <div role="status" class={term ? 'bl-results' : 'visually-hidden'}>{total ? partsCount(say, total) : say(LN.none)}</div>
      <div class="bl-groups">
        {groups.map(({ g, ids }) => {
          const open = !!term || expanded.includes(g);
          return (
            <section key={g} class="bl-group" data-group={g} aria-labelledby={`bl-group-${g}`}>
              <h4 id={`bl-group-${g}`}>{term ? say(GROUP_NAMES[g]) : (
                <button type="button" aria-expanded={open} aria-controls={`bl-parts-${g}`}
                  onClick={() => setExpanded(open ? expanded.filter((k) => k !== g) : [...expanded, g])}>
                  {say(GROUP_NAMES[g])} <span>{partsCount(say, ids.length)}</span>
                </button>
              )}</h4>
              <ul id={`bl-parts-${g}`} class="bl-parts" hidden={!open}>
                {ids.map((p) => (
                  <li key={p}><button type="button" class="btn bl-part" data-part={p} aria-pressed={p === now} onClick={(e) => onPick(p, e.currentTarget)}>{say(nameOf(p))}</button></li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}

/** `kind`: the type to open on, from the Bike finder's link (#/tools?learn=<type>); anything else opens as before. */
export function LearnScreen({ services, kind: asked }: { services: TyreServices; kind?: string | undefined }) {
  const [tick, redraw] = useState(0);
  void choiceVersion.value;
  useEffect(() => {
    const again = (): void => redraw((n) => n + 1);
    const onStorage = (e: Event): void => { const k = (e as StorageEvent).key; if (k === null || k.startsWith('loadcheck:') || k.startsWith('copilot:bikeChoice')) again(); };
    const onShow = (e: Event): void => { if ((e as PageTransitionEvent).persisted) again(); };
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', onShow);
    return () => { window.removeEventListener('storage', onStorage); window.removeEventListener('pageshow', onShow); };
  }, []);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!document.activeElement?.hasAttribute('data-ask-finch')) title.current?.focus();
  }, []);

  const record = chosenBike(services);
  const [shown, setShown] = useState<Shown>(() => (KINDS as readonly string[]).includes(asked ?? '') ? asked as LearnKind : record ? 'own' : 'gravel');
  const kind: Shown = shown === 'own' && !record ? 'gravel' : shown;
  const bike: LearnBike = kind === 'own' ? ownBike(resolveBikeSpec(record, null), record) : kindBike(kind);
  const look = kind === 'own' ? record?.look?.paint ?? null : null;
  const [, setReady] = useState(0);
  useEffect(() => {
    if (look && !extras) import('../../core/bike/paint.ts').then((m) => { extras = m; setReady(1); }, () => {});
  }, [look]);
  const theme = themeNow();
  const o = { theme, idPrefix: 'bl' };
  const art = look && extras ? extras.paintedArt(bike.spec, null, o, look) : bikeArt(bike.spec, null, o);

  const parts = partsOf(bike);
  const [picked, setPicked] = useState<LearnId | null>(null);
  const [lessonPart, setLessonPart] = useState<LearnId | null>(null);
  const now = picked && parts.includes(picked) ? picked : null;
  const [said, setSaid] = useState('');
  const figure = useRef<HTMLDivElement>(null);
  const wanted = language.value;
  const [words, setWords] = useState<LessonWords | null>();
  const lesson = words?.lang === wanted ? words : null;
  const lang = lesson?.lang ?? 'en';
  const say = lesson?.say ?? fillText;
  const wording: LocalizedWords = { lang, say };
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    void descriptions(wanted).then((data) => { if (active) setWords(data); });
    return () => { active = false; };
  }, [wanted, retry]);
  const from = useRef<HTMLButtonElement | null>(null);
  // A pick from "Connects to" replaces the buttons, the pressed one too: the focus goes to the part's name (review of PR 127, I5).
  const nameEl = useRef<HTMLHeadingElement>(null);
  const toName = useRef(false);
  useEffect(() => { if (toName.current) { toName.current = false; nameEl.current?.focus(); } });
  const pick = (id: LearnId, source?: HTMLButtonElement): void => {
    if (!toName.current) from.current = source ?? null;
    setPicked(id);
    const partName = say(nameOf(id));
    setSaid(lesson ? LN.said(partName, lesson.parts[id].split(/(?<=\.)\s/)[0]!) : partName);
    // Measure after the label and text have changed. Leave the focused button available to keyboard users.
    requestAnimationFrame(() => {
      if (source) figure.current?.querySelector('.bl-figure')?.scrollIntoView({ block: 'nearest' });
      figure.current?.querySelector('.bl-does')?.scrollIntoView({ block: 'nearest' });
    });
  };
  const closePart = (): void => {
    setPicked(null);
    const button = from.current?.isConnected ? from.current : figure.current?.querySelector<HTMLButtonElement>('.bl-labels');
    button?.focus();
    button?.scrollIntoView({ block: 'nearest' });
  };
  // Build-up (design 4): the steps of this bike, the one shown (a bike with fewer steps falls back to its last), its parts.
  const [mode, setMode] = useState<Mode>('explore');
  const [labels, setLabels] = useState({ explore: false, build: false, works: true });
  const build = mode === 'build';
  const steps = stepsOf(bike);
  const [at, setAt] = useState(0);
  const [takingApart, setTakingApart] = useState(false);
  const index = Math.min(at, steps.length - 1);
  const i = takingApart ? steps.length - 1 - index : index;
  const step = steps[i]!;
  const inStep = stepParts(bike, step);
  const last = index === steps.length - 1;
  // Back turns itself off on the first step: the focus then goes to Next, never to the page (review of PR 128, I5).
  const backBtn = useRef<HTMLButtonElement>(null);
  const nextBtn = useRef<HTMLButtonElement>(null);
  // How it works: the topic and its step stay while the page is open, across the other two ways in.
  const works = mode === 'works';
  const [wk, setWk] = useState<WorksChunk | undefined>(worksChunk);
  const [wkFailed, setWkFailed] = useState(false);
  const [wkTry, setWkTry] = useState(0);
  const [topic, setTopic] = useState<WorkTopic>('cranks');
  const [wat, setWat] = useState(0);
  const wCount = wk ? wk.stepCount(topic) : 1;
  const wi = Math.min(wat, wCount - 1);
  useEffect(() => {
    if (!works || wk) return undefined;
    let alive = true;
    import('./works.tsx').then((m) => {
      worksChunk = m;
      if (alive) setWk(m);
      void m.loadLessons();
    }, () => { if (alive) setWkFailed(true); });
    return () => { alive = false; };
  }, [works, wk, wkTry]);
  const stepCopy = works && wk ? wk.stepText(topic, wi) : null;
  useEffect(() => { if (wk && stepCopy) setSaid(wk.sayStep(bike, topic, wi, wording)); }, [works, stepCopy, lang]);
  const stepper = build ? { at: index, count: steps.length } : stepCopy ? { at: wi, count: wCount } : null;
  const modes = useRef<HTMLDivElement>(null);
  const controlsReady = stepper !== null;
  // On short screens reveal the first step's controls, keeping the switch that opened it in view.
  useLayoutEffect(() => {
    if (!controlsReady) return;
    const frame = requestAnimationFrame(() => {
      nextBtn.current?.scrollIntoView({ block: 'nearest' });
      modes.current?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [mode, controlsReady]);
  // A turn that takes away the focused part button or link (it is not in the new step) hands the focus to Next, never to the page
  // (review of PR 157, I3; Build-up and How it works alike). In the same commit as the new step, so the focus is never seen on the page.
  const refocus = useRef(false);
  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    if (document.activeElement === null || document.activeElement === document.body) nextBtn.current?.focus();
    figure.current?.querySelector('.bl-figure')?.scrollIntoView({ block: 'nearest' });
    nextBtn.current?.scrollIntoView?.({ block: 'nearest' });
  });
  const turn = (to: number, reverse = takingApart): void => {
    const count = stepper?.count ?? 1;
    const n = (to + count) % count;
    setPicked(null);
    if (works && wk) {
      setWat(n);
      setSaid(wk.sayStep(bike, topic, n, wording));
    } else {
      setAt(n);
      setTakingApart(reverse);
      const shown = steps[reverse ? steps.length - 1 - n : n]!;
      const heading = buildHeading(say, n + 1, steps.length, shown, reverse);
      const line = reverse ? undefined : lesson?.build[stepLine(bike, shown)];
      setSaid(line ? `${heading}. ${line}` : heading);
    }
    if (n === 0 && document.activeElement === backBtn.current) nextBtn.current?.focus();
    refocus.current = true;
  };
  const onTopic = (t: WorkTopic): void => { setTopic(t); setWat(0); setPicked(null); if (wk) setSaid(wk.sayStep(bike, t, 0, wording)); };
  const openPartLesson = (part: LearnId, topic: WorkTopic): void => {
    setLessonPart(part);
    onTopic(topic);
    setMode('works');
    modes.current?.querySelector<HTMLButtonElement>('[data-mode="works"]')?.focus();
  };
  const backToPart = (part: LearnId): void => {
    setLessonPart(null);
    setMode('explore');
    if (parts.includes(part)) {
      toName.current = true;
      pick(part);
    } else {
      setPicked(null);
      modes.current?.querySelector<HTMLButtonElement>('[data-mode="explore"]')?.focus();
    }
  };
  const matchingLesson = mode === 'explore' && now ? PART_LESSON[now] : undefined;
  // Another bike shown: the step is said again, with or without its line for a part this bike lacks (review of PR 157, M3).
  const shownKind = useRef(kind);
  useEffect(() => {
    if (shownKind.current === kind) return;
    shownKind.current = kind;
    if (works && wk) setSaid(wk.sayStep(bike, topic, wi, wording));
  }, [kind]);
  const onKey = (e: KeyboardEvent): void => {
    if (!stepper || (e.target as Element | null)?.closest?.('select, input')) return;
    if (e.key === 'ArrowRight' && stepper.at < stepper.count - 1) { e.preventDefault(); turn(stepper.at + 1); }
    if (e.key === 'ArrowLeft' && stepper.at > 0) { e.preventDefault(); turn(stepper.at - 1); }
  };
  const wMarked = works && wk ? wk.stepMarked(bike, topic, wi) : [];
  const labelled = build ? inStep : works ? wMarked : MAIN;
  // Follow connections only to parts present on the drawing at this stage of the build.
  const connected = now ? linksOf(bike, now).filter((id) => !build || steps.slice(0, i + 1).includes(stepOf(id))) : [];
  const name = kind === 'own' ? art.label : lang === 'de'
    ? say('A typical %1 bike', say(KIND_NAMES[kind])) : LN.typical(KIND_NAMES[kind]);
  const addHref = savedBikeIds(services.storage).length === 0 ? bikeDetailsHref('new', 'tools') : null;
  const tag = now ? tagOf(now) : undefined;
  const buildLine = build && !takingApart ? lesson?.build[stepLine(bike, step)] : undefined;
  const heading = buildHeading(say, index + 1, steps.length, step, takingApart);

  return (
    <div class="bl" data-tick={tick} lang={lang}>
      <ToolBack />
      <div class="with-info">
        <h2 class="bl-title" tabIndex={-1} ref={title}>{say(LN.title)}</h2>
        <InfoHelp title={say(LN.title)} closeLabel={say('Close')}><p>{say(LN.intro)}</p></InfoHelp>
      </div>
      <div class="bl-picker">
        <label class="bl-kind">
          <span class="visually-hidden">{say(LN.kinds)}</span>
          <select value={kind} onChange={(e) => setShown((e.currentTarget as HTMLSelectElement).value as Shown)}>
            {record ? <option value="own">{say(LN.yourBike)}{record.name ? `: ${record.name}` : ''}</option> : null}
            {KINDS.map((k) => <option key={k} value={k}>{say(KIND_NAMES[k])}</option>)}
          </select>
        </label>
        {addHref ? <a class="bl-add" href={addHref}>{say(LN.add)}</a> : null}
      </div>
      {kind === 'own' && record && (bike.shows || bike.single) ? (
        <p class="muted bl-shows">
          {bike.single ? `${say(LN.single)} ` : ''}
          {bike.shows?.brakes ? `${say(LN.showsBrakes(bike.shows.brakes))} ` : ''}{bike.shows?.drive ? `${say(LN.showsDrive)} ` : ''}
          {/* A link to set only what the rider has not answered: brakes set as Other were answered (follow-up of 14 Nov). */}
          {bike.shows?.brakes === 'unset' || bike.shows?.drive ? <a href={bikeDetailsHref(record.id, 'tools')}>{say(LN.setThem)}</a> : null}
        </p>
      ) : null}
      <div class="bl-modes" role="group" aria-label={say(LN.modes)} ref={modes}>
        {MODES.map((m) => (
          <button key={m} type="button" class="btn bl-mode" data-mode={m} aria-pressed={mode === m}
            onClick={() => { setMode(m); setPicked(null); if (m !== 'works') setLessonPart(null); }}>{say(MODE_NAMES[m])}</button>
        ))}
      </div>
      <div class="bl-main" onKeyDown={(e) => onKey(e as unknown as KeyboardEvent)}>
        <div class="bl-left" ref={figure}>
          {works && lessonPart ? <p><button type="button" class="btn" onClick={() => backToPart(lessonPart)}>{say(LN.backPart)}</button></p> : null}
          {works && wk ? <wk.TopicPick topic={topic} onTopic={onTopic} say={say} /> : null}
          {/* A zoom of its own in each mode: one made in Explore never crops a Build-up step (sweep 2 of 15 Nov 2026, #7). */}
          <LearnDrawing key={`${kind} ${mode}`} bike={bike} art={art} picked={now}
            marked={now ? [now] : build ? inStep : wMarked}
            labelled={labelled} labelsOn={labels[mode]} onLabels={() => setLabels({ ...labels, [mode]: !labels[mode] })}
            onPick={(id) => pick(id)} upto={build ? step : 'ebike'} lang={lang} say={say} roll={mode === 'explore'}
            name={build ? `${name}. ${heading}` : works && wk ? `${name}. ${wk.worksHeading(topic, wi, say)}` : name} />
          {now ? (
            <section class="bl-entry" aria-labelledby="bl-part-name">
              <h3 class="bl-name" tabIndex={-1} ref={nameEl} id="bl-part-name">{say(nameOf(now))}</h3>
              <button type="button" class="bl-close" aria-label={say(LN.close)} onClick={closePart}>×</button>
              {lesson ? <p class="bl-does">{lesson.parts[now]}</p> : words === null ? (
                <p class="notice" role="status">{say(LN.unavailable)} <button type="button" class="btn" onClick={() => { nameEl.current?.focus(); setRetry(retry + 1); }}>{say(LN.worksRetry)}</button></p>
              ) : null}
              {tag ? <p class="muted bl-tag">{say('Only on bikes with %1.', say(tagWords(tag)))}</p> : null}
              {matchingLesson ? <p><button type="button" class="btn" onClick={() => openPartLesson(now, matchingLesson)}>{say(LN.partLesson)}</button></p> : null}
              {connected.length ? <h4 class="bl-connects">{say(LN.connects)}</h4> : null}
              <ul class="bl-links">
                {connected.map((l) => (
                  <li key={l}><button type="button" class="btn bl-link" onClick={() => { toName.current = true; pick(l); }}>{say(nameOf(l))}</button></li>
                ))}
              </ul>
            </section>
          ) : !build && !works ? <p class="bl-hint">{say(LN.tapHint)}</p> : null}
        </div>
        {build ? (
          <section class="bl-build" aria-labelledby="bl-step-title">
            <progress max={steps.length} value={index + 1} aria-hidden="true" />
            <h3 id="bl-step-title" class="bl-step">{heading}</h3>
            {buildLine ? <p class="bl-line">{buildLine}</p> : !takingApart && (words === null || lesson) && (
              <p class="notice" role="status">{say(LN.unavailable)} <button type="button" class="btn"
                onClick={() => { nextBtn.current?.focus(); setRetry(retry + 1); }}>{say(LN.worksRetry)}</button></p>
            )}
            {last && !takingApart ? <p class="muted bl-built">{say(LN.built)}</p> : null}
            <div class="bl-steps">
              <button type="button" ref={backBtn} class="btn bl-back" disabled={index === 0} onClick={() => turn(index - 1)}>{say(LN.back)}</button>
              <button type="button" ref={nextBtn} class="btn btn-primary bl-next" onClick={() => turn(last ? 0 : index + 1, takingApart && !last)}>
                {say(takingApart ? (last ? 'Build again' : 'Remove these parts') : (last ? LN.again : LN.next))}
              </button>
              {last && !takingApart ? <button type="button" class="btn" onClick={() => turn(0, true)}>{say('Take the bike apart')}</button> : null}
            </div>
            <ul class="bl-parts" aria-label={say(LN.stepParts)}>
              {inStep.map((p) => (
                <li key={p}><button type="button" class="btn bl-part" data-part={p} aria-pressed={p === now} onClick={(e) => pick(p, e.currentTarget)}>{say(nameOf(p))}</button></li>
              ))}
            </ul>
          </section>
        ) : null}
        {works && wk ? <wk.WorksSteps bike={bike} topic={topic} at={wi} picked={now} onPick={pick} onTurn={turn} backRef={backBtn} nextRef={nextBtn} words={wording} /> : null}
        {works && !wk && wkFailed ? (
          <p class="notice" role="status">{say(LN.worksFailed)} <button type="button" class="btn" onClick={() => { setWkFailed(false); setWkTry((n) => n + 1); }}>{say(LN.worksRetry)}</button></p>
        ) : null}
        {build || works ? null : <PartList parts={parts} now={now} onPick={pick} say={say} />}
      </div>
      <p class="visually-hidden" aria-live="polite">{said}</p>
    </div>
  );
}
