import { useEffect, useRef, useState } from 'preact/hooks';
import { kitNamesDE } from '../../core/wording/de-kit.ts';
import { tripArt } from '../../core/bike/paint.ts';
import { resolveBikeSpec } from '../../core/bike/index.ts';
import type { Trip } from '../../core/types.ts';
import { useTheme } from '../bike/drawing.tsx';
import { makePreview, openKit, type Preview } from './kit-request.ts';
import { names } from './pack-names.ts';
import type { Translate } from '../language.ts';
import './kit.css';

const positions = ['bar', 'frame', 'seat', 'top', 'rack', 'fork', 'pack'];
const en = ['Handlebar bag', 'Frame bag', 'Seat pack', 'Top tube bag', 'Pannier', 'Fork bag', 'Backpack'];
const de = ['Lenkertasche', 'Rahmentasche', 'Satteltasche', 'Oberrohrtasche', 'Gepäckträgertasche', 'Gabeltasche', 'Rucksack'];

export function Kit({ trip, now, german, say, revision, onPreview }: {
  trip: Trip; now: Date; german: boolean; say: Translate; revision: number; onPreview: (p?: Preview) => void;
}) {
  const [preview, show] = useState<Preview>();
  const [busy, wait] = useState(true);
  const [error, fail] = useState(false);
  const [change, changed] = useState('');
  const serial = useRef(0);
  const latest = useRef<Preview | undefined>(undefined);
  const selection = useRef<number | undefined>(undefined);
  const box = useRef<HTMLElement>(null);
  const theme = useTheme();
  const t = (a: string, b: string) => german ? b : a;
  const n = (value: number) => value.toLocaleString(german ? 'de' : 'en', { maximumFractionDigits: 2 });
  const litres = (value: number) => n(value) + ' l';
  const refresh = async (member?: number, open = false) => {
    selection.current = member;
    const run = ++serial.current;
    wait(true);
    onPreview();
    fail(false);
    try {
      const next = await makePreview(trip, now, member);
      if (run !== serial.current) return;
      const prev = latest.current;
      if (prev && (prev.guard !== next.guard || prev.revision !== next.revision)) {
        const amount = (p: Preview) => litres(p.result.kitL) + ' · ' + n(p.result.kitKg) + ' kg';
        changed(amount(prev) === amount(next) ? t('Plan updated. Check the selection.', 'Plan aktualisiert. Auswahl prüfen.')
          : t('Updated', 'Aktualisiert') + ' · ' + amount(prev) + ' → ' + amount(next));
      } else if (open) { await openKit(trip, next); return; }
      latest.current = next;
      show(next);
      onPreview(next);
    } catch { if (run === serial.current) fail(true); }
    finally { if (run === serial.current) wait(false); }
  };
  useEffect(() => {
    void refresh(selection.current);
    const update = (e: StorageEvent) => { if (!e.key || e.key.startsWith('loadcheck:')) void refresh(selection.current); };
    window.addEventListener('storage', update);
    return () => { serial.current++; window.removeEventListener('storage', update); };
  }, [trip, revision]);
  useEffect(() => {
    if (preview && location.hash === '#/trip?kit' && !history.state?.wfTarget && !box.current?.contains(document.activeElement))
      box.current?.scrollIntoView({ block: 'nearest' });
  }, [!!preview]);

  if (error) return <div role="alert">
    <p>{t('Could not open this plan. Check storage and reload. Your draft is unchanged.',
      'Plan nicht verfügbar. Speicher prüfen und neu laden. Dein Entwurf ist unverändert.')}</p>
    <button class="btn" onClick={() => void refresh(selection.current)}>{t('Try again', 'Erneut versuchen')}</button>
  </div>;
  if (!preview) return <p role="status">{t('Checking bags…', 'Taschen werden geprüft…')}</p>;
  const { result: r, group, rider, bike, unresolved, groupOpen } = preview;
  const { mountedL, overL } = r.plan.summary;
  const water = r.waterL + (r.items.find(item => item.id === 'water')?.litres ?? 0);
  const art = tripArt(resolveBikeSpec(bike, r.view), r.view, { theme, idPrefix: 'trip-kit-' }, bike?.look?.paint);
  const label = (id: string) => say(names[id] ?? '');
  const itemName = (id: string) => (german && kitNamesDE[id]) || preview.labels.get(id) || id;
  const overflow = [...new Set(r.plan.overflow.map(o => itemName(o.id)))].join(', ');
  const questions = [
    [t('Shared items to assign', 'Gemeinsame Ausrüstung zuordnen'), groupOpen.map(i => group?.items[i]?.name)],
    [t('Check estimates and missing details', 'Schätzwerte und fehlende Angaben prüfen'), unresolved.map(id => label(id) || itemName(id))],
  ] as const;
  const over = r.plan.overflow.length > 0;
  const message = change || (preview.changed ? t('Trip details changed. Check this suggestion.', 'Tourdaten geändert. Bitte Vorschlag prüfen.') : '');
  return <section ref={box} data-kit-preview data-plan={preview.saved ? 'saved' : 'suggestion'} class="trip-kit" aria-busy={busy}>
    {message && <small role="status">{message}</small>}
    {group && !!group.items.length && <label>{t('I am', 'Ich bin')}
      <select value={rider ?? -1} disabled={busy} onChange={e => void refresh(+e.currentTarget.value)}>
        <option value="-1">{t('Select rider', 'Person wählen')}</option>
        {group.riders.map((p, i) => <option value={i} key={i}>{p.name}</option>)}
      </select>
    </label>}
    <strong>{preview.saved ? t('Saved plan', 'Gespeicherter Plan') : t('Suggested for this trip', 'Vorschlag')} · {r.bagCount} {r.bagCount === 1 ? t('bag', 'Tasche') : t('bags', 'Taschen')}</strong>
    <div data-kit-water><b>{litres(water)} {t('water in the plan', 'Wasser im Plan')}</b></div>
    <small>{t('Packed water is not an estimate of your needs. Check refills and weather.', 'Die Wassermenge im Gepäck ist kein Bedarfswert. Prüfe Nachfüllstellen und Wetter.')}</small>
    <figure>
      <div aria-hidden="true" dangerouslySetInnerHTML={{ __html: art.svg }} />
      <figcaption>{bike?.name || t('Example bike', 'Beispielrad')}</figcaption>
    </figure>
    <ul>{r.view.items.map(b => <li key={b.pos + (b.slot ?? '')}>
      {(german ? de : en)[positions.indexOf(b.pos)]} <b>{b.pair && '2 × '}{litres(b.L)}</b></li>)}</ul>
    <small>{litres(r.ratedL)} {t('rated', 'Nennvolumen')} · {r.bottles.length} {r.bottles.length === 1 ? t('bottle in a cage', 'Flasche im Halter') : t('bottles in cages', 'Flaschen in Haltern')} · {litres(r.waterL)}</small>
    <div class="kit-meter" data-over={String(over)} aria-hidden="true"><i style={{ width: Math.min(100, r.kitL / (mountedL || 1) * 100) + '%' }} /></div>
    <div>{litres(mountedL)} {t('usable', 'nutzbar')} · {litres(r.kitL)} {t('kit', 'Gepäck')}</div>
    {over ? <details data-shortfall>
      <summary><b class="kit-gap"><span aria-hidden="true">! </span>{litres(overL)} {t('without space', 'ohne Platz')} · {overflow}</b></summary>
      <ul>{r.plan.overflow.map(o => <li data-overflow-item>{itemName(o.id)} <b>{litres(o.litres)}{o.tooLong && t(' · too long', ' · zu lang')}</b></li>)}</ul>
      <small>{t('Adjust your selection in Bag details & kit.', 'Passe deine Auswahl unter „Taschen & Ausrüstung“ an.')}</small>
    </details> :
      <b>{litres(Math.max(0, mountedL - r.kitL))} {t('spare', 'Reserve')}</b>}
    {r.plan.unusable.length > 0 && <small>{t('Check mounts', 'Befestigungen prüfen')} · {r.plan.unusable.length}</small>}
    {questions.map(([reason, items]) => items.length > 0 && <details key={reason}>
      <summary>{reason} · {items.length}</summary>
      {items.join(', ')}
    </details>)}
    <button type="button" disabled={busy} class="btn btn-primary" title={t('Edit kit', 'Ausrüstung anpassen')} onClick={() => void refresh(selection.current, true)}>
      {t('Bag details & kit', 'Taschen & Ausrüstung')} <span aria-hidden="true">→</span>
    </button>
  </section>;
}
