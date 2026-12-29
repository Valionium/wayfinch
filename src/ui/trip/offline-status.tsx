import { useLayoutEffect, useState } from 'preact/hooks';
import { formatHm } from '../../core/answers/time.ts';
import { offlineResult } from './trip-info.ts';
import { W } from '../../core/wording/en.ts';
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

type Props = { snap: TripSnapshot; folded?: boolean; reload?: () => Promise<void> };

export function OfflineStatus({ snap, folded, reload }: Props) {
  const german = useGermanTrip();
  const say = german?.tripText ?? fillText;
  const locale = german ? germanTripText.value?.saved : undefined;
  const { offline: data, forecastTo, now } = snap;
  const active = useOfflineFiles(data);
  const [checking, setChecking] = useState(false);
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
    {launch}
    {reload && <button type="button" class="trip-step-change" disabled={checking} onClick={async () => {
      setChecking(true);
      try { await reload(); } finally { setChecking(false); }
    }}>{say(checking ? 'Checking…' : 'Check again without downloading')}</button>}
  </section>;
}
