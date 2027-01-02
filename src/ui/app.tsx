// The app's shell: the update bar, the current screen and the four tabs (spec section 3.1).
// The screens are placeholders until their groups arrive; the shell already opens on Trip when no trip runs.
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { askedBy, FinchButton } from './finch/button.tsx';
import { W } from '../core/wording/en.ts';
import { AheadScreen } from './ahead/ahead.tsx';
import { loadReport } from './place-website.tsx';
import { trackHeight } from './bar-h.ts';
import { browserAhead, browserDeps } from './shell-actions.ts';
import { browserServices } from '../tools/tyre/services.ts';
import { lazy } from './lazy.tsx';
import { language } from './language.ts';
import type { AppLanguage } from './language.ts';
import { riderKg } from './rider-kg.ts';
import { Degraded } from './card.tsx';
import { degradedSignal, kindsOnScreen } from './degraded.ts';
import { screenSignal, tabOf } from './nav.ts';
import type { ScreenName, TabName } from './nav.ts';
import type { Updater } from './update.ts';
import { ToolsFirst } from './tools/bag-card.tsx';
import { browserTripServices } from './trip/services.ts';
import { TripScreen } from './trip/trip.tsx';
import { installDrop } from './wide/drop.ts';
import { installFocusClear } from './wide/wide.ts';
import './wide/wide.css';

// The tyre tool reads Load Check's records, its own storage and the rider's weight from You.
const tyreServices = browserServices(riderKg);
// The tyre tool's screen is its own chunk: it is not a first screen.
const TyreScreen = lazy(() => import('../tools/tyre/ui.tsx').then((m) => m.TyreScreen));
// Bike care is its own chunk too (sub-project 12): its content and words load only when it opens.
const CareScreen = lazy(() => import('../tools/care/ui.tsx').then((m) => m.CareScreen));
// You is its own chunk too (spec section 3.5): the first screen does not carry its form, export or import.
// Tools is its own chunk too (sub-project 11): its bike line and tyre card are not a first screen. The bag card is, shown while it loads
// (bag-card.tsx), so the bike is drawn when the page is revealed and glides back from the bag planner (LC-GLIDE).
const ToolsScreen = lazy(() => import('./tools/tools.tsx').then((m) => m.ToolsScreen), ToolsFirst);
const YouHost = lazy(() => import('./you/host.tsx').then((m) => m.YouHost));

// A tool address with ?bike=<id> chooses that saved bike once, then leaves the plain address (bike-link.ts, a chunk of its own).
const takeBikeLink = (): void => { if (/\?bike=/.test(location.hash)) void import('./tools/bike-link.ts').then((m) => m.takeBikeLink(), () => undefined); };
const tripServices = browserTripServices();
// Ahead's Get ready offline is Trip's very own (AH-BEFORE-READY).
export const aheadShell = browserAhead({ ...browserDeps(), prepare: (onProgress, onNotice) => tripServices.prepare(onProgress, onNotice) });


// A file dropped on the window never opens or downloads; on Trip and You it goes to the screen's own file input (spec 3.8).
// Between 600 and 839 px the bottom bar never covers the focused element. Both live as long as the page, so no effect owns them.
if (typeof window !== 'undefined') {
  installDrop(window, document, () => screenSignal.value);
  installFocusClear(window, document);
  takeBikeLink();
  window.addEventListener('hashchange', takeBikeLink);
}

const TABS: Record<TabName, Record<AppLanguage, string>> = {
  ahead: { en: W.appTabAhead, de: 'Unterwegs' },
  trip: { en: W.appTabTrip, de: 'Tour' },
  tools: { en: W.appTabTools, de: 'Werkzeuge' },
  you: { en: W.appTabYou, de: 'Du' },
};
const TAB_ORDER = Object.keys(TABS) as TabName[];
const loadFinch = () => import('./finch/panel.tsx').then(m => m.Panel);
export const Finch = lazy(loadFinch);

// En route puts its subtitle beside Emergency. Trip reserves its own line until the words arrive.
const loadTabTop = () => import('./tab-top.tsx');
// Every tab mounts this after first paint. Keep return handling in the same
// retry path if following a tool link interrupts the module download.
const TabTop = lazy(() => Promise.all([loadTabTop(), import('./page-return.ts')]).then(([m]) => m.TabTop),
  ({ name }) => name === 'trip' ? <p class="tab-sub" data-tab-sub="trip" /> : null);

const MovedCardSlot = lazy(() => loadTabTop().then((m) => m.MovedCardSlot), () => null);

/** Ahead reads the store only while it is shown; another window's change re-reads it. */
function AheadHost() {
  useEffect(() => {
    // On the first visit a connection can drop before the offline worker
    // controls this page. Warm both local dialogs while the ride is being
    // read, without holding up directions or asking for the optional model.
    if (navigator.onLine && !navigator.serviceWorker?.controller)
      void Promise.all([loadReport(), loadFinch()]).catch(() => {});
    return aheadShell.start();
  }, []);
  return <AheadScreen view={aheadShell.view.value} actions={aheadShell.actions} />;
}

// #/you/legal (an address some riders may have kept) is You, scrolled to its legal links: no screen name ever shows only a heading.
function Screen({ name, lang }: { name: ScreenName; lang: AppLanguage }) {
  const tab = tabOf(name);
  return (
    <main class="screen" id="main" data-screen={name}>
      <h1 lang={lang}>{TABS[tab][lang]}</h1>
      <TabTop name={name} />
      {/* En route groups the no-route notice with its action. Other notices still precede the screen. */}
      {kindsOnScreen(degradedSignal.value, tab).map((kind) => tab === 'ahead' && kind === 'noRoute' ? null : <Degraded key={kind} kind={kind} />)}
      <MovedCardSlot />
      {name === 'ahead' && <AheadHost />}
      {name === 'trip' && <TripScreen services={tripServices} />}
      {name === 'tools' && <ToolsScreen services={tyreServices} />}
      {tab === 'you' && <YouHost />}
      {name === 'tools/tyre' && <TyreScreen services={tyreServices} />}
      {name === 'tools/care' && <CareScreen services={tyreServices} />}
    </main>
  );
}

function UpdateBar({ updater }: { updater: Updater }) {
  const ready = updater.ready.value;
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ready && bar.current) return trackHeight(bar.current);
  }, [ready]);
  if (!ready) return null;
  return (
    <div class="update-bar" ref={bar}>
      <button type="button" class="btn btn-primary" onClick={updater.apply}>{W.appUpdateReady}</button>
      {updater.note.value && <p role="status">{updater.note.value}</p>}
    </div>
  );
}

export function App({ updater = null }: { updater?: Updater | null }) {
  const opener = askedBy.value;
  const current = screenSignal.value;
  const lang = language.value;
  const active = tabOf(current);
  useLayoutEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return (
    <div class="shell">
      <div>
        {updater && <UpdateBar updater={updater} />}
        <Screen name={current} lang={lang} />
      </div>
      <nav class="tabs" lang={lang} aria-label={lang === 'de' ? 'Hauptnavigation' : W.appNavLabel}>
        {TAB_ORDER.map((tab) => (
          <a key={tab} class="tab" href={`#/${tab}`} aria-current={tab === active ? 'page' : undefined}>{TABS[tab][lang]}</a>
        ))}
        <FinchButton nav />
      </nav>
      {opener && <Finch de={lang === 'de'} install={opener instanceof HTMLAnchorElement}
        close={() => {
          askedBy.value = null;
          // Native close restores focus before dispatching the event. Only
          // fall back to the opener if the rider hasn't already moved on.
          if (document.activeElement === document.body) opener.focus({ preventScroll: true });
        }} />}
    </div>
  );
}
