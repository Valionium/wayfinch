import { travel } from '../../core/route/travel.ts';
import { useEffect, useState } from 'preact/hooks';
import { foodPlan, provisions, type FoodPlan } from '../../core/route/meals.ts';
import { cents } from '../../core/route/trip-budget.ts';
import type { RouteStop } from '../../core/screen/route-stops.ts';
import type { Trip } from '../../core/types.ts';
import { readFood, readGroup, saveFood } from '../../store/trip-library.ts';
import type { LocalizedWords } from '../language.ts';
import { duration } from './tour-check.tsx';
import './journal.css';
import './meals.css';

type Props = LocalizedWords & { trip: Trip; stops?: RouteStop[] | null };
type Field = 'people' | 'interval' | 'fuel' | 'own' | 'out';
type Draft = Omit<FoodPlan, Field> & Record<Field, string>;

export function Meals({ trip, stops, say, lang }: Props) {
  const [saved, remember] = useState<FoodPlan | null>(null);
  const [draft, set] = useState<Draft>();
  const [active, select] = useState(0);
  const [km, place] = useState('');
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [note, tell] = useState('');
  const [confirm, ask] = useState(false);
  const { route } = trip;
  const decimal = (n: number) => String(n).replace('.', lang === 'de' ? ',' : '.');
  const distance = (n: number) => decimal(Math.round(n * 10) / 10) + ' km';
  const price = (n: number) => (n / 100).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { style: 'currency', currency: 'EUR' });
  const start = (p: FoodPlan | null, people = 1): Draft => p
    ? { ...p, people: String(p.people), interval: String(p.interval), fuel: String(p.fuel), own: decimal(p.own / 100), out: decimal(p.out / 100) }
    : { people: String(people), interval: '120', diet: 'plant', dinner: 'cook', own: '4', out: '15', fuel: '20', shops: [], checked: [] };
  useEffect(() => {
    let live = true;
    void Promise.all([readFood(trip), readGroup(trip)]).then(([p, g]) => {
      if (live) { remember(p); set(start(p, g?.riders.length)); }
    }, () => { if (live) fail(say('Could not open the shopping list. Reload the trip.')); });
    return () => { live = false; };
  }, []);
  if (!draft) return error ? <p role="alert">{error}</p> : null;
  const d = draft;
  const c = travel(trip);
  const overnight = c.count > 1;
  const update = (patch: Partial<Draft>, reset = true) => {
    set({ ...d, ...(reset ? { checked: [] } : {}), ...patch });
    fail(''); tell(''); ask(false);
  };
  const n = (s: string) => /^\d+$/.test(s) ? Number(s) : NaN;
  const plan = foodPlan({ ...d, people: n(d.people), interval: n(d.interval), fuel: n(d.fuel),
    own: cents(d.own), out: cents(d.out) }, route.lengthKm);
  const result = plan && provisions(route, plan, trip.journey);
  const block = result?.blocks[active];
  const next = /^\d+([.,]\d+)?$/.test(km) ? Number(km.replace(',', '.')) : NaN;
  const possible = next > 0 && next < route.lengthKm && !d.shops.includes(next) && d.shops.length < 31;
  const candidates = stops?.filter(s => s.kind === 'food' && s.km > 0 && s.km < route.lengthKm) ?? [];
  const shops = (values: number[]) => { select(0); place(''); update({ shops: values }); };
  async function save(change: FoodPlan | null) {
    wait(true); fail(''); tell('');
    try {
      await saveFood(trip, saved, change);
      remember(change); ask(false);
      if (!change) { set(start(null)); place(''); select(0); }
      tell(say(change ? 'Shopping list saved for this trip.' : 'Shopping list removed.'));
    } catch { fail(say('Could not save. Reload the trip and check your changes.')); }
    finally { wait(false); }
  }
  const input = (key: Field, label: string) => {
    const price = key === 'out' || key === 'own';
    return <label>{label}<input name={key} inputMode={price ? 'decimal' : 'numeric'} value={d[key]}
      onInput={e => update({ [key]: e.currentTarget.value }, !price)} /></label>;
  };
  const row = (key: string, name: string, grams: number) => <label key={key} class="food-item">
    <input type="checkbox" checked={d.checked.includes(key)}
      onChange={e => update({ checked: e.currentTarget.checked ? [...d.checked, key] : d.checked.filter(k => k !== key) }, false)} />
    <span>{name}</span><b>{grams} g</b>
  </label>;
  return <div class="journal meals">
    <fieldset disabled={busy}>
      <div class="journal-length">
        {input('people', say('People (1–30)'))}
        <label>{say('Food preference')}<select name="diet" value={d.diet} onChange={e => update({ diet: e.currentTarget.value as FoodPlan['diet'] })}>
          <option value="plant">{say('Plant-based')}</option><option value="veggie">{say('Vegetarian')}</option>
          <option value="mixed">{say('With fish')}</option>
        </select></label>
      </div>
      {overnight && <label>{say('Evening meal')}<select name="dinner" value={d.dinner}
        onChange={e => update({ dinner: e.currentTarget.value as FoodPlan['dinner'], fuel: n(d.fuel) <= 1000 ? d.fuel : '20' })}>
        <option value="cook">{say('Cook at camp')}</option><option value="cold">{say('No cooking')}</option>
        <option value="out">{say('Eat out')}</option>
      </select></label>}
      <details data-shops>
        <summary class="btn linky">{say('Shopping stops (%1)', d.shops.length)}</summary>
        <p>{say('Only add places where you can buy supplies. Check opening hours. A café may not sell groceries.')}</p>
        {!!candidates.length && <label>{say('Food stops along the route')}
          <select value="" onChange={e => { if (e.currentTarget.value) place(decimal(Number(e.currentTarget.value))); e.currentTarget.value = ''; }}>
            <option value="">{say('Choose a location')}</option>
            {candidates.map(s => <option value={s.km}>{distance(s.km)} · {s.spot?.name || s.label || say('Food stop')}</option>)}
          </select></label>}
        <label>{say('Route km')}<input name="km" inputMode="decimal" value={km} onInput={e => place(e.currentTarget.value)} /></label>
        {km && !possible && <p role="alert">{say('Choose a new point before the finish. Up to 31 stops.')}</p>}
        <button type="button" class="btn" disabled={!possible} onClick={() => shops([...d.shops, next].sort((a, b) => a - b))}>{say('Add shopping stop')}</button>
        {d.shops.map(v => <div class="food-stop"><b>{distance(v)}</b>
          <button type="button" class="btn linky" onClick={() => shops(d.shops.filter(s => s !== v))}>{say('Remove')}</button></div>)}
      </details>
      <details data-meal-settings>
        <summary class="btn linky">{say(overnight ? 'Portions, fuel and prices' : 'Adjust snack quantities')}</summary>
        <p>{say('A sample list for planning space and cost. Adjust the amounts for your group. Changes to the menu or stops clear the ticks.')}</p>
        {input('interval', say('One snack per person every 30–300 min'))}
        {overnight && <>
          {d.dinner === 'cook' && input('fuel', say('Fuel per group dinner (0–1000 g)'))}
          <div class="journal-length">{input('own', say('Your meal (€)'))}{input('out', say('Eat out (€)'))}</div>
          <small>{say('Estimated cost per person and evening. Your trip budget stays unchanged.')}</small>
        </>}
      </details>
      {result && plan && block ? <>
        {d.shops.length ? <label>{say('Buy for this section')}<select name="section" value={String(active)} onChange={e => select(Number(e.currentTarget.value))}>
          {result.blocks.map((b, i) => <option value={String(i)}>{trip.journey?.days && [say('Day %1', b.day), c.date(b.day - 1)].filter(Boolean).join(' · ') + ' · '}{distance(b.start)} – {distance(b.end)}</option>)}
        </select></label> : <strong>{say('Shopping for the whole trip')}</strong>}
        <dl aria-live="polite">
          <div><dt>{say('Food weight')}</dt><dd>{decimal(Math.ceil(block.grams / 10) / 100)} kg</dd></div>
          <div><dt>{say('Approx. volume')}</dt><dd>{decimal(Math.ceil(block.ml / 100) / 10)} L</dd></div>
        </dl>
        <div data-groceries>
          {block.items.map(i => row(i.key, say(i.name) + ' × ' + i.count, i.grams))}
          {!!block.fuel && row(block.fuelKey, say('Extra fuel'), block.fuel)}
          {!block.items.length && <p>{say('No planned portions in this section.')}</p>}
        </div>
        <small>{say('Approximate food quantities, without extra packaging or water. Save to keep your ticks.')}</small>
        <details data-menu>
          <summary class="btn linky">{say('Menu and riding days')}</summary>
          <p>{say('Lunch each day. Fill two wraps per person with %1.', say(plan.diet === 'plant' ? 'Hummus' : plan.diet === 'veggie' ? 'Cheese' : 'Tuna'))}</p>
          {result.days.length > 1 && <>
            <p>{say('After each night, mix oats and dried fruit with water for breakfast.')}</p>
            <p>{say(plan.dinner === 'cook' ? 'Dinner at camp. Prepare couscous as directed on the packet and mix in cooked beans.'
              : plan.dinner === 'cold' ? 'Dinner without a stove. Make a second portion of the lunch wraps.' : 'Dinner out. Check that the restaurant is open.')}</p>
            <p>{say('All dinners · self-catering %1 · eating out %2', price(result.own), price(result.out))}</p>
          </>}
          {result.days.map(day => <p class="food-stop">{say('Day %1', day.day)} · {day.startKm === day.endKm ? say('No ride planned') : duration(day.minutes, say) + ' · ' + say(day.snacks === 1 ? '1 snack' : '%1 snacks', day.snacks)}</p>)}
          <small>{say('Snacks follow the planned riding time, including climbs where known.')}</small>
        </details>
      </> : <p role="alert">{say('Check the number of people, intervals and prices. Use up to €1000 and two decimal places.')}</p>}
      <div class="row">
        <button type="button" class="btn btn-primary" disabled={!plan} onClick={() => plan && void save(plan)}>{say('Save shopping list')}</button>
        {saved && <button type="button" class="btn linky" onClick={() => confirm ? void save(null) : ask(true)}>{say(confirm ? 'Confirm removal' : 'Remove')}</button>}
      </div>
    </fieldset>
    {error && <p role="alert">{error}</p>}
    {note && <p role="status">{note}</p>}
  </div>;
}
