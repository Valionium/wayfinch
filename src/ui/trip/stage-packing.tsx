import { useEffect, useRef, useState } from 'preact/hooks';
import type { Route } from '../../core/types.ts';
import type { showKm } from '../../core/wording/en.ts';
import { EMPTY_PACKING, PACKING_TEXT_LIMIT, packingStageKey, readStagePacking, saveStagePackingField } from '../../store/stage-packing.ts';
import type { PackingField, StagePacking } from '../../store/stage-packing.ts';
import { ActionNotice } from '../card.tsx';
import type { AppLanguage, Translate } from '../language.ts';
import { StageSupplyEstimate } from './stage-supply-estimate.tsx';

const FIELDS = { food: 'Food to pack', water: 'Water to take', gear: 'Other gear' } as const;
const fieldNames = Object.keys(FIELDS) as PackingField[];
const SAVE_FAILED = 'Could not save your packing notes. Leave the field again to retry.';

export function StagePackingPlan({ route, km, say, lang, number = n => n }: { route: Route; number?: (stage: number) => number; km: typeof showKm; say: Translate; lang: AppLanguage }) {
  const [picked, setPicked] = useState('');
  const selected = route.stages.find((stage) => packingStageKey(stage) === picked) ?? route.stages[0];
  if (!selected) return null;
  const key = packingStageKey(selected);
  return (
    <div class="trip-stage-packing">
      {route.stages.length > 1 ? <div class="field">
        <label for="stage-packing-day">{say('Stage to pack for')}</label>
        <select id="stage-packing-day" class="btn" value={key} onChange={(event) => setPicked(event.currentTarget.value)}>
          {route.stages.map((stage) => <option key={stage.day} value={packingStageKey(stage)}>{say('Day %1 · %2 km', number(stage.day), km(stage.endKm - stage.startKm))}</option>)}
        </select>
      </div> : null}
      <StagePackingFields key={route.id + '/' + key} routeId={route.id} stage={key} say={say} />
      <StageSupplyEstimate routeId={route.id} hours={selected.ridingHours} say={say} lang={lang} />
    </div>
  );
}

function StagePackingFields({ routeId, stage, say }: { routeId: string; stage: string; say: Translate }) {
  const [values, setValues] = useState<StagePacking | null>(null);
  const [failedRead, setFailedRead] = useState(false);
  const [notice, setNotice] = useState('');
  const saved = useRef(EMPTY_PACKING);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    void readStagePacking(routeId, stage).then((notes) => {
      if (!active.current) return;
      saved.current = notes;
      setValues(notes);
    }, () => { if (active.current) setFailedRead(true); });
    return () => { active.current = false; };
  }, [routeId, stage]);

  const save = (field: PackingField, draft: string): void => {
    const next = draft.trim();
    if (next === saved.current[field]) return;
    setNotice('');
    void saveStagePackingField(routeId, stage, field, next).then(() => {
      if (!active.current) return;
      saved.current = { ...saved.current, [field]: next };
      setNotice('Packing notes saved on this device.');
    }, () => { if (active.current) setNotice(SAVE_FAILED); });
  };
  if (failedRead) return <p class="notice" role="status">{say('Could not load your packing notes.')}</p>;
  if (!values) return <p role="status">{say('Loading packing notes…')}</p>;
  return (
    <>
      {fieldNames.map((field) => <div class="field" key={field}>
        <label for={'stage-packing-' + field}>{say(FIELDS[field])}</label>
        <input id={'stage-packing-' + field} type="text" maxLength={PACKING_TEXT_LIMIT} value={values[field]} onInput={(event) => {
          const value = event.currentTarget.value;
          setValues((before) => before && { ...before, [field]: value });
          setNotice('');
        }} onBlur={(event) => save(field, event.currentTarget.value)} />
      </div>)}
      <p class="muted" role="status">
        {say(notice || 'Notes save on this device when you leave a field.')}
        {notice === SAVE_FAILED ? <ActionNotice text={say(SAVE_FAILED)} error /> : null}
      </p>
    </>
  );
}
