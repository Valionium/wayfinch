import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { MIN_FLAT_KPH } from '../../core/engines/pace.ts';
import { planRidingStages, ridingDaysFor } from '../../core/route/stages.ts';
import { GroupPlanner, GroupView, slowest } from './group.tsx';
import type { Group } from '../../core/route/group.ts';
import type { Trip } from '../../core/types.ts';
import { appTripSectionConflict } from '../../core/wording/en-trip.ts';
import { NewerDataError } from '../../store/changed.ts';
import { PROPOSAL_LIMIT, proposalText, readProposal, type Proposal } from '../../store/proposal.ts';
import { type Settings, settingProblem } from '../../store/rules.ts';
import { sameLine } from '../../store/trip.ts';
import { saveProposedTour, SectionConflictError } from '../../store/trip-library.ts';
import { saveVariant } from '../../store/variants.ts';
import type { Translate } from '../language.ts';
import { download } from './navigation.tsx';
import './proposals.css';

type Props = { trip: Trip | null; settings: Settings; say: Translate; km: (n: number) => string; saved: () => void };
type Draft = { source: Trip; group?: Group; name: string; date: string; time: string; days: number; note: string };
const fileName = 'Wayfinch-plan.json';

export function Proposals({ trip, settings, say, km, saved }: Props) {
  const panel = useRef<HTMLFieldSetElement>(null);
  const message = useRef<HTMLTextAreaElement>(null);
  const [planning, plan] = useState(false);
  const [incoming, preview] = useState<Proposal>();
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [status, report] = useState('');
  const [receipt, copied] = useState('');
  const [error, fail] = useState('');
  const clear = () => { report(''); fail(''); preview(undefined); setDraft(undefined); };
  const make = (source: Trip, group?: Group) => {
    report(''); fail(''); copied('');
    if (group) source = { ...source, flatKph: Math.max(MIN_FLAT_KPH, slowest(group)) };
    setDraft({ source, group, name: source.route.name.slice(0, 100), date: source.departureDate ?? '',
      time: source.startTime, days: source.route.stages.length, note: '' });
  };
  const base = draft?.source;
  const count = draft?.days;
  useLayoutEffect(() => {
    if (planning || incoming) {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: 'start' });
    }
  }, [planning, incoming, !!draft]);
  const route = useMemo(() => {
    if (!base || !count || base.route.stages.length === count) return base?.route;
    const stages = planRidingStages(base.route, { ridingDays: count, flatKph: base.flatKph, pace: base.pace ?? settings.pace });
    return { ...base.route, stages };
  }, [base, count, settings.pace]);
  async function load(file: File) {
    clear();
    setBusy(true);
    try {
      if (file.size > PROPOSAL_LIMIT) throw Error();
      preview(await readProposal(await file.text(), settings));
    } catch { fail(say('Choose a Wayfinch proposal file. Your trip has not changed.')); }
    finally { setBusy(false); }
  }
  async function send(d: Draft, mode: 'message' | 'file' | 'share') {
    if (!route || busy) return;
    if (!d.name.trim() || settingProblem('startTime', d.time)) {
      fail(say('Enter a name and a start time from 04:00 to 14:00.'));
      return;
    }
    report(''); fail('');
    // Keep the text selectable while the browser asks for clipboard permission.
    if (mode === 'message') {
      const field = message.current!;
      try {
        await navigator.clipboard.writeText(field.value);
        copied(say('Invitation copied.'));
      } catch {
        field.focus();
        field.select();
        copied(say('Copy the selected invitation manually.'));
      }
      return;
    }
    setBusy(true);
    try {
      const text = proposalText({ ...d.source, route, startTime: d.time, departureDate: d.date || null }, d.name, d.note, d.group);
      if (mode === 'share') {
        const files = [new File([text], fileName, { type: 'application/json' })];
        if (!navigator.canShare?.({ files })) throw Error();
        await navigator.share({ files });
      } else {
        download(fileName, text, 'application/json');
        report(say('Send the file to your companions. They can open it under Saved trips → Plan together.'));
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') fail(say('Could not share. Try saving the proposal as a file.'));
    } finally { setBusy(false); }
  }
  async function keep(p: Proposal, variant: boolean) {
    setBusy(true);
    try {
      if (variant) await saveVariant(p.trip, p.trip.route.name);
      else await saveProposedTour(p.trip, p.note, p.group);
      clear();
      saved();
      report(say(variant ? 'Saved for comparison. Open Compare trip variants on this route.' : 'Saved in Saved trips. Your current trip is unchanged.'));
    } catch (e) {
      if (e instanceof SectionConflictError) fail(say(appTripSectionConflict));
      else fail(say(e instanceof NewerDataError ? 'Plan already saved or route changed. Check Saved trips.' : 'Could not save this proposal. Try again.'));
    } finally { setBusy(false); }
  }
  const offer = incoming?.trip;
  const same = offer && trip && offer.route.hash === trip.route.hash && offer.route.lengthKm === trip.route.lengthKm &&
    sameLine(offer.route, trip.route);
  const schedule = (t: Pick<Trip, 'departureDate' | 'startTime' | 'route'>) => [
    t.departureDate || say('No date yet'), t.startTime, km(t.route.lengthKm) + ' km',
    say(t.route.stages.length === 1 ? '%1 day' : '%1 days', t.route.stages.length)];
  const distances = (r: Trip['route']) => r.stages.map(s => km(s.endKm - s.startKm)).join(' / ') + ' km';
  const legs = (r: Trip['route']) => <p class="proposal-legs">{say('Daily distances')} · {distances(r)}</p>;
  const compare = (t: Trip) => [...schedule(t), km(t.flatKph) + ' km/h', distances(t.route)];
  const current = same && compare(trip);
  const changes = current && compare(offer).flatMap((value, i) => value === current[i] ? [] : [current[i] + ' → ' + value]);
  const source = offer ?? trip;
  const openGroup = () => { report(''); fail(''); plan(true); };
  const pace = settings.pace;
  const days = draft?.group && base ? ridingDaysFor(base.route, slowest(draft.group), base.pace ?? pace) : 0;
  return <fieldset ref={panel} tabIndex={-1} disabled={busy} aria-label={say('Trip proposal')} onInput={() => copied('')}>
      {planning && source && <div hidden={!!draft}><GroupPlanner saved={saved} trip={source} pace={pace} say={say} received={incoming?.group}
        propose={(g) => make(source, g)} close={() => plan(false)} /></div>}
      {!planning && !draft && !incoming && <>
        <p>{say('Exchange a plan as a file. Review it before saving or suggest a change.')}</p>
        {trip && !!trip.route.stages.length && <button class="btn" type="button" onClick={() => make(trip)}>{say('Propose this trip')}</button>}
        {trip && !!trip.route.stages.length && <button class="btn" type="button" onClick={openGroup}>{say('Group & luggage')}</button>}
        <label class="btn proposal-upload">{say('Open proposal file')}
          <input type="file" accept=".json,application/json" onChange={(e) => {
            const file = e.currentTarget.files?.[0]; e.currentTarget.value = '';
            if (file) void load(file);
          }} />
        </label>
      </>}
      {!planning && incoming && offer && !draft && <>
        <div class="proposal-preview">
          <strong>{offer.route.name}</strong>
          <p>{schedule(offer).join(' · ')} · {km(offer.flatKph)} km/h</p>
          {legs(offer.route)}
          {incoming.note && <blockquote>{incoming.note}</blockquote>}
          {incoming.group && <GroupView trip={offer} data={incoming.group} {...{ say, pace }} />}
        </div>
        {changes ? <section class="proposal-changes" aria-label={say('Changes from your trip')}>
          <strong>{say('Changes from your trip')}</strong>
          {changes.length ? changes.map(change => <p>{change}</p>) : <p>{say('Same date, start, speed and daily distances.')}</p>}
        </section> : trip && <p>{say('Different route. Your trip stays unchanged.')}</p>}
        {same && !incoming.group && <button class="btn" type="button" onClick={() => void keep(incoming, true)}>{say('Save as a variant')}</button>}
        <button class="btn" type="button" onClick={() => void keep(incoming, false)}>{say('Save in Saved trips')}</button>
        {incoming.group ? <button class="btn" type="button" onClick={openGroup}>{say('Edit group reply')}</button> :
          <button class="btn" type="button" onClick={() => make(offer)}>{say('Suggest a change')}</button>}
        <button class="btn linky" type="button" onClick={clear}>{say('Close proposal')}</button>
      </>}
      {draft && route && <>
        <label>{say('Proposal name')}<input maxLength={100} value={draft.name} onInput={(e) => setDraft({ ...draft, name: e.currentTarget.value })} /></label>
        <div class="proposal-fields">
          <label>{say('Proposed date')}<input type="date" value={draft.date} onInput={(e) => setDraft({ ...draft, date: e.currentTarget.value })} /></label>
          <label>{say('Proposed start')}<input type="time" min="04:00" max="14:00" value={draft.time} onInput={(e) => setDraft({ ...draft, time: e.currentTarget.value })} /></label>
          <label>{say('Riding days')}<select value={draft.days} onChange={(e) => setDraft({ ...draft, days: Number(e.currentTarget.value) })}>
            {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select></label>
        </div>
        {days > 0 && days <= 31 && days !== count && <button type="button" class="btn" onClick={() => setDraft({ ...draft, days })}>
          {say('Use group pace · %1 days', days)}</button>}
        <label>{say('Message to the group (optional)')}<textarea rows={2} maxLength={500} value={draft.note} onInput={(e) => setDraft({ ...draft, note: e.currentTarget.value })} /></label>
        <details class="proposal-invite">
          <summary>{say('Invite by message')}</summary>
          <p>{say('Only the text below is copied. The link opens Plan together. Send the file separately to share the GPS track.')}</p>
          <textarea ref={message} aria-label={say('Invitation text')} readOnly rows={6} value={[
            draft.name.trim(), schedule({ route, departureDate: draft.date || null, startTime: draft.time }).join(' · '),
            say('Daily distances') + ' · ' + distances(route), draft.note.trim(), say('Join me? Open the proposal file here'),
            'https://app.wayfinch.app/#/trip?plan',
          ].filter(Boolean).join('\n')} />
          <button class="btn" type="button" onClick={() => void send(draft, 'message')}>{say('Copy invitation')}</button>
          {receipt && <p role="status">{receipt}</p>}
        </details>
        <div class="proposal-preview">
          <strong>{km(route.lengthKm)} km · {km(draft.source.flatKph)} km/h</strong>
          {draft.group && slowest(draft.group) < MIN_FLAT_KPH && <p>{say('Days use group speed. Ride times use at least 15 km/h.')}</p>}
          {legs(route)}
          {draft.group ? <>
            <p>{say('Includes the full GPS track, rider names, bikes, speeds, capacities, payments, meeting notes and shared items below.')}</p>
            <GroupView trip={draft.source} data={draft.group} {...{ say, pace }} />
          </> : <p>{say('Includes the full GPS track, even your start and finish. Personal stops, journal and expenses stay private.')}</p>}
        </div>
        <button class="btn btn-primary" type="button" onClick={() => void send(draft, 'file')}>{say('Save proposal file')}</button>
        {typeof navigator.share === 'function' && <button type="button" class="btn" onClick={() => void send(draft, 'share')}>{say('Share proposal')}</button>}
        <button class="btn linky" type="button" onClick={() => { setDraft(undefined); fail(''); report(''); }}>{say('Cancel')}</button>
      </>}
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
  </fieldset>;
}
