import { travel } from '../../core/route/travel.ts';
import { useEffect, useRef, useState } from 'preact/hooks';
import { forecast, type RideDay } from '../../core/engines/personal-pace.ts';
import type { Trip } from '../../core/types.ts';
import { onChanged, NewerDataError } from '../../store/changed.ts';
import { readJournal, type JournalDay } from '../../store/journal.ts';
import { recapRevision } from './recap-panel.tsx';
import { readTimes, saveTime, times } from '../../store/ride-times.ts';
import type { LocalizedWords } from '../language.ts';
import { duration } from './tour-check.tsx';
import './journal.css';
import './personal-pace.css';

type Draft = { before: RideDay | null; date: string; loaded: boolean; km: string; up: string; hours: string; minutes: string };
type Props = LocalizedWords & { trip: Trip; today: string };

export function PersonalPace({ trip, today, say, lang }: Props) {
  const [history, setHistory] = useState<RideDay[]>();
  const [journal, setJournal] = useState<JournalDay[]>([]);
  const [choice, choose] = useState<boolean>();
  const [draft, edit] = useState<Draft>();
  const [removing, remove] = useState<RideDay>();
  const [busy, setBusy] = useState(false);
  const [limit, show] = useState(12);
  const [revision, reload] = useState(0);
  const [error, fail] = useState('');
  const [message, tell] = useState('');
  const add = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const locale = lang === 'de' ? 'de-DE' : 'en-GB';
  const date = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(locale, { dateStyle: 'medium' });
  const decimal = (n: number) => n.toLocaleString(locale, { useGrouping: false });
  const time = (n: number) => duration(Math.round(n), say);
  const load = (v: boolean) => say(v ? 'With luggage' : 'Without luggage');
  const loaded = choice ?? history?.find(r => r.date <= today)?.loaded ?? true;
  const estimate = history && forecast(trip.route, history, loaded, today);
  const planned = trip.route.stages.reduce((min, s) => min + s.ridingHours * 60, 0);

  useEffect(() => {
    let live = true;
    const stop = onChanged(key => { if (key === 'profile' || key === 'all') reload(n => n + 1); });
    void readTimes().then(rows => { if (live) setHistory(rows); }, () => {
      if (live) { setHistory(undefined); fail(say('Could not read riding times. Reload this trip.')); }
    });
    return () => { live = false; stop(); };
  }, [revision]);

  useEffect(() => {
    if (draft?.before !== null) return;
    let live = true;
    void readJournal(trip).then(days => {
      if (live) setJournal(days.filter(d => d.date <= today && d.km && d.km > 0));
    }, () => { /* Manual entry also works without a journal. */ });
    return () => { live = false; };
  }, [draft?.before]);

  function start(before: RideDay | null) {
    fail(''); tell(''); remove(undefined); setJournal([]);
    edit({ before, loaded: before?.loaded ?? loaded, date: before?.date ?? today,
      km: before ? decimal(before.km) : '', up: before ? String(before.up) : '',
      hours: before ? String(Math.floor(before.minutes / 60)) : '', minutes: before ? String(before.minutes % 60) : '' });
    requestAnimationFrame(() => form.current?.focus());
  }
  function close() {
    edit(undefined); remove(undefined); fail('');
    requestAnimationFrame(() => add.current?.focus());
  }
  async function commit(before: RideDay | null, after: RideDay | null) {
    if (busy) return;
    setBusy(true);
    try {
      setHistory(await saveTime(before, after));
      recapRevision.value++;
      reload(n => n + 1);
      if (after) choose(after.loaded);
      close();
      tell(say(after ? 'Riding time saved.' : 'Riding time removed.'));
    } catch (e) {
      fail(say(e instanceof NewerDataError ? 'This day changed. Reopen its entry before saving.' : 'Could not save. Check the trip and free space on this device.'));
    } finally { setBusy(false); }
  }
  function submit(d: Draft) {
    if (!d.date || d.date > today) return fail(say('Choose today or an earlier date.'));
    if (!/^\d{1,4}([.,]\d)?$/.test(d.km) || Number(d.km.replace(',', '.')) <= 0)
      return fail(say('Enter a distance above zero with at most one decimal place.'));
    if (!/^\d{1,5}$/.test(d.up)) return fail(say('Enter ascent in whole metres. Use 0 for a flat ride.'));
    const minutes = Number(d.hours) * 60 + Number(d.minutes);
    if (!/^\d{0,2}$/.test(d.hours) || !/^\d{0,2}$/.test(d.minutes) || Number(d.minutes) > 59 || !minutes || minutes > 1440)
      return fail(say('Enter up to 24 hours of riding time. Use 0 to 59 for minutes.'));
    const next = { date: d.date, km: Number(d.km.replace(',', '.')), up: Number(d.up), loaded: d.loaded, minutes };
    if (!times([next])) return fail(say('Check the distance, ascent and time. The speed looks unusual.'));
    if (history?.some(r => r.date === d.date && r.loaded === d.loaded && (r.date !== d.before?.date || r.loaded !== d.before.loaded)))
      return fail(say('Already logged for this day and luggage choice. Edit the existing time.'));
    void commit(d.before, next);
  }
  const choices = (value: boolean, select: (v: boolean) => void) => <div class="pace-load" role="group" aria-label={say('Luggage')}>
    {[true, false].map(v => <button type="button" class={'btn' + (v === value ? ' btn-primary' : '')} aria-pressed={v === value}
      onClick={() => { select(v); fail(''); tell(''); remove(undefined); }}>{load(v)}</button>)}
  </div>;
  const labels = { km: 'Ridden (km)', up: 'Ascent (m)', hours: 'Hours', minutes: 'Minutes' };
  const entry = (d: Draft, field: keyof typeof labels) => <label>{say(labels[field])}
    <input name={field} inputMode={field === 'km' ? 'decimal' : 'numeric'} value={d[field]}
      onInput={e => edit({ ...d, [field]: e.currentTarget.value })} /></label>;
  return <div class="journal personal-pace">
    {history && !draft && <>
      {choices(loaded, choose)}
      <div aria-live="polite">
        {estimate ? <>
          <dl data-pace-result>
            <div><dt>{say('Riding time')}</dt><dd>{time(estimate.minutes)}</dd></div>
            <div><dt>{say('With 15% for breaks')}</dt><dd>{time(estimate.withBreaks)}</dd></div>
          </dl>
          <p>{say('Current plan without breaks · %1', time(planned))}</p>
          <p class="muted">{estimate.range
            ? say('Typical range over %1 days', estimate.count)
            : say('Early estimate · %1 of 4 days for a range.', estimate.count)}</p>
          {estimate.range && <p><b>{[...new Set(estimate.range.map(time))].join(' – ')}</b></p>}
          {trip.route.ascentM === null && <p class="notice">{say('Ascent unknown. This estimate uses distance only.')}</p>}
          {estimate.days.length > 1 && <details data-pace-days>
            <summary class="btn linky">{say('Riding time by stage')}</summary>
            {estimate.days.map((n, i) => <p class="pace-day" key={i}><span>{say('Day %1', travel(trip).number(i + 1))}</span><b>{time(n)}</b></p>)}
          </details>}
          <details>
            <summary class="btn linky">{say('How is this calculated?')}</summary>
            <p>{say('We use your middle pace from up to 12 recent days with the same luggage choice. Each 100 m of climbing counts as 4 extra km. Your route and stop times stay as planned.')}</p>
          </details>
        </> : <>
          <p><b>{say('Current plan without breaks · %1', time(planned))}</b></p>
          <p>{say(loaded ? 'Log a day you rode with luggage to see your own estimate.' : 'Log a day you rode without luggage to see your own estimate.')}</p>
        </>}
      </div>
      <button class="btn btn-primary" type="button" ref={add} onClick={() => start(null)}>{say('Log riding time')}</button>
      {message && <p role="status">{message}</p>}
      {history.length > 0 && <details data-pace-history>
        <summary class="btn linky">{say('All riding days (%1)', history.length)}</summary>
        {history.slice(0, limit).map(r => <article key={r.date + String(r.loaded)} aria-label={date(r.date) + ' · ' + load(r.loaded)}>
          <b>{date(r.date)} · {load(r.loaded)}</b>
          <p>{decimal(r.km)} km · {say('%1 m ascent', r.up)} · {time(r.minutes)}</p>
          {removing === r ? <>
            <p>{say('Remove this time from all estimates?')}</p>
            <div class="row"><button class="btn" disabled={busy} onClick={() => void commit(r, null)}>{say('Confirm removal')}</button>
              <button class="btn linky" disabled={busy} onClick={() => remove(undefined)}>{say('Cancel')}</button></div>
          </> : <div class="row"><button class="btn" disabled={busy} onClick={() => start(r)}>{say('Edit')}</button>
            <button class="btn linky" disabled={busy} onClick={() => { remove(r); tell(''); }}>{say('Remove')}</button></div>}
        </article>)}
        {limit < history.length && <button class="btn" onClick={() => show(limit + 12)}>{say('Show older days')}</button>}
      </details>}
    </>}
    {draft && <form tabIndex={-1} ref={form} onSubmit={e => { e.preventDefault(); submit(draft); }} noValidate>
      <fieldset disabled={busy}>
        <legend><b>{say('Riding time without breaks')}</b></legend>
        {choices(draft.loaded, v => edit({ ...draft, loaded: v }))}
        {journal.length > 0 && <label>{say('Copy from journal (optional)')}
          <select class="btn" value="" onChange={e => {
            const day = journal.find(r => r.date === e.currentTarget.value);
            if (day?.km) edit({ ...draft, date: day.date, km: decimal(day.km), up: day.up === null ? '' : String(day.up) });
            e.currentTarget.value = '';
          }}><option value="">{say('Choose a day')}</option>
            {journal.map(d => <option value={d.date}>{date(d.date)} · {decimal(d.km!)} km</option>)}</select></label>}
        <label>{say('Date')}<input type="date" name="date" max={today} value={draft.date} onInput={e => edit({ ...draft, date: e.currentTarget.value })} /></label>
        <div class="journal-length">{entry(draft, 'km')}{entry(draft, 'up')}</div>
        <div class="journal-length">{entry(draft, 'hours')}{entry(draft, 'minutes')}</div>
        <span class="muted">{say('Use the totals for this day. Saved privately across trips on this device.')}</span>
        <div class="row"><button type="submit" class="btn btn-primary">{say('Save')}</button>
          <button type="button" class="btn linky" onClick={close}>{say('Cancel')}</button></div>
      </fieldset>
    </form>}
    {error && <p class="notice" role="alert">{error}</p>}
  </div>;
}
