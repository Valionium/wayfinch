// A return target belongs to one history entry, including when a browser
// discards the original document. Never store bike names or journal contents.
type Target = { href: string; index?: number; y: number };
const tool = /^#\/tools(?:\/(?:care|tyre)|\?(?:finder|learn))/;
const origins = ['#/tools', '#/trip', '#/you', '#/tools?finder', '#/tools/tyre', '#/tools/care', '#/tools?learn'];
let next: string | undefined;
function mark(fields: object) {
  try { history.replaceState({ ...history.state, ...fields }, ''); } catch { /* The ordinary link still works. */ }
}

export function toolOrigin(): string | undefined {
  const from = typeof history !== 'undefined' && history.state?.wfFrom;
  return origins.includes(from) ? from : undefined;
}

const links = (href: string) => Array.from(document.querySelectorAll<HTMLAnchorElement>('main a'))
  .filter(a => a.getAttribute('href') === href);

function remember(event: MouseEvent) {
  if (event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  const el = (event.target as Element).closest?.('main a, [data-journal] [data-review-gear]');
  if (!el || el.closest('.wf-bar')) return;
  const href = el.getAttribute('href') ?? 'journal';
  const internal = tool.test(href);
  if (!internal && href !== 'journal' && !href.startsWith('/tools/feedback/') &&
      !href.startsWith('/tools/bags/#ride') && !href.startsWith('/tools/bags/#gear-advisor')) return;
  next = internal ? location.hash || '#/' + document.querySelector('main')?.dataset.screen : undefined;
  mark({ wfTarget: { href, index: links(href).indexOf(el as HTMLAnchorElement), y: window.scrollY } });
}

let cancel: (() => void) | undefined;
function restore() {
  cancel?.();
  const point: Target | undefined = history.state?.wfTarget;
  if (!point) return;
  const observer = new MutationObserver(find);
  const stop = () => {
    observer.disconnect();
    clearTimeout(timeout);
    for (const event of events) document.removeEventListener(event, stop, true);
    cancel = undefined;
  };
  const events = ['pointerdown', 'keydown', 'wheel'];
  const timeout = setTimeout(stop, 8000);
  for (const event of events) document.addEventListener(event, stop, true);
  cancel = stop;
  function find() {
    const journal = point!.href === 'journal';
    if (journal) {
      const details = document.querySelector<HTMLDetailsElement>('[data-journal]');
      if (details && !details.open) details.open = true;
    }
    const target = journal ? document.querySelector<HTMLButtonElement>('[data-journal] [data-review-gear]') :
      point!.href === 'kit' ? document.querySelector<HTMLButtonElement>('[data-kit-preview] > .btn-primary') :
      point!.href.startsWith('/tools/feedback/') ? document.querySelector<HTMLAnchorElement>('.app-feedback-link') :
      links(point!.href)[point!.index ?? 0];
    if (!target || target.matches(':disabled') || !target.getClientRects().length) return;
    if (location.hash === '#/tools' && !document.querySelector('[data-tool-icon=learn]')) return;
    stop();
    requestAnimationFrame(() => {
      if (!target.isConnected) return;
      mark({ wfTarget: null });
      target.focus({ preventScroll: true });
      window.scrollTo(0, point!.y);
      const box = target.getBoundingClientRect();
      if (box.top < 0 || box.bottom > innerHeight - 60) target.scrollIntoView({ block: 'center' });
    });
  }
  observer.observe(document.body, { childList: true, subtree: true, attributes: true });
  find();
}

if (typeof window !== 'undefined') {
  document.addEventListener('click', remember, true);
  window.addEventListener('popstate', () => {
    if (next && tool.test(location.hash)) mark({ wfFrom: next });
    next = undefined;
    restore();
  });
  window.addEventListener('pageshow', e => { if (e.persisted) restore(); });
  restore();
}
