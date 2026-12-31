import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { travel } from '../../core/route/travel.ts';
import { localIsoDate } from '../../core/answers/time.ts';
import { appTripSectionConflict } from '../../core/wording/en-trip.ts';
import { currentTour, forgetTour, readLibrary, openTour, renameTour, saveTour, SectionConflictError, tourPeriod, type Tour } from '../../store/trip-library.ts';
import type { Translate } from '../language.ts';
import { runningSignal } from './run-state.ts';
import { lazy } from '../lazy.tsx';
import { reveal, watchInteraction } from '../section-focus.ts';
import { lineKey } from './model.ts';
import { RecapPanel } from './recap-panel.tsx';
import { jump } from './inspect.ts';
import { show as revealPanel } from './now.tsx';
import type { TripSnapshot } from './services.ts';

type Props = { snap: TripSnapshot; together?: number; opened: () => void; german: boolean; say: Translate; km: (n: number) => string };
type Selection = { tour: Tour; snap: TripSnapshot; date: string; deleting?: boolean; renaming?: boolean };
const periods = { current: 'Includes today', upcoming: 'Upcoming', undated: 'No date yet', past: 'Past dates' } as const;
const Diary = lazy(() => import('./diary.tsx').then(m => m.Diary));
const Proposals = lazy(() => import('./proposals.tsx').then((m) => m.Proposals));

function NameForm({ initial, save, cancel, say }: {
  initial: string; save: (name: string) => void; cancel: () => void; say: Translate;
}) {
  const [name, setName] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
    reveal(input.current?.form ?? null);
  }, []);
  return <form onKeyDown={(e) => {
    if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); cancel(); }
  }} onSubmit={(e) => {
    e.preventDefault();
    if (name.trim()) save(name.trim());
  }}>
    <div class="field"><label for="library-name">{say('Trip name')}</label>
      <input id="library-name" ref={input} type="text" required maxLength={100} value={name} onInput={(e) => setName(e.currentTarget.value)} />
    </div>
    <div class="row">
      <button class="btn btn-primary" type="submit" disabled={!name.trim()}>{say('Save')}</button>
      <button class="btn" type="button" onClick={cancel}>{say('Cancel')}</button>
    </div>
  </form>;
}

export function Library({ snap, together, opened, say, german, km }: Props) {
  const { trip, settings } = snap;
  const [library, setLibrary] = useState<Awaited<ReturnType<typeof readLibrary>>>();
  const tours = library?.tours;
  const [query, setQuery] = useState('');
  const [diary, review] = useState(false);
  const requested = jump.value?.section === 'diary';
  const album = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    if (requested) {
      jump.value = undefined;
      revealPanel(album.current);
    }
  }, [requested]);
  const [planning, setPlanning] = useState(false);
  const proposals = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    const panel = proposals.current;
    if (!together || !panel) return;
    panel.open = true;
    const summary = panel.querySelector('summary')!;
    summary.focus({ preventScroll: true });
    summary.scrollIntoView({ block: 'start' });
  }, [together]);
  const [editing, setEditing] = useState<TripSnapshot>();
  const [selected, select] = useState<Selection>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const status = useRef<HTMLParagraphElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const question = useRef<HTMLParagraphElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const renameButton = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  const restore = useRef<typeof saveButton | null>(null);
  useLayoutEffect(() => {
    if (restore.current) {
      const opener = restore.current.current;
      restore.current = null;
      opener?.focus({ preventScroll: true });
      reveal(opener);
    } else if (selected?.deleting) {
      // Repeating Enter on Remove must never confirm the deletion.
      question.current?.focus({ preventScroll: true });
      reveal(question.current?.parentElement ?? null);
    } else if (selected && !selected.renaming) reveal(actions.current);
  }, [editing, selected?.tour.id, selected?.renaming, selected?.deleting]);
  const today = localIsoDate(snap.now, snap.zone);
  const active = useMemo(() => library && trip && currentTour(library.tours.filter((t) => t.id === library.linked), trip, settings.nights), [library, trip, settings.nights]);
  const date = new Intl.DateTimeFormat(german ? 'de-DE' : 'en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
  const calendar = (t: Tour) => {
    const { start, end } = travel(t.plan);
    if (!start || !end) return '';
    return date.formatRange(new Date(start), new Date(end));
  };
  const failed = () => { setMessage(say('Could not update your trips. Reopen Saved trips and try again.')); setError(true); };
  useEffect(() => { void readLibrary().then(setLibrary, failed); }, []);
  const clear = () => { setEditing(undefined); select(undefined); setMessage(''); setError(false); };
  const cancelEdit = (p: Selection) => {
    if (busy) return;
    restore.current = p.deleting ? removeButton : renameButton;
    select({ ...p, deleting: false, renaming: false });
  };
  const change = async (work: () => Promise<unknown>, note?: string) => {
    const unmoved = watchInteraction();
    setBusy(true);
    try {
      await work();
      if (!note) { opened(); return; }
      setLibrary(await readLibrary());
      clear();
      setQuery('');
      setMessage(note);
    } catch (e) {
      if (e instanceof SectionConflictError) {
        setMessage(say(appTripSectionConflict));
        setError(true);
      } else failed();
    } finally {
      setBusy(false);
      requestAnimationFrame(() => {
        if (!status.current?.textContent || !unmoved()) return;
        status.current.focus({ preventScroll: true });
        reveal(status.current);
      });
    }
  };
  const show = (t: Tour) => {
    const { route, startTime } = t.plan;
    const days = t.plan.journey?.days?.length ?? route.stages.length;
    const p = selected?.tour.id === t.id ? selected : undefined;
    const same = active === t;
    return <li key={t.id}>
      <button type="button" class="tour-entry" aria-expanded={!!p} onClick={() => {
        clear();
        if (!p) select({ tour: t, snap, date: t.plan.departureDate ?? '' });
      }}>
        <span>
          {t.plan.departureDate && <time dateTime={travel(t.plan).start!}>{calendar(t)}</time>}
          <strong>{t.name}</strong>
          {t.copiedAt && <small>{german ? 'Kopie vom ' : 'Copy from '}{new Date(t.copiedAt).toLocaleString(german ? 'de' : 'en')}</small>}
          <span>{km(route.lengthKm)} km · {say(days === 1 ? '%1 day' : '%1 days', days)} · {say('%1 hrs', startTime)}</span>
          {t.group && <small>{say('Group & luggage')} · {t.group.riders.length}</small>}
          {same && <small>{say('Current plan')}</small>}
        </span>
      </button>
      {p && <div class="tour-actions" ref={actions}>
        {t.proposalNote && <p>{t.proposalNote}</p>}
        {p.renaming ? <NameForm initial={t.name} say={say} cancel={() => cancelEdit(p)}
          save={(name) => void change(() => renameTour(t, name), say('Saved in Saved trips.'))} /> : p.deleting ? <div
          role="alertdialog" aria-labelledby="library-remove-question"
          onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); cancelEdit(p); } }}>
          <p id="library-remove-question" ref={question} tabIndex={-1}>{say('Remove “%1” from Saved trips? Your active trip stays as it is.', t.name)}</p>
          <div class="row">
            <button type="button" class="btn" onClick={() => cancelEdit(p)}>{say('Cancel')}</button>
            <button type="button" class="btn" onClick={(e) => {
              // At phone widths the new button can sit under a double tap on Remove.
              if (e.detail <= 1) void change(() => forgetTour(t), say('Trip removed from Saved trips.'));
            }}>{say('Remove saved copy')}</button>
          </div>
        </div> : <>
          <p>{route.name !== t.name && <>{route.name} · </>}{km(t.plan.flatKph)} km/h{route.ascentM !== null && <> · {say('%1 m up', Math.round(route.ascentM))}</>}</p>
          <RecapPanel source={t} current={same && trip || undefined} say={say} de={german} />
          <form onSubmit={(e) => {
            e.preventDefault();
            if (runningSignal.peek() || (same && p.date === (t.plan.departureDate ?? ''))) return;
            void change(() => openTour(p.tour, p.snap.trip, p.snap.settings.nights, p.date || null));
          }}>
            <div class="field"><label for="library-date">{say(t.plan.journey?.days ? 'First riding date' : 'Departure date')}</label>
              <input id="library-date" type="date" value={p.date} onInput={(e) => select({ ...p, date: e.currentTarget.value })} />
            </div>
            <p class="muted">{say('A new date leaves the saved trip unchanged.')}</p>
            {runningSignal.value ? <p>{say('Wait for offline preparation to finish.')}</p>
              : same && p.date === (t.plan.departureDate ?? '') ? null : <>
                {p.snap.trip && <p class="notice">{say('Opening saves the plan for “%1” and clears its ride progress and offline data.', p.snap.trip.route.name)}</p>}
                <button class="btn btn-primary" type="submit">{say('Open trip')}</button>
              </>}
          </form>
          <div class="row">
            <button type="button" class="btn linky" ref={renameButton} onClick={() => select({ ...p, renaming: true })}>{say('Rename saved trip')}</button>
            <button type="button" class="btn linky" ref={removeButton} onClick={() => select({ ...p, deleting: true })}>{say('Remove from Saved trips')}</button>
          </div>
        </>}
      </div>}
    </li>;
  };
  const matches = (tours ?? []).filter((t) => [t.name, t.plan.route.name].some((s) => s.toLowerCase().includes(query.trim().toLowerCase())));
  return <fieldset aria-label={say('Saved trips')} disabled={busy}>
    <p ref={status} role={error ? 'alert' : 'status'} tabIndex={-1}>{message}</p>
    <details ref={album} onToggle={e => review(e.currentTarget.open)}>
      <summary class="btn linky">{german ? 'Jahresrückblick' : 'Year in review'}</summary>
      {diary && !busy && <Diary de={german} />}
    </details>
    <details ref={proposals} class="proposals" onToggle={(e) => setPlanning(e.currentTarget.open)}>
      <summary>{say('Plan together')}</summary>
      {planning && <Proposals key={[trip?.route.hash, trip && lineKey(trip.route), trip?.route.id, trip?.departureDate, trip?.startTime].join(':')} trip={trip} settings={settings} say={say} km={km}
        saved={() => { clear(); setQuery(''); void readLibrary().then(setLibrary, failed); }} />}
    </details>
    {trip && tours && !active && (editing ? <NameForm initial={editing.trip!.route.name} say={say} cancel={() => { restore.current = saveButton; clear(); }}
      save={(name) => void change(() => saveTour(editing.trip!, name, editing.settings.nights), say('Saved in Saved trips.'))} />
      : <button class="btn" type="button" ref={saveButton} onClick={() => { clear(); setEditing(snap); }}>{say('Save current trip')}</button>)}
    {tours && tours.length > 3 && <div class="field">
      <label for="library-search">{say('Find a trip or route')}</label>
      <input id="library-search" type="search" value={query} onInput={(e) => { clear(); setQuery(e.currentTarget.value); }} />
    </div>}
    {tours && matches.length === 0 && <p>{say(tours.length ? 'No matching trips.' : trip
      ? 'Save the route, dates and stages together to ride again later.' : 'Add a route first. You can then save your trip here.')}</p>}
    {(Object.keys(periods) as (keyof typeof periods)[]).map((period) => {
      const group = matches.filter((v) => tourPeriod(v, today) === period).sort((a, b) => {
        const dates = (travel(a.plan).start ?? '').localeCompare(travel(b.plan).start ?? '');
        return (period === 'past' ? -dates : dates) || b.saved - a.saved;
      });
      return group.length > 0 && <section key={period} data-period={period}>
        <h2>{say(periods[period])}</h2>
        <ul>{group.map(show)}</ul>
      </section>;
    })}
    <p class="muted">{say('Saved on this device. To move trips, include the library under You → Data.')}</p>
  </fieldset>;
}
