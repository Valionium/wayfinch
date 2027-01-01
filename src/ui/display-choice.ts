/** Optional display preferences. With storage blocked, keep the default on the next visit. */
export function displayChoice(key: string) {
  return {
    enabled() {
      try { return !localStorage.getItem(key); } catch { return true; }
    },
    set(show: boolean) {
      try {
        if (show) localStorage.removeItem(key);
        else localStorage.setItem(key, 'off');
        return true;
      } catch { return false; }
    },
  };
}
