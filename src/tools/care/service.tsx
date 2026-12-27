import { useState } from 'preact/hooks';
import { NewerDataError } from '../../store/changed.ts';
import { due, nextDay, saveLog, type Log, type Reminder } from '../../store/service-log.ts';
import type { LocalizedWords } from '../../ui/language.ts';
import { useService } from '../../ui/tools/service-status.ts';
import './service.css';

type Props = LocalizedWords & { bike: string; now: () => Date; suggestions: string[] };
type Draft = { before: Log; index: number; name: string; km: string; date: string; distance: string; days: string };
const number = (value: string) => /^\d+$/.test(value) ? Number(value) : NaN;

export function Service({ bike, now, suggestions, say, lang }: Props) {
  const { log, today, count, failed, retry, saved } = useService(bike, now);
  const [meter, setMeter] = useState<{ before: Log | null; text: string }>();
  const [draft, setDraft] = useState<Draft>();
  const [confirm, setConfirm] = useState<Reminder>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const format = (day: string) => new Date(day + 'T12:00:00').toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB');
  const reset = () => { setDraft(undefined); setConfirm(undefined); setMeter(undefined); setError(''); setNotice(''); };
  async function save(before: Log | null, km: number, tasks: Reminder[], message: string, completed?: number) {
    if (busy) return;
    setBusy(true);
    try {
      saved(await saveLog(before, { bike, km, tasks }, completed));
      reset();
      setNotice(message);
    } catch (e) {
      setError(say(e instanceof NewerDataError ? 'Another tab changed this bike. Cancel and try again.' : 'Could not save. Check the values and try again.'));
      retry();
    } finally { setBusy(false); }
  }
  const edit = (before: Log, index: number) => {
    reset();
    const item = before.tasks[index];
    setDraft({ before, index, name: item?.name ?? '', km: String(item?.km ?? before.km), date: item?.date ?? today,
      distance: String(item?.everyKm ?? ''), days: String(item?.everyDays ?? '') });
  };
  function reminder(d: Draft) {
    const item = { name: d.name.trim(), km: number(d.km), date: d.date,
      everyKm: d.distance ? number(d.distance) : null, everyDays: d.days ? number(d.days) : null };
    if (!item.name || !item.date || item.date > today || !(item.km <= d.before.km))
      return setError(say('Enter a task, a past or current date and a reading up to %1 km.', d.before.km));
    if ((!item.everyKm && !item.everyDays) || (d.distance && !(Number(item.everyKm) > 0)) || (d.days && !(Number(item.everyDays) > 0)))
      return setError(say('Enter a positive interval in kilometres or days.'));
    const tasks = d.before.tasks.slice();
    tasks[d.index] = item;
    void save(d.before, d.before.km, tasks, say('Reminder saved.'));
  }
  const reading = meter?.text ?? (log ? String(log.km) : '');
  return <details class="service-log">
    <summary>{say('Mileage and reminders')}
      {count ? <strong>{say('Due now · %1', count)}</strong> : log && <span>{log.km} km</span>}
    </summary>
    {failed ? <button class="btn" onClick={retry}>{say('Try again')}</button> : log === undefined ? '…' : <>
      {!draft && <form onSubmit={(e) => {
        e.preventDefault();
        const km = number(reading);
        const before = meter ? meter.before : log;
        if (!(km <= 9999999) || before?.tasks.some((t) => km < t.km))
          return setError(say('Enter whole kilometres at or above the last service reading.'));
        void save(before, km, before?.tasks ?? [], say('Mileage saved.'));
      }}>
        <label>{say('Current odometer (km)')}<input inputMode="numeric" maxLength={7} value={reading}
          onInput={(e) => { setMeter({ before: meter ? meter.before : log, text: e.currentTarget.value }); setError(''); setNotice(''); }} /></label>
        {(!log || meter) && <div class="service-actions">
          <button class="btn btn-primary" disabled={busy}>{say('Save mileage')}</button>
          {meter && <button class="btn" type="button" onClick={reset}>{say('Cancel')}</button>}
        </div>}
      </form>}
      {!log && <p class="muted">{say('Enter your total distance first. Update it here after rides. Reminders appear in Tools.')}</p>}
      {log && !draft && !meter && <>
        {log.tasks.length === 0 && <p class="muted">{say('Set your own intervals. Reminders appear here and in Tools.')}</p>}
        {log.tasks.map((item, index) => ({ item, index, ready: due(item, log.km, today) }))
          .sort((a, b) => Number(b.ready) - Number(a.ready)).map(({ item, index, ready }) => {
            const date = nextDay(item);
            const targets = [item.everyKm && (item.km + item.everyKm) + ' km', date && format(date)].filter(Boolean);
            return <div key={index} class="service-item" role="group" aria-label={item.name}>
              <b>{item.name}</b>
              <p class={ready ? 'service-due' : ''}>{say(ready ? 'Due now · %1' : 'Next · %1', targets.join(say(' or ')))}</p>
              <p class="muted">{say('Last done · %1 km · %2', item.km, format(item.date))}</p>
              {confirm === item ? <div class="service-actions">
                <button class="btn" disabled={busy} onClick={() => void save(log, log.km, log.tasks.filter((t) => t !== item), say('Reminder removed.'))}>{say('Confirm removal')}</button>
                <button class="btn" onClick={reset}>{say('Cancel')}</button>
              </div> : <div class="service-actions">
                <button class={ready ? 'btn btn-primary' : 'btn'} disabled={busy} onClick={() => {
                  const tasks = log.tasks.slice();
                  tasks[index] = { ...item, date: today, km: log.km };
                  void save(log, log.km, tasks, say('Service recorded at %1 km.', log.km), index);
                }}>{say('Done today')}</button>
                <button class="btn" onClick={() => edit(log, index)}>{say('Edit')}</button>
                <button class="btn linky" onClick={() => setConfirm(item)}>{say('Remove')}</button>
              </div>}
            </div>;
          })}
        <button class="btn" disabled={busy} onClick={() => edit(log, log.tasks.length)}>{say('Add reminder')}</button>
      </>}
      {draft && <form onSubmit={(e) => { e.preventDefault(); reminder(draft); }}>
        <label>{say('Maintenance task')}<input type="text" list="service-tasks" maxLength={100} value={draft.name}
          placeholder={say('Choose or type a task')} onInput={(e) => setDraft({ ...draft, name: e.currentTarget.value })} /></label>
        <datalist id="service-tasks">{suggestions.map((name) => <option key={name} value={name} />)}</datalist>
        <div class="service-grid">
          <label>{say('Last done (km)')}<input inputMode="numeric" maxLength={7} value={draft.km} onInput={(e) => setDraft({ ...draft, km: e.currentTarget.value })} /></label>
          <label>{say('Last done on')}<input type="date" max={today} value={draft.date} onInput={(e) => setDraft({ ...draft, date: e.currentTarget.value })} /></label>
        </div>
        <p>{say('Remind me when either interval is reached. One is enough.')}</p>
        <div class="service-grid">
          <label>{say('Every (km)')}<input inputMode="numeric" maxLength={7} value={draft.distance} onInput={(e) => setDraft({ ...draft, distance: e.currentTarget.value })} /></label>
          <label>{say('Every (days)')}<input inputMode="numeric" maxLength={5} value={draft.days} onInput={(e) => setDraft({ ...draft, days: e.currentTarget.value })} /></label>
        </div>
        <div class="service-actions">
          <button class="btn btn-primary" disabled={busy}>{say('Save reminder')}</button>
          <button type="button" class="btn" onClick={reset}>{say('Cancel')}</button>
        </div>
      </form>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </>}
  </details>;
}
