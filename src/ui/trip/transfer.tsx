import { useState } from 'preact/hooks';
import { websiteLink } from '../../core/places/contact.ts';
import { NewerDataError } from '../../store/changed.ts';
import { readFood, readBattery, listTours, saveCopy } from '../../store/trip-library.ts';
import { readChecklist } from '../../store/packing-list.ts';
import { copyText, previewCopy, type TripCopy } from '../../store/trip-copy.ts';
import { PROPOSAL_LIMIT } from '../../store/proposal.ts';
import { travel } from '../../core/route/travel.ts';
import { makePreview } from './kit-request.ts';
import { manifest } from './manifest.ts';
import { download } from './navigation.tsx';
import type { TripSnapshot } from './services.ts';

const filename = 'Wayfinch-private.json', type = 'application/json';
type Preview = { data: TripCopy; text?: string; same?: boolean; conflict?: boolean };
export function Transfer({ snap, de, added, receiving }: { snap: TripSnapshot; de: boolean; receiving?: boolean; added: () => void }) {
  const t = (a: string, b: string) => de ? b : a;
  const [personal, include] = useState(false);
  const [extras, plans] = useState(false);
  const [view, show] = useState<Preview>();
  const [busy, wait] = useState(false);
  const [note, tell] = useState('');
  const trip = snap.trip;
  const same = t('Already saved in Saved trips.', 'Bereits in Gespeicherte Reisen gespeichert.');
  const failed = t('Cannot read or save this copy. Check file version and storage.', 'Kopie nicht lesbar oder speicherbar. Version und Speicher prüfen.');
  async function run(action: () => Promise<void>) {
    if (busy) return;
    wait(true); tell('');
    try { await action(); }
    catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) tell(e instanceof NewerDataError ? same : failed);
    } finally { wait(false); }
  }
  async function prepare() {
    if (!trip) return;
    const list = await readChecklist(trip);
    list.manifest ??= manifest(await makePreview(trip, snap.now));
    const text = copyText(trip, list, new Date().toISOString(), personal, extras ? {
      meals: await readFood(trip) ?? undefined, battery: await readBattery(trip) ?? undefined,
    } : {});
    show({ data: await previewCopy(text), text });
  }
  async function receive(file: File) {
    if (file.size > PROPOSAL_LIMIT) throw Error();
    const data = await previewCopy(await file.text());
    const all = await listTours();
    show({ data, same: all.some(s => s.plan.journey?.id === data.trip.journey?.id),
      conflict: trip?.route.hash === data.trip.route.hash || all.some(s => s.plan.route.hash === data.trip.route.hash) });
  }
  const p = view?.data;
  const files = view?.text && typeof navigator.share === 'function' ? [new File([view.text], filename, { type })] : undefined;
  return <section class="trip-transfer" data-transfer aria-busy={busy}>
    <p>{t('One private trip, including the exact route. The file is unencrypted. Share only with your own device.',
      'Eine private Tour mit genauer Strecke. Die Datei ist unverschlüsselt. Nur an dein eigenes Gerät weitergeben.')}</p>
    <p>{t('Each device keeps its own changes. To bring edits back, export the edited copy again.',
      'Änderungen bleiben auf diesem Gerät. Für den Rückweg die geänderte Tour erneut kopieren.')}</p>
    {!view && <fieldset disabled={busy}>
      {trip && !receiving && <>
        <strong>{trip.route.name}</strong>
        <label class="choice-option"><input type="checkbox" checked={personal} onChange={() => include(!personal)} />
          {t('Include accommodation names, contacts, notes, GPX stops and personal item names',
            'Unterkunftsnamen, Kontakte, Notizen, GPX-Stopps und eigene Gegenstandsnamen mitnehmen')}</label>
        <label class="choice-option"><input type="checkbox" checked={extras} onChange={() => plans(!extras)} />
          {t('Include shopping and charging plans', 'Einkauf und Ladeplan mitnehmen')}</label>
        <button class="btn" onClick={() => void run(prepare)}>{t('Preview file', 'Datei prüfen')}</button>
      </>}
      <label>{t('Receive a private trip', 'Private Tour empfangen')}
        <input type="file" accept=".json,application/json" onChange={e => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (file) void run(() => receive(file));
        }} /></label>
    </fieldset>}
    {view && p && <div data-copy-preview>
      <strong>{p.trip.route.name}</strong>
      <p>{travel(p.trip).start || '–'} · {travel(p.trip).count} {t('days', 'Tage')} · {p.trip.route.stages.length} {t('rides', 'Etappen')}</p>
      <p>{t('Copy from', 'Kopie vom')} {new Date(p.at).toLocaleString(de ? 'de' : 'en')}</p>
      <p>{t('Stops, packing progress, kit and bags', 'Stopps, Packstand, Ausrüstung und Taschen')}
        {p.meals && t(' · Shopping', ' · Einkauf')}{p.battery && t(' · Charging', ' · Ladeplan')}</p>
      {p.personal && <details open>
        <summary>{t('Personal details included', 'Enthaltene persönliche Angaben')}</summary>
        {p.trip.journey?.days?.map(({ night }) => night && <p>{[night.name, night.note, night.contact?.phone, websiteLink(night.contact?.website ?? '')].filter(Boolean).join(' · ')}</p>)}
        <p>{p.trip.stops?.days.map(x => x.name || x.town).filter(Boolean).join(', ')}</p>
        <p>{p.trip.route.gpxStops?.map(s => s.name).join(', ')}</p>
        <p>{p.checklist.manifest?.rows.map(r => r.name).join(', ')}</p>
      </details>}
      <div class="trip-next">
        {view.text ? <>
          <button class="btn" onClick={() => download(filename, view.text!, type)}>{t('Save file', 'Datei speichern')}</button>
          {files && navigator.canShare?.({ files }) && <button class="btn" onClick={() => void run(() => navigator.share({ files }))}>
            {t('Share file', 'Datei teilen')}</button>}
        </> : view.same ? <p role="status">{same}</p> : <>
          <p>{view.conflict ? t('This route exists. Keep both versions.', 'Strecke schon vorhanden. Beide Fassungen behalten.') :
            t('The active trip stays unchanged.', 'Die aktive Tour bleibt unverändert.')}</p>
          <button class="btn" disabled={busy} onClick={() => void run(async () => {
            await saveCopy(p);
            added();
            show(undefined);
            tell(t('Copy saved. Open it in Saved trips and prepare offline on this device.',
              'Kopie gespeichert. Unter Gespeicherte Reisen öffnen und auf diesem Gerät offline vorbereiten.'));
          })}>{t('Add as a copy', 'Als Kopie hinzufügen')}</button>
        </>}
        <button class="btn linky" disabled={busy} onClick={() => { show(undefined); tell(''); }}>{t('Cancel', 'Abbrechen')}</button>
      </div>
      {view.text && <figure class="receive-qr">
        <img src={new URL('./receive.svg', import.meta.url).pathname} alt={t('QR code for Receive trip', 'QR-Code für Tour empfangen')} />
        <figcaption>{t('Send Wayfinch-private.json to your phone. The QR code opens Receive trip only. Choose the file there, review the trip and add a copy.',
          'Sende Wayfinch-private.json an dein Smartphone. Der QR-Code öffnet nur den Empfang. Wähle dort die Datei, prüfe die Tour und füge eine Kopie hinzu.')}</figcaption>
      </figure>}
    </div>}
    {note && <p role="status">{note}</p>}
  </section>;
}
