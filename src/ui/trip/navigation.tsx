import { useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { haversineKm } from '../../core/geo/haversine.ts';
import { pointAtRouteKm } from '../../core/geo/project.ts';
import { navigationStops, navigatorGpx, routePart, type NavStop } from '../../core/route/navigator.ts';
import type { RouteStop } from '../../core/screen/route-stops.ts';
import type { TourCheck } from '../../core/screen/tour-check.ts';
import type { Route } from '../../core/types.ts';
import { checkDetour, type Detour } from '../../data/detour.ts';
import type { Translate } from '../language.ts';
import { OsmCredit } from './credit.tsx';
import './navigation.css';

type Props = {
  requestedDay?: number;
  route: Route; number?: (stage: number) => number; stops?: RouteStop[]; check?: TourCheck | null; say: Translate; km: (n: number) => string; review: number;
};

export function download(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => a.remove(), 1000);
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

const PAGE = 20;
const known = (stop: NavStop) => Number.isFinite(stop.km);

export function Navigation({ route, number = n => n, stops, check, say, km, review, requestedDay = 0 }: Props) {
  const [day, changeDay] = useState(0);
  const [selected, select] = useState<string[]>([]);
  const [limit, setLimit] = useState(PAGE);
  const [results, setResults] = useState<Record<string, Detour | null>>({});
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  // Reset for the tour check before the rider can select a day in the opened panel.
  useLayoutEffect(() => { changeDay(requestedDay); setOpen(null); }, [review, requestedDay]);
  const stage = route.stages[day - 1];
  const title = stage ? say('Day %1', number(day)) : say('Whole trip');
  const list = useMemo(() => navigationStops(route, stops ?? [], check, day, say), [route, stops, check, day, say]);
  const chosen = list.filter((s) => selected.includes(s.key));
  const tag = say('Tour check');
  const critical = list.find((s) => s.source === tag);
  const rows = critical ? [critical, ...list.filter((s) => s !== critical)] : list;
  const position = (s: NavStop) => known(s) ? say('km %1', km(s.km - (stage?.startKm ?? 0))) : say('Away from route');
  const distance = (m: number) => m < 1000 ? Math.round(m) + ' m' : km(m / 1000) + ' km';
  const summary = (d: Detour) => say('%1 return · about %2 min', distance(d.outM + d.backM), d.minutes);
  const run = async (s: NavStop) => {
    setBusy(s.key);
    const result = await checkDetour(pointAtRouteKm(route, s.km), s);
    setResults((prev) => ({ ...prev, [s.key]: result }));
    setBusy('');
  };
  const save = (gpx: boolean) => {
    const file = 'Wayfinch' + (stage ? '-' + number(day) : '');
    if (gpx) {
      const points = stage ? routePart(route, stage.startKm, stage.endKm) : route.points;
      download(file + '.gpx', navigatorGpx(stage ? title + ' · ' + route.name : route.name, points, chosen), 'application/gpx+xml');
    } else {
      const lines = ['Wayfinch · ' + title, ...chosen.map((s) => {
        const d = results[s.key];
        return '\n' + position(s) + ' · ' + s.name + '\n' + s.lat + ', ' + s.lon + (d ? '\n' + summary(d) : '');
      }), '\n© OpenStreetMap contributors · https://www.openstreetmap.org/copyright'];
      download(file + '.txt', lines.join('\n'), 'text/plain;charset=utf-8');
    }
  };
  return <div class="nav-plan">
    {(route.stages.length > 1 || number(1) > 1) && <label>{say('Export range')}
      <select value={day} onChange={(e) => {
        changeDay(Number(e.currentTarget.value)); setOpen(null); setLimit(PAGE);
      }}>
        <option value="0">{say('Whole trip')}</option>
        {route.stages.map((_, i) => <option key={i} value={i + 1}>{say('Day %1', number(i + 1))}</option>)}
      </select>
    </label>}
    <div class="nav-save">
      <strong>{say(chosen.length ? 'Track with selected stops (%1)' : 'Track without stops', chosen.length)}</strong>
      <div>
        <button type="button" class="btn btn-primary" onClick={() => save(true)}>{say('Save GPX')}</button>
        {!!chosen.length && <button type="button" class="btn" onClick={() => save(false)}>{say('Save stop list')}</button>}
      </div>
      <small>{say('Open the GPX in your GPS app. Some devices hide waypoints.')}</small>
    </div>
    {rows.length > 0 && <>
      <div class="nav-count">
        <strong>{say('%1 of %2 stops', chosen.length, list.length)}</strong>
        <button type="button" class="btn linky" onClick={() => select(chosen.length === list.length ? [] : list.map((s) => s.key))}>
          {say(chosen.length === list.length ? 'Clear selection' : 'Select all stops')}
        </button>
      </div>
      <ul>{rows.slice(0, limit).map((s) => {
        const isOpen = open === null ? s === critical : open === s.key;
        const d = results[s.key];
        const away = known(s) ? Math.round(haversineKm(s, pointAtRouteKm(route, s.km)) * 1000) : null;
        return <li key={s.key}>
          <label><input type="checkbox" checked={selected.includes(s.key)} onChange={(e) =>
            select(e.currentTarget.checked ? [...selected, s.key] : selected.filter((key) => s.key !== key))} />
            <span><bdi>{s.name}</bdi><small>{position(s)} · {s.source}{away === 0 && ' · ' + say('On the route')}</small></span>
          </label>
          {s.other?.length ? <small>{say('Also at km %1', s.other.map((n) => km(n - (stage?.startKm ?? 0))).join(' / '))}</small> : null}
          {!!away && <button type="button" class="btn linky nav-more" aria-expanded={isOpen}
            aria-label={say(isOpen ? 'Hide detour' : 'Check detour') + ' · ' + s.name} onClick={() => setOpen(isOpen ? '' : s.key)}>
            {say(isOpen ? 'Hide detour' : 'Check detour')}
          </button>}
          {!!away && isOpen && <div class="nav-detour">
            <div role="status">
              {d && <><strong>{summary(d)}</strong><small>{say('%1 out · %2 back', distance(d.outM), distance(d.backM))}</small></>}
              <small>{say('%1 straight line from route', distance(away))}</small>
              {busy === s.key ? <p>{say('Checking cycle route…')}</p> : d === null && <p>{say('No route found. Check your connection or the map.')}</p>}
            </div>
            {d ? <p>{say('Estimate without a break. Your plan stays unchanged.')}</p> : <>
              <p>{say('For this online check, FOSSGIS receives the route point and stop and logs the request.')}</p>
              <button type="button" class="btn" disabled={!!busy} onClick={() => void run(s)}>{say('Check cycle route')}</button>
            </>}
            <OsmCredit lead="OSRM · " />
            <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">{say('Report map issue')}</a>
          </div>}
        </li>;
      })}</ul>
      {rows.length > limit && <button type="button" class="btn" onClick={() => setLimit(limit + PAGE)}>{say('Show more stops')}</button>}
    </>}
  </div>;
}
