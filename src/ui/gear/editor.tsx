import { useState } from 'preact/hooks';
import { categories, conditions, maxPhoto, normalName, numberField, seasons, type Gear } from '../../core/gear/library.ts';

export const labels = (de: boolean) => ({
  Sleep: de ? 'Schlafen' : 'Sleep', Wear: de ? 'Kleidung' : 'Clothing', Cook: de ? 'Kochen' : 'Cooking',
  Repair: de ? 'Fahrrad' : 'Bike kit', Power: de ? 'Strom & Licht' : 'Power & lights', Person: de ? 'Persönliches' : 'Personal',
  good: de ? 'Gut' : 'Good', worn: de ? 'Abgenutzt' : 'Worn', check: de ? 'Prüfen' : 'Check before use',
  spring: de ? 'Frühling' : 'Spring', summer: de ? 'Sommer' : 'Summer', autumn: de ? 'Herbst' : 'Autumn', winter: de ? 'Winter' : 'Winter',
});
export const decimal = (n: number | null, de: boolean) => n === null ? '' : de ? String(n).replace('.', ',') : String(n);

// Only the small, re-encoded preview is kept. Never persist the original or its metadata.
async function thumbnail(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 16 * 1024 * 1024) throw Error();
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx || !bitmap.width || !bitmap.height) throw Error();
    for (const limit of [240, 180, 120]) {
      const ratio = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const photo = canvas.toDataURL('image/jpeg', 0.74);
      if (photo.length <= maxPhoto && photo.startsWith('data:image/jpeg;base64,')) return photo;
    }
    throw Error();
  } finally { bitmap.close(); }
}

type Props = {
  de: boolean; initial: Gear; items: Gear[]; bikes: string[]; save: (item: Gear) => void; cancel: () => void;
};
export function Editor({ de, initial: item, items, bikes, save, cancel }: Props) {
  const t = labels(de);
  const [photo, setPhoto] = useState(item.photo);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [photoError, setPhotoError] = useState(false);
  const [bikeText, setBikeText] = useState(item.bikes);
  const [selected, setSelected] = useState(item.seasons);
  const edit = items.some(i => i.id === item.id);
  const pic = async (file: File) => {
    setBusy(true);
    setPhotoError(false);
    try { setPhoto(await thumbnail(file)); }
    catch { setPhotoError(true); }
    finally { setBusy(false); }
  };
  function submit(form: HTMLFormElement) {
    if (busy) return;
    const fields = new FormData(form);
    const value = (key: string) => String(fields.get(key) ?? '').trim();
    const name = value('name');
    const cat = categories.find(c => c === value('cat'));
    if (!name || !cat) return setProblem(de ? 'Bitte gib einen Namen ein.' : 'Enter a name.');
    if (normalName(item.name) !== normalName(name) || !edit) {
      if (items.some(i => i.id !== item.id && normalName(i.name) === normalName(name))) {
        return setProblem(de ? 'Schon vorhanden. Wähle einen anderen Namen.' : 'Already saved. Choose a different name.');
      }
    }
    const kg = numberField(value('kg'), 100);
    const litres = numberField(value('litres'), 100);
    const actual = numberField(value('actual'), 100);
    const rigid = numberField(value('rigid') || '0', 200);
    const year = numberField(value('year'), new Date().getFullYear());
    const price = numberField(value('price'), 999999);
    if (kg === null || litres === null || (value('actual') && actual === null))
      return setProblem(de ? 'Gewicht und Volumen pro Stück müssen zwischen 0 und 100 liegen.' : 'Enter weight and volume from 0 to 100 per item.');
    if (rigid === null) return setProblem(de ? 'Länge zwischen 0 und 200 cm eingeben.' : 'Enter a length from 0 to 200 cm.');
    if (value('year') && (year === null || year < 1900 || !Number.isInteger(year)))
      return setProblem(de ? 'Kaufjahr ab 1900 bis heute eingeben.' : 'Enter a purchase year from 1900 to this year.');
    if (value('price') && (price === null || price !== Number(price.toFixed(2))))
      return setProblem(de ? 'Preis in Euro bis 999999 mit maximal zwei Nachkommastellen eingeben.' : 'Enter up to 999999 euros with at most two decimal places.');
    save({ ...item, name, cat, kg, litres, rigid, actual, maker: value('maker'), year, price, photo,
      condition: conditions.find(c => c === value('condition')) ?? null, seasons: selected, bikes: bikeText.trim(),
      notes: value('notes'), origin: name === item.name && cat === item.cat ? item.origin : '' });
  }
  const fresh = !edit && !item.name;
  return <form class="gl-stack" onSubmit={e => { e.preventDefault(); submit(e.currentTarget); }}>
    <label>Name<input name="name" required maxLength={100} defaultValue={item.name} placeholder={de ? 'z. B. Regenjacke' : 'e.g. Rain jacket'} /></label>
    <label>{de ? 'Kategorie' : 'Category'}<select name="cat">
      {categories.map(c => <option key={c} value={c} selected={item.cat === c}>{t[c]}</option>)}
    </select></label>
    <div class="gl-two">
      <label>{de ? 'Gewicht' : 'Weight'} (kg)<input name="kg" required inputMode="decimal" defaultValue={fresh ? '' : decimal(item.kg, de)} placeholder={decimal(0.35, de)} /></label>
      <label>{de ? 'Volumen' : 'Volume'} (L)<input name="litres" required inputMode="decimal" defaultValue={fresh ? '' : decimal(item.litres, de)} placeholder={decimal(1.2, de)} /></label>
    </div>
    <small>{de ? 'Pro Stück. Schätzwerte kannst du später ändern.' : 'Per item. You can adjust estimates later.'}</small>
    <details open={item.actual !== null || item.rigid > 0}>
      <summary>{de ? 'Packmaße' : 'Packed size'}</summary>
      <div class="gl-stack">
        <label>{de ? 'Selbst gemessenes Volumen' : 'Measured volume'} (L)<input name="actual" inputMode="decimal" defaultValue={decimal(item.actual, de)} /></label>
        <small>{de ? 'Wenn ausgefüllt, rechnet der Planer mit diesem Wert.' : 'If filled in, the planner uses this value.'}</small>
        <label>{de ? 'Längstes starres Teil' : 'Longest rigid part'} (cm)<input name="rigid" inputMode="decimal" defaultValue={item.rigid ? decimal(item.rigid, de) : ''} /></label>
      </div>
    </details>
    <details>
      <summary>{de ? 'Foto & Kaufdaten' : 'Photo & purchase'}</summary>
      <div class="gl-stack">
        {photo && <div class="gl-bar"><img alt="" src={photo} /><button type="button" disabled={busy} onClick={() => setPhoto('')}>{de ? 'Foto entfernen' : 'Remove photo'}</button></div>}
        <label>{de ? 'Foto auswählen' : 'Choose photo'}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
          onChange={e => { const el = e.currentTarget; const file = el.files?.[0]; el.value = ''; if (file) void pic(file); }} /></label>
        {photoError && <p role="alert">{de ? 'Foto nicht lesbar. JPG, PNG oder WebP bis 16 MB wählen.' : 'Cannot read photo. Choose JPG, PNG or WebP up to 16 MB.'}</p>}
        <label>{de ? 'Hersteller' : 'Brand'}<input name="maker" defaultValue={item.maker} maxLength={80} /></label>
        <div class="gl-two">
          <label>{de ? 'Preis' : 'Price'} (€)<input name="price" inputMode="decimal" defaultValue={decimal(item.price, de)} /></label>
          <label>{de ? 'Kaufjahr' : 'Year bought'}<input name="year" inputMode="numeric" maxLength={4} defaultValue={decimal(item.year, de)} /></label>
        </div>
      </div>
    </details>
    <details>
      <summary>{de ? 'Zustand, Saison & Räder' : 'Condition, seasons & bikes'}</summary>
      <div class="gl-stack">
        <label>{de ? 'Zustand' : 'Condition'}<select name="condition">
          <option value="">—</option>{conditions.map(c => <option key={c} value={c} selected={item.condition === c}>{t[c]}</option>)}
        </select></label>
        <div class="gl-bar" role="group" aria-label={de ? 'Jahreszeiten' : 'Seasons'}>
          {seasons.map(s => <button key={s} type="button" aria-pressed={selected.includes(s)}
            onClick={() => setSelected(selected.includes(s) ? selected.filter(x => x !== s) : [...selected, s])}>{t[s]}</button>)}
        </div>
        <label>{de ? 'Passt zu diesen Rädern' : 'Fits these bikes'}<input name="bikes" maxLength={240} value={bikeText} onInput={e => setBikeText(e.currentTarget.value)} /></label>
        {!!bikes.length && <div class="gl-bar">{bikes.map(b => {
          const next = [bikeText.trim(), b].filter(Boolean).join(', ');
          return <button type="button" key={b} disabled={next.length > 240 || bikeText.split(', ').includes(b)} onClick={() => setBikeText(next)}>+ {b}</button>;
        })}</div>}
        <label>{de ? 'Notizen' : 'Notes'}<textarea name="notes" maxLength={500} defaultValue={item.notes} /></label>
      </div>
    </details>
    <small>{de ? 'Nur auf diesem Gerät und in deiner persönlichen Sicherung.' : 'Only on this device and in your personal backup.'}</small>
    <div class="gl-bottom">
      {problem && <p role="alert">{problem}</p>}
      <div class="gl-two">
        <button type="button" onClick={cancel}>{de ? 'Abbrechen' : 'Cancel'}</button>
        <button disabled={busy} type="submit" class="gl-primary">{busy ? '…' : de ? 'Speichern' : 'Save'}</button>
      </div>
    </div>
  </form>;
}
