// The Tools tab pairs packing, maintenance and learning tools. It reads the planner and tyre results for this visit.
import { useEffect, useRef, useState } from 'preact/hooks';
import { CL } from '../../core/wording/en-care-link.ts';
import { GA } from '../../core/wording/en-advisor.ts';
import { HN } from '../../core/wording/en-hint.ts';
import { W } from '../../core/wording/en.ts';
import { TK } from '../../core/wording/en-tyre-card.ts';
import { savedBikeIds, toolBike } from '../../tools/tyre/choice.ts';
import { TL } from '../../core/wording/en-tools.ts';
import { LL } from '../../core/wording/en-learn-link.ts';
import { FL } from '../../core/wording/en-finder-link.ts';
import { readStore } from '../../tools/tyre/storage.ts';
import type { SummaryInfo } from '../../tools/tyre/model.ts';
import type { TyreServices } from '../../tools/tyre/services.ts';
import type { LoadSummary } from '../../core/types.ts';
import { noteSeen } from '../bike/hint-seen.ts';
import { bikeDetailsHref } from '../bike/link.ts';
import { bikeSource, refreshBikeSource } from '../bike/live.ts';
import { BagCard, DRAWN_KEY } from './bag-card.tsx';
import { BikeLine } from './bike-line.tsx';
import { choiceVersion } from './bike-choice.ts';
import { fillText, useGermanTripText } from '../language.ts';
import type { LocalizedWords, Translate } from '../language.ts';
import { lazy } from '../lazy.tsx';
import { savedDay } from '../saved-day.ts';
// These five cards arrive after the bike. Bring their icons in this chunk so rendering them starts no more requests.
import advisorIcon from './icons/advisor.svg?inline';
import pressureIcon from './icons/pressure.svg?inline';
import careIcon from './icons/care.svg?inline';
import finderIcon from './icons/finder.svg?inline';
import learnIcon from './icons/learn.svg?inline';

// How a bike is built (design of 14 Nov 2026): Tools' own page at #/tools?learn, a chunk of its own loaded from here. An address under
// Tools rather than a screen of the shell's, so the first screen carries nothing of it (its budget never rises).
const LearnScreen = lazy(() => import('../../tools/learn/ui.tsx').then((m) => m.LearnScreen));
export const LEARN_HREF = '#/tools?learn';
// The Bike finder (design of 14 Nov 2026): Tools' own page at #/tools?finder, a chunk of its own loaded from here, as How a bike is built.
const FinderScreen = lazy(() => import('../../tools/finder/ui.tsx').then((m) => m.FinderScreen));
export const FINDER_HREF = '#/tools?finder';

type Page = { page: 'cards' | 'learn' | 'finder'; kind?: string | undefined };
/** The page the address names; #/tools?learn=<type> (the Bike finder's links) opens How a bike is built on that type. */
function pageShown(): Page {
  const m = typeof location === 'undefined' ? null : /^#\/tools\?(learn|finder)(?:=([a-z]+))?$/.exec(location.hash);
  return m ? { page: m[1] as Page['page'], kind: m[2] } : { page: 'cards' };
}

/** Tools: its cards, or How a bike is built or the Bike finder while the address says so. */
export function ToolsScreen({ services }: { services: TyreServices }) {
  const [shown, setShown] = useState(pageShown);
  useEffect(() => {
    // The window as the effect saw it: a cleanup that comes late (a test's page already gone) still finds it.
    const w = window;
    const on = (): void => setShown(pageShown());
    w.addEventListener('hashchange', on);
    return () => w.removeEventListener('hashchange', on);
  }, []);
  // Back from a page to the cards: the focus goes to that card's Open link rather than the page's start (review of PR 127, M3), and
  // Tools shows from its top, not scrolled down to that card (follow-up of 14 Nov). Back from How a bike is built to the finder, the
  // finder puts the focus on the link the rider followed.
  const page = shown.page;
  const was = useRef(page);
  useEffect(() => {
    if (was.current !== 'cards' && page === 'cards') {
      document.querySelector<HTMLAnchorElement>(`a[href="${was.current === 'learn' ? LEARN_HREF : FINDER_HREF}"]`)?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    was.current = page;
  }, [page]);
  if (page === 'learn') return <LearnScreen key={shown.kind} services={services} kind={shown.kind} />;
  // Straight from How a bike is built to the finder is the phone's back (the page has no link there): the finder then focuses the link followed.
  return page === 'finder' ? <FinderScreen back={was.current === 'learn'} /> : <ToolsCards services={services} />;
}

// The advisor in the bag planner; closing it comes back here (GA-BACK).
const ADVISOR_HREF = '/tools/bags/#gear-advisor&back=tools';
const trimBar = (n: number): number => Number(n.toFixed(2));

/** The bag card's line once this screen is here: with the bottles in the plan's cages, as the load summary has them; none, the card's own. */
function bagLine(sum: SummaryInfo | null, full: LoadSummary | null, say: Translate, number?: (value: number) => string): string | undefined {
  if (!sum) return say(W.tyreBagCardNone);
  const bottles = full && !('empty' in full) ? full.water.bottles.length : 0;
  if (!number) return bottles ? TK.tyreBagCardBottles(sum.bagCount, bottles, sum.carriedKg) : undefined;
  const bags = say(sum.bagCount === 1 ? '%1 bag' : '%1 bags', number(sum.bagCount));
  const luggage = bottles ? `${bags}, ${say(bottles === 1 ? '%1 bottle' : '%1 bottles', number(bottles))}` : bags;
  return `${luggage} · ${number(Number(sum.carriedKg.toFixed(1)))} kg`;
}

const savedDate = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });
const openTool = (say: Translate, title: string) => say(W.tyreCardOpen + ' %1', title);

function ToolsCards({ services }: { services: TyreServices }) {
  const german = useGermanTripText();
  const say = german?.say ?? fillText;
  const words: LocalizedWords = { say, lang: german ? 'de' : 'en' };
  // The bag planner's bikes and plan may change in another tab, or while the phone was elsewhere: read them again when told and when the
  // page shows again (as the tyre tool does), so a removed bike is never offered and the cards follow the plan.
  const [tick, redraw] = useState(0);
  const source = bikeSource.value;
  // Reading the version here draws the bag card again when the bike line (or another window) changes the choice.
  void choiceVersion.value;
  // A place seen, for the first-run bike hint (wish 17).
  useEffect(() => noteSeen('t'), []);
  useEffect(() => {
    const again = (): void => { refreshBikeSource(); redraw((n) => n + 1); };
    const onStorage = (e: Event): void => { const k = (e as StorageEvent).key; if (k === null || k.startsWith('loadcheck:')) again(); };
    // A page that was not restored from the cache has read everything fresh already (BK-RETURN).
    const onShow = (e: Event): void => { if ((e as PageTransitionEvent).persisted) again(); };
    const onVisible = (): void => { if (document.visibilityState !== 'hidden') again(); };
    const [w, d] = [window, document];
    w.addEventListener('storage', onStorage);
    w.addEventListener('pageshow', onShow);
    d.addEventListener('visibilitychange', onVisible);
    return () => { w.removeEventListener('storage', onStorage); w.removeEventListener('pageshow', onShow); d.removeEventListener('visibilitychange', onVisible); };
  }, []);
  const host = services.host();
  const read = readStore(services.storage);
  // Prefer the plan's result, then the most recent. Always name the bike it came from.
  const entries = read.ok ? read.store.entries : {};
  const last = (host.planBikeId ? entries[host.planBikeId]?.last : null)
    ?? Object.values(entries).map((entry) => entry.last).filter((result) => !!result)
      .sort((a, b) => b.at.localeCompare(a.at))[0];
  // The bag card draws the chosen bike at once: a saved bike the rider picked, the plan moving to it at the bag planner's next open
  // (owner, 7 Nov 2026). "Without a bike" moves the plan to the standard bike there (TB-PAGE-NO-BIKE): the card draws it grey, and says
  // so. A plan-only bike changes nothing there (TB-PAGE-FOLLOWS), so the card keeps the plan's bike.
  const saved = savedBikeIds(services.storage);
  const choice = toolBike(services.storage, host, saved);
  const planOnly = source.bike !== null && !saved.includes(source.bike.id);
  const chosen = choice.picked && !planOnly ? (choice.id === null ? null : source.bikes.find((b) => b.id === choice.id)) : undefined;
  // Kept for this tab, so the first screen draws it too when the rider comes back (re-check of PR 65, R3).
  useEffect(() => {
    try {
      if (chosen === undefined) sessionStorage.removeItem(DRAWN_KEY);
      else sessionStorage.setItem(DRAWN_KEY, JSON.stringify([chosen?.id ?? null, source.bike?.id ?? null]));
    } catch { /* the plan's bike is drawn first then, as before */ }
  });
  const packTitle = say(W.tyreBagCardTitle);
  const bagCopy = german ? { title: packTitle, open: openTool(say, packTitle) } : undefined;
  const at = host.summary?.at;
  const stamp = at ? savedDay(at) : null;
  const savedBag = at && stamp ? (german
    ? say('Saved %1', savedDate.format(new Date(at)))
    : W.tyreBagCardAge(stamp)) : null;
  const number = german?.saved.number;
  const packed = bagLine(host.summary, source.summary, say, number);
  const pressure = (value: number) => (number ?? String)(trimBar(value));
  return (
    <>
      <BagCard services={services} chosen={chosen} copy={bagCopy} line={packed} saved={savedBag}>
        <BikeLine services={services} tick={tick} words={words} none={source.bike ? null : (
          <p class="bike-line" data-hint-line>
            <span>{say(W.tyreBikeLabel)}: {say(HN.hintToolsTypical)}</span>
            <a href={bikeDetailsHref('new', 'tools')}>{say(HN.hintToolsAdd)}</a>
          </p>
        )} />
        {chosen === null ? <p class="muted tools-no-bike">{say(TL.toolsNoBike)}</p> : null}
      </BagCard>
      {[
        { title: GA.advisorCardTitle, href: ADVISOR_HREF, icon: advisorIcon, line: say(GA.advisorCardLine), onClick: () => noteSeen('g') },
        {
          title: TK.tyreCardTitle, href: '#/tools/tyre', icon: pressureIcon,
          line: last ? (german
            ? say('front %1 · rear %2 bar', pressure(last.frontBar), pressure(last.rearBar))
            : TK.tyreCardLast(pressure(last.frontBar), pressure(last.rearBar))) : say(W.tyreCardNone),
          bike: last?.bike ? (german ? say('For %1', last.bike) : TK.tyreCardBike(last.bike)) : undefined,
        },
        { title: CL.careCardTitle, href: '#/tools/care', icon: careIcon, line: say(TL.toolsCare) },
        { title: FL.finderCardTitle, href: FINDER_HREF, icon: finderIcon, line: say(FL.finderCardBody) },
        { title: LL.learnCardTitle, href: LEARN_HREF, icon: learnIcon, line: say(TL.toolsLearn) },
      ].map(({ title, href, icon, line, bike, onClick }) => {
        const name = say(title);
        return (
          <section key={href} class="card tool-entry" lang={words.lang} style={{ '--symbol': `url("${icon}")` }}>
            <h2 aria-label={name}><a href={href} aria-label={openTool(say, name)} onClick={onClick}>{name}</a></h2>
            {line ? <p>{line}</p> : null}
            {bike ? <p>{bike}</p> : null}
          </section>
        );
      })}
    </>
  );
}
