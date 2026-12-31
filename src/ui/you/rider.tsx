// You, the first two cards (spec section 3.5): the rider, and the water the rider can carry. Every field is kept as it is
// changed; an empty field is allowed everywhere, and means "use the stand-in".
import { useState } from 'preact/hooks';
import { W } from '../../core/wording/en.ts';
import { Y } from '../../core/wording/en-you.ts';
import { DEFAULT_SETTINGS } from '../../store/rules.ts';
import { Card } from '../card.tsx';
import { CarryCheck } from '../carry-check.tsx';
import { InfoHelp } from '../info-help.tsx';
import { fillText } from '../language.ts';
import type { AppLanguage, Translate } from '../language.ts';
import { readTrip } from '../../store/trip.ts';
import { suggestedNights } from '../trip/model.ts';
import { Choice, NumberField, stopsLine } from '../trip/settings.tsx';
import type { YouServices, YouSnapshot } from './services.ts';

type Problems = Partial<Record<string, string>>;

export function RiderCards({ services, snap, reload, translate, lang }: {
  services: YouServices; snap: YouSnapshot; reload: () => Promise<void>; translate?: Translate; lang: AppLanguage;
}) {
  const [problems, setProblems] = useState<Problems>({});
  const { profile, settings } = snap;
  const say = translate ?? fillText;
  const showProblem = (field: string, text: string | null | undefined): void => setProblems((p) => ({ ...p, [field]: text ?? '' }));
  const problem = (field: string): string | null => problems[field] ? say(problems[field]) : null;

  const saveProfile = async (field: 'weightKg' | 'thirst' | 'ebike' | 'capacityL', value: unknown): Promise<boolean> => {
    const result = await services.writeProfile({ [field]: value });
    showProblem(field, result.reasons[field] ?? result.newerReason);
    await reload();
    return result.ok;
  };
  // A flat speed that changes the suggested nights plans the trip's nights again around the rider's own stops: said here, as on Trip
  // (re-review 2 of PR 163, m-6), so no own stop goes unnamed.
  const [stopsSaid, setStopsSaid] = useState('');
  const saveSetting = async (field: 'flatKph' | 'units', value: unknown): Promise<boolean> => {
    const before = field === 'flatKph' && settings.nights === null ? await readTrip().catch(() => null) : null;
    const result = await services.writeSettings({ [field]: value });
    showProblem(field, result.reasons[field] ?? result.note);
    if (field === 'flatKph') {
      // a change whose days were not planned (its note says so) names no new stops (review of PR 181, m-3)
      const next = result.ok && !result.note && before ? { ...before, flatKph: value as number } : null;
      const now = next ? suggestedNights(next) : null;
      setStopsSaid(next && before && now !== suggestedNights(before) ? await stopsLine(next, now!, undefined, translate).catch(() => '') : '');
    }
    await reload();
    return result.ok;
  };

  const bottleLitres = snap.planBottleL === null ? '' : String(Math.round(snap.planBottleL * 100) / 100);
  return (
    <>
      <Card fold lang={lang} title={say(Y.youRiderTitle)} help={<InfoHelp title={say(Y.youRiderHelp)} closeLabel={say(W.appAheadClose)}>
        <p>{say(Y.youRiderDefaults)}</p>
        <p>{say(Y.youThirstNote)}</p>
        {profile.ebike ? <p>{say(Y.youEbikeNote)}</p> : null}
      </InfoHelp>}>
        <div data-rider>
          {snap.available ? <p class="muted">{say(Y.youAutoSave)}</p> : null}
          <NumberField id="you-weight" lang={lang} label={say(Y.youWeight)} value={profile.weightKg} step="0.5" min={20} max={350} placeholder="75" onCommit={(v) => saveProfile('weightKg', v)} problem={problem('weightKg')} />
          <NumberField
            id="you-kph" lang={lang} label={say(Y.youFlatKph)} value={settings.flatKph === DEFAULT_SETTINGS.flatKph ? null : settings.flatKph} step="0.5" min={15} max={40} placeholder={String(DEFAULT_SETTINGS.flatKph)}
            onCommit={(v) => saveSetting('flatKph', v ?? DEFAULT_SETTINGS.flatKph)} problem={problem('flatKph')}
          />
          <p class="muted" role="status" data-you-stops>{stopsSaid}</p>
          <Choice
            name="thirst" legend={say(Y.youThirstLegend)} value={profile.thirst} onPick={(v) => saveProfile('thirst', v)}
            options={[['less', say(Y.youThirstLess)], ['average', say(Y.youThirstAverage)], ['more', say(Y.youThirstMore)]]}
          />
          {problem('thirst') ? <p class="field-problem" role="alert">{problem('thirst')}</p> : null}
          <div class="field">
            <label class="choice-option">
              <input type="checkbox" name="ebike" checked={profile.ebike} onChange={(e) => void saveProfile('ebike', e.currentTarget.checked)} />
              <span>{say(Y.youEbike)}</span>
            </label>
            {problem('ebike') ? <p class="field-problem" role="alert">{problem('ebike')}</p> : null}
          </div>
          <Choice
            name="units" legend={say(Y.youUnitsLegend)} value={settings.units} onPick={(v) => saveSetting('units', v)}
            options={[['metric', say(Y.youUnitsMetric)], ['imperial', say(Y.youUnitsImperial)]]}
          />
          {problem('units') ? <p class="field-problem" role="alert">{problem('units')}</p> : null}
        </div>
      </Card>
      <Card fold lang={lang} title={say(Y.youCapacityTitle)} help={
        <InfoHelp title={say(Y.youCapacityTitle)} closeLabel={say(W.appAheadClose)}>{say(Y.youCapacityHint)}</InfoHelp>
      }>
        <div data-capacity>
          <NumberField id="you-capacity" lang={lang} label={say(Y.youCapacity)} value={profile.capacityL} step="0.25" min={0} max={20} onCommit={(v) => saveProfile('capacityL', v)} problem={problem('capacityL')} />
          {snap.planBottleL !== null ? <p data-plan-bottles>{say(Y.youCapacityPlan('%1'), lang === 'de' ? bottleLitres.replace('.', ',') : bottleLitres)}</p> : null}
          <CarryCheck say={say} lang={lang} profileL={profile.capacityL} />
        </div>
      </Card>
    </>
  );
}

