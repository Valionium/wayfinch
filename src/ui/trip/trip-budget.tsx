import { useEffect, useRef, useState } from 'preact/hooks';
import { travel } from '../../core/route/travel.ts';
import { dayStopOf } from '../../core/route/day-stops.ts';
import { categories, cents, costsOf, currencies, fields } from '../../core/route/trip-budget.ts';
import type { Budget, CostField, CostPlan, Currency, Expense } from '../../core/route/trip-budget.ts';
import type { Trip } from '../../core/types.ts';
import { NewerDataError } from '../../store/changed.ts';
import { editBudget, MAX_EXPENSES, NOTE_LIMIT, readBudget, type BudgetEdit } from '../../store/trip-budget.ts';
import type { AppLanguage, Translate } from '../language.ts';
import './trip-budget.css';
import { recapRevision } from './recap-panel.tsx';

type Props = { trip: Trip; today: string; say: Translate; lang: AppLanguage };
type Editor = Props & { data: Budget; count: number; save: (edit: BudgetEdit) => void; close: () => void };
type Mode = 'summary' | 'plan' | 'add' | Expense;
const labels = {
  limit: 'Daily budget', food: 'Food and drink per day', night: 'Cost per night', daily: 'Other costs per day',
  travel: 'Travel to and from the route', extra: 'Other one-off costs',
};
const kinds = { food: 'Food and drink', stay: 'Overnight stay', travel: 'Transport', repair: 'Repairs', other: 'Other expense' };

function money(lang: AppLanguage, currency: Currency) {
  const format = new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en', { style: 'currency', currency, maximumFractionDigits: 2 });
  return (value: number) => format.format(value / 100);
}
const input = (n: number | null, lang: AppLanguage) => n === null ? '' : String(n / 100).replace('.', lang === 'de' ? ',' : '.');
const dateOf = ({ trip, lang }: Props, day: number) => {
  if (!trip.departureDate) return '';
  const [, m, d] = travel(trip).date(day - 1)!.split('-');
  return lang === 'de' ? d + '.' + m + '.' : m + '/' + d;
};
const stage = (props: Props, day: number) => {
  const date = dateOf(props, day);
  return props.say('Day %1', day) + (date ? ' · ' + date : '');
};

function Overview({ data, count, say, lang }: Pick<Editor, 'data' | 'count' | 'say' | 'lang'>) {
  const { planned, budget, spent } = costsOf(data, count);
  const show = money(lang, data.plan.currency);
  const balance = (total: number, actual: boolean) => {
    if (budget === null) return null;
    const left = budget - total;
    return <span class={left < 0 ? 'cost-over' : 'cost-left'}>
      {left === 0 ? say('On budget') : say(left < 0 ? '%1 over budget' : actual ? '%1 left' : '%1 under budget', show(Math.abs(left)))}
    </span>;
  };
  return <div class="cost-card" role="status">
    {budget !== null && <div class="cost-pair"><span>{say('Trip budget')}</span><b>{show(budget)}</b></div>}
    {planned !== null ? <div data-cost-plan>
      <div class="cost-pair"><span>{say('Estimated total')}</span><strong>{show(planned)}</strong></div>
      {count > 1 && <span class="muted">{say('%1 per day on average', show(planned / count))}</span>}
      {balance(planned, false)}
    </div> : !data.expenses.length && <span class="muted">{say('No costs planned yet.')}</span>}
    {data.expenses.length > 0 && <div data-cost-spent>
      <div class="cost-pair"><span>{say('Spent')}</span><strong>{show(spent)}</strong></div>
      {budget !== null && budget > 0 && <div class="cost-track" aria-hidden="true">
        <div style={{ width: Math.min(100, 100 * spent / budget) + '%', background: spent > budget ? 'var(--red)' : 'var(--sage)' }} />
      </div>}
      {balance(spent, true)}
    </div>}
  </div>;
}

function PlanForm({ data, count, trip, say, lang, save, close }: Editor) {
  const [before] = useState(data.plan);
  const [currency, setCurrency] = useState(before.currency);
  const [draft, write] = useState<Record<string, string>>({});
  const plan: CostPlan = { ...before, currency, nights: [...before.nights] };
  const invalid = Object.values(draft).some((v) => v.trim() && cents(v) === null);
  const field = (key: CostField | number, label: string) => {
    const value = typeof key === 'number' ? before.nights[key] ?? null : before[key];
    const raw = draft[key] ?? input(value, lang);
    const parsed = cents(raw);
    const bad = raw.trim() !== '' && parsed === null;
    if (typeof key === 'number') plan.nights[key] = parsed;
    else plan[key] = parsed;
    return <div class="field" key={key}>
      <label for={'cost-' + key}>{label}</label>
      <input id={'cost-' + key} type="text" inputMode="decimal" value={raw} placeholder="–" aria-invalid={bad || undefined}
        aria-describedby={bad ? 'cost-invalid' : undefined}
        onInput={(e) => { const text = e.currentTarget.value; write((old) => ({ ...old, [key]: text })); }} />
    </div>;
  };
  // Parse closed optional fields too. Their disclosure is presentation only.
  const inputs = Object.fromEntries(fields.map((k) => [k, field(k, say(labels[k]))]));
  const nights = Array.from({ length: count - 1 }, (_, i) => {
    const stop = dayStopOf(trip, travel(trip).at(i) - 1);
    const place = trip.journey?.days?.[i]?.night?.name || stop?.name || stop?.town;
    return field(i, say('Night %1', i + 1) + (place ? ' · ' + place : ''));
  });
  while (plan.nights.length && plan.nights.at(-1) === null) plan.nights.pop();
  const custom = plan.nights.slice(0, count - 1).filter((n) => n !== null).length;
  const more = (plan.daily ?? 0) * count + (plan.travel ?? 0) + (plan.extra ?? 0);
  return <form data-cost-form data-dirty={currency !== before.currency || Object.keys(draft).length || undefined}
    onSubmit={(e) => { e.preventDefault(); if (!invalid) save({ type: 'plan', before, plan }); }}>
    <p class="muted">{say('Enter your estimates. Blank fields are left out.')}</p>
    <div class="cost-amounts">
      {inputs.limit}
      <div class="field">
        <label for="cost-currency">{say('Currency')}</label>
        <select class="btn" id="cost-currency" value={currency} disabled={data.expenses.length > 0}
          onChange={(e) => setCurrency(e.currentTarget.value as Currency)}>
          {currencies.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
    </div>
    {data.expenses.length > 0 ? <p class="muted">{say('Currency is fixed while expenses are recorded.')}</p>
      : currency !== before.currency && <p class="muted">{say('Amounts are not converted.')}</p>}
    <div class="cost-grid">{inputs.food}{count > 1 && inputs.night}</div>
    {count > 1 && <details data-cost-nights>
      <summary>{say('Individual nights')}{custom > 0 && <span> · {custom === 1 ? say('1 custom price') : say('%1 custom prices', custom)}</span>}</summary>
      <p class="muted">{say('Leave blank to use the usual rate. Enter 0 for a free night.')}</p>
      <div class="cost-grid">{nights}</div>
    </details>}
    <details data-cost-more>
      <summary>{say('More costs')}{more > 0 && <span> · {money(lang, currency)(more)}</span>}</summary>
      <div class="cost-grid">{inputs.daily}{inputs.travel}{inputs.extra}</div>
    </details>
    {invalid ? <p id="cost-invalid" class="field-problem" role="alert">{say('Enter up to 8 digits and 2 decimal places.')}</p>
      : <Overview data={{ plan, expenses: data.expenses }} count={count} say={say} lang={lang} />}
    <div class="row">
      <button class="btn btn-primary" type="submit" disabled={invalid}>{say('Save plan')}</button>
      <button class="btn" type="button" onClick={close}>{say('Cancel')}</button>
    </div>
  </form>;
}

function ExpenseForm({ props, before }: { props: Editor; before?: Expense }) {
  const { data, say, lang, count, save, close } = props;
  const [currency] = useState(data.plan.currency);
  const [amount, setAmount] = useState(input(before?.amount ?? null, lang));
  const [day, selectDay] = useState(() => {
    if (before && !before.outside && before.day <= count) return before.day;
    const { current } = travel(props.trip, props.today);
    if (current >= 0 && current < count) return current + 1;
    return 1;
  });
  const [kind, select] = useState<Expense['kind']>(before?.kind ?? 'food');
  const [note, write] = useState(before?.note ?? '');
  const [confirm, ask] = useState(false);
  const value = cents(amount);
  const bad = !value && amount !== '';
  const paid = data.expenses.reduce((sum, e) => sum + (!e.outside && e.day === day && e.id !== before?.id ? e.amount : 0), 0);
  const left = data.plan.limit === null ? null : data.plan.limit - paid - (value ?? 0);
  return <form data-expense-form onSubmit={(e) => {
    e.preventDefault();
    if (!value || confirm) return;
    const expense = { amount: value, day, kind, note };
    save(before ? { type: 'edit', before, expense } : { type: 'add', expense, currency });
  }}>
    <h3>{say(before ? 'Edit expense' : 'Add expense')}</h3>
    <div class="cost-grid">
      <div class="field">
        <label for="expense-value">{say('Amount (%1)', currency)}</label>
        <input id="expense-value" type="text" inputMode="decimal" value={amount} aria-invalid={bad || undefined}
          aria-describedby={bad ? 'expense-invalid' : undefined} onInput={(e) => setAmount(e.currentTarget.value)} />
        {bad && <p id="expense-invalid" role="alert" class="field-problem">{say(value === 0 ? 'Enter an amount above zero.' : 'Enter up to 8 digits and 2 decimal places.')}</p>}
      </div>
      {count > 1 && <div class="field">
        <label for="expense-day">{say(props.trip.journey?.days ? 'Travel day' : 'Stage')}</label>
        <select id="expense-day" class="btn" value={day} onChange={(e) => selectDay(Number(e.currentTarget.value))}>
          {Array.from({ length: count }, (_, i) => <option key={i} value={i + 1}>{stage(props, i + 1)}</option>)}
        </select>
      </div>}
      <div class="field">
        <label for="expense-kind">{say('Category')}</label>
        <select id="expense-kind" class="btn" value={kind} onChange={(e) => select(e.currentTarget.value as Expense['kind'])}>
          {categories.map((k) => <option key={k} value={k}>{say(kinds[k])}</option>)}
        </select>
      </div>
      <div class="field">
        <label for="expense-note">{say('Note (optional)')}</label>
        <input id="expense-note" type="text" maxLength={NOTE_LIMIT} value={note} onInput={(e) => write(e.currentTarget.value)} />
      </div>
    </div>
    {!bad && left !== null && !confirm && <p role="status" class={left < 0 ? 'cost-over' : 'cost-left'}>
      {say(left < 0 ? 'Over daily budget' : 'Daily budget left')} · {money(lang, currency)(Math.abs(left))}
    </p>}
    {before && confirm ? <>
      <p>{say('Remove expense?')}</p>
      <div class="row"><button type="button" class="btn" onClick={() => ask(false)}>{say('Keep expense')}</button>
        <button type="button" class="btn" onClick={() => save({ type: 'remove', before })}>{say('Delete expense')}</button></div>
    </> : <div class="row">
      <button class="btn btn-primary" type="submit" disabled={!value}>{say('Save expense')}</button>
      <button class="btn" type="button" onClick={close}>{say('Cancel')}</button>
      {before && <button class="btn linky" type="button" onClick={() => ask(true)}>{say('Delete expense')}</button>}
    </div>}
  </form>;
}

function Summary({ props, open }: { props: Editor; open: (mode: Mode) => void }) {
  const { data, count, lang, say } = props;
  const { days, fixed, unassigned, planned } = costsOf(data, count);
  const paid = data.expenses.length > 0;
  const show = money(lang, data.plan.currency);
  return <>
    <Overview {...props} />
    <div class="row">
      {data.expenses.length < MAX_EXPENSES
        ? <button class="btn btn-primary" type="button" onClick={() => open('add')}>{say('Add expense')}</button>
        : <p>{say('Expense limit reached.')}</p>}
      <button class="btn" type="button" onClick={() => open('plan')}>
        {say(planned === null && data.plan.limit === null ? 'Plan costs' : 'Edit plan')}
      </button>
    </div>
    {(planned !== null || paid) && <details data-cost-stages>
      <summary>{say(props.trip.journey?.days ? 'Costs by day' : 'Costs by stage')}</summary>
      <table>
        <thead><tr><th>{say(props.trip.journey?.days ? 'Travel day' : 'Stage')}</th><th>{say('Planned')}</th><th>{say('Paid')}</th></tr></thead>
        <tbody>
          {days.map((d) => <tr key={d.day}>
            <th scope="row">{say('Day %1', d.day)}<span class="muted">{dateOf(props, d.day)}</span></th>
            <td>{planned === null ? '–' : show(d.planned)}</td><td>{d.spent ? show(d.spent) : '–'}</td>
          </tr>)}
          {fixed > 0 && <tr><th scope="row">{say('One-off costs')}</th><td>{show(fixed)}</td><td>–</td></tr>}
          {unassigned > 0 && <tr><th scope="row">{say('Previous stage')}</th><td>–</td><td>{show(unassigned)}</td></tr>}
        </tbody>
      </table>
    </details>}
    {paid && <>
      <h3>{say('Expenses')}</h3>
      {planned !== null && <p class="muted">{say('Expenses are tracked separately from your estimate.')}</p>}
      <ul class="expense-list">
        {[...data.expenses].reverse().map((x) => <li key={x.id}>
          <div>
            <b>{x.note || say(kinds[x.kind])}</b>
            <span class="muted">{x.outside ? (x.outside.startsWith('@') ? say('Previous stage') : x.outside) : x.day <= count ? stage(props, x.day) : say('Previous stage')}{x.note && ' · ' + say(kinds[x.kind])}</span>
          </div>
          <div class="cost-pair">
            <strong>{show(x.amount)}</strong>
            <button type="button" class="btn" onClick={() => open(x)}>{say('Edit')}</button>
          </div>
        </li>)}
      </ul>
    </>}
  </>;
}

export function TripBudget(props: Props) {
  const { trip, say } = props;
  const count = travel(trip).count;
  const [data, setData] = useState<Budget | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [failed, fail] = useState(false);
  const [problem, warn] = useState('');
  const [busy, saving] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const revision = useRef(0);
  useEffect(() => {
    let current = true;
    const at = revision.current;
    void readBudget(trip).then((budget) => {
      if (!current || at !== revision.current) return;
      setData(budget);
      fail(false);
      setMode((prior) => prior ?? (budget.expenses.length || budget.plan.limit !== null || costsOf(budget, count).planned !== null ? 'summary' : 'plan'));
    }, () => { if (current) fail(true); });
    return () => { current = false; };
  }, [trip, count]);
  if (failed) return <p role="alert">{say('Could not read the trip costs. Reopen the trip.')}</p>;
  if (!data || !mode) return <p role="status">{say('Loading trip costs…')}</p>;
  const open = (next: Mode) => {
    warn('');
    setMode(next);
    panel.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: 'start' });
  };
  const close = () => open('summary');
  const save = (edit: BudgetEdit) => {
    if (busy) return;
    saving(true);
    void editBudget(trip, edit).then((budget) => {
      recapRevision.value++;
      revision.current++;
      saving(false);
      setData(budget);
      close();
    }, (error) => {
      saving(false);
      warn(error instanceof NewerDataError ? 'Your budget changed. Reopen the trip and try again.' : 'Could not save your costs. Try again.');
    });
  };
  const editor = { ...props, save, close, count, data };
  return <div class="trip-budget" ref={panel} tabIndex={-1}>
    <p class="cost-length">{count === 1 ? say('1 stage') : say(trip.journey?.days ? '%1 travel days' : '%1 stages', count) + ' · ' + (count === 2 ? say('1 night') : say('%1 nights', count - 1))}</p>
    {mode === 'summary' && data.plan.limit !== null && <p>{say('Daily budget')} · {money(props.lang, data.plan.currency)(data.plan.limit)}</p>}
    <fieldset disabled={busy}>
      {mode === 'summary' ? <Summary props={editor} open={open} /> : mode === 'plan' ? <PlanForm {...editor} />
        : <ExpenseForm props={editor} before={mode === 'add' ? undefined : mode} />}
    </fieldset>
    {problem && <p role="alert" class="field-problem">{say(problem)}</p>}
  </div>;
}
