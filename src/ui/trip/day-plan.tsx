import { useEffect, useMemo, useState } from 'preact/hooks';
import { localIsoDate } from '../../core/answers/time.ts';
import { travel } from '../../core/route/travel.ts';
import { dayStopOf } from '../../core/route/day-stops.ts';
import { navigationStops } from '../../core/route/navigator.ts';
import { shownAscentM } from '../../core/route/stages.ts';
import type { RouteStop } from '../../core/screen/route-stops.ts';
import type { TourCheck } from '../../core/screen/tour-check.ts';
import { W } from '../../core/wording/en.ts';
import type { Translate } from '../language.ts';
import { OSM_COPYRIGHT } from './credit.tsx';
import { download } from './navigation.tsx';
import type { TripServices, TripSnapshot } from './services.ts';
import { checkHeadline, duration } from './tour-check.tsx';

type Props = {
  snap: TripSnapshot; tick: string; stops: TripServices['stops']; say: Translate; km: (n: number) => string; german: boolean;
};

export function DayPlan(props: Props) {
  const { snap, say, km } = props;
  const { route, journey } = snap.trip!;
  const today = localIsoDate(snap.now, snap.zone);
  const c = travel(snap.trip!, today);
  const [picked, setPicked] = useState<number>();
  const index = picked ?? (journey?.days ? Math.max(0, Math.min(c.current, c.count - 1)) : (c.stage || 1) - 1);
  const day = route.stages.findIndex(s => c.index(s.day) === index) + 1;
  const label = (i: number) => {
    const d = journey?.days?.[i];
    if (d?.arriveBy) return props.german ? 'Anreise' : 'Arrival';
    if (d?.returnBy) return props.german ? 'Heimreise' : 'Return';
    return props.german ? 'Ruhetag' : 'Rest day';
  };
  return <div class="nav-plan day-plan">
    {c.count > 1 && <label>{say(journey?.days ? 'Select travel day' : 'Stage to share')}
      <select value={index + 1} onChange={(e) => setPicked(Number(e.currentTarget.value) - 1)}>
        {Array.from({ length: c.count }, (_, i) => {
          const s = route.stages.find(s => c.index(s.day) === i);
          return <option value={i + 1}>{s ? say('Day %1 · %2 km', i + 1, km(s.endKm - s.startKm)) : say('Travel day %1', i + 1) + ' · ' + label(i)}</option>;
        })}
      </select>
    </label>}
    {day ? <DayMessage {...props} day={day} key={JSON.stringify([day, route.stages[day - 1], route.gpxStops, dayStopOf(snap.trip!, day - 1)])} />
      : <p data-day-preview>{label(index)} {c.date(index)}</p>}
  </div>;
}

type Review = { tick: string; check: TourCheck | null; stops: RouteStop[] };
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

function DayMessage({ snap, tick, stops, say, km, german, day }: Props & { day: number }) {
  const trip = snap.trip!;
  const { route, startTime } = trip;
  const stage = route.stages[day - 1]!;
  const bed = dayStopOf(trip, day - 1);
  const c = travel(trip);
  const number = c.index(day) + 1;
  const chosen = trip.journey?.days?.[number - 1]?.night;
  const night = chosen?.name ?? (bed?.placeId && bed.by === 'rider' ? bed.name || bed.town : null);
  const closed = bed?.closed && (!chosen?.name || chosen.placeId === bed.placeId);
  const date = c.date(number - 1);
  const [review, setReview] = useState<Review>();
  const [personal, setPersonal] = useState(false);
  const [includeNight, setIncludeNight] = useState(false);
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState<{ text: string; message: string }>();
  useEffect(() => {
    if (!tick || !date) return;
    let active = true;
    let check: TourCheck | null = null;
    const show = (rows: RouteStop[]) => {
      if (active) setReview({ tick, check, stops: rows });
    };
    stops((c) => { if (c?.day === day) check = c; }, { trip, day }).then(show, () => show([]));
    return () => { active = false; };
  }, [tick, date, day, stops]);
  const result = tick && date && review?.tick === tick ? review : null;
  const check = result?.check;
  // Do not mix in stops that only become possible in the 45-minute preview.
  const personalStops = useMemo(() => navigationStops(route, [], null, day, say), [route, day, say]);
  const publicStops = useMemo(() => navigationStops({ ...route, gpxStops: undefined }, result?.stops ?? [], null, day, say), [route, result, day, say]);
  const pending = !!(tick && date && !result);

  const position = (n: number) => km(n - stage.startKm);
  const shown = personal ? [...publicStops, ...personalStops].sort((a, b) => a.km - b.km) : publicStops;
  const facts = check && checkHeadline(snap, check, say);
  const at = check?.at;
  const late = -(check?.later?.marginMinutes ?? 0);
  // The card and all three delivery methods use exactly these lines.
  const blocks: { kind: string; lines: string[] }[] = [];
  const add = (kind: string, ...lines: (string | false | undefined | null)[]) => {
    blocks.push({ kind, lines: lines.filter((s): s is string => !!s) });
  };
  add('title', 'Wayfinch · ' + say(trip.journey?.days ? 'Travel day %1' : 'Day %1', number), clean(route.name), date ? new Date(date).toLocaleDateString(german ? 'de-DE' : 'en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }) : say('No date yet'));
  add('ride', [position(stage.endKm) + ' km',
      stage.ascentM == null ? say('Climbing unknown') : say('%1 m up', shownAscentM(stage.ascentM)),
    ].join(' · '), say('Riding time') + ' ' + duration(Math.round(stage.ridingHours * 60), say));
  add('times', say('Planned start %1', startTime), check?.later && say('Finish around %1', check.later.arrival));
  add(late > 0 || check?.passed || check?.kind === 'shorten' ? 'warning' : 'check',
    late > 0 && say('%1 too late', duration(late, say)), facts?.heading ?? say('No check for stops or daylight.'),
    at && say('%1 at km %2 closes at %3.', clean(at.name || say(at.word)), position(at.km), at.closes),
    facts?.partial && say('Incomplete data. Check supplies and opening hours.'));
  if (shown.length) add('stops', say('Possible stops from the start of this stage'), ...shown.map((p) => {
    const where = say('km %1', [p.km, ...(p.other ?? [])].map(position).join(' / '));
    return [where, p.source, p.name !== p.source && clean(p.name)].filter(Boolean).join(' · ');
  }));
  if (includeNight && night) add(closed ? 'warning' : 'night',
    say(closed ? 'Overnight stop closed · %1' : 'Overnight stop · %1', clean(night)));
  if (note.trim()) add('note', note.trim());
  if (route.source === 'planned' || check || publicStops.length || (includeNight && night)) {
    add('credit', '© OpenStreetMap contributors', OSM_COPYRIGHT);
  }
  const text = blocks.map((b) => b.lines.join('\n')).join('\n\n');
  const tell = (message: string) => setNotice({ text, message: say(message) });
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); tell(W.appAheadShareCopied); }
    catch { tell(W.appAheadShareCopyFailed); }
  };
  const share = async () => {
    setNotice(undefined);
    try { await navigator.share({ text }); }
    catch (e) { if ((e as Error).name !== 'AbortError') tell('Sharing unavailable. Copy the text instead.'); }
  };
  return <>
    {pending ? <p>{say('Checking the stages…')}</p> : <div data-day-preview>
      {blocks.map(({ kind, lines }, i) => <div class={'day-' + kind}>
        {i ? '\n\n' : ''}{lines.map((line, j) => <span>{j ? '\n' : ''}{kind === 'credit' && j
          ? <a href={OSM_COPYRIGHT} target="_blank" rel="noopener noreferrer">{line}</a> : line}</span>)}
      </div>)}
    </div>}
    {personalStops.length > 0 && <label class="choice-option">
      <input type="checkbox" checked={personal} onChange={(e) => setPersonal(e.currentTarget.checked)} />
      {say('Include my GPX stops')}
    </label>}
    {night && <label class="choice-option">
      <input type="checkbox" checked={includeNight} onChange={(e) => setIncludeNight(e.currentTarget.checked)} />
      {say('Include my chosen accommodation')}
    </label>}
    <div class="field">
      <label for="day-note">{say('Add a message')}</label>
      <input id="day-note" type="text" placeholder={say('e.g. Meet at the station')} value={note} onInput={(e) => setNote(e.currentTarget.value)} />
    </div>
    <fieldset class="row" aria-label={say('Share day plan')} disabled={pending}>
      {typeof navigator.share === 'function' && <button class="btn btn-primary" type="button" onClick={share}>{say(W.appAheadShareSystem)}</button>}
      <button class="btn" type="button" onClick={copy}>{say(W.appAheadShareCopy)}</button>
      <button class="btn" type="button" onClick={() => download('Wayfinch-' + number + '.txt', text, 'text/plain;charset=utf-8')}>{say('Save as text')}</button>
    </fieldset>
    <p role="status">{notice?.text === text ? notice.message : ''}</p>
    <small>{say('Only the text above is shared. No live location.')}</small>
  </>;
}
