import { ToolBack } from '../../ui/back-bar/back-bar.tsx';
// Bike care (sub-project 12; design 3.1): a fixed, offline reference of what to do to the bike, how often and when, fitted to the chosen
// bike. Browsing never changes the bike. Explicit reminders belong to Wayfinch's own database.
import { passIds } from '../../store/bike-pass.ts';
import { onChanged } from '../../store/changed.ts';
import { PassportPanel } from './passport.tsx';
import { Service } from './service.tsx';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { InfoHelp } from '../../ui/info-help.tsx';
import { fillText, useGermanTripText } from '../../ui/language.ts';
import type { LocalizedWords, Translate } from '../../ui/language.ts';
import { normaliseBike } from '../../core/bike/normalise.ts';
import type { BikeRecord } from '../../core/bike/normalise.ts';
import { resolveBikeSpec } from '../../core/bike/spec.ts';
import type { BikeType } from '../../core/bike/spec.ts';
import { careDetails, careFluid, fitBike, fitted, softTag } from '../../core/care/fit.ts';
import { pictureDetails } from '../../core/care/pictures.ts';
import { byType, riderType } from '../../core/care/type-order.ts';
import { searchCare } from '../../core/care/search.ts';
import type { CareDetails, CareKey, CareTaskOverview, Conditions, Fitted, Part, RoadCardOverview, Section } from '../../core/care/types.ts';
import { C, CARE_TASK_INDEX, CARRY, fitWords, KIND_TAG, PART_LABEL, PARTS, ROAD_CARD_INDEX, SECTION_LABEL, SECTIONS, TAG_LABEL, taskName, tellUsLine } from '../../core/wording/en-care.ts';
import { bikeDetailsHref } from '../../ui/bike/link.ts';
import { choiceVersion } from '../../ui/tools/bike-choice.ts';
import { BikeLine } from '../../ui/tools/bike-line.tsx';
import { HN } from '../../core/wording/en-hint.ts';
import { WB } from '../../core/wording/en-bike.ts';
import { FitLine } from '../../ui/bike/fit-line.tsx';
import { noteSeen } from '../../ui/bike/hint-seen.ts';
import { savedBikeIds, toolBike } from '../tyre/choice.ts';
import type { ReadOnlyStore } from '../tyre/host.ts';
import type { TyreServices } from '../tyre/services.ts';
import { loadBikeView, StepView } from './steps.tsx';
import { cachedCareSearch, loadCareSearch } from './search-words.ts';
import type { StepSource } from './steps.tsx';
import './care.css';

type Tab = 'care' | 'road' | 'passport';
const TABS: { id: Tab; label: string }[] = [{ id: 'care', label: C.careTabCare }, { id: 'road', label: C.careTabRoad }, { id: 'passport', label: 'Bike passport' }];

/** The chosen bike's full record (sub-project 11's choice, else the bike in use), or null for No bike or no saved bike. */
function chosenBike(services: TyreServices): BikeRecord | null {
  const kv: ReadOnlyStore = services.storage;
  const saved = savedBikeIds(kv);
  const { id } = toolBike(kv, services.host(), saved);
  if (!id) return null;
  try {
    const list: unknown = JSON.parse(kv.getItem('loadcheck:bikeProfiles') ?? '[]');
    return Array.isArray(list) ? list.map(normaliseBike).find((b) => b?.id === id) ?? null : null;
  } catch {
    return null;
  }
}

const GERMAN_FILLER = new Set(['mein', 'meine', 'ist', 'sind', 'der', 'die', 'das', 'am']);
const taskCount = (say: Translate, n: number): string => say(n === 1 ? '1 task' : '%1 tasks', n);
const repairCount = (say: Translate, n: number): string => say(n === 1 ? '1 roadside repair' : '%1 roadside repairs', n);

function cardText(c: RoadCardOverview, say: Translate, aliases: string[]): string[] {
  const alias = 'care search:' + c.id;
  const terms = say(alias);
  return [c.problem, PART_LABEL[c.part], say(c.problem), say(PART_LABEL[c.part]), ...aliases, ...(terms === alias ? [] : [terms])];
}

/**
 * The tags of a Not sure detail (and a task's soft tag): "if you have disc brakes"; a task for one kind of rim brake names the kind. Tasks,
 * cards and carry items alike.
 */
function Tags({ item, details, say }: { item: { tags: CareKey[]; applies: Conditions; soft?: CareTaskOverview['soft']; rimBrake?: CareTaskOverview['rimBrake'] }; details: CareDetails; say: Translate }) {
  const soft = softTag(item, details);
  // a soft tag that says a detail's own tag stands in for it (sweep of 14 November 2026, item 45): the condition said once
  const own = soft ? item.tags.filter((k) => !item.soft?.replaces?.includes(k)) : item.tags;
  const all = [...own.map((k: CareKey) => (k === 'brakes' && item.rimBrake ? KIND_TAG(item.rimBrake) : TAG_LABEL(k, item.applies[k] as never))), ...(soft ? [soft] : [])];
  return all.length === 0 ? null : <span class="muted care-tags">{all.map((tag) => say(tag)).join(' · ')}</span>;
}

/**
 * A card or task in the list is one button: a tap opens its full-screen step view at once (the owner's wish of 7 November, care pictures
 * design 2.1; review of PR 72, I4). Its words live in the step view, whose All steps shows them on one page for screen readers.
 */
type OnSteps = (source: StepSource, opener: HTMLButtonElement) => void;
/** Not usual on the rider's type of bike (the owner's answer 5 (a)): after the others, slightly greyed, still tappable; said in words too. */
type Other = BikeType | null;
const TYPE_WORDS: Record<BikeType, string> = {
  road: WB.bikeTypeRoad, gravel: WB.bikeTypeGravel, touring: WB.bikeTypeTouring, trekking: WB.bikeTypeTrekking, mtb: WB.bikeTypeMtb, fat: WB.bikeTypeFat,
};

function Unusual({ type }: { type: Other }) {
  return type ? <span class="visually-hidden" lang="en"> ({C.careLessUsual(TYPE_WORDS[type])})</span> : null;
}

/**
 * What the list fits (the owner's wish of 14 November 2026): a line at the top names the bike's told details, and one button lifts the
 * fit (Show all: every card and task, as with no bike) and brings it back (Fit to my bike). The text is a polite live region, so the change
 * is read out; the button stays the same element, so the focus stays on it. Show all is kept for this visit only (see the pull request).
 */
function CareFit({ details, all, onToggle, words }: { details: string[]; all: boolean; onToggle: () => void; words: LocalizedWords }) {
  const { say, lang } = words;
  return (
    <div class="care-fit">
      <p class="care-fit-text" aria-live="polite">{all ? say(C.careFitAll) : (
        lang === 'de' ? <>{say('Showing what fits your bike')}: <span lang="en">{details.join(', ')}</span>.</> : C.careFitShowing(details.join(', '))
      )}</p>
      <button type="button" class="btn care-fit-toggle" onClick={onToggle}>{say(all ? C.careFitMine : C.careFitShowAll)}</button>
    </div>
  );
}

function RoadItem({ card, details, onSteps, say, other = null }: {
  card: Fitted<RoadCardOverview>; details: CareDetails; onSteps: OnSteps; say: Translate; other?: Other;
}) {
  return (
    <div class={`care-road${other ? ' care-other-type' : ''}`} data-id={card.id} data-part={card.part}>
      <button type="button" class="care-open" aria-haspopup="dialog" onClick={(e) => onSteps({ kind: 'road', item: card }, e.currentTarget)}>
        <span class="care-name">{say(card.problem)}</span> <Tags item={card} details={details} say={say} /><Unusual type={other} />
      </button>
    </div>
  );
}

/** `name`: the task's name as its step view names it (review of PR 160, m-2: under Show all, for the bike when the task fits it). */
function TaskItem({ task, name, details, say, onSteps, other = null }: { task: Fitted<CareTaskOverview>; name: string; details: CareDetails; say: Translate; onSteps: OnSteps; other?: Other }) {
  return (
    <div class={`care-task${other ? ' care-other-type' : ''}`} data-id={task.id}>
      <button type="button" class="care-open" aria-haspopup="dialog" onClick={(e) => onSteps({ kind: 'task', item: task }, e.currentTarget)}>
        <span class="care-name">{name}</span> <Tags item={task} details={details} say={say} /><Unusual type={other} />
      </button>
    </div>
  );
}

/** The mark Trip's Before you leave sets for What to carry (ui/trip/prep.tsx); taken once. A `wf:*` key of this tab only. */
const CARRY_MARK = 'wf:careCarry';
function takeCarryMark(): boolean {
  try {
    const asked = sessionStorage.getItem(CARRY_MARK) === '1';
    sessionStorage.removeItem(CARRY_MARK);
    return asked;
  } catch {
    return false;
  }
}

export function CareScreen({ services }: { services: TyreServices }) {
  const german = useGermanTripText();
  const say = german?.care ?? fillText;
  const words: LocalizedWords = { say, lang: german ? 'de' : 'en' };
  const filler = german ? GERMAN_FILLER : undefined;
  // The bag planner may change its bikes in another tab (a bike deleted: the chosen one falls back, sub-project 11) or while the phone was
  // elsewhere: read them again when told and when the page shows again, as Tools does.
  const [tick, redraw] = useState(0);
  void choiceVersion.value;
  // A place seen, for the first-run bike hint (wish 17).
  useEffect(() => noteSeen('c'), []);
  // The bike view's chunk, fetched while the screen is idle, so the first tap on a part opens it at once (design 7).
  useEffect(() => {
    const w = window as { requestIdleCallback?: (f: () => void) => number; cancelIdleCallback?: (t: number) => void };
    const go = (): void => { void loadBikeView(); };
    const t = w.requestIdleCallback ? w.requestIdleCallback(go) : window.setTimeout(go, 1500);
    return () => { if (w.requestIdleCallback) w.cancelIdleCallback?.(t); else window.clearTimeout(t); };
  }, []);
  useEffect(() => {
    const again = (): void => redraw((n) => n + 1);
    const onStorage = (e: Event): void => { const k = (e as StorageEvent).key; if (k === null || k.startsWith('loadcheck:') || k.startsWith('copilot:bikeChoice')) again(); };
    const onShow = (e: Event): void => { if ((e as PageTransitionEvent).persisted) again(); };
    const onVisible = (): void => { if (document.visibilityState !== 'hidden') again(); };
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', onShow);
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.removeEventListener('storage', onStorage); window.removeEventListener('pageshow', onShow); document.removeEventListener('visibilitychange', onVisible); };
  }, []);

  // Trip's Before you leave asks for What to carry (Trip prep's repair kit): a one-time mark in this tab, read once as the screen opens.
  const [carryAsked] = useState(takeCarryMark);
  const [tab, setTab] = useState<Tab>(carryAsked ? 'road' : 'care');
  const [query, setQuery] = useState('');
  const [searchWords, setSearchWords] = useState(cachedCareSearch);
  const [part, setPart] = useState<Part | null>(null);
  const [partsOpen, setPartsOpen] = useState(false);
  const [expanded, setExpanded] = useState<Section[]>([]);
  const [roadQuery, setRoadQuery] = useState('');
  useEffect(() => {
    if (searchWords) return;
    let active = true;
    void loadCareSearch().then((aliases) => { if (active && aliases) setSearchWords(aliases); });
    return () => { active = false; };
  }, [query, roadQuery, searchWords]);
  const roadSearch = useRef<HTMLInputElement>(null);
  const [openCard, setOpenCard] = useState<string | null>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const [steps, setSteps] = useState<StepSource | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const openSteps: OnSteps = (source, from) => { opener.current = from; setSteps(source); };
  // Closed: focus goes back to the button that opened it, in the same commit that removes the steps: a key pressed at once (Escape, then Tab) starts from the task, never from the page body.
  useLayoutEffect(() => { if (steps === null && opener.current) { opener.current.focus(); opener.current = null; } }, [steps]);
  const title = useRef<HTMLHeadingElement>(null);
  const carryTitle = useRef<HTMLHeadingElement>(null);
  // Opening the screen puts the focus on its title (no Back button above it any more); asked for What to carry, on that heading.
  useEffect(() => {
    // A slow tool can mount after the rider has already closed Finch.
    if (!document.activeElement?.hasAttribute('data-ask-finch')) (carryAsked ? carryTitle : title).current?.focus();
  }, []);
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ care: null, road: null, passport: null });

  const bike = chosenBike(services);
  // Show all (the owner's wish of 14 November 2026): the list as with no bike; not stored, so the next visit fits the bike again
  const [showAll, setShowAll] = useState(false);
  const own = careDetails(bike);
  const ownRim = pictureDetails(bike).rimBrake;
  const told = bike ? fitWords(own, ownRim, careFluid(bike)) : [];
  const all = showAll && told.length > 0;
  const details = all ? careDetails(null) : own;
  const rim = all ? null : ownRim;
  // under Show all, a card or task that does not fit the bike opens as for no bike (every line, the content's own words); one that fits, as for the bike
  const stepBike = (source: StepSource): BikeRecord | null => (all && !fitBike(source.item, own, ownRim).show ? null : bike);
  const type = riderType(bike ? resolveBikeSpec(bike, null) : null);
  // "Add your bike" in the bike view: only while no bike is saved (with bikes saved and none chosen, the rider chose that).
  const ids = savedBikeIds(services.storage);
  const addHref = ids.length === 0 ? bikeDetailsHref('new', 'care') : null;
  // With no bike keep the two reference tabs. A passport outlives a removed bike profile.
  const [archive, setArchive] = useState(false);
  useEffect(() => {
    if (!addHref) return;
    let active = true;
    const check = () => { void passIds().then((keys) => { if (active) setArchive(keys.length > 0); }, () => {}); };
    check();
    const stop = onChanged((key) => { if (key === 'all' || key === 'profile') check(); });
    return () => { active = false; stop(); };
  }, [addHref, tab]);
  const hasPass = !addHref || archive || tab === 'passport';
  const tabs = hasPass ? TABS : TABS.slice(0, 2);
  const tell = bike ? tellUsLine(own) : null;
  const fit = fitted(CARE_TASK_INDEX, details, rim);
  const shown = searchCare(query, part ? fit.filter((t) => t.part === part) : fit,
    (t: CareTaskOverview) => [t.name, PART_LABEL[t.part], say(taskName(t, details)), say(PART_LABEL[t.part]), ...(searchWords?.[t.id] ?? [])], filler);
  // Matches are always visible. Clearing the search restores the rider's schedule exactly as it was.
  const filtering = part !== null || query.trim() !== '';
  const groups = SECTIONS.map((id) => ({ id, tasks: shown.filter((t) => t.section === id) })).filter((g) => g.tasks.length);
  const allOpen = groups.every((g) => expanded.includes(g.id));
  // The Care search also finds Roadside cards (decision 2): only while something is typed, as the bike and the part filter allow.
  const allCards = fitted(ROAD_CARD_INDEX, details);
  const searchRoad = (text: string, cards: typeof allCards) => searchCare(text, cards, (card) => cardText(card, say, searchWords?.[card.id] ?? []), filler);
  const roadMatches = tab === 'road' ? searchRoad(roadQuery, allCards) : [];
  const cardHits = query.trim() === '' ? [] : searchRoad(query, part ? allCards.filter((c) => c.part === part) : allCards);
  const found = cardHits.length > 0
    ? [shown.length ? taskCount(say, shown.length) : '', repairCount(say, cardHits.length)].filter(Boolean).join(', ')
    : taskCount(say, shown.length);
  const carryList = fitted(CARRY, details);

  // A tap on a card in the Care results: the Roadside tab, and that card's step view; closed, focus is on the card there.
  useEffect(() => {
    if (tab !== 'road' || openCard === null) return;
    const button = document.querySelector<HTMLButtonElement>(`.care-road[data-id="${openCard}"] .care-open`);
    const card = allCards.find((c) => c.id === openCard);
    if (button && card) {
      button.scrollIntoView?.({ block: 'nearest' });
      openSteps({ kind: 'road', item: card }, button);
    }
    setOpenCard(null);
  }, [tab, openCard]);

  const choose = (next: Tab): void => { setTab(next); tabRefs.current[next]?.focus(); };
  const onTabKey = (e: KeyboardEvent, at: number): void => {
    const last = tabs.length - 1;
    const to = e.key === 'ArrowRight' ? (at === last ? 0 : at + 1) : e.key === 'ArrowLeft' ? (at === 0 ? last : at - 1) : e.key === 'Home' ? 0 : e.key === 'End' ? last : -1;
    if (to < 0) return;
    e.preventDefault();
    choose(tabs[to]!.id);
  };
  const clearBoth = (): void => { setQuery(''); setPart(null); searchBox.current?.focus(); };
  const togglePeriod = (id: Section, open: boolean): void => {
    setExpanded(open ? expanded.filter((s) => s !== id) : [...expanded, id]);
    // When the last row is near the bottom navigation, make its first task visible without moving focus.
    if (!open) window.requestAnimationFrame(() => {
      document.querySelector(`#care-${id} .care-open`)?.scrollIntoView?.({ block: 'nearest' });
    });
  };

  return (
    <div class="care" data-tick={tick} lang={words.lang}>
      <ToolBack />
      <div class="care-intro">
        <div class="with-info">
          <h2 class="care-title" tabIndex={-1} ref={title}>{say(C.careTitle)}</h2>
          <InfoHelp title={say(C.careTitle)} closeLabel={say(C.careStepsClose)}>{say(C.careIntro)}</InfoHelp>
        </div>
        {/* With no saved bike, the "fits better" line in the bike line's place (wish 17). */}
        <BikeLine services={services} tick={tick} words={words} none={<FitLine before={HN.hintFitCare} after={HN.hintFitCareAfter} back="care" say={say} />} />
      </div>
      {tab !== 'passport' && told.length > 0 ? <CareFit details={told} words={words} all={all} onToggle={() => setShowAll(!all)} /> : null}
      <div class={hasPass ? 'care-tabs with-pass' : 'care-tabs'} role="tablist" aria-label={say(C.careTabsLabel)}>
        {tabs.map((t, i) => (
          <button key={t.id} type="button" role="tab" id={`care-tab-${t.id}`} class="care-tab" aria-selected={tab === t.id} aria-controls={`care-panel-${t.id}`}
            ref={(el) => { tabRefs.current[t.id] = el; }} onClick={() => setTab(t.id)} onKeyDown={(e) => onTabKey(e as unknown as KeyboardEvent, i)}>{say(t.label)}</button>
        ))}
      </div>
      <div role="tabpanel" id="care-panel-care" aria-labelledby="care-tab-care" hidden={tab !== 'care'}>
        {bike && <Service key={bike.id} bike={bike.id} now={services.now} {...words}
          suggestions={fit.map((t) => say(taskName(t, details)))} />}
        <div class="care-bar">
          <label class="visually-hidden" for="care-search">{say(C.careSearchLabel)}</label>
          <input ref={searchBox} id="care-search" class="care-search" type="search" autocomplete="off" placeholder={say(C.careSearchHint)} value={query}
            onInput={(e) => setQuery(e.currentTarget.value)} />
          <button type="button" class="btn care-parts" aria-expanded={partsOpen} aria-controls="care-parts" onClick={() => setPartsOpen(!partsOpen)}>
            {say(part && !partsOpen ? PART_LABEL[part] : C.careFiltersLabel)}
          </button>
        </div>
        <div id="care-parts" class="care-filters" role="group" aria-label={say(C.careFiltersLabel)} hidden={!partsOpen}>
          {PARTS.map((p) => (
            <button key={p} type="button" class="btn care-filter" aria-pressed={part === p} onClick={() => setPart(part === p ? null : p)}>{say(PART_LABEL[p])}</button>
          ))}
        </div>
        <div class="care-list-head">
          {filtering ? null : <strong>{say(C.careSchedule)}</strong>}
          <span class={filtering ? 'muted' : 'visually-hidden'} role="status">{found}</span>
          {filtering ? (
            <button type="button" onClick={clearBoth}>{say(!part ? C.careClearSearch : query.trim() ? C.careClear : C.careClearPart)}</button>
          ) : (
            <button type="button" onClick={() => setExpanded(allOpen ? [] : SECTIONS)}>{say(allOpen ? C.careCollapse : C.careExpand)}</button>
          )}
        </div>
        {shown.length === 0 && cardHits.length === 0 ? (
          <p class="care-none">{say(C.careNothing)}</p>
        ) : null}
        <div class={filtering ? 'care-matches' : 'care-schedule'}>
          {groups.map(({ id, tasks }) => {
            const open = filtering || expanded.includes(id);
            return (
              <section key={id} class="care-section" data-period={id}>
                <h3>{filtering ? say(SECTION_LABEL[id]) : (
                  <button type="button" class="care-period" aria-expanded={open} aria-controls={`care-${id}`}
                    onClick={() => togglePeriod(id, open)}>
                    <span>{say(SECTION_LABEL[id])}</span>
                    <span class="care-total">{taskCount(say, tasks.length)}</span>
                  </button>
                )}</h3>
                <div id={`care-${id}`} hidden={!open}>
                  {byType(tasks, type, details).map(({ item: t, usual }) => (
                    <TaskItem key={t.id} task={t} name={say(taskName(t, fitBike(t, own, ownRim).show ? own : details))} details={details} say={say} onSteps={openSteps} other={usual ? null : type} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
        {cardHits.length > 0 ? (
          <section class="care-section care-road-results">
            <h3>{say(C.careTabRoad)}</h3>
            <ul class="care-hits">
              {cardHits.map((c) => (
                <li key={c.id}>
                  <button type="button" class="btn care-road-hit" onClick={() => { setRoadQuery(''); setOpenCard(c.id); setTab('road'); }}>{say(c.problem)}</button> <Tags item={c} details={details} say={say} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {tell && bike ? <p class="muted care-tell" lang="en"><a href={bikeDetailsHref(bike.id, 'care', tell.look ? 'look' : undefined)}>{tell.text}</a></p> : null}
      </div>
      <div role="tabpanel" id="care-panel-road" aria-labelledby="care-tab-road" hidden={tab !== 'road'}>
        {tab === 'road' ? (
          <>
            <div class="care-bar">
              <input ref={roadSearch} type="search" class="care-search" autocomplete="off" placeholder={say(C.careRoadSearch)} aria-label={say(C.careRoadSearch)}
                value={roadQuery} onInput={(e) => setRoadQuery(e.currentTarget.value)} />
              <button type="button" class="btn care-kit" onClick={() => { carryTitle.current?.focus(); carryTitle.current?.scrollIntoView?.(); }}>{say(C.careCarryTitle)}</button>
            </div>
            <h3 class="visually-hidden">{say(C.careRoadHeading)}</h3>
            <span class="visually-hidden" role="status">{repairCount(say, roadMatches.length)}</span>
            <div class="care-repairs">
              {byType(roadMatches, type, details).map(({ item: c, usual }) => (
                <RoadItem key={c.id} card={c} details={details} onSteps={openSteps} say={say} other={usual ? null : type} />
              ))}
            </div>
            {roadMatches.length ? null : (
              <p class="care-none">{say(C.careNothing)} <button type="button" class="btn" onClick={() => { setRoadQuery(''); roadSearch.current?.focus(); }}>{say(C.careClearSearch)}</button></p>
            )}
            <section class="care-section">
              <h3 tabIndex={-1} ref={carryTitle}>{say(C.careCarryTitle)}</h3>
              <ul class="care-carry">
                {carryList.map((c) => (
                  <li key={c.id} data-id={c.id}>{say(c.name)} <Tags item={c} details={details} say={say} /></li>
                ))}
              </ul>
            </section>
          </>
        ) : null}
      </div>
      {hasPass && <div role="tabpanel" id="care-panel-passport" aria-labelledby="care-tab-passport" hidden={tab !== 'passport'}>
        {tab === 'passport' && <PassportPanel key={bike?.id} bike={bike} ids={ids} now={services.now}
          de={words.lang === 'de'} mileage={() => {
            choose('care');
            const meter = document.querySelector<HTMLDetailsElement>('.service-log');
            if (meter) { meter.open = true; meter.querySelector('input')?.focus(); }
          }} />}
      </div>}
      {steps ? <StepView key={steps.item.id} source={steps} bike={stepBike(steps)} addHref={addHref} onClose={() => setSteps(null)} words={words} /> : null}
    </div>
  );
}
