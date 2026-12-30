import { useState } from 'preact/hooks';
import { PASS_PHOTO_LIMIT, RECEIPT_LIMIT, type Passport } from '../../store/bike-pass.ts';

export type Draft = { page: 'identity' | 'purchase' | 'part' | 'work'; index?: number; original: Passport | null; pass: Passport };
type Props = { draft: Draft; today: string; de: boolean; busy: boolean; save: (p: Passport) => void; cancel: () => void };

export function PassEditor({ draft, today, de, busy, save, cancel }: Props) {
  const { page, index, pass } = draft;
  const [images, setImages] = useState({ photos: pass.photos, receipt: pass.receipt });
  const [reading, setReading] = useState(false);
  const [remove, setRemove] = useState(false);
  const [error, setError] = useState('');
  const item = index === undefined ? undefined : pass.parts[index];
  const work = index === undefined ? undefined : pass.history[index];
  const t = (en: string, german: string) => de ? german : en;
  const euros = (cost?: number | null) => cost == null ? '' : (cost / 100).toFixed(2).replace('.', de ? ',' : '.');
  const field = (name: string, label: string, value: string | number | null | undefined, length: number, kind?: 'date' | 'km' | 'cost') =>
    <label>{label}{kind === 'date'
      ? <input type="date" name={name} defaultValue={value ?? ''} min="1900-01-01" max={name !== 'until' ? today : undefined} />
      : <input name={name} defaultValue={value ?? ''} maxLength={length} inputMode={kind === 'km' ? 'numeric' : kind === 'cost' ? 'decimal' : 'text'} />}</label>;
  async function add(files: File[], receipt: boolean) {
    if (!files.length || reading) return;
    if (!receipt && files.length + images.photos.length > 3) return setError(t('Choose up to 3 bike photos.', 'Wähle bis zu 3 Fahrradfotos aus.'));
    setReading(true);
    setError('');
    try {
      const { smallPhoto } = await import('../../ui/small-photo.ts');
      const photos: string[] = [];
      for (const file of files) photos.push(await smallPhoto(file, receipt ? RECEIPT_LIMIT : PASS_PHOTO_LIMIT,
        receipt ? [2400, 2000, 1600, 1200] : [1600, 1200, 900, 640]));
      setImages(receipt ? { ...images, receipt: photos[0]! } : { ...images, photos: [...images.photos, ...photos] });
    } catch { setError(t('Choose a JPEG, PNG or WebP up to 25 MB.', 'Wähle JPEG, PNG oder WebP bis 25 MB.')); }
    finally { setReading(false); }
  }
  const upload = (receipt: boolean) => {
    const title = receipt ? t('Receipt photo', 'Foto vom Kaufbeleg') : t('Bike photos (up to 3)', 'Fahrradfotos (bis zu 3)');
    const list = receipt ? [images.receipt].filter(Boolean) : images.photos;
    return <div class="bp-upload">
      {list.map((src, i) => <div key={i}><img src={src} alt={title} />
        <button type="button" class="btn" onClick={() => setImages(receipt ? { ...images, receipt: '' } :
          { ...images, photos: list.filter((_, n) => n !== i) })}>{t('Remove photo ', 'Foto entfernen ')}{i + 1}</button></div>)}
      {list.length < (receipt ? 1 : 3) && <label>{title}<input type="file" accept="image/jpeg,image/png,image/webp" multiple={!receipt}
        onChange={(e) => { void add(Array.from(e.currentTarget.files ?? []), receipt); e.currentTarget.value = ''; }} /></label>}
    </div>;
  };

  function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    const get = (name: string) => String(data.get(name) ?? '').trim();
    const km = (name: string) => !get(name) ? null : /^\d{1,7}$/.test(get(name)) ? Number(get(name)) : NaN;
    const cost = !get('cost') ? null : /^\d{1,6}([.,]\d{1,2})?$/.test(get('cost')) ? Math.round(Number(get('cost').replace(',', '.')) * 100) : NaN;
    if (Number.isNaN(cost)) return setError(t('Enter an amount like 12.50.', 'Gib einen Betrag wie 12,50 ein.'));
    if (['since', 'km', 'interval'].some((key) => Number.isNaN(km(key)))) return setError(t('Enter whole kilometres.', 'Gib ganze Kilometer ein.'));
    if (page === 'identity') return save({ ...pass, ...images, serial: get('serial'), model: get('model'), features: get('features') });
    if (page === 'purchase') {
      if (get('until') && get('until') < get('bought')) return setError(t('Warranty ends before purchase.', 'Das Garantieende liegt vor dem Kaufdatum.'));
      return save({ ...pass, ...images, bought: get('bought'), shop: get('shop'), price: cost, since: km('since'), until: get('until') });
    }
    const name = get('name');
    if (!name) return setError(t('Enter a name.', 'Bitte gib eine Bezeichnung ein.'));
    if (page === 'part') {
      const parts = pass.parts.slice(), interval = km('interval'), fitted = km('km');
      if (interval === 0 || (interval !== null && fitted === null)) return setError(t('Add the fitting mileage and a positive interval.', 'Gib den Kilometerstand beim Einbau und ein Intervall über 0 ein.'));
      parts[index ?? parts.length] = { name, spare: get('spare'), fitted, interval };
      return save({ ...pass, parts });
    }
    if (!get('date')) return setError(t('Choose a date.', 'Wähle ein Datum.'));
    const history = pass.history.slice();
    history[index ?? history.length] = { name, date: get('date'), km: km('km'), cost };
    save({ ...pass, history });
  }
  const title = { identity: t('Bike details', 'Erkennungsmerkmale'), purchase: t('Purchase & warranty', 'Kauf & Garantie'),
    part: t('Component', 'Bauteil'), work: t('Maintenance', 'Wartung') }[page];
  return <form class="bp-box" autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (!reading && !busy && !remove) submit(e.currentTarget); }}>
    <h3>{title}</h3>
    <fieldset disabled={busy || reading || remove}>
      {page === 'identity' && <>
        {field('serial', t('Frame number', 'Rahmennummer'), pass.serial, 100)}
        {field('model', t('Make, model and size', 'Marke, Modell und Größe'), pass.model, 180)}
        <label>{t('Colour and distinctive marks', 'Farbe und Besonderheiten')}<textarea name="features" rows={2} maxLength={600} defaultValue={pass.features} /></label>
        {upload(false)}
        <small>{t('All fields optional. The passport stays on this device and in your unencrypted backup.', 'Alle Felder sind freiwillig. Der Pass bleibt auf diesem Gerät und in deiner unverschlüsselten Sicherung.')}</small>
      </>}
      {page === 'purchase' && <>
        {field('bought', t('Purchase date', 'Kaufdatum'), pass.bought, 10, 'date')}
        {field('shop', t('Seller', 'Händler'), pass.shop, 160)}
        {field('cost', t('Price (€)', 'Kaufpreis (€)'), euros(pass.price), 9, 'cost')}
        {field('since', t('Odometer at purchase (km)', 'Kilometerstand beim Kauf (km)'), pass.since, 7, 'km')}
        <small>{t('For cost per km. Enter 0 for a new bike.', 'Für die Kosten pro km. Bei einem neuen Rad 0 eintragen.')}</small>
        {field('until', t('Warranty until', 'Garantie bis'), pass.until, 10, 'date')}
        {upload(true)}
        <small>{t('Keep the original. The backup includes a smaller image.', 'Bewahre das Original auf. Die Sicherung enthält eine verkleinerte Kopie.')}</small>
      </>}
      {page === 'part' && <>
        {field('name', t('Installed part', 'Verbautes Bauteil'), item?.name, 120)}
        {field('spare', t('Compatible spare or size', 'Passendes Ersatzteil oder Maß'), item?.spare, 240)}
        {field('km', t('Odometer when fitted (km)', 'Kilometerstand beim Einbau (km)'), item?.fitted, 7, 'km')}
        {field('interval', t('Check after (km)', 'Prüfen nach (km)'), item?.interval, 7, 'km')}
        <small>{t('Optional estimate based on your interval. Check wear on the bike.', 'Optionale Schätzung nach deinem Intervall. Prüfe den Verschleiß am Rad.')}</small>
      </>}
      {page === 'work' && <>
        {field('name', t('Work or replacement', 'Arbeit oder Ersatzteil'), work?.name, 160)}
        {field('date', t('Date', 'Datum'), work?.date ?? today, 10, 'date')}
        {field('km', t('Odometer (km)', 'Kilometerstand (km)'), work?.km, 7, 'km')}
        {field('cost', t('Cost including parts (€)', 'Kosten mit Material (€)'), euros(work?.cost), 9, 'cost')}
      </>}
    </fieldset>
    {error && <p role="alert">{error}</p>}
    {reading && <p role="status">{t('Preparing photo…', 'Foto wird vorbereitet…')}</p>}
    <div class="bp-actions">
      {!remove && <button class="btn btn-primary" disabled={busy || reading}>{t('Save', 'Speichern')}</button>}
      <button type="button" class="btn" disabled={busy} onClick={() => remove ? setRemove(false) : cancel()}>{t('Cancel', 'Abbrechen')}</button>
      {index !== undefined && <button class="btn linky" type="button" disabled={busy} onClick={() => {
        if (!remove) return setRemove(true);
        save(page === 'part' ? { ...pass, parts: pass.parts.filter((_, i) => i !== index) } :
          { ...pass, history: pass.history.filter((_, i) => i !== index) });
      }}>{remove ? t('Confirm removal', 'Löschen bestätigen') : t('Remove', 'Löschen')}</button>}
    </div>
  </form>;
}
