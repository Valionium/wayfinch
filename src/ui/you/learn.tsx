// Water learning (spec sections 3.5 and 6.3): the status of the personal factor, and the post-ride report. The report is worked
// out in `core` (reportRide); this only collects the answers and shows what comes back.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { TargetedInputEvent } from 'preact';
import { parseDecimal } from '../../core/number.ts';
import { REPORT_TEMPS } from '../../core/engines/ride-report.ts';
import type { ReportTemp, RideOutcome } from '../../core/engines/ride-report.ts';
import { uncertainty } from '../../core/engines/water-base.ts';
import { W } from '../../core/wording/en.ts';
import { YR } from '../../core/wording/en-ride-refuse.ts';
import { overDrinkCaution, Y } from '../../core/wording/en-you.ts';
import { Card } from '../card.tsx';
import { InfoHelp } from '../info-help.tsx';
import type { AppLanguage, Translate } from '../language.ts';
import type { YouServices, YouSnapshot } from './services.ts';

const TEMP_LABEL: Record<ReportTemp, string> = { cold: Y.youTempCold, cool: Y.youTempCool, mild: Y.youTempMild, warm: Y.youTempWarm, hot: Y.youTempHot };
const status = (sumW: number): string => {
  const u = uncertainty(sumW);
  return u === 1.2 ? W.waterCalibrated : u === 1.3 ? W.waterPartlyCalibrated : W.waterNotCalibrated;
};

const num = (text: string): number | null => {
  const t = text.trim().replace(',', '.');
  return t === '' || !Number.isFinite(Number(t)) ? null : Number(t);
};

function RideNumber({ id, value, onValue, step, min, max, lang }: {
  id: string; value: string; onValue: (text: string) => void; step: string; min?: number; max?: number; lang: AppLanguage;
}) {
  const onInput = (e: TargetedInputEvent<HTMLInputElement>): void => onValue(e.currentTarget.value);
  return lang === 'de'
    ? <input id={id} type="text" inputMode="decimal" value={value} onInput={onInput} />
    : <input id={id} type="number" inputMode="decimal" step={step} min={min} max={max} value={value} onInput={onInput} />;
}

type Added = Extract<RideOutcome, { ok: true }>;

export function LearnCard({ services, snap, reload, say, lang }: {
  services: YouServices; snap: YouSnapshot; reload: () => Promise<void>; say: Translate; lang: AppLanguage;
}) {
  const [open, setOpen] = useState(false);
  const [hours, setHours] = useState('');
  const [drank, setDrank] = useState('');
  const [temp, setTemp] = useState<ReportTemp>('mild');
  const [feel, setFeel] = useState<'A' | 'B' | 'C' | ''>('');
  const [loss, setLoss] = useState('');
  const [stops, setStops] = useState('');
  const [hilly, setHilly] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [added, setAdded] = useState<Added | null>(null);
  // The form's first field takes the focus as it opens; closed, the button that opened it has it back (sweep 14 Nov, 49).
  const opener = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (open) document.getElementById('ride-hours')?.focus();
    else if (wasOpen.current) opener.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const { profile } = snap;
  const decimal = lang === 'de' ? parseDecimal : num;
  const litres = (value: number): string => {
    const text = value.toFixed(1);
    return lang === 'de' ? text.replace('.', ',') : text;
  };
  const perHour = added?.advice.promptLPerH ?? null;

  const submit = async (): Promise<void> => {
    setAdded(null);
    const h = decimal(hours);
    const d = decimal(drank);
    if (h === null || d === null) {
      setProblem(h === null ? YR.appStoreRideShort : YR.appStoreRideIntake);
      return;
    }
    const l = decimal(loss, true);
    const s = num(stops);
    if (lang === 'de' && loss.trim() !== '' && l === null) {
      setProblem(YR.appStoreRideWeighing);
      return;
    }
    const { outcome, refused } = await services.report({
      at: services.now(), hours: h, intakeL: d, feel: feel === '' ? null : feel, temp,
      ...(l === null ? {} : { massLossKg: l }), ...(s === null ? {} : { toiletStops: s }), hilly,
    }, profile, snap.settings.flatKph);
    if (!outcome.ok) {
      setProblem({ short: YR.appStoreRideShort, long: YR.appStoreRideLong, intake: YR.appStoreRideIntake, weighing: YR.appStoreRideWeighing }[outcome.reason]);
      return;
    }
    if (refused) {
      setProblem(refused);
      return;
    }
    setProblem(null);
    setHours('');
    setDrank('');
    setLoss('');
    setStops('');
    setFeel('');
    setHilly(false);
    // Keep the new result and the stored ride count together on slow reads.
    await reload();
    setAdded(outcome);
  };

  return (
    <Card fold lang={lang} title={say(Y.youLearnTitle)} help={
      <InfoHelp title={say(Y.youLearnTitle)} closeLabel={say(W.appAheadClose)}>{say(Y.youLearnIntro)}</InfoHelp>
    }>
      <div data-learn>
        <p data-calibration>{say(status(profile.sumW))}</p>
        <p class="muted">
          {snap.rides === 0 ? say(Y.youLearnNoRides) : (
            say(snap.rides === 1 ? Y.youLearnRides(1) : '%1 rides logged.', snap.rides)
          )}
          {profile.weighedRides > 0 ? ` ${say(profile.weighedRides === 1 ? Y.youLearnWeighed(1) : '%1 of them weighed.', profile.weighedRides)}` : ''}
        </p>
        {snap.hillyRides > 0 ? <p class="muted" data-hilly-count>{say(snap.hillyRides === 1 ? Y.youLearnHilly(1) : '%1 hilly rides, kept apart.', snap.hillyRides)}</p> : null}
        {!open ? <button type="button" class="btn" ref={opener} onClick={() => setOpen(true)}>{say(Y.youRideOpen)}</button> : (
          <form data-ride-form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
            <div class="field">
              <label for="ride-hours">{say(Y.youRideHours)}</label>
              <RideNumber id="ride-hours" lang={lang} step="0.25" min={1} max={16} value={hours} onValue={setHours} />
            </div>
            <div class="field">
              <label for="ride-drank">{say(Y.youRideDrank)}</label>
              <RideNumber id="ride-drank" lang={lang} step="0.1" min={0} max={20} value={drank} onValue={setDrank} />
            </div>
            <fieldset class="field choice">
              <legend>{say(Y.youTerrainLegend)}</legend>
              <label class="choice-option"><input type="radio" name="ride-terrain" value="flat" checked={!hilly} onChange={() => setHilly(false)} /><span>{say(Y.youTerrainFlat)}</span></label>
              <label class="choice-option"><input type="radio" name="ride-terrain" value="hilly" checked={hilly} onChange={() => setHilly(true)} /><span>{say(Y.youTerrainHilly)}</span></label>
            </fieldset>
            <fieldset class="field choice">
              <legend>{say(Y.youRideTempLegend)}</legend>
              {(Object.keys(REPORT_TEMPS) as ReportTemp[]).map((t) => (
                <label key={t} class="choice-option"><input type="radio" name="ride-temp" value={t} checked={temp === t} onChange={() => setTemp(t)} /><span>{say(TEMP_LABEL[t])}</span></label>
              ))}
            </fieldset>
            <fieldset class="field choice">
              <legend>{say(Y.youFeelLegend)}</legend>
              {([['A', Y.youFeelA], ['B', Y.youFeelB], ['C', Y.youFeelC], ['', Y.youFeelSkip]] as const).map(([v, text]) => (
                <label key={v || 'skip'} class="choice-option"><input type="radio" name="ride-feel" value={v} checked={feel === v} onChange={() => setFeel(v)} /><span>{say(text)}</span></label>
              ))}
            </fieldset>
            <details>
              <summary>{say(Y.youRideWeighTitle)}</summary>
              <div class="field">
                <label for="ride-loss">{say(Y.youRideLoss)}</label>
                <RideNumber id="ride-loss" lang={lang} step="0.1" value={loss} onValue={setLoss} />
                <p class="muted">{say(Y.youRideLossHint)}</p>
              </div>
              <div class="field">
                <label for="ride-stops">{say(Y.youRideStops)}</label>
                <input id="ride-stops" type="number" inputMode="numeric" step="1" min={0} max={30} value={stops} onInput={(e) => setStops(e.currentTarget.value)} />
              </div>
            </details>
            {problem ? <p class="field-problem" role="alert">{say(problem)}</p> : null}
            <div class="row">
              <button type="submit" class="btn btn-primary">{say(Y.youRideAdd)}</button>
              <button type="button" class="btn" onClick={() => { setOpen(false); setProblem(null); }}>{say(Y.youImportCancel)}</button>
            </div>
          </form>
        )}
        {added ? (
          <div data-ride-result role="status">
            <p>{say(Y.youRideAdded)} {say(Y.youRideEstimate('%1'), litres(Math.round(added.predictedL * 10) / 10))}</p>
            {added.ride.hilly === true ? <p data-hilly-kept>{say(Y.youRideHillyKept)}</p> : null}
            <h3>{say(Y.youRideAdviceTitle)}</h3>
            <ul>{added.advice.lines.map((line) => {
              const shown = lang === 'de' && perHour !== null && line === W.waterGentleSchedule(perHour)
                ? say('In this heat, a gentle guide is about %1 L an hour. An estimate, not a target.', litres(perHour))
                : say(line);
              return <li key={line} lang={lang === 'de' && shown === line ? 'en' : undefined}>{shown}</li>;
            })}</ul>
            {added.over ? <p class="notice" data-over-drinking>{say(overDrinkCaution)}</p> : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
