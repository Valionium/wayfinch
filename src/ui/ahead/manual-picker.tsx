import { useEffect, useRef, useState } from 'preact/hooks';
import type { TargetedInputEvent } from 'preact';
import { parseDecimal } from '../../core/number.ts';
import { showKm, W } from '../../core/wording/en.ts';
import { MP } from '../../core/wording/en-position-picker.ts';
import type { AppLanguage, Translate } from '../language.ts';
import type { AheadActions, Town } from './actions.ts';
import type { PickerUse } from './position-line.tsx';

const oneDecimal = (km: number): number => Math.round(km * 10) / 10;

const startText = (start: number, lang: AppLanguage): string => {
  const value = String(oneDecimal(Number.isFinite(start) ? start : 0));
  return lang === 'de' ? value.replace('.', ',') : value;
};

export function ManualPicker({ lengthKm, towns, actions, start, use, onUsed, say, lang }: {
  lengthKm: number; towns: Town[]; actions: AheadActions; start: number; use: PickerUse; onUsed: () => void; say: Translate; lang: AppLanguage;
}) {
  const [km, setKm] = useState(startText(start, lang));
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
  const seed = (from: number): void => { seeded.current = from; setKm(startText(from, lang)); setTown(''); };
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
  const value = lang === 'de' ? (parseDecimal(km) ?? Number.NaN) : Number(km);
  const usable = km.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= lengthKm;
  const enterKm = (e: TargetedInputEvent<HTMLInputElement>): void => { using(); setKm(e.currentTarget.value); setTown(''); };
  return (
    <fieldset class="field ah-picker" id="ah-picker" lang={lang}>
      <legend>{say(MP.appAheadManualTitle)}</legend>
      <div class="ah-picker-fields">
        <label class="ah-field">
          <span>{say(MP.appAheadManualStrip)}</span>
          <input
            type="range" min={0} max={lengthKm} step={0.1} value={usable ? value : 0} aria-valuetext={say(MP.appAheadManualStripValue('%1', '%2'), kmText(usable ? value : 0), length)}
            onInput={(e) => { using(); setKm(startText(Number(e.currentTarget.value), lang)); setTown(''); }}
          />
        </label>
        <label class="ah-field">
          <span>{say(MP.appAheadManualKm)}</span>
          {lang === 'de'
            ? <input type="text" inputMode="decimal" value={km} onInput={enterKm} />
            : <input type="number" inputMode="decimal" min={0} max={lengthKm} step={0.1} value={km} onInput={enterKm} />}
        </label>
        {!usable ? <p class="field-problem">{say(W.appAheadManualBadKm('%1'), length)}</p> : null}
        <label class="ah-field">
          <span>{say(MP.appAheadManualTown)}</span>
          {towns.length > 0 ? (
            <select value={town} onChange={(e) => { using(); const i = e.currentTarget.value; setTown(i); const t = towns[Number(i)]; if (t) setKm(startText(t.km, lang)); }}>
              <option value="">{say(MP.appAheadManualTownPick)}</option>
              {towns.map((t, i) => <option key={i} value={String(i)}>{MP.appAheadManualTownOption(t.name, kmText(t.km))}</option>)}
            </select>
          ) : <span class="muted">{say(MP.appAheadManualNoTowns)}</span>}
        </label>
      </div>
      {newer ? <p class="muted" data-picker-newer>{say(MP.appAheadManualNewer('%1'), kmText(start))}</p> : null}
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
      >{say(MP.appAheadManualSet)}</button>
    </fieldset>
  );
}
