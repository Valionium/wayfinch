import { useEffect, useRef, useState } from 'preact/hooks';
import { showKm, W } from '../../core/wording/en.ts';
import type { AppLanguage, Translate } from '../language.ts';
import type { AheadActions, Town } from './actions.ts';
import type { PickerUse } from './position-line.tsx';

const oneDecimal = (km: number): number => Math.round(km * 10) / 10;

const startText = (start: number): string => String(oneDecimal(Number.isFinite(start) ? start : 0));

export function ManualPicker({ lengthKm, towns, actions, start, use, onUsed, say, lang }: {
  lengthKm: number; towns: Town[]; actions: AheadActions; start: number; use: PickerUse; onUsed: () => void; say: Translate; lang: AppLanguage;
}) {
  const [km, setKm] = useState(startText(start));
  const [town, setTown] = useState('');
  // A picker left open starts again from a new position, not the old one, but only while the rider
  // has not started on it: a fix or a re-read never replaces what they typed or picked. Not on the first paint either.
  // Only a keystroke, a slider move or a pick is using it; a focus alone (Tab passing through, a tap that types nothing) is not, so
  // a picker only focused still follows (review I1 of PR 48).
  const seen = useRef(start);
  const latest = useRef(start);
  latest.current = start;
  // The start the field was last filled from: when a newer one is shown while the field holds the rider's own value, it says so
  // beside it, so Use never sets an older position than the line shows without the rider seeing both.
  const seeded = useRef(start);
  const seed = (from: number): void => { seeded.current = from; setKm(startText(from)); setTown(''); };
  useEffect(() => {
    if (Object.is(seen.current, start)) return;
    seen.current = start;
    if (use.current) return;
    seed(start);
  }, [start]);
  const using = (): void => { use.current = true; };
  const newer = use.current && !Object.is(seeded.current, start) && Number.isFinite(start);
  const kmText = lang === 'de' ? (value: number) => showKm(value).replace('.', ',') : showKm;
  const length = kmText(lengthKm);
  const value = Number(km.replace(',', '.'));
  const usable = km.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= lengthKm;
  return (
    <fieldset class="field ah-picker" id="ah-picker" lang={lang}>
      <legend>{say(W.appAheadManualTitle)}</legend>
      <div class="ah-picker-fields">
        <label class="ah-field">
          <span>{say(W.appAheadManualStrip)}</span>
          <input
            type="range" min={0} max={lengthKm} step={0.1} value={usable ? value : 0} aria-valuetext={say(W.appAheadManualStripValue('%1', '%2'), kmText(usable ? value : 0), length)}
            onInput={(e) => { using(); setKm(e.currentTarget.value); setTown(''); }}
          />
        </label>
        <label class="ah-field">
          <span>{say(W.appAheadManualKm)}</span>
          <input type="number" inputMode="decimal" min={0} max={lengthKm} step={0.1} value={km} onInput={(e) => { using(); setKm(e.currentTarget.value); setTown(''); }} />
        </label>
        {!usable ? <p class="field-problem">{say(W.appAheadManualBadKm('%1'), length)}</p> : null}
        <label class="ah-field">
          <span>{say(W.appAheadManualTown)}</span>
          {towns.length > 0 ? (
            <select value={town} onChange={(e) => { using(); const i = e.currentTarget.value; setTown(i); const t = towns[Number(i)]; if (t) setKm(String(oneDecimal(t.km))); }}>
              <option value="">{say(W.appAheadManualTownPick)}</option>
              {towns.map((t, i) => <option key={i} value={String(i)}>{W.appAheadManualTownOption(t.name, kmText(t.km))}</option>)}
            </select>
          ) : <span class="muted">{say(W.appAheadManualNoTowns)}</span>}
        </label>
      </div>
      {newer ? <p class="muted" data-picker-newer>{say(W.appAheadManualNewer('%1'), kmText(start))}</p> : null}
      <button
        type="button" class="btn btn-primary" disabled={!usable}
        onClick={async () => {
          const t = towns[Number(town)];
          // Refused: the rider's typing stays theirs, beside the reason, also when the store moved on meanwhile (the picker is still
          // in use while the answer is awaited). Kept: the picker starts again from the position now shown.
          if (!(await actions.setManual(town !== '' && t ? t : value))) return;
          use.current = false;
          seed(latest.current);
          onUsed();
        }}
      >{say(W.appAheadManualSet)}</button>
    </fieldset>
  );
}
