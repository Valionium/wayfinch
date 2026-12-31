// Ahead, the stop screen (spec section 3.2): weather above the ride overview, with other topics available on demand.
// It reads only the screen and the plain facts beside it, and calls one actions object: it computes no answer and sends
// nothing. With no position it shows its answers all the same, from the start of today's stage, and says so (AH-FROM-START, the
// owner's finding K); the Emergency chip stays in every state.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { CardName } from '../../core/screen/screen.ts';
import { W } from '../../core/wording/en.ts';
import type { AheadActions, AheadTrip, AheadView } from './actions.ts';
import { TopicCard, RIDE_DETAILS } from './cards.tsx';
import { ChipPanel, ChipRow, CHIP_ORDER } from './chips.tsx';
import { EmergencyPanel } from './emergency.tsx';
import type { ChipKey } from './chips.tsx';
import { PositionControls, PositionLine } from './position-line.tsx';
import { RouteStrip } from './strip.tsx';
import { ActionNotice } from '../card.tsx';
import { fillText, useGermanTripText } from '../language.ts';
import { lazy, lazyValue } from '../lazy.tsx';
import type { BriefProps } from './day-brief.tsx';
import { access } from '../finch/session.ts';
import { railSignal } from '../wide/wide.ts';
import { BikeComputer } from './computer.tsx';
import './ahead.css';

// The top card's button and progress before Get ready offline: a chunk only a rider without it loads (AH-BEFORE-READY).
const Pause = lazy(() => import('../tab-top.tsx').then(m => m.Pause));
const RideHelp = lazy(() => import('../finch/ask.tsx').then(m => m.RideHelp), () => null);
const NeedReady = lazy(() => import('./need-ready.tsx').then((m) => m.NeedReady));
const PersonalStops = lazy(() => import('../trip/personal-stops.tsx').then((m) => m.PersonalStops));
const ProgressShare = lazy(() => import('./progress-share.tsx').then((m) => m.ProgressShare));

// The subtitle and empty-state help load with the tab heading. Neither blocks the route or emergency actions.
const AheadSubtitle = lazy(() => import('../tab-top.tsx').then((m) => m.AheadSubtitle), () => null);
const EmptyHelp = lazy(() => import('../tab-top.tsx').then((m) => m.EmptyHelp), () => null);
const useBrief = lazyValue(() => import('./day-brief.tsx').then(m => m.renderBrief));
function DayBrief(props: BriefProps) {
  const [layout, retry] = useBrief();
  const [started, setStarted] = useState<string | null>(() => {
    try { return sessionStorage.getItem('wf:started-day'); } catch { return null; }
  });
  // The keyed weather card stays in the same section across loading, retry and folding.
  return layout?.(props, started, setStarted) ?? <section class="ah-weather-only">{props.weather}{retry}</section>;
}

/** Scrolls `view` (else `id`) to the top and focuses `id`'s button; with no `id`, `view` itself takes the focus. */
function focusShown(id: string, view?: string): void {
  const el = document.getElementById(id);
  const shown = (view && document.getElementById(view)) || el;
  shown?.scrollIntoView?.({ block: 'start' });
  // A card's title is a heading holding its button: the button takes the focus (review of #142, I4).
  (el?.querySelector<HTMLElement>('button, a') ?? shown)?.focus?.({ preventScroll: true });
}

function focusLater(id: string, view?: string): void {
  setTimeout(() => focusShown(id, view), 0);
}

/**
 * With a route, jump to the emergency panel by the shortcuts. Without one the panel is right here,
 * so a single button opens it. Neither action changes the tab address.
 */
function RideHeader({ onOpen, inlineOpen, emergency, computer }: { onOpen: () => void; inlineOpen?: boolean; emergency: string; computer?: import('preact').VNode }) {
  // Focus after the panel has rendered, even when it was already open.
  const [jumps, setJumps] = useState(0);
  useLayoutEffect(() => { if (jumps) focusShown('chip-emergency'); }, [jumps]);
  const jump = () => { onOpen(); setJumps((n) => n + 1); };
  return (
    <div class="ah-emergency-top">
      <p class="tab-sub muted" data-tab-sub="ahead"><AheadSubtitle /></p>
      {inlineOpen === undefined ? (
        <a href="#chip-emergency" class="btn ah-emergency-link" data-emergency-link onClick={(e) => { e.preventDefault(); jump(); }}>{emergency}</a>
      ) : (
        <div class="ah-chips">
          <button type="button" class="btn ah-emergency-link" data-emergency-link aria-expanded={inlineOpen} aria-controls="chip-emergency" onClick={jump}>{emergency}</button>
        </div>
      )}
      {computer}
    </div>
  );
}

function TripAhead({ v, actions }: { v: AheadTrip; actions: AheadActions }) {
  const german = useGermanTripText();
  const say = german?.say ?? fillText;
  const lang = german ? 'de' : 'en';
  const copy = { say, lang } as const;
  const notice = v.notice && say(v.notice);
  const s = v.screen;
  const [open, setOpen] = useState<ReadonlySet<CardName>>(new Set());
  const [waterReady, setWaterReady] = useState(false);
  const details = useRef<HTMLDetailsElement>(null);
  const cardTarget = useRef<CardName | null>(null);
  useLayoutEffect(() => {
    const name = cardTarget.current;
    cardTarget.current = null;
    if (name) focusShown(`card-${name}`);
  }, [open]);
  const [chip, setChip] = useState<ChipKey | null>(null);
  const [sharing, setSharing] = useState(false);
  const [riding, ride] = useState(false);
  const shareFrom = useRef<HTMLButtonElement | null>(null);
  // Folded at every width, as on a phone (the owner's ruling of 14 Nov 2026, sweep item 23); on a computer no position is asked for (spec 9.2).
  const rail = railSignal.value;
  const [pickerOpen, setPickerOpen] = useState(false);
  // Set once the rider starts on the open picker (a key, a slider move, a pick; a focus alone is not); only the rider closes it then.
  const pickerUse = useRef(false);
  const setPicker = (open: boolean): void => { pickerUse.current = false; setPickerOpen(open); };
  // The answers show with no position too (AH-FROM-START), so on a phone the picker starts closed. Only the rider closes it, or their
  // own Update position while it is unused (below): not the clock, a fix from elsewhere or a re-read (each makes a new position line,
  // and a picker that followed it shut each minute with the typing in it).
  // A position set with the picker closes it on a phone; on a computer it stays open, ready for the next (spec 9.2).
  const pickerUsed = (): void => { if (!railSignal.peek()) setPicker(false); };
  // On a phone, a position kept from Update position closes a picker the rider opened but has not used, so the notes, the strip and
  // the cards under it are in view at 360 px again; a used one stays open with the newer position beside it (coordinator's ruling).
  const fixKept = (): void => { if (!railSignal.peek() && !pickerUse.current) setPicker(false); };

  const toggle = (name: CardName): void => setOpen((was) => {
    const next = new Set(was);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    return next;
  });
  const openCard = (name: CardName): void => {
    cardTarget.current = name;
    if (name !== 'weather' && details.current) details.current.open = true;
    setOpen((was) => new Set([...was, name]));
  };
  // Close hands the focus back to the chip that opened the panel, so a keyboard or screen reader is not left on the page's body.
  const closeChip = (): void => {
    const was = chip;
    setChip(null);
    if (was) setTimeout(() => document.querySelector<HTMLElement>(`.ah-chip[aria-controls="chip-${was}"]`)?.focus?.(), 0);
  };
  // Plan tomorrow redraws the day: the notes at the top come into view (on the last stage they alone say "Tonight's stop is the end
  // of your route"; review of #169, m5), and the focus goes to the Back to today under them, or to the notes where there is none. From
  // Back to today the focus goes back to the Daylight card.
  const dayActions: AheadActions = {
    ...actions,
    planTomorrow: async (date) => { await actions.planTomorrow(date); focusLater('ah-back-today', 'ah-notes'); },
    backToToday: async () => { await actions.backToToday(); openCard('daylight'); },
  };
  // With tomorrow planned (after the day's ride), the way back stands at the top, not only in the Daylight card's items.
  const backOffered = s.cards.daylight.items.some((x) => x.label === W.daylightBackToToday);
  const openChip = (c: ChipKey | null): void => {
    // Emergency's "Last position at … (… ago)" is read at the time it is opened.
    if (c !== null) actions.freshen();
    setChip(c);
    if (c) focusLater(`chip-${c}`);
  };
  useLayoutEffect(() => {
    const target = CHIP_ORDER.find((k) => globalThis.location?.hash === '#/ahead?' + k);
    if (target && (!v.beforeReady || target === 'emergency')) openChip(target);
  }, []);
  const topic = (name: CardName) => (
    <TopicCard key={name} name={name} copy={copy} open={open.has(name)} onToggle={() => toggle(name)} waterReady={waterReady}
      headline={german?.headline(name, v)} localized={german?.card(name, v)}
      weatherWords={german?.weatherRefresh}
      later={v.beforeReady && AFTER_READY.has(name)} v={v} actions={dayActions} onShelter={() => openChip('shelter')} />
  );

  // Esc collapses the card the focus is in, and puts the focus on its title (spec 3.8).
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    const card = (e.target as HTMLElement | null)?.closest?.('[data-card]');
    const name = card?.getAttribute('data-card') as CardName | null | undefined;
    if (!card || !name || !open.has(name)) return;
    e.preventDefault();
    toggle(name);
    (card.querySelector('.ah-toggle') as HTMLElement | null)?.focus();
  };

  // Before Get ready offline the card is at the top; after one with a step missing it names those steps with Try again (review
  // of PR 73, I2) under the strip, so the position line, the strip and the first card stay in view (WIDE-FOLD).
  const need = v.beforeReady || v.failedSteps.length > 0 ? (
    <NeedReady actions={actions} failed={v.failedSteps} before={v.beforeReady} />
  ) : null;
  const controls = <PositionControls v={v} actions={actions} say={say} lang={lang} pickerOpen={pickerOpen} onPicker={setPicker} pickerUse={pickerUse} onPickerUsed={pickerUsed} onFixKept={fixKept} rail={rail} />;
  return (
    <div class="ahead" data-ahead="answers" onKeyDown={onKeyDown}>
      <RideHeader emergency={say(W.appAheadChipEmergency)} onOpen={() => { actions.freshen(); setChip('emergency'); }}
        computer={v.computer && !s.ride.pause && !s.ride.noRide && ['before-ride', 'riding'].includes(s.ride.phase) ?
          <button type="button" class="btn" aria-haspopup="dialog" onClick={() => { actions.freshen(); ride(true); }}>{say('Bike computer')}</button> : undefined} />
      {riding && <BikeComputer v={v} close={() => ride(false)} open={name => name === 'emergency' ? openChip(name) : openCard(name)}>{controls}</BikeComputer>}
      {s.ride.pause ? <Pause ride={s.ride} /> : v.brief
        ? <DayBrief screen={s} parts={v.brief} copy={copy} weather={topic('weather')} open={openCard} />
        : topic('weather')}
      <div class="ah-main">
        {v.beforeReady ? need : null}
        {notice ? <p class="notice" role="status" lang={lang}>{notice}<ActionNotice text={notice} error /></p> : null}
        <PositionLine v={v} line={german && v.readout ? german.positionLine(v.readout) : s.positionLine} say={say} lang={lang}
          onShare={(button) => { shareFrom.current = button; actions.freshen(); setSharing(true); }} />
        {sharing && s.shareText !== null ? (
          <ProgressShare
            text={s.shareText} mapText={s.shareMapText} shareIn={v.shareIn} mapLink={v.mapLink} old={v.shareOld}
            copy={copy} age={german?.saved.words} canShare={v.canShare} actions={actions}
            onClose={() => { setSharing(false); shareFrom.current?.focus(); }}
          />
        ) : null}
        {!riding && controls}
        {s.notes.length > 0 ? <ul id="ah-notes" class="ah-notes notice" tabIndex={-1}>{s.notes.map((n, i) => <li key={i} lang={lang}>{german?.line(n) ?? n}</li>)}</ul> : null}
        {backOffered ? <p id="ah-back-today" data-back-today><button type="button" class="btn" lang={lang} onClick={() => void dayActions.backToToday()}>{say(W.daylightBackToToday)}</button></p> : null}
        {v.badSpeed ? <p class="notice"><a href="#/trip">{W.appAheadSpeedLink}</a></p> : null}
        {!s.ride.pause && <RouteStrip strip={s.strip} bike={v.bike} onOpen={openCard} onSetPosition={rail ? (km) => void actions.setManual(km) : undefined} stopsLater={v.beforeReady} unconfirmed={!v.confirmed} />}
        {/* Before preparing the route, only Emergency can answer without saved places. */}
        <ChipRow copy={copy} shown={v.beforeReady ? ['emergency'] : CHIP_ORDER} open={chip} onOpen={openChip} />
        {chip ? <ChipPanel chip={chip} copy={copy} screen={s} canShare={v.canShare} actions={actions} onClose={closeChip} position={v.position} /> : null}
        {v.beforeReady ? null : need}
      </div>
      {v.stopRoute ? <PersonalStops {...v.stopRoute} say={say} german={!!german} /> : null}
      {access.value === 'hints' && <RideHelp screen={s} today={v.rideDate ?? ''} open={openCard} />}
      {!s.ride.pause && <details class="ah-cards" ref={details} onToggle={(event) => { if (event.currentTarget.open) setWaterReady(true); }}>
        <summary class="btn" aria-controls="ah-ride-details" lang={lang}>{say(W.appAheadRideDetails)}</summary>
        <div id="ah-ride-details">{RIDE_DETAILS.map(topic)}</div>
      </details>}
    </div>
  );
}

/** The cards that need what Get ready offline saves; Daylight and Climbing are worked out from the route alone. */
const AFTER_READY: ReadonlySet<CardName> = new Set(['water', 'food', 'weather', 'sleep']);

export function AheadScreen({ view, actions }: { view: AheadView; actions: AheadActions }) {
  if (view.kind === 'loading') return <div class="ahead" aria-busy="true" />;
  if (view.kind === 'no-route' || view.kind === 'unreadable') return <NoRoute view={view} actions={actions} />;
  return <TripAhead v={view} actions={actions} />;
}

function NoRoute({ view, actions }: { view: Extract<AheadView, { kind: 'no-route' | 'unreadable' }>; actions: AheadActions }) {
  const [open, setOpen] = useState(false);
  const german = useGermanTripText();
  const say = german?.say ?? fillText;
  const lang = german ? 'de' : 'en';
  return (
    <div class="ahead" data-ahead={view.kind}>
      <RideHeader emergency={say(W.appAheadChipEmergency)} inlineOpen={open} onOpen={() => { actions.freshen(); setOpen(true); }} />
      {open ? <EmergencyPanel card={view.emergency} canShare={view.canShare} actions={actions} position={view.position} onClose={() => {
        setOpen(false);
        document.querySelector<HTMLElement>('[data-emergency-link]')?.focus();
      }} /> : null}
      {view.kind === 'unreadable' ? (
        <>
          <p class="notice" role="alert" lang={lang}>{say(W.appAheadUnreadable)}</p>
          <p lang={lang}><button type="button" class="btn btn-primary" onClick={() => void actions.retry()}>{say(W.appAheadRetry)}</button></p>
        </>
      ) : (
        // What En route is for, before there is a route (owner's finding M, 8 Nov 2026).
        <div class="card ah-empty" data-empty lang={lang}>
          <p role="status">{say(W.appNoRoute)}</p>
          <a class="btn btn-primary" href="#/trip">{say(W.appAheadToTrip)}</a>
          <EmptyHelp say={say} />
        </div>
      )}
    </div>
  );
}
