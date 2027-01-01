import './bird.css';

export const invitation = (de: boolean) => de ? 'Frag Finch · KI-Hilfe' : 'Ask Finch AI';

const key = 'wf:finch:welcome';
export function welcomeEnabled() {
  try { return !localStorage.getItem(key); } catch { return true; }
}

export function setWelcome(show: boolean) {
  try {
    if (show) localStorage.removeItem(key);
    else localStorage.setItem(key, 'off');
    return true;
  } catch { return false; }
}

// A new document can also mean switching to a standalone tool. Don't
// introduce Finch again on the way there or back. No persistent flag.
export function introduce(group: HTMLDivElement | null) {
  if (!group || !welcomeEnabled() || (document.referrer.startsWith(location.origin + '/') &&
    (performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined)?.type !== 'reload')) return;
  const bubble = group.querySelector('span')!;
  bubble.className = 'invite';
  const leave = () => { bubble.className = 'leaving'; };
  const timer = setTimeout(leave, 5000);
  const hide = () => { clearTimeout(timer); bubble.className = ''; };
  group.querySelector('button')!.addEventListener('click', hide, { once: true });
  bubble.onanimationend = hide;
  // Capture on the bubble only. Vertical gestures belong to the page.
  // Cancel the browser's horizontal fling, which can eat the next tap
  // on the bird even though the page itself never moved.
  let start: PointerEvent | undefined;
  bubble.addEventListener('touchmove', event => {
    const finger = event.touches[0];
    if (start && event.cancelable && event.touches.length === 1 && finger &&
        finger.clientX - start.clientX > Math.abs(finger.clientY - start.clientY)) event.preventDefault();
  }, { passive: false });
  bubble.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    start = e;
    bubble.setPointerCapture(e.pointerId);
    bubble.onpointermove = move => {
      if (move.pointerId === e.pointerId) bubble.style.transform = 'translateX(' + Math.max(0, move.clientX - e.clientX) + 'px)';
    };
    bubble.onpointerup = bubble.onpointercancel = end => {
      if (end.pointerId !== e.pointerId) return;
      start = undefined;
      bubble.onpointermove = null;
      if (end.type === 'pointerup' && end.clientX - e.clientX > 36) {
        clearTimeout(timer);
        leave();
      } else bubble.style.transform = '';
    };
  };
}
