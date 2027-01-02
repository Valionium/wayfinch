import { ToolBack } from '../../ui/back-bar/back-bar.tsx';
// The Bike finder (design of 14 November 2026): Tools' page at #/tools?finder, its own chunk loaded from the Tools chunk. Five questions as
// radios (the tyre tool's look), then the bike types that fit, best first, each with its reasons, what to look for and a link to its
// drawing in How a bike is built. It keeps the answers in its one copilot:* key (answers.ts), and never changes a saved bike.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { InfoHelp } from '../../ui/info-help.tsx';
import { fillText, useGermanTripText } from '../../ui/language.ts';
import { W } from '../../core/wording/en.ts';
import { complete, findTypes, lookFor, missing, ORDER, QUESTIONS, TYPES } from '../../core/finder/rank.ts';
import type { AnswerKey, Answers, FinderType, Question } from '../../core/finder/rank.ts';
import { FN, FN_ANSWERS, FN_LOOK_LABEL, FN_MOTOR_TOO, FN_NEED, FN_QUESTIONS, FN_QUESTIONS_LEFT, FN_TYPES, FN_WHY } from '../../core/wording/en-finder.ts';
import type { LookWords } from '../../core/wording/en-finder.ts';
import detailsUrl from '../../core/wording/en-finder-details.json?url';
import { bikeDetailsHref } from '../../ui/bike/link.ts';
import { clearAnswers, readAnswers, writeAnswers } from './answers.ts';
import './finder.css';

/** The type whose drawing the rider opened last: back from How a bike is built, the focus goes to its link. This visit only. */
let followed: FinderType | null = null;

type Details = { mind: Partial<Record<AnswerKey, string>>; look: Record<FinderType, LookWords> };
let cachedDetails: Details | null = null;
let loadingDetails: Promise<Details> | null = null;
function loadDetails(): Promise<Details> {
  if (cachedDetails) return Promise.resolve(cachedDetails);
  return loadingDetails ??= fetch(detailsUrl).then(async (response) => {
    if (!response.ok) throw new Error('Finder details unavailable');
    const data = await response.json() as Partial<Details> | null;
    if (!data?.mind || !data.look || !TYPES.every((type) => typeof data.look?.[type]?.tyres === 'string')) {
      throw new Error('Finder details incomplete');
    }
    cachedDetails = data as Details;
    return cachedDetails;
  }).finally(() => { loadingDetails = null; });
}

const EVENTS = ['storage', 'pageshow', 'copilot:deleted'];
const firstRadio = (root: HTMLElement | null, q: Question): HTMLInputElement | null | undefined => root?.querySelector<HTMLInputElement>(`input[name="bf-${q}"]`);

/** `back`: Tools came here straight from How a bike is built (the phone's back), not from its card. */
export function FinderScreen({ back }: { back: boolean }) {
  const german = useGermanTripText();
  const t = german?.finder ?? fillText;
  const questionsLeft = (n: number) => t(n === 1 ? FN_QUESTIONS_LEFT.one : FN_QUESTIONS_LEFT.many, n);
  const [answers, setAnswers] = useState<Answers>(readAnswers);
  // A complete set kept from an earlier visit shows its list at once.
  const [shown, setShown] = useState(() => complete(answers));
  const [asked, setAsked] = useState(false);
  const [said, setSaid] = useState('');
  const [details, setDetails] = useState(cachedDetails);
  const [detailsFailed, setDetailsFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const toList = useRef(false);

  useEffect(() => {
    const type = back ? followed : null;
    followed = null;
    if (document.activeElement?.hasAttribute('data-ask-finch')) return;
    const link = type ? root.current?.querySelector<HTMLAnchorElement>(`a[data-finder-learn="${type}"]`) : null;
    if (link) link.focus(); else title.current?.focus();
  }, []);
  // Another tab's change, Delete co-pilot data here or there, a return from the back/forward cache: read again, so a deleted answer never
  // comes back with the next tap. What is stored is what this page last wrote, so reading it again changes nothing else.
  useEffect(() => {
    const again = (): void => { const a = readAnswers(); setAnswers(a); if (!complete(a)) setShown(false); };
    const w = window;
    for (const t of EVENTS) w.addEventListener(t, again);
    return () => { for (const t of EVENTS) w.removeEventListener(t, again); };
  }, []);
  // The focus goes to the list in the commit that draws it (a layout effect), and only once the heading is there: an effect left waiting for
  // the next frame by an answer's render runs first when Show comes within that frame, and would take the request with no list to focus
  // (the flake of 14 Nov 2026, CI of PRs 160 and 163).
  useLayoutEffect(() => { if (toList.current && heading.current) { toList.current = false; heading.current.focus(); } });

  // The same words twice are said again: the second time they end in a no-break space, so the live line changes (review of PR 158, M2).
  const say = (t: string): void => setSaid((s) => (s === t ? `${t}\u00a0` : t));
  const pick = (q: Question, v: string): void => {
    const next = { ...answers, [q]: v } as Answers;
    setAnswers(next);
    writeAnswers(next);
    if (shown) say(t(FN.updated));
  };
  const show = (): void => {
    const gaps = missing(answers);
    if (gaps.length > 0) {
      setAsked(true);
      say(questionsLeft(gaps.length));
      firstRadio(root.current, gaps[0]!)?.focus();
      return;
    }
    setAsked(false);
    setSaid('');
    if (shown) heading.current?.focus();
    else { setShown(true); toList.current = true; }
  };
  const startAgain = (): void => {
    // the focus moves before the list goes, so it never falls to the page
    firstRadio(root.current, 'rides')?.focus();
    clearAnswers();
    setAnswers({});
    setShown(false);
    setAsked(false);
    setSaid('');
  };

  const left = missing(answers).length;
  const full = shown && complete(answers) ? answers : null;
  const fits = full ? findTypes(full) : null;
  const showingResults = full !== null;
  useEffect(() => {
    if (!showingResults || details) return;
    let active = true;
    void loadDetails().then((data) => { if (active) setDetails(data); }, () => { if (active) setDetailsFailed(true); });
    return () => { active = false; };
  }, [showingResults, retry]);
  return (
    <div class="bf" ref={root} lang={german ? 'de' : 'en'}>
      <ToolBack />
      <div class="with-info">
        <h2 class="bf-title" tabIndex={-1} ref={title}>{t(FN.title)}</h2>
        <InfoHelp title={t(FN.title)} closeLabel={t(W.appAheadClose)}>{t(FN.intro)}</InfoHelp>
      </div>
      {ORDER.map((q) => (
        <fieldset key={q} class="tyre-choice bf-q">
          <legend class="bf-legend">{t(FN_QUESTIONS[q])}</legend>
          <div class="tyre-options">
            {(QUESTIONS[q] as readonly string[]).map((v) => (
              <label key={v} class="tyre-option">
                <input type="radio" name={`bf-${q}`} value={v} checked={answers[q] === v} onChange={() => pick(q, v)} />
                {t((FN_ANSWERS[q] as Readonly<Record<string, string>>)[v]!)}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {asked && left > 0 && !fits ? <p class="bf-left">{questionsLeft(left)}</p> : null}
      <button type="button" class="btn btn-primary bf-show" onClick={show}>{t(FN.show)}</button>
      {full && fits ? (
        <section class="bf-results" aria-labelledby="bf-results-title">
          <div class="with-info">
            <h3 id="bf-results-title" tabIndex={-1} ref={heading}>{t(FN.results)}</h3>
            <InfoHelp title={t(FN.results)} closeLabel={t(W.appAheadClose)}><p>{t(FN.order)}</p><p>{t(FN.frame)}</p></InfoHelp>
          </div>
          {!details ? <p role="status">{detailsFailed ? <>
            {t(FN.detailsFailed)}{' '}
            <button type="button" class="btn" onClick={() => { heading.current?.focus(); setDetailsFailed(false); setRetry((n) => n + 1); }}>{t(FN.retry)}</button>
          </> : t(FN.detailsLoading)}</p> : null}
          <ol class="bf-list">
            {fits.map((f) => (
              <li key={f.type} class="bf-type" data-finder-type={f.type}>
                <h4>{t(FN_TYPES[f.type])}</h4>
                <p class="bf-sub">{t(FN.why)}</p>
                <ul class="bf-why">{f.why.map((k) => <li key={k}>{t(FN_WHY[k as AnswerKey]?.[f.type] ?? FN_NEED[k]!)}</li>)}</ul>
                {details ? <>
                  {f.mind && details.mind[f.mind] ? <p class="bf-mind"><strong>{t(FN.mind)}</strong> {t(details.mind[f.mind]!)}</p> : null}
                  <p class="bf-sub">{t(FN.look)}</p>
                  <ul class="bf-look">
                    {lookFor(f.type, full).map((k) => <li key={k}><strong>{t(FN_LOOK_LABEL[k])}:</strong> {t(details.look[f.type][k] ?? FN_MOTOR_TOO)}</li>)}
                  </ul>
                </> : null}
                <a class="bf-learn" href={`#/tools?learn=${f.type}`} data-finder-learn={f.type} onClick={() => { followed = f.type; }}>
                  {t(FN.learn)}<span class="visually-hidden"> ({t(FN_TYPES[f.type])})</span>
                </a>
              </li>
            ))}
          </ol>
          <p class="muted bf-add"><a href={bikeDetailsHref('new', 'tools')}>{t(FN.add)}</a> {t(FN.addAfter)}</p>
          <button type="button" class="btn bf-again" onClick={startAgain}>{t(FN.again)}</button>
        </section>
      ) : null}
      <p class="visually-hidden bf-said" aria-live="polite">{said}</p>
    </div>
  );
}
