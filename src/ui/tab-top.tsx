// What sits at the top of Ahead, Trip and Tools (and nothing on You) beside the heading, in one chunk loaded after the first screen: the colour mode button
// (theme-button.tsx, the same corner of all three) and, on Trip and Ahead, the line saying what the tab is for (its words, en-subtitles.ts).
import type { DayRide } from '../core/types.ts';
import type { FunctionComponent } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { SKIP, SUB } from '../core/wording/en-subtitles.ts';
import { chooseLanguage, language } from './language.ts';
import { movedCardDue } from './moved-due.ts';
import { feedbackLink, tabOf } from './nav.ts';
import type { ScreenName } from './nav.ts';
import { askForHomeScreen, type DeviceFacts } from './install.ts';
import { ThemeButton } from './theme-button.tsx';
import './tool-return.ts';

// En route can show its help as soon as the subtitle arrives, with no second download.
export { EmptyHelp } from './ahead/empty.tsx';

/** Only riders returning from Load Check need to download the one-time notice. */
export function MovedCardSlot() {
  const [Card, setCard] = useState<FunctionComponent | null>(null);
  useEffect(() => {
    if (!movedCardDue()) return;
    let active = true;
    import('./moved-card.tsx').then((m) => { if (active) setCard(() => m.MovedCard); }, () => undefined);
    return () => { active = false; };
  }, []);
  return Card && <Card />;
}

export function AheadSubtitle() {
  const lang = language.value;
  return <span lang={lang}>{lang === 'de' ? 'Stopps und Wetter' : SUB.ahead}</span>;
}

export function TabTop({ name }: { name: ScreenName }) {
  const tab = tabOf(name);
  const lang = language.value;
  const de = lang === 'de';
  const feedback = <a class="app-feedback-link" href={feedbackLink(name)} onClick={(event) => { event.currentTarget.href = feedbackLink(name, location.hash); }}>Feedback</a>;
  return (
    <>
      {/* The tabs sit on the left at a wide width but last in the page: a stop that reaches them at once. Not a #fragment link (the address is the router's); only links take the focus. */}
      <a class="skip-link" href="#/" lang={lang} onClick={(e) => { e.preventDefault(); document.querySelector<HTMLElement>('nav.tabs [aria-current="page"]')?.focus(); }}>{de ? 'Zu den Tabs springen' : SKIP}</a>
      {tab === 'you' ? null : name === tab ? <ThemeButton /> : null}
      {tab !== 'trip' && feedback}
      {tab === 'trip' && <p class="tab-sub muted" data-tab-sub={tab} lang={lang}>
        {de ? 'Plane deine Fahrt' : SUB.trip}
        {feedback}
        <button type="button" class="trip-language" lang={de ? 'en' : 'de'}
          onClick={() => chooseLanguage(de ? 'en' : 'de')}>{de ? 'English' : 'Deutsch'}</button>
      </p>}
    </>
  );
}

/** The installation instructions share the deferred header code. */
export function InstallAdvice({ env }: { env: DeviceFacts }) {
  const de = language.value === 'de';
  const apple = askForHomeScreen(env);
  const mobile = /Android/.test(env.userAgent);
  const macSafari = /Macintosh.*Safari/.test(env.userAgent) && !/Chrome|Chromium|Edg/.test(env.userAgent);
  return (
    <>
      {apple ? <p>{de ? 'Öffne Wayfinch in Safari. Tippe auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Wähle „Hinzufügen“.' :
        'Open Wayfinch in Safari. Tap Share, then Add to Home Screen and Add.'}</p>
        : macSafari ? <p>{de ? 'Wähle in Safari „Teilen“ und dann „Zum Dock hinzufügen“.' :
          'In Safari, choose Share, then Add to Dock.'}</p>
        : mobile ? <p>{de ? 'Öffne in Chrome das Menü ⋮ und wähle „App installieren“ oder „Zum Startbildschirm hinzufügen“.' :
          'Open the Chrome menu ⋮ and choose Install app or Add to Home screen.'}</p>
        : <p>{de ? 'Öffne in Chrome das Menü ⋮ und wähle „Streamen, speichern und teilen“ und dann „Seite als App installieren“. In Edge findest du die Option unter „Apps“.' :
          'In Chrome, open ⋮, choose Cast, save and share, then Install page as app. In Edge, look under Apps.'}</p>}
      <p>{de ? 'Öffne Wayfinch danach über das neue Symbol und bereite deine Tour dort offline vor.' :
        'Open Wayfinch from the new icon and prepare your route offline there.'}</p>
    </>
  );
}

export function Pause({ ride }: { ride: DayRide }) {
  const de = language.value === 'de';
  const { kind, next, tomorrow } = ride.pause!;
  const label = kind === 'ended' ? de ? 'Reisezeitraum vorbei' : 'Past the planned end'
    : kind === 'arrival' ? de ? 'Anreise' : 'Arrival' : kind === 'return' ? de ? 'Heimreise' : 'Return' : de ? 'Ruhetag' : 'Rest day';
  return <section class="card" data-pause lang={language.value}>
    <h2>{tomorrow ? de ? 'Morgen' : 'Tomorrow' : de ? 'Heute' : 'Today'} · {label}</h2>
    <p>{de ? 'Keine Radetappe geplant' : 'No ride planned'}{kind !== 'ended' && ' · km ' + Math.round(ride.startKm)}</p>
    {next && <p>{de ? 'Nächste Etappe' : 'Next ride'} · {new Date(next).toLocaleDateString(de ? 'de-DE' : 'en-GB', { dateStyle: 'medium', timeZone: 'UTC' })}</p>}
    <a class="btn" href="#/trip">{de ? 'Zur Tour' : 'View trip'}</a>
  </section>;
}
