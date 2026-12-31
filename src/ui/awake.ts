import { useEffect, useRef } from 'preact/hooks';

export type Awake = 'on' | 'off' | 'failed';

// A roadside repair keeps its existing hands-free resume. The bike computer
// has a visible switch and needs a fresh tap after leaving the foreground.
export function useAwake(on: boolean, switchState?: (s: Awake) => void) {
  const change = useRef(switchState);
  change.current = switchState;
  useEffect(() => {
    const wake = navigator.wakeLock;
    if (!on || !wake) return;
    let live = true;
    let asking = false;
    let held: WakeLockSentinel | undefined;
    function stop() {
      if (!live) return;
      live = false;
      if (held && !held.released) void held.release().catch(() => undefined);
    }
    function off() {
      if (!live) return;
      stop();
      change.current?.('off');
    }
    async function acquire() {
      if (!live || asking || (held && !held.released)) return;
      asking = true;
      try {
        const token = await wake.request('screen');
        if (!live) { await token.release(); return; }
        held = token;
        if (change.current) {
          if (token.released || document.visibilityState === 'hidden') { off(); return; }
          token.addEventListener('release', off, { once: true });
          change.current('on');
        }
      } catch {
        if (live) change.current?.('failed');
      } finally { asking = false; }
    }
    function visible() {
      if (document.visibilityState !== 'hidden') void acquire();
      else if (change.current) off();
    }
    document.addEventListener('visibilitychange', visible);
    visible();
    return () => {
      document.removeEventListener('visibilitychange', visible);
      stop();
    };
  }, [on]);
}
