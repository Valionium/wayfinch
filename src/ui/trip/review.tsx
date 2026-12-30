import { travel } from '../../core/route/travel.ts';
import { useEffect, useState } from 'preact/hooks';
import { decodeLibrary, libraryKey, normalName } from '../../core/gear/library.ts';
import { newest, recap } from '../../core/gear/reviews.ts';
import type { Trip } from '../../core/types.ts';
import { EXTRA_LIMIT, readChecklist } from '../../store/packing-list.ts';
import { passReview } from '../gear/review-seed.ts';
import type { LocalizedWords } from '../language.ts';
import { names } from './pack-names.ts';

export function ReviewButton({ trip, lang, say }: LocalizedWords & { trip: Trip }) {
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState(false);
  useEffect(() => {
    const resume = () => setBusy(false);
    window.addEventListener('pageshow', resume);
    return () => window.removeEventListener('pageshow', resume);
  }, []);
  async function start() {
    setBusy(true);
    try {
      const list = await readChecklist(trip);
      const checked = list.checked.filter(id => !list.skipped.includes(id)).map(id =>
        list.extra.find(x => x.id === id)?.name ?? (Object.hasOwn(names, id) ? say(names[id]!) : '')).filter(Boolean);
      passReview({ trip: trip.route.name, date: travel(trip).start ?? '', checked });
      location.assign('/tools/bags/#gear-review');
    } catch { setBusy(false); fail(true); }
  }
  return <>
    <button class="btn linky" type="button" data-review-gear disabled={busy} onClick={() => void start()}>
      {lang === 'de' ? 'Ausrüstung nach der Tour auswerten' : 'Review gear after this trip'}
    </button>
    {error && <p role="alert">{lang === 'de' ? 'Bitte öffne die Tour erneut.' : 'Please reopen the trip.'}</p>}
  </>;
}

function latest() {
  try {
    const raw = localStorage.getItem(libraryKey);
    return raw ? decodeLibrary(JSON.parse(raw))?.reviews?.sort(newest)[0] ?? null : null;
  } catch { return null; }
}

// The automatic checklist stays untouched until the rider explicitly adds an extra.
export function LastReview({ de, active, add, disabled }: {
  de: boolean; active: string[]; add: (name: string) => void; disabled: boolean;
}) {
  const [review, setReview] = useState(latest);
  useEffect(() => {
    const refresh = () => setReview(latest());
    const changed = (e: StorageEvent) => { if (!e.key || e.key === libraryKey) refresh(); };
    window.addEventListener('pageshow', refresh);
    window.addEventListener('storage', changed);
    return () => { window.removeEventListener('storage', changed); window.removeEventListener('pageshow', refresh); };
  }, []);
  if (!review) return null;
  const { missing, leave } = recap(review);
  if (!missing.length && !leave.length && !review.notes) return null;
  return <details data-last-review>
    <summary>{de ? 'Aus deiner letzten Tourauswertung' : 'From your last trip review'}</summary>
    <p>{review.trip} · {review.date}</p>
    {!!missing.length && <strong>{de ? 'Das hat gefehlt' : 'What was missing'}</strong>}
    {missing.map(name => <div key={name}>
      <span>{name}</span>
      {active.some(n => normalName(n) === normalName(name))
        ? <small>✓ {de ? 'Auf der Liste' : 'On the list'}</small>
        : name.length <= EXTRA_LIMIT && <button class="btn" type="button" disabled={disabled}
          onClick={() => add(name)} aria-label={(de ? 'Auf die Liste setzen ' : 'Add to list ') + name}>{de ? '+ Auf die Liste' : '+ Add to list'}</button>}
    </div>)}
    {!!leave.length && <p>{de ? 'Wolltest du weglassen' : 'You planned to leave behind'} · {leave.join(', ')}</p>}
    {review.notes && <p>{review.notes}</p>}
  </details>;
}
