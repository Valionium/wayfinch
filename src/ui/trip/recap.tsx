import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { TripRecap } from '../../core/route/trip-recap.ts';
import { finishTour, readRecap } from '../../store/trip-library.ts';
import { reveal } from '../section-focus.ts';
import { recapRevision, type RecapProps } from './recap-panel.tsx';
import { ReviewButton } from './review.tsx';
import { runningSignal } from './run-state.ts';
import './recap.css';

function draftPanel() {
  return document.querySelector('[data-journal] form, [data-expense-form], [data-cost-form][data-dirty]')?.closest('details');
}

export function Recap({ source, current, say, de, finish, nights }: RecapProps) {
  const [data, set] = useState<TripRecap>();
  const [failed, fail] = useState(false);
  const [confirm, ask] = useState<boolean | HTMLDetailsElement>(false);
  const [busy, saving] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const question = useRef<HTMLParagraphElement>(null);
  const revision = recapRevision.value;
  useEffect(() => {
    let live = true;
    set(undefined); fail(false); ask(false);
    void readRecap(current ?? source).then(v => { if (live) set(v); }, () => { if (live) fail(true); });
    return () => { live = false; };
  }, [source, current, revision]);
  useLayoutEffect(() => {
    if (confirm) {
      question.current?.focus({ preventScroll: true });
      reveal(question.current?.parentElement ?? null);
    }
  }, [confirm]);

  if (failed) return <p role="alert">{say('Check the trip and free space, then reopen the recap.')}</p>;
  if (!data) return <p role="status">{say('Opening trip recap…')}</p>;
  const active = 'plan' in source ? null : source;
  const name = 'plan' in source ? source.name : source.route.name;
  const locale = de ? 'de-DE' : 'en-GB';
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const km = (n: number) => n.toLocaleString(locale) + ' km';
  const { rows, longest, difference } = data;
  const max = Math.max(1, ...rows.map(d => Math.max(d.planned ?? 0, d.km ?? 0)));
  const metric = (title: string, value: string) => <div><dt>{title}</dt><dd>{value}</dd></div>;
  const bar = (value: number | null) => <b style={{ width: (value ?? 0) / max * 100 + '%' }} />;
  function show(panel: HTMLDetailsElement) {
    panel.open = true;
    const summary = panel.querySelector('summary')!;
    summary.focus({ preventScroll: true });
    reveal(summary, panel);
  }
  function cancel() {
    ask(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }
  async function save() {
    if (!active || !finish || !data || busy || runningSignal.peek()) return;
    const draft = draftPanel();
    if (draft) { ask(draft); return; }
    saving(true);
    try {
      await finishTour(active, nights ?? null, data);
      finish();
    } catch { saving(false); fail(true); }
  }
  return <div class="trip-recap">
    <h2>{name}</h2>
    {data.km === null ? <p>{say('No distances logged in the journal yet.')}</p> :
      <p class="recap-total"><strong>{km(data.km)}</strong> {say('Ridden')}</p>}
    <dl>
      {data.km !== null && metric(say('Riding days'), String(data.rides))}
      {data.up !== null && metric(say('Logged ascent'), data.up.toLocaleString(locale) + ' m')}
      {data.average !== null && metric(say('Per riding day'), km(data.average))}
      {longest && metric(say('Longest ride'), km(longest.km!) + ' · ' + date.format(new Date(longest.date)))}
    </dl>
    {data.spent !== null && <p class="recap-cost">{say('Recorded spending')}
      <strong>{(data.spent / 100).toLocaleString(locale, { style: 'currency', currency: data.currency })}</strong>
    </p>}
    {difference !== null && <p class="recap-insight">
      {say('You logged distances for %1 of %2 planned stages.', data.matched, rows.filter(d => d.planned !== null).length)}{' '}
      {difference === 0 ? say('The total matched your plan.') :
        say(difference > 0 ? 'You rode %1 more than planned on those dates.' : 'You rode %1 less than planned on those dates.', km(Math.abs(difference)))}
    </p>}
    {data.km !== null && <details class="recap-days" open={rows.length <= 5}>
      <summary>{say('Daily distances')}</summary>
      <div class="recap-key"><span>{say('Planned')}</span><span>{say('Ridden')}</span></div>
      {rows.some(d => d.planned === null || d.km === null) && <p class="muted">{say('Only journal entries count. A dash means no value.')}</p>}
      {rows.map(d => <div data-recap-day key={d.date}>
        <time dateTime={d.date}>{date.format(new Date(d.date))}</time>
        {d.title && <strong>{d.title}</strong>}
        <div class="recap-bars" aria-hidden="true">{bar(d.planned)}{bar(d.km)}</div>
        <div class="recap-values">
          <span><span class="visually-hidden">{say('Planned')} </span>{d.planned !== null ? km(d.planned) : '—'}</span>
          <span><span class="visually-hidden">{say('Ridden')} </span>{d.km !== null ? km(d.km) : '—'}</span>
        </div>
      </div>)}
    </details>}
    {active && finish && <div class="recap-actions">
      <button type="button" class="btn" onClick={e => {
        const journal = document.querySelector<HTMLDetailsElement>('[data-journal]');
        if (!journal) return;
        e.currentTarget.closest('details')!.open = false;
        show(journal);
      }}>{say('Open journal')}</button>
      <ReviewButton trip={active} say={say} lang={de ? 'de' : 'en'} />
      {runningSignal.value ? <p>{say('Wait for offline preparation to finish.')}</p> :
        confirm ? <div onKeyDown={e => { if (e.key === 'Escape' && !busy) cancel(); }}>
          <p ref={question} tabIndex={-1}>{confirm === true
            ? say('Save “%1” in Saved trips and end this ride? Your journal and expenses stay on this device. Ride progress and offline route data will be cleared.', name)
            : say('Save or discard the open journal or cost entry first.')}</p>
          <button type="button" class="btn" disabled={busy} onClick={cancel}>{say('Cancel')}</button>
          {confirm === true
            ? <button type="button" class="btn btn-primary" disabled={busy} onClick={e => { if (e.detail <= 1) void save(); }}>{say('Save and finish')}</button>
            : <button type="button" class="btn" onClick={() => { ask(false); show(confirm); }}>{say('Open draft')}</button>}
        </div> : <button type="button" ref={trigger} class="btn btn-primary" onClick={() => ask(draftPanel() ?? true)}>{say('Finish trip')}</button>}
    </div>}
  </div>;
}
