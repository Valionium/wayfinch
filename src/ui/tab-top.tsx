// What sits at the top of Ahead, Trip and Tools (and nothing on You) beside the heading, in one chunk loaded after the first screen: the colour mode button
// (theme-button.tsx, the same corner of all three) and, on Trip and Ahead, the line saying what the tab is for (its words, en-subtitles.ts).
import type { FunctionComponent } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { SKIP, SUB } from '../core/wording/en-subtitles.ts';
import { chooseLanguage, language } from './language.ts';
import { movedCardDue } from './moved-due.ts';
import { feedbackLink, tabOf } from './nav.ts';
import type { ScreenName } from './nav.ts';
import { ThemeButton } from './theme-button.tsx';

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
  return (
    <>
      {/* The tabs sit on the left at a wide width but last in the page: a stop that reaches them at once. Not a #fragment link (the address is the router's); only links take the focus. */}
      <a class="skip-link" href="#/" lang={lang} onClick={(e) => { e.preventDefault(); document.querySelector<HTMLElement>('nav.tabs [aria-current="page"]')?.focus(); }}>{de ? 'Zu den Tabs springen' : SKIP}</a>
      {tab === 'you' ? null : name === tab ? <ThemeButton /> : null}
      <a class="app-feedback-link" href={feedbackLink(name)} onClick={(event) => { event.currentTarget.href = feedbackLink(name, location.hash); }}>Feedback</a>
      {tab === 'trip' && <p class="tab-sub muted" data-tab-sub={tab} lang={lang}>
        {de ? 'Plane deine Fahrt' : SUB.trip}
        <button type="button" class="trip-language" lang={de ? 'en' : 'de'}
          onClick={() => chooseLanguage(de ? 'en' : 'de')}>{de ? 'English' : 'Deutsch'}</button>
      </p>}
    </>
  );
}
