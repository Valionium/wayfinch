// The update bar's measured height keeps notices, back bars and focus scrolls below it.
export function trackHeight(bar: HTMLElement): () => void {
  const root = document.documentElement.style;
  const measure = (): void => { root.setProperty('--wf-update-h', `${bar.offsetHeight}px`); };
  measure();
  // Observe the border box so changes to the safe-area padding count too.
  const watcher = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
  watcher?.observe(bar, { box: 'border-box' });
  return () => {
    watcher?.disconnect();
    root.removeProperty('--wf-update-h');
  };
}
