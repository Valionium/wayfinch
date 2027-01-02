import { useState } from 'preact/hooks';
import { candidatesNear } from '../../core/engines/day-beds.ts';
import { callAhead } from '../../core/engines/sleep.ts';
import { retired } from '../../core/places/retired.ts';
import { PlaceWebsite, reportPlace } from '../place-website.tsx';
import { MIN_DAY_KM } from '../../core/route/day-stops.ts';
import type { JourneyDay } from '../../core/route/journey.ts';
import type { ScreenInputs, Trip } from '../../core/types.ts';
import { CallButton, telOf } from '../call.tsx';
import type { Translate } from '../language.ts';

type Props = {
  day: JourneyDay & { date: string | null }; after: number; trip: Trip; data?: ScreenInputs;
  edit: (patch: Partial<JourneyDay>) => void; say: Translate; de: boolean;
};

function contactAt(data: ScreenInputs | undefined, id?: string | null) {
  const place = id && data?.places.find(p => p.id === id);
  if (!place) return;
  const { calls, website } = callAhead(place);
  const phone = calls.find(c => c.tel)?.tel?.slice(4);
  return phone || website ? { phone, website: website?.url } : undefined;
}

export function NightPlace({ day, after, data, trip, edit, say, de }: Props) {
  const [open, show] = useState(false);
  const n = day.night;
  const booked = n?.status === 'booked';
  const stage = trip.route.stages[after - 1];
  const next = trip.route.stages[after];
  const endKm = stage?.endKm ?? 0;
  const held = n?.placeId && trip.stops?.days.find(s => s.placeId === n.placeId);
  const name = n?.name ?? (held && held.name) ?? '';
  const contact = n?.contact ?? contactAt(data, n?.placeId);
  const website = contact?.website;
  const phone = contact?.phone;
  const beds = open && data ? candidatesNear({ day: 1, startKm: stage?.startKm ?? 0, endKm },
    data.places, data.matches, n?.kind === 'camping' || n?.kind === 'accommodation' ? n.kind : trip.stay,
    { departureDate: day.date, hours: data.hours }).slice(0, 4) : [];
  return <>
    <button class="btn" type="button" aria-expanded={open} data-night onClick={() => show(!open)}>{say('Where to stay')}<span aria-hidden="true">{open ? ' −' : ' +'}</span></button>
    {open && <div class="cal-places">
      <label>{say('Place name')}<input type="text" maxLength={160} readOnly={booked} value={name} onInput={e => edit({ endHere: undefined,
        night: { ...n, name: e.currentTarget.value, contact: undefined, placeId: null, bookedFor: undefined, by: 'rider', status: 'planned' } })} /></label>
      <label>{say('Note (optional)')}<input type="text" maxLength={300} value={n?.note ?? ''}
        onInput={e => edit({ night: { ...n, note: e.currentTarget.value } })} /></label>
      {!retired(n?.placeId) && website && <PlaceWebsite url={website} shown={say('Website')} de={de} />}
      {!retired(n?.placeId) && phone && <CallButton key={phone + name} href={telOf(phone)} who={name} shown={say('Call %1', phone)} cls="btn" de={de} />}
      {!retired(n?.placeId) && reportPlace(n?.placeId, name, website, de)}
      {!booked && (beds.length ? beds.map(b => {
        const shift = Math.round((b.km - endKm) * 10) / 10;
        const choose = (move: boolean) => edit({
          endHere: move ? b.km : undefined,
          night: { by: 'rider', status: 'planned', name: b.name.slice(0, 160), placeId: b.placeId, contact: contactAt(data, b.placeId),
            kind: b.kind === 'campsite' ? 'camping' : 'accommodation', note: n?.placeId === b.placeId ? n.note : undefined },
        });
        return <div data-bed>
          <strong>{b.name}</strong>
          <small>{say('Stage end %1 km', (shift > 0 ? '+' : '') + shift.toLocaleString(de ? 'de' : 'en'))} · {say('%1 m off route', Math.round(b.offRouteM))}</small>
          <button type="button" class="btn" onClick={() => choose(false)}>{say('Stay here')}</button>
          {day.ride && stage && next && after > (trip.stops?.fixedThrough ?? 0) && b.km !== endKm &&
            b.km > stage.startKm + MIN_DAY_KM && b.km < next.endKm - MIN_DAY_KM &&
            <button type="button" class="btn" onClick={() => choose(true)}>{say('End stage here')}</button>}
          {reportPlace(b.placeId, b.name, contactAt(data, b.placeId)?.website, de)}
        </div>;
      }) : <small>{say('No saved suggestions nearby. Enter a place above.')}</small>)}
    </div>}
    <label class="choice-option"><input type="checkbox" checked={booked} onChange={e => edit({
      night: { ...n, name: name || undefined, contact, bookedFor: undefined, status: e.currentTarget.checked ? 'booked' : 'planned' },
    })} />{say('Booked')}</label>
    {booked && <small>{say('For your records only. Wayfinch does not book.')}</small>}
  </>;
}
