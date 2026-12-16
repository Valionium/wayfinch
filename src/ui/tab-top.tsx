// What sits at the top of Ahead, Trip and Tools (and nothing on You) beside the heading, in one chunk loaded after the first screen: the colour mode button
// (theme-button.tsx, the same corner of all three) and, on Trip and Ahead, the line saying what the tab is for (its words, en-subtitles.ts).
import { useLayoutEffect, useRef } from 'preact/hooks';
import { W } from '../core/wording/en.ts';
import { trackHeight } from './bar-h.ts';
import type { Updater } from './update.ts';
import { SKIP, SUB } from '../core/wording/en-subtitles.ts';
import { language } from './language.ts';
import { feedbackLink, tabOf } from './nav.ts';
import type { ScreenName } from './nav.ts';
import { ThemeButton } from './theme-button.tsx';

// En route can show its help as soon as the subtitle arrives, with no second download.
export { EmptyHelp } from './ahead/empty.tsx';

export function UpdateBar({ updater }: { updater: Updater }) {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (bar.current) return trackHeight(bar.current);
  }, []);
  return (
    <div class="update-bar" ref={bar}>
      <button type="button" class="btn btn-primary" onClick={updater.apply}>{W.appUpdateReady}</button>
      {updater.note.value && <p role="status">{updater.note.value}</p>}
    </div>
  );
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
      {tab === 'trip' ? <p class="tab-sub muted" data-tab-sub={tab} lang={lang}>{de ? 'Plane deine Fahrt' : SUB.trip}</p> : null}
    </>
  );
}
