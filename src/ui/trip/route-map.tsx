import { travel } from '../../core/route/travel.ts';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ascentBands, atKm, mapSection, sectionStops, type MapStop, type Supplies } from '../../core/route/trip-map.ts';
import { timeline } from '../../core/route/alternatives.ts';
import type { ScreenInputs, Trip } from '../../core/types.ts';
import { weatherText } from './alternatives.tsx';
import { readInputs } from '../../store/inputs.ts';
import { language, type Translate } from '../language.ts';
import { reportPlace } from '../place-website.tsx';
import { OSM_COPYRIGHT } from './credit.tsx';
import { gradeColour, makeView, type RouteView } from './map-view.ts';
import { StreetDownload } from './street-download.tsx';
import { profileOf } from './route-summary.ts';
import type { EditPlan } from './tour-check.tsx';
import './route-map.css';

type Props = {
  trip: Trip; tick: string; now: Date; say: Translate; km: (n: number) => string; onEdit?: EditPlan;
  pin?: { day: number; stop?: MapStop };
  planStop: (day: number, distanceKm?: number) => void;
};
type Kind = MapStop['kind'];
const kinds: Kind[] = ['water', 'food', 'gpx', 'night'];
const supplies: Supplies[] = ['water', 'food'];

export function RouteMap(props: Props) {
  const { trip, tick, now, say, km } = props;
  const { route } = trip;
  const [day, selectDay] = useState(props.pin?.day ?? 0);
  const stage = route.stages[day - 1];
  const from = stage?.startKm ?? 0;
  const to = stage?.endKm ?? route.lengthKm;
  const [data, setData] = useState<{ tick: string; saved?: ScreenInputs }>();
  useEffect(() => {
    let live = true;
    readInputs(now, 'readonly').then((input) => {
      if (!live) return;
      const saved = input?.trip.route.id === route.id && input.trip.route.hash === route.hash
        ? input : undefined;
      setData({ tick, saved });
    }, () => { if (live) setData({ tick }); });
    return () => { live = false; };
  }, [tick, route.id, route.hash]);

  return <div class="wf-map">
    {route.stages.length > 1 && <select aria-label={say('Map section')} value={stage ? day : 0}
      onChange={(e) => selectDay(Number(e.currentTarget.value))}>
      <option value="0">{say('Whole trip')} · {km(route.lengthKm)} km</option>
      {route.stages.map((s, i) => <option key={i} value={i + 1}>{say('Day %1', travel(trip).number(s.day))} · {km(s.endKm - s.startKm)} km</option>)}
    </select>}
    <MapSection key={[route.id, route.hash, day, from, to].join('/')} {...props} day={route.stages.length === 1 ? 1 : day} pin={props.pin?.day === day ? props.pin : undefined}
      from={from} to={to} saved={data?.tick === tick ? data.saved : undefined}
      pending={data?.tick !== tick} />
  </div>;
}

function MapSection({ trip, now, say, km, day, from, to, saved, pending, onEdit, pin, planStop }: Props & {
  day: number; from: number; to: number; saved?: ScreenInputs; pending: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<RouteView>();
  const [grouped, setGrouped] = useState(false);
  const [failed, setFailed] = useState(false);
  const [streets, setStreets] = useState(false);
  const [tileError, setTileError] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [filter, setFilter] = useState<Kind>();
  const [highlight, setHighlight] = useState<Supplies>();
  const [cursor, setCursor] = useState<{ distance: number; selected?: MapStop }>(
    pin?.stop ? { distance: pin.stop.km - from, selected: pin.stop } : { distance: 0 });
  const route = useMemo(() => mapSection(trip.route, from, to), [trip.route.id, from, to]);
  const profile = useMemo(() => profileOf(route), [route]);
  const climbs = useMemo(() => profile ? ascentBands(route, from) : [], [route, profile, from]);
  const { stops, gaps, split, towns } = useMemo(() => sectionStops(trip, from, to, saved), [trip.route, trip.stops, from, to, saved]);
  const plan = useMemo(() => saved && day && !split ? timeline({ ...saved, trip, now }, day - 1) : null, [saved, trip, now, day, split]);
  const kind = filter && stops.some((s) => s.kind === filter) ? filter : undefined;
  const visible = useMemo(() => kind ? stops.filter((s) => s.kind === kind) : stops, [kind, stops]);
  const gap = highlight ? gaps?.[highlight] : undefined;
  const selected = cursor.selected?.kind === 'alternative' ? cursor.selected : visible.find((s) => s.kind === cursor.selected?.kind && s.km === cursor.selected.km
    && s.lat === cursor.selected.lat && s.lon === cursor.selected.lon && s.name === cursor.selected.name && s.placeId === cursor.selected.placeId);
  const { distance } = cursor;
  const night = selected?.kind === 'night' ? trip.route.stages.find(s => s.endKm === selected.km)?.day : day;
  const here = Math.round(distance * 10) / 10;
  const climb = climbs.find(c => distance >= c.start && distance <= c.end);
  const point = atKm(route, distance);
  const label = { water: say('Water'), food: say('Food'), gpx: say('GPX stops'), night: say('Overnight stay'), alternative: say('Plan B') };
  const gapLabel = { water: say('Drinking water'), food: say('Food') };
  const seek = (d: number, stop?: MapStop) => setCursor({ distance: d >= route.lengthKm - 1e-9 ? route.lengthKm : Math.max(0, d), selected: stop });
  const options = useMemo(() => visible.map((s, i) =>
    <option key={i} value={i}>{km(s.km)} km · {s.name || label[s.kind]}{s.closed && ' · ' + say('Closed that night')}</option>), [visible, km, say]);
  const position = km(from + distance) + ' km' + (point.ele === null ? '' : ' · ' + Math.round(point.ele) + ' m')
    + (plan ? ' · ~' + plan.clock(Math.min(to, from + distance)) : '');
  const percent = distance / route.lengthKm * 100;
  const reset = () => { setHighlight(undefined); seek(distance); view?.reset(); };
  const reveal = () => {
    const map = host.current;
    if (map && map.getBoundingClientRect().top < 0) map.scrollIntoView({ block: 'center' });
  };

  useEffect(() => {
    let live = true;
    let active: RouteView | undefined;
    makeView(host.current!, route, (d, stop) => seek(stop ? d - from : d, stop),
      (n) => say('Zoom in on %1 stops', n), setGrouped, climbs).then((v) => {
      if (!live) { v?.dispose(); return; }
      active = v;
      setView(v);
    }, () => { if (live) setFailed(true); });
    const connection = () => {
      setOnline(navigator.onLine);
      if (!navigator.onLine) setStreets(false);
    };
    addEventListener('offline', connection);
    addEventListener('online', connection);
    return () => {
      live = false;
      active?.dispose();
      removeEventListener('offline', connection);
      removeEventListener('online', connection);
    };
  }, [route]);
  useEffect(() => {
    view?.marks(visible, towns, gap && { from: gap.from - from, to: gap.to - from });
  }, [view, visible, towns, gap, from]);
  useEffect(() => { view?.locate(distance, selected); }, [view, distance, selected]);
  useEffect(() => {
    view?.streets(streets, () => { setStreets(false); setTileError(true); });
  }, [view, streets]);

  return <>
    <div class="wf-map-frame">
      <div class="wf-map-host" ref={host} role="region" aria-label={say('Route map')} />
      {!view && <div class="wf-map-loading" role="status">{failed ? say('Map unavailable. Reopen to retry.') : say('Loading map…')}</div>}
      {view && <>
        <span class="wf-north" aria-hidden="true">N</span>
        <div class="wf-map-buttons">
          <button type="button" aria-label={say('Zoom in')} onClick={() => view.zoom(1)}>+</button>
          <button type="button" aria-label={say('Zoom out')} onClick={() => view.zoom(-1)}>−</button>
          <button type="button" aria-label={say('Fit route')} onClick={() => { reset(); setFilter(undefined); }}>
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M2 7V2h5m6 0h5v5m0 6v5h-5m-6 0H2v-5" />
            </svg>
          </button>
        </div>
      </>}
      <a class="wf-map-credit" href={OSM_COPYRIGHT} target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>
    </div>
    {view && <StreetDownload route={route} day={day} view={view} say={say} online={online} streets={streets} />}
    {selected && <div class="wf-map-stop" role="status"><strong>{selected.name || label[selected.kind]}</strong>
      {selected.kind === 'alternative' && <span>{selected.lat.toFixed(5)}, {selected.lon.toFixed(5)}</span>}
      <span>{selected.closed ? say('Closed that night') : selected.kind === 'gpx' ? say('GPX stop') : label[selected.kind]} · {selected.offM > 0 ? say('%1 m off route', Math.ceil(selected.offM)) : say('On the route')}</span>
      {selected.placeId && reportPlace(selected.placeId, selected.name, saved?.places.find(p => p.id === selected.placeId)?.contact?.website, language.value === 'de')}
    </div>}
    {gap && highlight && <strong class="wf-map-gap" role="status">{gapLabel[highlight]} · km {km(gap.from)} – {km(gap.to)}</strong>}
    <div class="wf-map-readout"><strong>{position}</strong><span>{profile ? say('Drag on profile') : say('From start')}</span>
      {climb && <span data-map-grade style={{ borderColor: gradeColour(climb.grade) }}>{say('Average climb grade')} · {km(climb.grade)} %</span>}
    </div>
    <div class="wf-map-profile" style={{ '--cursor': percent + '%' }}>
      {profile && <svg viewBox="0 0 300 72" preserveAspectRatio="none" role="img"
        aria-label={say('Elevation from %1 to %2 m', profile.minM, profile.maxM)}>
        <path d={profile.areaPath} fill="var(--sage)" opacity="0.22" />
        <path d={profile.path} fill="none" stroke="var(--sage)" stroke-width="2" vector-effect="non-scaling-stroke" />
        {climbs.map(c => <path data-grade={c.grade} d={`M${300 * c.start / route.lengthKm} 68H${300 * c.end / route.lengthKm}`} stroke={gradeColour(c.grade)} stroke-width="6" />)}
        {gap && <rect x={(gap.from - from) * 300 / route.lengthKm} y="0" height="72" width={(gap.to - gap.from) * 300 / route.lengthKm} fill="var(--blaze)" opacity=".26" />}
        <path d={`M${percent * 3} 0v72`} stroke="var(--blaze)" stroke-width="2" />
      </svg>}
      <input type="range" min="0" max={route.lengthKm} step="any" value={distance}
        aria-label={say('Distance along route')} aria-valuetext={position} onInput={(e) => seek(e.currentTarget.valueAsNumber)} />
    </div>
    <div class="wf-map-edges"><span>A · {km(from)} km</span><span>B · {km(to)} km</span></div>
    {!profile && <small>{say('No elevation profile for this section.')}</small>}
    {plan ? <details data-map-time>
      <summary class="btn linky">{say('Planned time')} · {plan.date}</summary>
      <input type="range" min="0" max={Math.ceil(plan.minutes)} aria-label={say('Planned time')} aria-valuetext={position}
        value={distance === route.lengthKm ? Math.ceil(plan.minutes) : Math.round(plan.elapsed(from + distance))}
        onInput={e => seek(plan.at(e.currentTarget.valueAsNumber) - from)} />
      <div class="wf-map-edges"><span>A · {plan.clock(from)}</span><span>B · {plan.clock(to)}</span></div>
      {!plan.windows.length && <small>{say(weatherText[plan.weather])}</small>}
    </details> : !pending && !split && <small>{say(!day ? 'Choose a stage to preview times.' : 'Set a start date and pace for the time preview.')}</small>}
    {plan?.windows.map((w, i) => <button key={i} data-map-rain type="button" onClick={() => {
      seek(w.fromKm - from); reveal();
    }}>{say(weatherText[w.thunderKms.length ? 'thunder' : w.cls === 'likely' ? 'rain' : 'possible'])} · {km(w.fromKm)}{w.toKm > w.fromKm && '–' + km(Math.min(to, w.toKm))} km</button>)}
    {!!night && night < trip.route.stages.length && <button class="btn" type="button" onClick={() => planStop(night)}>
      {say('Plan an overnight stay or rest day')}
    </button>}
    {day >= (trip.stops?.fixedThrough ?? 1) && here >= 1 && here < route.lengthKm - .05 && !split &&
      <button data-map-end class="btn" type="button" onClick={() => planStop(day, here)}>
        {say('Preview stage end here')} · {km(here)} km
      </button>}
    {stops.length > 0 && <>
      {grouped && <small>{say('Tap a number to see the stops there.')}</small>}
      <div class="wf-map-filters">
        {kinds.map((k) => {
          const count = stops.filter((s) => s.kind === k).length;
          return count > 0 && <button key={k} type="button" data-kind={k} aria-pressed={kind === k}
            onClick={() => { reset(); setFilter(kind === k ? undefined : k); }}>{label[k]} · {count}</button>;
        })}
      </div>
      <select aria-label={say('Show stop on map')} value={selected ? visible.indexOf(selected) : -1}
        onChange={(e) => {
          const s = visible[Number(e.currentTarget.value)];
          if (s) { seek(s.km - from, s); reveal(); }
          else seek(distance);
        }}>
        <option value="-1">{say('Show stop on map')}</option>
        {options}
      </select>
    </>}
    {gaps ? <div class="wf-gaps">
      <strong>{say('Longest stretches without a mapped stop')}</strong>
      <div>{supplies.map((k) => <button key={k} type="button" data-gap={k} aria-pressed={highlight === k}
        onClick={() => {
          if (highlight === k) { reset(); setFilter(undefined); return; }
          setFilter(k);
          setHighlight(k);
          seek((gaps[k].from + gaps[k].to) / 2 - from);
          reveal();
        }}><span>{gapLabel[k]}</span><b>{km(gaps[k].to - gaps[k].from)} km</b></button>)}</div>
      <small>{say('Check access and opening hours before you ride.')}</small>
    </div> : split ? <small>{say('Separate tracks. Gaps are not calculated across a break.')}</small> : !pending && <div class="wf-map-prepare">
      <span>{say('Save places for this section to see gaps in water and food stops.')}</span>
      {onEdit && <button type="button" class="btn linky" onClick={() => onEdit('prepare')}>{say('Prepare this route')}</button>}
    </div>}
    <div class="wf-map-streets">
      <label><input type="checkbox" checked={streets} disabled={!online || !view}
        onChange={(e) => { setTileError(false); setStreets(e.currentTarget.checked); }} />
        {say('Show streets online')}</label>
      <small>{!online ? say('Offline · route still available') : tileError ? say('Streets unavailable. Try again later.')
        : say('Shares the visible area and your IP address with OpenStreetMap.')}</small>
    </div>
  </>;
}
