import { useMemo, useState } from 'preact/hooks';
import { stopsInOrder } from '../../core/route/stop-order.ts';
import type { Route } from '../../core/types.ts';
import { showKm } from '../../core/wording/en.ts';
import type { Translate } from '../language.ts';
import './personal-stops.css';

type Props = { route: Route; fromKm?: number; say: Translate; german: boolean };
const PAGE = 20;

/** Match only when the rider asks for the list. A stop with several passes keeps one entry. */
function List({ route, fromKm, say, german }: Props) {
  const [limit, setLimit] = useState(PAGE);
  const stops = useMemo(() => stopsInOrder(route, fromKm ?? 0), [route, fromKm]);
  const km = (n: number) => german ? showKm(n).replace('.', ',') : showKm(n);
  return (
    <>
      <p class="muted">{say('From your GPX file. Distances to the route are straight lines.')}</p>
      <label><input type="checkbox" />{say('Show coordinates')}</label>
      <ul>
        {stops.slice(0, limit).map(({ stop, pass, passes, behind }, i) => (
          <li key={i}>
            <bdi>{stop.name || say('Unnamed stop')}</bdi>
            <span class="muted">
              {pass ? <>
                {behind ? say('Behind') + ' · ' : null}
                {say('km %1', km(pass.km))}
                {pass.offKm >= 0.01 ? ' · ' + say('%1 m from the route', Math.round(pass.offKm * 1000)) : null}
                {passes.length > 1 ? ' · ' + say('Also at km %1', passes.filter((p) => p !== pass).map((p) => km(p.km)).join(' / ')) : null}
              </> : say('No match within 1 km of the route.')}
            </span>
            {pass && !behind && fromKm !== undefined ? <span>{say('%1 km ahead', km(pass.km - fromKm))}</span> : null}
            <span class="muted gpx-location" dir="ltr">{stop.lat}, {stop.lon}</span>
          </li>
        ))}
      </ul>
      {stops.length > limit ? <button type="button" class="btn" onClick={() => setLimit(limit + PAGE)}>{say('Show more stops')}</button> : null}
    </>
  );
}

export function PersonalStops(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <details class="gpx-stops" data-gpx-stops lang={props.german ? 'de' : 'en'} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary class="btn linky">{props.say('My GPX stops (%1)', props.route.gpxStops?.length ?? 0)}</summary>
      {open ? <List {...props} /> : null}
    </details>
  );
}
