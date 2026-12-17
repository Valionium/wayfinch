// "How much water do you have?" (spec section 3.2): quick choices and a custom amount, and the one-tap confirm of "Still about
// 0.6 L?". A confirmed value is the Water card's input; until then the card reads unknown, as the engine says.
import { useState } from 'preact/hooks';
import type { TargetedInputEvent } from 'preact';
import { parseDecimal } from '../../core/number.ts';
import { W } from '../../core/wording/en.ts';
import { WE } from '../../core/wording/en-water-entry.ts';
import { CarryCheck } from '../carry-check.tsx';
import { ActionNotice } from '../card.tsx';
import type { LocalizedWords } from '../language.ts';
import type { AheadActions } from './actions.ts';

export const QUICK_LITRES = [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 3] as const;

/**
 * `quick`: the closed card of confirmed water, where a refill is one tap (the quick choices alone); another amount is in the
 * opened card.
 */
export function WaterQuestion({ stillAboutL, actions, quick = false, copy: { say, lang } }: {
  stillAboutL: number | null; actions: AheadActions; quick?: boolean; copy: LocalizedWords;
}) {
  const [custom, setCustom] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const confirm = async (litres: number): Promise<void> => setProblem(await actions.confirmWater(litres));
  const shown = (value: number): string => lang === 'de' ? String(value).replace('.', ',') : String(value);
  const fromCustom = (): void => {
    const litres = parseDecimal(custom, true);
    if (litres === null) setProblem(W.appStoreWaterRange);
    else void confirm(litres);
  };
  const input = {
    inputMode: 'decimal' as const,
    value: custom,
    'aria-invalid': problem ? 'true' as const : undefined,
    'aria-describedby': problem ? 'ah-water-error' : undefined,
    onInput: (event: TargetedInputEvent<HTMLInputElement>) => { setCustom(event.currentTarget.value); setProblem(null); },
  };
  return (
    <div class="ah-water" data-water-question lang={lang}>
      <CarryCheck say={say} lang={lang} />
      {stillAboutL !== null && !quick ? (
        <p>
          <button type="button" class="btn btn-primary" onClick={() => void confirm(stillAboutL)}>{say(WE.appAheadWaterYes('%1'), shown(stillAboutL))}</button>
        </p>
      ) : null}
      <fieldset class="field">
        <legend>{say(WE.appAheadWaterQuestion)}</legend>
        <div class="row">
          {QUICK_LITRES.map((l) => (
            <button key={l} type="button" class="btn" onClick={() => void confirm(l)}>{say(WE.appAheadWaterLitres('%1'), shown(l))}</button>
          ))}
        </div>
        {quick ? null : <div class="row ah-water-custom">
          <label>
            <span>{say(WE.appAheadWaterCustom)}</span>
            {lang === 'de' ? <input type="text" {...input} /> : <input type="number" min={0} max={20} step={0.05} {...input} />}
          </label>
          <button type="button" class="btn" onClick={fromCustom}>{say(WE.appAheadWaterSet)}</button>
        </div>}
      </fieldset>
      {problem ? <p class="field-problem" role="alert" id="ah-water-error">{say(problem)}{problem === W.appStoreNotKept ? <ActionNotice text={say(problem)} error /> : null}</p> : null}
    </div>
  );
}
