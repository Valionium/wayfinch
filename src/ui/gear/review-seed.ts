// Only a single, deliberate trip → planner navigation needs this local hint.
// Never put a route name or any checklist item in a URL.
export type ReviewSeed = { trip: string; date: string; checked: string[] };
const key = 'wf:gear-review';
export function passReview(seed: ReviewSeed) {
  try { sessionStorage.setItem(key, JSON.stringify({ ...seed, until: Date.now() + 60_000 })); }
  catch { /* The planner still offers a blank review. */ }
}
export function takeReview(): ReviewSeed | null {
  try {
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (!raw || raw.length > 50_000) return null;
    const seed = JSON.parse(raw);
    if (typeof seed?.until !== 'number' || seed.until < Date.now()
      || typeof seed.trip !== 'string' || typeof seed.date !== 'string'
      || !Array.isArray(seed.checked) || seed.checked.length > 200
      || !seed.checked.every((s: unknown) => typeof s === 'string' && s.length <= 100)) return null;
    return { trip: seed.trip.slice(0, 100), date: seed.date, checked: seed.checked };
  } catch { return null; }
}
