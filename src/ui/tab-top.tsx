// What sits at the top of Ahead, Trip and Tools (and nothing on You) beside the heading, in one chunk loaded after the first screen: the colour mode button
// (theme-button.tsx, the same corner of all three) and, on Trip and Ahead, the line saying what the tab is for (its words, en-subtitles.ts).
import { SKIP, SUB } from '../core/wording/en-subtitles.ts';
import { feedbackLink, tabOf } from './nav.ts';
import type { ScreenName } from './nav.ts';
import { ThemeButton } from './theme-button.tsx';

// En route can show its help as soon as the subtitle arrives, with no second download.
export { EmptyHelp } from './ahead/empty.tsx';

export function AheadSubtitle() {
  return <>{SUB.ahead}</>;
}

export function TabTop({ name }: { name: ScreenName }) {
  const tab = tabOf(name);
  return (
    <>
      {/* The tabs sit on the left at a wide width but last in the page: a stop that reaches them at once. Not a #fragment link (the address is the router's); only links take the focus. */}
      <a class="skip-link" href="#/" onClick={(e) => { e.preventDefault(); document.querySelector<HTMLElement>('nav.tabs [aria-current="page"]')?.focus(); }}>{SKIP}</a>
      {tab === 'you' ? null : name === tab ? <ThemeButton /> : null}
      <a class="app-feedback-link" href={feedbackLink(name)} onClick={(event) => { event.currentTarget.href = feedbackLink(name, location.hash); }}>Feedback</a>
      {tab === 'trip' ? <p class="tab-sub muted" data-tab-sub={tab}>{SUB.trip}</p> : null}
    </>
  );
}
