// The update bar's real height, in `--wf-update-h` on the root: the back bar sticks just below the bar and a focused field scrolls to below it
// (back-bar.css, theme.css). The note makes the bar two or three lines taller and a notch adds to it, so it is measured, as back-bar.ts does for
// its bar: now, on every change of the bar's size, and when a font arrives. The stylesheet reads it only while a bar is there.

/** Measure before the first paint, then keep the offset current while the banner is mounted. */
export function trackHeight(bar: HTMLElement): () => void {
  const root = document.documentElement;
  let active = true;
  const measure = (): void => {
    if (active) root.style.setProperty('--wf-update-h', `${bar.offsetHeight}px`);
  };
  measure();
  window.addEventListener('resize', measure);
  window.addEventListener('orientationchange', measure);
  let watch: ResizeObserver | null = null;
  try { if (typeof ResizeObserver === 'function') { watch = new ResizeObserver(measure); watch.observe(bar, { box: 'border-box' }); } } catch { watch = null; }
  try { void document.fonts?.ready.then(measure, () => undefined); } catch { /* no font loading to wait for */ }
  return () => {
    active = false;
    window.removeEventListener('resize', measure);
    window.removeEventListener('orientationchange', measure);
    watch?.disconnect();
    root.style.removeProperty('--wf-update-h');
  };
}
