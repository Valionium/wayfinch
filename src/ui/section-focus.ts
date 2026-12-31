/** A delayed result must not pull the rider away from a newer focus or scroll position. */
export function watchInteraction(): () => boolean {
  const y = window.scrollY;
  const before = document.activeElement;
  return () => window.scrollY === y && (document.activeElement === before || document.activeElement === document.body);
}

/** Reveal the next action, optionally with its heading. Leave a fully visible result where it is. */
export function reveal(target: HTMLElement | null, end: HTMLElement | null = null): void {
  if (!target?.isConnected) return;
  const box = target.getBoundingClientRect();
  const bottom = end?.getBoundingClientRect().bottom ?? box.bottom;
  const topEdge = document.querySelector('.update-bar')?.getBoundingClientRect().bottom ?? 0;
  const tabs = document.querySelector('.tabs')?.getBoundingClientRect();
  const bottomEdge = tabs && tabs.top > 0 ? Math.min(tabs.top, window.innerHeight) : window.innerHeight;
  if (box.top >= topEdge && bottom <= bottomEdge) return;
  // Taller than the available space: start at the heading so the explanation can be read first.
  const up = box.top - topEdge - 12;
  const down = bottom - bottomEdge + 12;
  window.scrollBy({ top: end || up < 0 ? up : Math.min(up, down), behavior: 'instant' });
}

/** Move reading and keyboard focus together without changing the app's hash route. */
export function focusSection(selector: string): void {
  const heading = document.querySelector<HTMLElement>(selector);
  if (!heading) return;
  heading.querySelector<HTMLButtonElement>('button[aria-expanded=false]')?.click();
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  reveal(heading, heading.closest<HTMLElement>('.card'));
}
