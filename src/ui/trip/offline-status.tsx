import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { formatHm } from '../../core/answers/time.ts';
import { offlineResult } from './trip-info.ts';
import { showKm, W } from '../../core/wording/en.ts';
import type { Stretch } from '../../data/prepare.ts';
import { TR } from '../../core/wording/en-trip.ts';
import { fillText, germanTripText } from '../language.ts';
import { useGermanTrip } from './gpx-words.ts';
import { thousands } from './model.ts';
import { labelOf } from './run.tsx';
import { forecastDay, type TripSnapshot } from './services.ts';

/** Having a controller alone doesn't mean its files are still there. Ignore late replies from a replaced worker. */
function useOfflineFiles(snapshot: TripSnapshot['offline']) {
  const [active, setActive] = useState(false);
  useLayoutEffect(() => {
    let container: ServiceWorkerContainer | undefined;
    try { container = navigator.serviceWorker; } catch { return; }
    if (!container) return;
    let worker: ServiceWorker | null = null;
    let port: MessagePort | undefined;
    const check = () => {
      port?.close();
      setActive(false);
      if (worker?.state !== 'activated') return;
      const channel = new MessageChannel();
      port = channel.port1;
      port.onmessage = e => {
        if (port === channel.port1) setActive(e.data === true);
        channel.port1.close();
      };
      try { worker.postMessage({ type: 'WF_CHECK_FILES' }, [channel.port2]); } catch { port.close(); }
    };
    const follow = () => {
      worker?.removeEventListener('statechange', check);
      worker = container.controller;
      worker?.addEventListener('statechange', check);
      check();
    };
    container.addEventListener('controllerchange', follow);
    follow();
    return () => {
      port?.close();
      container.removeEventListener('controllerchange', follow);
      worker?.removeEventListener('statechange', check);
    };
  }, [snapshot]);
  return active;
}

type Props = {
  snap: TripSnapshot; folded?: boolean; reload?: () => Promise<void>;
  repair?: (stretch: Stretch) => void; expanded?: boolean;
};

export function OfflineStatus({ snap, folded, reload, repair, expanded }: Props) {
  const german = useGermanTrip();
  const say = german?.tripText ?? fillText;
  const locale = german ? germanTripText.value?.saved : undefined;
  const { offline: data, forecastTo, now } = snap;
  const active = useOfflineFiles(data);
  const [checking, setChecking] = useState(false);
  const summaryButton = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (expanded) summaryButton.current?.focus();
  }, [expanded]);
  const [checked, mark] = useState(false);
  const [offline, setOffline] = useState(() => navigator.onLine === false);
  useLayoutEffect(() => {
    if (!repair) return;
    const change = () => { mark(false); setOffline(navigator.onLine === false); };
    window.addEventListener('online', change);
    window.addEventListener('offline', change);
    return () => {
      window.removeEventListener('online', change);
      window.removeEventListener('offline', change);
    };
  }, [!!repair]);
  const stored = say(TR.appTripOfflineStored);
  const missing = say(TR.appTripOfflineMissing);
  const partial = say(TR.appTripOfflinePartial);
  const unknown = say(TR.appTripOfflineUnknown);
  const broken = say('Unreadable');
  const { stale, fresh, ok } = offlineResult(snap);
  const weather = !data ? unknown : !forecastTo ? data.damaged ? broken : missing
    : forecastTo <= now ? say(TR.appTripOfflineExpired)
    : stale ? say(TR.appTripOfflineRefresh)
    : !data.weatherOK ? partial
    : say(data.short ? 'Only until %1' : 'Until %1', forecastDay(forecastTo, now, snap.zone, locale?.forecastDay) + ' · ' + formatHm(forecastTo, snap.zone));
  const places = !data ? unknown : data.coverage === 'whole' ? stored : data.coverage === 'partial' ? partial : missing;
  // Kitchens can have a second record. A count of missing entries avoids comparing totals with different units.
  const gaps = data ? data.expected - data.found : 0;
  const hours = !data ? unknown : data.hasHours ? stored : !data.found ? say(TR.appTripOfflineEmpty)
    : say(gaps === 1 ? 'Partial · 1 entry missing' : 'Partial · %1 entries missing', gaps);
  const list = !data ? unknown : data.list === 'invalid' ? broken : data.list === 'saved' ? stored : say('Standard list');
  const nights = !data ? unknown : !data.nights ? say('Day trip') : data.review ? say('Check stay and date')
    : data.booked === data.nights ? say('%1 booked', data.booked)
    : data.stays ? say('%1 of %2 · %3 booked', data.stays, data.nights, data.booked) : say('No entries');
  const launch = !active && <span class="offline-start" data-offline-start>{say(TR.appTripOfflineStart)}</span>;
  const summary = active && ok ? say('Trip data available offline') : places === stored && hours === stored && weather === missing
    ? say('Route, places and opening hours saved. Weather unavailable.')
    : snap.prepared && !ok ? say('Gaps in offline data') : say(TR.appTripOnDevice);
  const placeCount = (locale?.words ?? W).appTripPlaces((locale?.number ?? thousands)(data?.onRoute ?? 0));
  // Downloaded records and locally generated items have different meanings. A usable list says nothing about packing progress.
  const rows = [
    ['route', say(W.appTripStepRoute), stored, true],
    ['heights', say('Elevation profile'), data?.heights ? stored : data?.someHeights ? partial : missing, !!data?.heights],
    ['places', say('Places on route'), places === stored ? placeCount : places, places === stored],
    ['hours', say(labelOf('hours')), hours, hours === stored],
    ['nights', say('Stays & bookings'), nights, !!data?.stays && !data.review],
    ['list', say('Packing list'), list, !!data && data.list !== 'invalid'],
    ['weather', say(labelOf('weather')), weather, fresh],
  ] as const;
  if (folded) return <span class="offline-short">
    {active && ok && <strong>{summary}</strong>}
    {rows.map(([key, title, state, good]) => (key === 'hours' || !good && state !== missing && (key !== 'nights' || data?.review))
      && <span key={key}>{title} · {state}</span>)}
    {launch}
  </span>;
  const km = (n: number) => german ? showKm(n).replace('.', ',') : showKm(n);
  const routeId = snap.trip?.route.id;
  return <section class="offline-overview" aria-labelledby="offline-title" data-offline-status>
    <h3 id="offline-title" data-offline-summary aria-live="polite">{summary}</h3>
    <dl>{rows.map(([key, title, state, good]) => (
      <div key={key} data-offline-item={key}>
        <dt>{title}</dt>
        <dd data-stored={['heights', 'nights', 'list'].includes(key) ? undefined : good} data-available={good}>
          <span aria-hidden="true">{good ? '✓' : '–'}</span> {state}
        </dd>
      </div>
    ))}</dl>
    {repair && routeId && data?.stages?.length ? <details data-stage-packs open={!!expanded}>
      <summary ref={summaryButton}>{say('Places by stage')}</summary>
      <p>{say('Download missing places and opening hours only. The track works offline. Check offline streets separately on the route map.')}</p>
      <ul class="prep-list">
        {data.stages.map(({ day, gaps }) => <li key={day}>
          <strong>{say('Stage %1', day)}</strong>
          {gaps.length ? gaps.map(([fromKm, toKm]) => <button type="button" class="btn" disabled={offline}
            aria-label={say('Stage %1', day) + ' · ' + say('Download · km %1–%2', km(fromKm), km(toKm))}
            onClick={() => repair({ routeId, fromKm, toKm })}>
            {say('Download · km %1–%2', km(fromKm), km(toKm))}
          </button>) : <span class="pack-kept">✓ {stored}</span>}
        </li>)}
      </ul>
      {snap.packBytes != null && <p data-pack-bytes>{say('Place packs · %1 bytes uncompressed · built %2',
        snap.packBytes.toLocaleString(german ? 'de' : 'en'), snap.packBuilt ?? '—')}</p>}
      {snap.storageMb !== null && <p>{say('Total browser storage for Wayfinch · about %1 MB', snap.storageMb.toLocaleString(german ? 'de' : 'en'))}</p>}
    </details> : null}
    {repair && <p role="status" class="tool-line">
      {say(offline ? checked ? 'Checked offline' : 'Offline · check again now' : 'Flight mode test: disconnect, then check again.')}
      {active && ' · ' + say('App files saved')}
    </p>}
    {launch}
    {reload && <button type="button" class="trip-step-change" disabled={checking} onClick={async () => {
      setChecking(true);
      try { await reload(); mark(navigator.onLine === false); } finally { setChecking(false); }
    }}>{say(checking ? 'Checking…' : 'Check again without downloading')}</button>}
  </section>;
}
