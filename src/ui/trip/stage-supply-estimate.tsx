import { useEffect, useRef, useState } from 'preact/hooks';
import { parseDecimal } from '../../core/number.ts';
import { announceHere } from '../../store/changed.ts';
import { readSupplyRates, saveSupplyRate } from '../../store/stage-packing.ts';
import type { SupplyRates } from '../../store/stage-packing.ts';
import { ActionNotice } from '../card.tsx';
import type { AppLanguage, Translate } from '../language.ts';

const fields = {
  food: { label: 'Food portions per hour', total: 'Food for this stage' },
  water: { label: 'Water per hour (L)', total: 'Water for this stage' },
} as const;
type RateField = keyof SupplyRates;
const rateNames = Object.keys(fields) as RateField[];
const amounts = {
  de: new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }),
  en: new Intl.NumberFormat('en', { maximumFractionDigits: 2 }),
};

function inputValue(value: number | null, lang: AppLanguage): string {
  return value === null ? '' : new Intl.NumberFormat(lang, { useGrouping: false, maximumFractionDigits: 16 }).format(value);
}

type Props = { routeId: string; hours: number; lang: AppLanguage; say: Translate };

export function StageSupplyEstimate(props: Props) {
  const [opened, setOpened] = useState(false);
  return (
    <details data-stage-supply onToggle={(event) => { if (event.currentTarget.open) setOpened(true); }}>
      <summary class="btn linky">{props.say('Estimate food and water')}</summary>
      {opened ? <SupplyRateFields {...props} /> : null}
    </details>
  );
}

function SupplyRateFields({ routeId, hours, lang, say }: Props) {
  const [values, setValues] = useState<SupplyRates | null>(null);
  const [draft, setDraft] = useState<Partial<Record<RateField, string>>>({});
  const [invalid, setInvalid] = useState<Partial<Record<RateField, boolean>>>({});
  const [failedRead, setFailedRead] = useState(false);
  const [failedSave, setFailedSave] = useState<Partial<Record<RateField, boolean>>>({});
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    void readSupplyRates(routeId).then((rates) => {
      if (active.current) setValues(rates);
    }, () => { if (active.current) setFailedRead(true); });
    return () => { active.current = false; };
  }, [routeId]);

  function save(field: RateField, text: string): void {
    const rate = parseDecimal(text);
    const bad = text.trim() !== '' && rate === null;
    setInvalid((prior) => ({ ...prior, [field]: bad }));
    if (bad || draft[field] === undefined) return;
    setFailedSave((prior) => ({ ...prior, [field]: false }));
    void saveSupplyRate(routeId, field, rate).then(() => {
      if (!active.current) return;
      setValues((prior) => prior && { ...prior, [field]: rate });
      announceHere('trip');
      setDraft((prior) => prior[field] === text ? { ...prior, [field]: undefined } : prior);
    }, () => { if (active.current) setFailedSave((prior) => ({ ...prior, [field]: true })); });
  }

  const failedField = rateNames.find((field) => failedSave[field]);
  const failureText = say('Could not save your amounts. Leave the field again to retry.');
  const form = values && rateNames.map((field) => {
    const text = draft[field] ?? inputValue(values[field], lang);
    const rate = parseDecimal(text);
    const amount = rate !== null ? rate * hours : null;
    const total = amount !== null && Number.isFinite(amount) && hours >= 0 ? amounts[lang].format(amount) : null;
    const id = 'stage-supply-' + field;
    return (
      <div class="field" key={field}>
        <label for={id}>{say(fields[field].label)}</label>
        <input id={id} type="text" inputMode="decimal" maxLength={16} value={text}
          aria-invalid={invalid[field] || undefined} aria-describedby={invalid[field] ? id + '-error' : undefined}
          onInput={(event) => {
            const next = event.currentTarget.value;
            setDraft((prior) => ({ ...prior, [field]: next }));
            setInvalid((prior) => ({ ...prior, [field]: false }));
          }} onBlur={(event) => save(field, event.currentTarget.value)} />
        {invalid[field] ? <p id={id + '-error'} role="alert">{say('Enter a number of zero or more.')}</p> : null}
        {failedSave[field] ? <p role="status">{failureText}{field === failedField ? <ActionNotice text={failureText} error /> : null}</p> : null}
        {total !== null ? <p class="muted">{say(fields[field].total)} <output data-supply-total={field}>{field === 'water' ? say('%1 L', total) : total}</output></p> : null}
      </div>
    );
  });

  return (
    <>
      <p class="muted">{say('Enter your own amounts per riding hour. The totals use the estimated riding time for this stage.')}</p>
      {form ?? <p role="status">{say(failedRead ? 'Could not load your amounts.' : 'Loading your amounts…')}</p>}
    </>
  );
}
