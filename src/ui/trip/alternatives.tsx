import { useEffect, useMemo, useState } from 'preact/hooks';
import { startOn, travel } from '../../core/route/travel.ts';
import { alternatives, groups, type Group } from '../../core/route/alternatives.ts';
import type { MapStop } from '../../core/route/trip-map.ts';
import type { ScreenInputs, Trip } from '../../core/types.ts';
import { readInputs } from '../../store/inputs.ts';
import type { Translate } from '../language.ts';
import type { EditPlan } from './tour-check.tsx';
import './alternatives.css';

type Props = {
  preferred?: { day: number; group: Group };
  trip: Trip; today: string; now: Date; tick: string; say: Translate; km: (n: number) => string;
  onEdit?: EditPlan; onMap: (day: number, stop: MapStop) => void;
};
const names = { shelter: 'Rain break', train: 'Leave by train', bed: 'Alternative lodging', bike: 'Breakdown', water: 'Refill water' };
const advice = {
  shelter: 'Check access and opening hours. Distances off the route are straight lines.',
  train: 'Check train times and bicycle carriage.', bed: 'Check availability before heading there.',
  bike: 'Check repair services and opening hours.', water: 'Mapped water only. Check availability locally.',
};
export const weatherText = {
  missing: 'No forecast for the ride.', stale: 'Forecast out of date.', undated: 'Set a start date for a weather check.',
  past: 'The planned stage is in the past.', thunder: 'Thunderstorms possible', rain: 'Rain likely',
  possible: 'Rain possible', gusts: 'Strong gusts expected', partial: 'Weather data incomplete.',
  quiet: 'No rain window in the saved forecast.',
};

export function Alternatives({ trip, now, today, tick, say, km, onEdit, onMap, preferred }: Props) {
  const { route } = trip;
  const c = travel(trip, today);
  const [picked, pick] = useState(() => (c.stage || (trip.journey?.days && c.next) || 1) - 1);
  const index = route.stages[picked] ? picked : 0;
  const [chosen, choose] = useState<Group>();
  const [more, expand] = useState(false);
  useEffect(() => {
    if (preferred) {
      pick((preferred.day || c.stage || (trip.journey?.days && c.next) || 1) - 1);
      choose(preferred.group);
      expand(false);
    }
  }, [preferred]);
  const [read, store] = useState<{ tick: string; data?: ScreenInputs }>();
  useEffect(() => {
    let live = true;
    void readInputs(now).then((data) => {
      if (!live) return;
      const match = data && data.trip.route.id === route.id && data.trip.route.hash === route.hash;
      store({ tick, data: match ? data : undefined });
    }, () => { if (live) store({ tick }); });
    return () => { live = false; };
  }, [tick, route.id, route.hash]);
  const data = read?.tick === tick ? read.data : undefined;
  const result = useMemo(() => data && alternatives({ ...data, trip, now }, index), [data, trip, now, index]);
  const emergency = <a class="btn" href="#/ahead?emergency">{say('Open emergency panel')}</a>;
  if (!result) return <div class="trip-alternatives">{emergency}
    <p role="status">{say(read?.tick === tick ? 'Could not load the saved places.' : 'Loading alternatives…')}</p>
  </div>;
  const { weather, hazardKm, options, complete, nightStorm } = result;
  const group = chosen ?? (nightStorm && weather !== 'thunder' ? 'bed' : 'shelter');
  const stops = options[group];
  const storm = weather === 'thunder' || nightStorm;
  const noPlaces = !complete && !data?.savedKm.length && !data?.matches.length && !data?.roofs.length;
  const changeDate = weather === 'past' || weather === 'undated';
  const action = changeDate ? 'date' : weather === 'missing' || weather === 'stale' || weather === 'partial' ? 'prepare' : 'start';
  return <div class="trip-alternatives">
    {emergency}
    {route.stages.length > 1 && <select class="btn" value={index} aria-label={say('Stage for Plan B')}
      onChange={(e) => { pick(Number(e.currentTarget.value)); choose(undefined); expand(false); }}>
      {route.stages.map((s, i) => <option key={i} value={i}>
        {say('Day %1', c.number(s.day))} · km {km(s.startKm)}–{km(s.endKm)}
      </option>)}
    </select>}
    <div class={storm ? 'alt-weather storm' : 'alt-weather'} role="status" data-conditions={weather}>
      {!changeDate && <small>{say('Stage plan from %1', startOn(trip, c.date(c.index(index + 1))!))}</small>}
      <strong>{say(weatherText[weather])}</strong>
      {hazardKm !== null && <span>{say('Near route km %1', km(hazardKm))}</span>}
      {nightStorm && <strong>{say('Thunderstorms possible at the overnight stop.')}</strong>}
      {storm && <span>{say('Open shelters offer no lightning protection.')}</span>}
      {onEdit && weather !== 'quiet' && !(action === 'prepare' && !complete) &&
        <button type="button" class="trip-step-change" onClick={() => onEdit(action)}>
          {say(changeDate ? 'Change date' : action === 'prepare' ? 'Review preparation' : 'Compare start times')}
        </button>}
    </div>
    {!complete && <p class="muted">{say(noPlaces ? 'Prepare offline to see places along the route.' : 'Only part of this stage has saved places.')}
      {onEdit && <button type="button" class="trip-step-change" onClick={() => onEdit('prepare')}>{say('Review preparation')}</button>}
    </p>}
    {!noPlaces && <>
      <label for="alt-kind">{say('Which alternative?')}</label>
      <select class="btn" id="alt-kind" value={group} onChange={(e) => { choose(e.currentTarget.value as Group); expand(false); }}>
        {groups.map((k) => <option key={k} value={k}>{say(names[k])} · {options[k].length}</option>)}
      </select>
      {stops.length ? <>
        <p class="muted">{say(advice[group])}{group !== 'shelter' && ' ' + say('Mapped distance, not a checked detour.')}</p>
        <ul>{stops.slice(0, more ? stops.length : 3).map((s, i) => {
          const label = say(s.label);
          return <li key={i}>
            <div><b>{s.name || label}</b>
              <span>{s.name && label + ' · '}km {km(s.km)}</span>
              <small>{s.offM ? say('%1 m off route', Math.ceil(s.offM)) : say('On the route')}</small>
            </div>
            <button type="button" class="btn" aria-label={say('Show on map') + ' · ' + (s.name || label) + ' · km ' + km(s.km)}
              onClick={() => onMap(index + 1, { ...s, name: s.name || label })}>{say('Show on map')}</button>
          </li>;
        })}</ul>
        {!more && stops.length > 3 && <button type="button" class="btn" onClick={() => expand(true)}>
          {say('More alternatives (%1)', stops.length - 3)}
        </button>}
      </> : <p>{say(group === 'shelter' && hazardKm !== null ? 'No suitable stop found before the weather change.' : 'No suitable saved stop on this stage.')}</p>}
      <a class="btn" href={group === 'water' || group === 'bed' ? '#/ahead' : '#/ahead?' + group}>{say('Check conditions en route')}</a>
    </>}
  </div>;
}
