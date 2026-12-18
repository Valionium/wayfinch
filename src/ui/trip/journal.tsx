import { useEffect, useRef, useState } from 'preact/hooks';
import type { Trip } from '../../core/types.ts';
import { NewerDataError, onChanged } from '../../store/changed.ts';
import { journalStats, PHOTO_COUNT, PHOTO_SIZE, readJournal, writeDay, type JournalDay } from '../../store/journal.ts';
import type { LocalizedWords } from '../language.ts';
import './journal.css';

type Props = LocalizedWords & { trip: Trip; today: string };
type Draft = Omit<JournalDay, 'km' | 'up'> & { km: string; up: string; before: JournalDay | null };

// Redraw only the pixels. The original, its file name and its location tags stay out of the journal.
async function smallPhoto(file: File) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 25 * 1024 * 1024) throw Error();
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx || !image.naturalWidth || !image.naturalHeight) throw Error();
    for (const width of [1120, 880, 640, 480]) {
      const ratio = Math.min(1, width / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', 0.78);
      if (data.startsWith('data:image/jpeg;') && data.length <= PHOTO_SIZE) return data;
    }
    throw Error();
  } finally { URL.revokeObjectURL(url); }
}

export function Journal({ trip, today, say, lang }: Props) {
  const [days, setDays] = useState<JournalDay[]>();
  const [draft, setDraft] = useState<Draft>();
  const [removing, remove] = useState<JournalDay>();
  const [loading, setLoading] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const title = useRef<HTMLInputElement>(null);
  const newDay = useRef<HTMLButtonElement>(null);
  const locale = lang === 'de' ? 'de-DE' : 'en-GB';
  const display = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(locale, { dateStyle: 'medium' });
  const decimal = (n: number | null) => n === null ? '' : n.toLocaleString(locale, { useGrouping: false });
  useEffect(() => {
    let live = true;
    const stop = onChanged((key) => { if (key === 'trip' || key === 'all') setLoading((n) => n + 1); });
    void readJournal(trip).then((entries) => {
      if (live) setDays(entries);
    }, () => { if (live) setError(say('Could not open the journal. Reload this trip.')); });
    return () => { live = false; stop(); };
  }, [loading]);
  const start = (before: JournalDay | null) => {
    setError(''); setNote(''); remove(undefined);
    setDraft({ before, date: before?.date ?? today, title: before?.title ?? '', note: before?.note ?? '',
      km: decimal(before?.km ?? null), up: decimal(before?.up ?? null), photos: before?.photos ?? [] });
    requestAnimationFrame(() => title.current?.focus());
  };
  const cancel = () => {
    setDraft(undefined); setError(''); remove(undefined);
    requestAnimationFrame(() => newDay.current?.focus());
  };
  async function commit(before: JournalDay | null, after: JournalDay | null) {
    if (busy) return;
    setBusy(true);
    try {
      setDays(await writeDay(trip, before, after));
      setLoading((n) => n + 1);
      cancel();
      setNote(say(after ? 'Entry saved on this device.' : 'Entry removed.'));
    } catch (e) {
      setError(say(e instanceof NewerDataError ? 'This day changed. Reopen its entry before saving.' : 'Could not save. Check the trip and free space on this device.'));
    } finally { setBusy(false); }
  }
  function submit(d: Draft) {
    const { date, photos, before } = d;
    const title = d.title.trim(), note = d.note.trim();
    if (!date || date > today) return setError(say('Choose today or an earlier date.'));
    if (days?.some((v) => v.date === date && v.date !== before?.date))
      return setError(say('There is already an entry for this date. Edit that day or choose another date.'));
    if (d.km && !/^\d{1,4}([.,]\d)?$/.test(d.km)) return setError(say('Enter kilometres with at most one decimal place.'));
    if (d.up && !/^\d{1,5}$/.test(d.up)) return setError(say('Enter ascent in whole metres.'));
    if (!(title || note || photos.length || d.up || d.km)) return setError(say('Add a memory, a photo or your ride numbers.'));
    void commit(before, { date, title, note, photos, km: d.km ? Number(d.km.replace(',', '.')) : null, up: d.up ? Number(d.up) : null });
  }
  async function addPhotos(files: File[]) {
    if (!draft || busy || !files.length) return;
    if (files.length + draft.photos.length > PHOTO_COUNT) return setError(say('Choose up to three photos per day.'));
    setBusy(true); setError('');
    try {
      const additions: string[] = [];
      for (const file of files) additions.push(await smallPhoto(file));
      setDraft((d) => d && ({ ...d, photos: [...d.photos, ...additions] }));
    } catch { setError(say('Could not add photos. Choose JPEG, PNG or WebP up to 25 MB each.')); }
    finally { setBusy(false); }
  }
  const stats = journalStats(days ?? []);
  const photos = (list: string[], date: string) => <div class="journal-photos">{list.map((src, index) =>
    <div key={index}><img src={src} loading="lazy" alt={say('Photo %1 · %2', index + 1, date ? display(date) : '')} />
      {draft && <button class="btn" type="button" onClick={() => setDraft({ ...draft, photos: list.filter((_, n) => n !== index) })}>
        {say('Remove photo %1', index + 1)}
      </button>}
    </div>)}</div>;
  const hasKm = days?.some((v) => v.km !== null);
  const hasUp = days?.some((v) => v.up !== null);
  return <div class="journal">
    {days && !draft && <>
      {days.length ? <dl>
        <div><dt>{say('Days logged')}</dt><dd>{stats.days}</dd></div>
        {hasKm && <div><dt>{say('Ridden')}</dt><dd>{decimal(stats.km)} km</dd></div>}
        {hasUp && <div><dt>{say('Total ascent')}</dt><dd>{stats.up} m</dd></div>}
        {hasKm && <div><dt>{say('Longest ride')}</dt><dd>{decimal(stats.longest)} km</dd></div>}
      </dl> : <p>{say('Keep a memory of each day, even offline. Only the distances you enter count.')}</p>}
      <button class="btn btn-primary" ref={newDay} onClick={() => start(null)}>{say('Add a day')}</button>
      {note && <p role="status">{note}</p>}
      {days.map((day) => <article key={day.date} aria-label={display(day.date)}>
        <time dateTime={day.date}>{display(day.date)}</time>
        {day.title && <h3>{day.title}</h3>}
        {(day.km !== null || day.up !== null) && <b>{[day.km !== null ? decimal(day.km) + ' km' : '', day.up !== null ? say('%1 m ascent', day.up) : ''].filter(Boolean).join(' · ')}</b>}
        {day.note && <p class="journal-memory">{day.note}</p>}
        {!!day.photos.length && photos(day.photos, day.date)}
        {removing?.date === day.date ? <>
          <p>{say('Remove this entry and its photos?')}</p>
          <div class="row"><button disabled={busy} class="btn" onClick={() => void commit(removing, null)}>{say('Confirm removal')}</button>
            <button disabled={busy} class="btn" onClick={cancel}>{say('Cancel')}</button></div>
        </> : <div class="row"><button class="btn" onClick={() => start(day)}>{say('Edit entry')}</button>
          <button class="btn linky" onClick={() => { remove(day); setNote(''); }}>{say('Remove entry')}</button></div>}
      </article>)}
    </>}
    {draft && <form onSubmit={(e) => { e.preventDefault(); submit(draft); }}>
      <fieldset disabled={busy}>
        <label>{say('Highlight of the day')}<input ref={title} value={draft.title} maxLength={100} onInput={(e) => setDraft({ ...draft, title: e.currentTarget.value })} /></label>
        <label>{say('Entry date')}<input type="date" max={today} value={draft.date} onInput={(e) => setDraft({ ...draft, date: e.currentTarget.value })} /></label>
        <label>{say('What will you remember?')}<textarea rows={3} maxLength={4000} value={draft.note} onInput={(e) => setDraft({ ...draft, note: e.currentTarget.value })} /></label>
        <div class="journal-length">
          <label>{say('Ridden (km)')}<input inputMode="decimal" value={draft.km} onInput={(e) => setDraft({ ...draft, km: e.currentTarget.value })} /></label>
          <label>{say('Ascent (m)')}<input inputMode="numeric" value={draft.up} onInput={(e) => setDraft({ ...draft, up: e.currentTarget.value })} /></label>
        </div>
        {draft.photos.length > 0 && photos(draft.photos, draft.date)}
        {draft.photos.length < PHOTO_COUNT && <label class="btn journal-upload">{say('Add photos (up to 3)')}<input type="file" accept="image/jpeg,image/png,image/webp" multiple
          onChange={(e) => { const files = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ''; void addPhotos(files); }} /></label>}
        <p class="muted">{say('Smaller copies stay on this device and in your backup. Shared plans leave them out.')}</p>
        <div class="row"><button class="btn btn-primary">{say('Save entry')}</button>
          <button class="btn" type="button" onClick={cancel}>{say('Cancel')}</button></div>
      </fieldset>
    </form>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
