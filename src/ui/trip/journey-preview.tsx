import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { journeyPreview } from '../../core/finch/journey.ts';
import { cents, costsOf } from '../../core/route/trip-budget.ts';
import { ridingDaysFor } from '../../core/route/stages.ts';
import type { Place, Route, Stay } from '../../core/types.ts';
import type { PackingResult } from '../../core/packing/engine.js';
import { previewPlaces } from '../../data/packs/download.ts';
import { readBike } from '../../store/loadcheck-read.ts';
import { sameLine } from '../../store/trip.ts';
import { reveal } from '../section-focus.ts';
import { TravelButton } from '../travel.tsx';
import type { Suggestion } from '../../core/route/travel-profile.ts';
import { bagLabel } from './bag-label.ts';
import { OsmCredit } from './credit.tsx';
import type { RideRequest } from './inspect.ts';
import type { TripSnapshot, TripServices } from './services.ts';
import './journey-preview.css';

export function JourneyPreview({ route, ride, snap, de, services, accept, cancel }: {
  route: Route; ride: RideRequest; snap: TripSnapshot; de: boolean; services: TripServices;
  accept: (draft: ReturnType<typeof journeyPreview>) => void; cancel: () => void;
}) {
  const t = (en: string, german: string) => de ? german : en;
  const n = (v: number, maximumFractionDigits = 1) => v.toLocaleString(de ? 'de' : 'en', { maximumFractionDigits });
  const { flatKph, startTime, campWaterL } = snap.trip ?? snap.settings;
  const pace = snap.trip?.pace ?? snap.settings.pace;
  const [profile, useProfile] = useState<Suggestion>();
  const [chosenDays, count] = useState(ride.plan?.days);
  const [chosenStay, sleep] = useState(ride.plan?.stay);
  const days = chosenDays ?? profile?.days ?? ridingDaysFor(route, flatKph, pace);
  const stay = chosenStay ?? profile?.stay ?? snap.trip?.stay ?? snap.settings.stay;
  const [arrive, rail] = useState(!!ride.plan?.arrive);
  const [places, found] = useState<Place[]>([]);
  const [status, report] = useState('idle');
  const [kit, pack] = useState<PackingResult | null>();
  const [travel, fare] = useState('');
  const head = useRef<HTMLHeadingElement>(null);
  const alive = useRef(true);
  useLayoutEffect(() => {
    head.current?.focus({ preventScroll: true });
    reveal(head.current);
    return () => { alive.current = false; };
  }, []);
  const draft = useMemo(() => {
    try {
      return journeyPreview(route, { flatKph, pace, startTime, campWaterL, stay },
        { ...ride.plan, stay, days, arrive, date: ride.date!, back: ride.back }, places);
    } catch { return null; }
  }, [route, ride, days, stay, arrive, places, flatKph, pace, startTime, campWaterL]);
  useEffect(() => {
    pack(undefined);
    if (!draft) return;
    let active = true;
    void import('./packing-preview.ts').then(m => m.previewPacking({
      ctx: { trip: draft.trip, now: snap.now, forecast: null, routeZones: [] }, bikeProfile: readBike(),
      checklist: { checked: [], skipped: [], extra: [], cold: false, cook: false },
    })).then(p => { if (active) pack(p.result); }, () => { if (active) pack(null); });
    return () => { active = false; };
  }, [draft]);
  const lookup = async () => {
    report('busy');
    try {
      const result = await previewPlaces(route, services.fetch, () => alive.current);
      if (alive.current) { found(result); report('done'); }
    } catch { if (alive.current) report('failed'); }
  };
  const money = travel ? cents(travel) : null;
  const limit = profile?.limit;
  const budget = draft && { ...draft.budget, plan: { ...draft.budget.plan, travel: money, limit: limit ?? null } };
  const same = snap.trip && sameLine(route, snap.trip.route);
  return <section class="journey-preview" data-journey-preview>
    <h3 ref={head} tabIndex={-1}>{t('Trip preview', 'Reisevorschau')}</h3>
    <strong>{route.name} · {n(route.lengthKm)} km</strong>
    {profile ? <button class="btn" type="button" onClick={() => useProfile(undefined)}>
      {t('Remove profile from preview', 'Profil aus Vorschau entfernen')}</button> :
      <TravelButton de={de} route={route} apply={useProfile} />}
    <div class="row">
      <label>{t('Riding days', 'Fahrtage')}<input type="number" min="1" max="31" value={days || ''} onInput={e => count(+e.currentTarget.value)} /></label>
      <label>{t('Overnight stays', 'Übernachtungen')}<select value={stay} onChange={e => sleep(e.currentTarget.value as Stay)}>
        <option value="camping">{t('Camping', 'Zelt')}</option>
        <option value="accommodation">{t('Accommodation', 'Unterkunft')}</option>
        <option value="mixed">{t('Either', 'Gemischt')}</option>
      </select></label>
    </div>
    <label><input type="checkbox" checked={arrive} onChange={e => rail(e.currentTarget.checked)} /> {t('Train to the start', 'Anreise mit der Bahn')}</label>
    {draft && budget ? <>
      <small>{ride.date} – {draft.days.at(-1)!.date} · {days - 1} {days === 2 ? t('night', 'Nacht') : t('nights', 'Nächte')}</small>
      {days !== (profile?.days ?? draft.recommended) && <p class="notice">{t('At your pace, allow this many riding days', 'Bei deinem Tempo empfohlene Fahrtage')} · <b>{profile?.days ?? draft.recommended}</b></p>}
      {route.ascentM === null && <small>{t('Heights missing. Hills may add riding time.', 'Höhendaten fehlen. Anstiege können die Fahrzeit verlängern.')}</small>}
      <div>
        <strong>{t('Bags & water', 'Taschen und Wasser')}</strong>
        {kit ? <p>{kit.bagCount} {kit.bagCount === 1 ? t('bag', 'Tasche') : t('bags', 'Taschen')} · {kit.view.items.map(b => bagLabel(b.pos, de)).join(', ')}<br />
          {n(kit.waterL + (kit.items.find(i => i.id === 'water')?.litres ?? 0))} l {t('packed, not a needs estimate', 'eingepackt, kein Bedarfswert')}
          {!!kit.plan.overflow.length && <b> · {t('Some kit does not fit', 'Gepäck passt nicht vollständig')}</b>}</p>
          : <p>{kit === null ? t('Check Bags after saving.', 'Prüfe Taschen nach dem Speichern.') : '…'}</p>}
        <small>{days > 1 && stay !== 'accommodation' ? t('Allow for a tent, mat and sleeping bag.', 'Plane Zelt, Matte und Schlafsack ein.') :
          t('Pack rainwear, repair kit and lights.', 'Packe Regenschutz, Reparaturset und Licht ein.')}</small>
      </div>
      <div>
        <strong>{t('Example budget', 'Beispielbudget')} · {n(costsOf(budget, days).planned! / 100, 2)} €</strong>
        {limit !== undefined && <b>{t('Daily limit', 'Tageslimit')} · {n(limit / 100, 2)} €
          {costsOf(budget, days).planned! > days * limit && t(' · Over budget', ' · Budget überschritten')}</b>}
        <small>{budget.plan.food! / 100} € {t('food per day', 'Essen pro Tag')} · {budget.plan.night! / 100} € {t('per night', 'pro Nacht')}</small>
        <label>{t('Travel cost in € (optional)', 'Fahrtkosten in € (optional)')}
          <input inputMode="decimal" value={travel} onInput={e => fare(e.currentTarget.value)} /></label>
        {travel && money === null && <small role="alert">{t('Enter an amount with up to two decimals.', 'Betrag mit höchstens zwei Nachkommastellen eingeben.')}</small>}
      </div>
      <div>
        <strong>{t('Along the route', 'Entlang der Strecke')}</strong>
        {status !== 'done' && <>
          <small>{t('Optional search sends map tile numbers to Wayfinch. Only available regions are covered.',
            'Die optionale Suche sendet Kartenausschnitte als Kachelnummern an Wayfinch. Nur verfügbare Regionen sind abgedeckt.')}</small>
          <button class="btn" type="button" onClick={() => void lookup()} disabled={status === 'busy'}>
            {status === 'busy' ? '…' : t('Find stays and supplies online', 'Übernachtungen und Versorgung online suchen')}</button>
          {status === 'failed' && <p role="alert">{t('Place data unavailable. Retry or plan without it.', 'Ortsdaten fehlen. Erneut versuchen oder ohne Orte planen.')}</p>}
        </>}
        {status === 'done' && <OsmCredit lead={t('Metres show distance from the route. Check access, availability and opening hours. Nothing booked. ', 'Meter zeigen den Abstand zur Strecke. Zugang, Verfügbarkeit und Öffnungszeiten prüfen. Nichts gebucht. ')} />}
      </div>
      {draft.days.map(({ date, stage, beds, shop, water }, i) => <details key={i} open={!i}>
        <summary>{date} · {n(stage.endKm - stage.startKm)} km · {n(stage.ridingHours)} h</summary>
        <small>km {n(stage.startKm)} – {n(stage.endKm)}{stage.ascentM !== null && ' · ' + Math.round(stage.ascentM) + ' m ↑'}</small>
        {i < days - 1 && <p>{t('Night', 'Nacht')} · {beds.length ? beds.map(b =>
          b.name + ' · km ' + n(b.km) + ' (' + Math.round(b.offRouteM) + '\u00a0m)').join(' / ') : t('Still open', 'Noch offen')}</p>}
        {[water, shop].map((p, index) => <p key={index}>{index ? t('Shop', 'Einkauf') : t('Water', 'Wasser')} · {p ?
          [p.name, 'km ' + n(p.km), Math.round(p.offRouteM) + '\u00a0m'].filter(Boolean).join(' · ') :
          status === 'done' ? t('No mapped stop found', 'Kein Treffer in den Daten') : t('Not checked', 'Ungeprüft')}</p>)}
      </details>)}
      <small>{t('Review weather and offline data after saving. Check trains and bike carriage separately.',
        'Prüfe nach dem Speichern Wetter und Offline-Daten. Bahnverbindungen und Radmitnahme separat prüfen.')}</small>
      {same ? <p>{t('This route is already active. Edit it in Trip.', 'Diese Strecke ist schon aktiv. Bearbeite sie in Tour.')}</p> :
        <button type="button" class="btn btn-primary" disabled={status === 'busy' || !!travel && money === null}
          onClick={() => accept({ ...draft, budget })}>{t('Use this trip', 'Tour übernehmen')}</button>}
    </> : <p role="alert">{t('Choose 1–31 riding days and a valid start date.', 'Wähle 1–31 Fahrtage und ein gültiges Startdatum.')}</p>}
    <button class="btn" type="button" onClick={cancel}>{t('Cancel', 'Abbrechen')}</button>
  </section>;
}
