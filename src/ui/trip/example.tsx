import { useRef, useState } from 'preact/hooks';
import { FinchButton } from '../finch/button.tsx';
import './now.css';

// A fictional circuit. Everything in this card is self-contained, including
// the map. Do not mount real trip editors or save the example in the store.
const circuit = [
  ['Harbour → Pine Bay', 'Hafen → Kiefernbucht', '44 km · 320 m ↑', '08:30 → 12:00', 'M19 93 Q28 78 22 63 T44 37 L66 42 Q81 41 92 20 T128 16 L154 18',
    'Sunny · 19 °C', 'Sonnig · 19 °C', 'km 14 · Fountain at the mill', 'km 14 · Brunnen an der Mühle', 'km 32 · Bakery', 'km 32 · Bäckerei',
    'Pitch by the lake', 'Zeltplatz am See'],
  ['Pine Bay → High Meadow', 'Kiefernbucht → Hochwiese', '32 km · 540 m ↑', '08:30 → 11:30', 'M154 18 L179 27 L199 19 L204 33 Q216 38 223 27 T247 28 L263 46 L253 60 Q278 64 270 82 L253 93',
    'Showers from 10:00 · 14 °C', 'Schauer ab 10:00 · 14 °C', 'km 8 · Village shop', 'km 8 · Dorfladen', 'km 21 · Water at the pass', 'km 21 · Wasser am Pass',
    'Guesthouse on the hill', 'Pension am Hang'],
  ['High Meadow → Harbour', 'Hochwiese → Hafen', '40 km · 180 m ↑', '09:00 → 12:00', 'M253 93 Q226 89 218 103 L205 111 Q178 103 166 109 T131 105 L114 98 L100 105 L66 113 L49 103 L36 108 L19 93',
    'Light breeze · 17 °C', 'Leichter Wind · 17 °C', 'km 17 · Picnic by the river', 'km 17 · Picknick am Fluss', 'km 29 · Village fountain', 'km 29 · Dorfbrunnen',
    'Return train at 13:15', 'Rückfahrt um 13:15 Uhr'],
];

export function Example({ de }: { de: boolean }) {
  const box = useRef<HTMLDialogElement>(null);
  const [day, select] = useState(0);
  const [checked, mark] = useState<boolean[]>([]);
  const row = circuit[day]!;
  const t = (en: string, german: string) => de ? german : en;
  return <>
    <button class="btn linky sample-open" type="button" aria-haspopup="dialog" data-example onClick={() => {
      select(0);
      mark([true, true, false, false]);
      box.current?.showModal();
      if (box.current) box.current.scrollTop = 0;
    }}>{t('Explore an example trip', 'Beispieltour entdecken')}</button>
    <dialog class="sample-trip info-help-dialog" aria-labelledby="sample-title" ref={box} onClose={() => mark([])}>
      <div class="sample-top">
        <h2 id="sample-title">{t('Three days at the lake', 'Drei Tage am See')}</h2>
        <button type="button" class="btn" aria-label={t('Close example', 'Beispiel schließen')} onClick={() => box.current?.close()}>×</button>
      </div>
      <p class="muted">{t('Fictional example · Nothing is saved', 'Frei erfundenes Beispiel · Keine Speicherung')}</p>
      <strong>116 km · 1 040 m ↑</strong>
      <svg viewBox="0 0 290 130" aria-hidden="true">
        <path fill="var(--ice)" opacity=".32" d="M37 74Q41 44 74 53T113 41T152 43L167 54Q196 63 187 42Q226 61 235 44Q263 70 223 80L178 84Q140 67 135 82T80 88T37 74"/>
        {circuit.map((r, i) => <path d={r[4]} fill="none" stroke={day === i ? 'var(--blaze)' : 'var(--muted)'} stroke-width={day === i ? 4 : 2} stroke-linejoin="round"/>)}
        <g fill="var(--panel)" stroke="currentColor" stroke-width="2">
          <circle cx="19" cy="93" r="4"/><circle cx="154" cy="18" r="4"/><circle cx="253" cy="93" r="4"/>
        </g>
      </svg>
      <div class="sample-days">
        {circuit.map((_, i) => <button class="btn" type="button" aria-pressed={i === day} onClick={() => select(i)}>
          {t('Day ', 'Tag ')}{i + 1}
        </button>)}
      </div>
      <section aria-live="polite">
        <h3>{row[+de]}</h3>
        <strong>{row[2]} · {row[3]}</strong>
        <p>{row[5 + +de]}</p>
        <ol>{[7, 9, 11].map(i => <li>{row[i + +de]}</li>)}</ol>
      </section>
      {checked.length > 0 && <details class="sample-kit">
        <summary>{t('Try the packing list', 'Packliste ausprobieren')} · {checked.filter(Boolean).length}/4</summary>
        {[t('Tent', 'Zelt'), t('Repair kit', 'Reparaturset'), t('Rain jacket', 'Regenjacke'), t('Water bottles', 'Trinkflaschen')].map((name, i) =>
          <label><input type="checkbox" checked={!!checked[i]} onChange={() => mark(checked.map((v, j) => i === j ? !v : v))} /> {name}</label>)}
      </details>}
      <div class="row"><button class="btn btn-primary" type="button" onClick={() => box.current?.close()}>{t('Back to my plan', 'Zurück zur Planung')}</button><FinchButton /></div>
    </dialog>
  </>;
}
