// A screen loaded on first use, as its own chunk, so the JavaScript before the first screen stays small (spec section 4.5). The
// worker precaches every chunk, so a lazy screen opens offline as any other.
import type { FunctionComponent } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { W } from '../core/wording/en.ts';

/** Keep interactive children mounted while the surrounding layout loads. */
export function lazyValue<T>(load: () => Promise<T>) {
  let loaded: T | null = null;
  let loading: Promise<T> | null = null;
  return function useValue() {
    const [value, setValue] = useState<T | null>(() => loaded);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
      if (value) return;
      let alive = true;
      loading ??= load().then((c) => (loaded = c));
      loading.then((c) => { if (alive) setValue(() => c); }, () => { loading = null; if (alive) setFailed(true); });
      return () => { alive = false; };
    }, [value, attempt]);
    const retry = failed ? <p class="notice" role="status">{W.appLazyFailed} <button type="button" class="btn" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>{W.appLazyRetry}</button></p> : null;
    return [value, retry] as const;
  };
}

export function lazy<P extends object>(load: () => Promise<FunctionComponent<P>>, Fallback?: FunctionComponent<P>): FunctionComponent<P> {
  const useComponent = lazyValue(load);
  return function Lazy(props: P) {
    const [Component, retry] = useComponent();
    if (Component) return <Component {...props} />;
    if (Fallback) return <><Fallback {...props} />{retry}</>;
    return retry ? <p class="notice" role="status">{W.appLazyFailed}</p> : <p class="muted" aria-busy="true">{W.appLazyLoading}</p>;
  };
}
