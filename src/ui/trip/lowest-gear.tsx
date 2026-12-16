import { useState } from 'preact/hooks';
import { cadenceAtSpeed } from '../../core/climb/gearing.ts';
import { parseDecimal } from '../../core/number.ts';
import type { Climb } from '../../core/types.ts';
import { CG } from '../../core/wording/en-climb-gear.ts';
import type { Translate } from '../../core/wording/template.ts';

export function LowestGear({ climb, say, km, decimal }: {
  climb: Climb; say: Translate; km: (n: number) => string; decimal: (n: string) => string;
}) {
  const [distance, setDistance] = useState('');
  const [speed, setSpeed] = useState('');
  const development = parseDecimal(distance);
  const kph = parseDecimal(speed);
  const distanceInvalid = distance.trim() !== '' && (development === null || development <= 0);
  const speedInvalid = speed.trim() !== '' && kph === null;
  const rpm = development === null || kph === null ? null : cadenceAtSpeed(development, kph);
  const sectionM = Math.min(500, Math.round((climb.topKm - climb.startKm) * 1000));
  return (
    <details class="trip-lowest-gear" data-lowest-gear>
      <summary class="btn">{say(CG.title)}</summary>
      <p class="muted">{say(CG.section, decimal(climb.steepest500mPct.toFixed(1)), sectionM, km(climb.startKm), km(climb.topKm))}</p>
      <div class="trip-lowest-gear-fields">
        <label>
          {say(CG.development)}
          <input type="text" inputMode="decimal" value={distance} aria-describedby="trip-lowest-gear-measure" aria-invalid={distanceInvalid}
            onInput={(e) => setDistance(e.currentTarget.value)} />
        </label>
        <label>
          {say(CG.speed)}
          <input type="text" inputMode="decimal" value={speed} aria-invalid={speedInvalid} onInput={(e) => setSpeed(e.currentTarget.value)} />
        </label>
      </div>
      <p class="muted" id="trip-lowest-gear-measure">{say(CG.measure)}</p>
      {distanceInvalid || speedInvalid ? <p class="field-problem">{say(CG.invalid)}</p> : null}
      <output>{rpm === null || kph === null ? '' : say(CG.cadence, Math.round(rpm), decimal(String(kph)))}</output>
    </details>
  );
}
