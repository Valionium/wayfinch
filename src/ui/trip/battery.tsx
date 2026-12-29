import { travel } from '../../core/route/travel.ts';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { batteryAt, batteryPlan, limits, observedRate, rideRange, type BatteryPlan, type Charge } from '../../core/route/ebike.ts';
import { effortProfile } from '../../core/route/stages.ts';
import { stopsInOrder } from '../../core/route/stop-order.ts';
import type { Trip } from '../../core/types.ts';
import { readBattery, saveBattery } from '../../store/trip-library.ts';
import { readProfile } from '../../store/profile.ts';
import { bikeSource } from '../bike/live.ts';
import type { LocalizedWords } from '../language.ts';
import { duration } from './tour-check.tsx';
import './journal.css';
import './battery.css';

type Props = LocalizedWords & { trip: Trip };
type Field = keyof typeof limits;
type Draft = Record<Field, string> & { stops: Charge[] };
const names = { wh: 'Battery (Wh)', start: 'Start (%)', spare: 'Full spare (Wh)', reserve: 'Reserve (%)',
  mass: 'You and bike (kg)', bags: 'Luggage (kg)', rate: 'Tour on flat ground (Wh/km)', temp: 'Outside (°C)', watts: 'Net charging power (W)' };
const modes = ['Eco', 'Tour', 'Power'];
const parse = (s: string) => /^-?\d+([.,]\d+)?$/.test(s) ? Number(s.replace(',', '.')) : NaN;

export function Battery({ trip, lang, say }: Props) {
  const { route } = trip;
  const length = route.lengthKm;
  const [base, setBase] = useState<BatteryPlan>();
  const [saved, remember] = useState<BatteryPlan | null>(null);
  const [d, edit] = useState<Draft>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [note, tell] = useState('');
  const [confirm, ask] = useState(false);
  const [km, place] = useState('');
  const [minutes, pause] = useState('60');
  const [ride, measure] = useState({ ridden: '', up: '', spent: '' });
  const [probe, move] = useState(0);
  const profile = useMemo(() => effortProfile(route), [route]);
  const sites = useMemo(() => stopsInOrder(route, 0).filter(s => s.pass && s.pass.km > 0 && s.pass.km < length), [route]);
  const decimal = (n: number) => String(n).replace('.', lang === 'de' ? ',' : '.');
  const distance = (n: number) => decimal(Math.round(n * 10) / 10) + ' km';
  const percent = (n: number | null) => n === null ? say('Out of range') : Math.floor(n + 1e-8) + '%';
  const draft = (p: BatteryPlan) => ({ ...Object.fromEntries(Object.keys(limits).map(k => [k, decimal(p[k as Field])])), stops: p.stops }) as Draft;
  const clear = (p: BatteryPlan) => ({ ...draft(p), wh: '' });

  useEffect(() => {
    let live = true;
    const { bike, summary } = bikeSource.value;
    const weight = summary && !('empty' in summary) && summary.bikeId === (bike?.id ?? null) ? summary.weight : null;
    void Promise.all([readProfile(), readBattery(trip)]).then(([p, previous]) => {
      if (!live) return;
      const defaults = { wh: 0, start: 100, spare: 0, reserve: 15, rate: 6, temp: 20, mode: 1, watts: 80, stops: [],
        mass: Math.round(((p.weightKg ?? 75) + (bike?.pressure.bikeKg ?? weight?.bikeKg ?? 25)) * 10) / 10,
        bags: Math.round(((weight?.carriedKg ?? 0) + (weight?.emptyLuggageKg ?? 0)) * 10) / 10 };
      setBase(defaults); remember(previous); edit(previous ? draft(previous) : clear(defaults));
    }, () => { if (live) fail(say('Could not open the battery plan. Reload this trip.')); });
    return () => { live = false; };
  }, []);

  if (!d || !base) return error ? <p role="alert">{error}</p> : null;
  const update = (patch: Partial<Draft>) => { edit({ ...d, ...patch }); tell(''); fail(''); ask(false); };
  const numbers = Object.fromEntries(Object.keys(limits).map(k => [k, parse(d[k as Field])]));
  const plan = batteryPlan({ ...numbers, stops: d.stops }, length);
  const measured = plan && observedRate(plan, parse(ride.ridden), parse(ride.up), parse(ride.spent));
  const variants = plan && modes.map((_, mode) => rideRange(route, { ...plan, mode }, profile));
  const result = variants?.[Number(d.mode)];
  const field = (key: keyof typeof names) => {
    const [min, max] = limits[key];
    const valid = numbers[key]! >= min && numbers[key]! <= max;
    return <label>{say(names[key])}
      <input name={key} type="text" inputMode={key === 'temp' ? 'text' : 'decimal'} value={d[key]}
        aria-invalid={!valid && !!d[key]} onInput={e => update({ [key]: e.currentTarget.value })} />
      {!valid && (!!d[key] || key !== 'wh') && <small>{say('Enter %1 to %2.', min, max)}</small>}
    </label>;
  };
  const stop = { km: parse(km), min: parse(minutes) };
  const added = [...d.stops, stop].sort((a, b) => a.km - b.km);
  const validStop = batteryPlan({ ...base, wh: 500, stops: added }, length);
  const options = route.stages.slice(0, -1).map(s => ({ name: say('Day %1', travel(trip).number(s.day)), km: s.endKm }))
    .concat(sites.map(s => ({ name: s.stop.name || say('Unnamed stop'), km: s.pass!.km })));
  const save = async (after: BatteryPlan | null) => {
    wait(true); fail(''); tell('');
    try {
      await saveBattery(trip, saved, after);
      remember(after); ask(false);
      if (!after) { edit(clear(base)); place(''); }
      tell(say(after ? 'Battery plan saved for this trip.' : 'Battery plan removed.'));
    } catch { fail(say('Could not save. Reload the trip and check your changes.')); }
    finally { wait(false); }
  };
  const heights = profile.samples.map(s => s.elev ?? 0);
  const min = Math.min(...heights), span = Math.max(...heights) - min;
  const x = (n: number) => Math.round(n / length * 3000) / 10;
  return <div class="journal battery">
    <fieldset disabled={busy}>
      <div class="journal-length">{field('wh')}{field('start')}</div>
      {!d.wh && <p>{say('Enter the usable capacity in watt-hours. Check the starting charge on your display.')}</p>}
      <div role="group" aria-label={say('Motor assistance')} class="eb-modes">{modes.map((mode, i) =>
        <button class={'btn' + (Number(d.mode) === i ? ' btn-primary' : '')} type="button" aria-pressed={Number(d.mode) === i}
          onClick={() => update({ mode: String(i) })}><b>{mode}</b>{variants && <span>{distance(Math.floor(variants[i]!.range * 10) / 10)}</span>}</button>)}</div>
      {plan && result && <>
        <small>{say('To %1% reserve without charging. Beyond the finish we assume similar terrain.', plan.reserve)}</small>
        <div class={'eb-card' + (result.low !== null ? ' eb-low' : '')} aria-live="polite" data-energy>
          <dl><div><dt>{say('At the finish')}</dt><dd>{percent(result.end)}</dd></div>
            <div><dt>{say('Energy needed')}</dt><dd>{Math.ceil(result.used)} Wh</dd></div></dl>
          {result.empty !== null ? <b>{say('Empty near km %1. Plan an earlier charge.', decimal(Math.floor(result.empty * 10) / 10))}</b>
            : result.low !== null ? <b>{say('Below reserve from km %1.', decimal(Math.floor(result.low * 10) / 10))}</b>
            : <b>{say('Within the planned reserve limit.')}</b>}
          {result.empty !== null && result.low !== null && plan.reserve > 0 &&
            <p>{say('Reserve reached near km %1.', decimal(Math.floor(result.low * 10) / 10))}</p>}
          {result.fallback && <p class="notice">{say(result.fallback === 'missing-climbing'
            ? 'Ascent unknown. Distance only may overestimate your range.' : 'Total climbing is spread evenly. The battery may run low earlier.')}</p>}
          <p class="muted">{say('Estimate only. Check the bike display and the charging options.')}</p>
        </div>
      </>}
      <details>
        <summary class="btn linky">{say('Weight, weather and spare battery')}</summary>
        <p>{say('Check the suggested values. Missing weights default to 75 kg for you, 25 kg for the bike and no luggage.')}</p>
        <div class="journal-length">{field('mass')}{field('bags')}{field('temp')}{field('reserve')}</div>
        {field('spare')}
        <p>{say('Use 0 for no spare. Percentages on the route refer to both batteries combined.')}</p>
        <details data-reference>
          <summary class="btn linky">{say('Use a previous ride')}</summary>
          <p>{say('Same battery, luggage, temperature and mode. No charging or battery swaps. From 90% to 30% means 60% used.')}</p>
          {(['ridden', 'up', 'spent'] as const).map((k, i) => <label>{say(['Ridden (km)', 'Ascent (m)', 'Battery used (%)'][i]!)}
            <input name={k} inputMode="decimal" value={ride[k]} onInput={e => measure({ ...ride, [k]: e.currentTarget.value })} /></label>)}
          <button type="button" class="btn" disabled={!measured} onClick={() => {
            if (measured) { update({ rate: decimal(measured) }); measure({ ridden: '', up: '', spent: '' }); }
          }}>{say('Use calculated consumption')}</button>
          {!measured && ride.ridden && ride.up && ride.spent && <p role="alert">{say('Check the ride figures and battery settings.')}</p>}
        </details>
        {field('rate')}
        <p class="muted">{say('Use your measured Tour consumption on level ground at 100 kg total. The default is 6 Wh/km. Eco and Power use 70% and 140% of that rate.')}</p>
      </details>
      <details data-charge>
        <summary class="btn linky">{say('Charging stops (%1)', d.stops.length)}</summary>
        <p>{say('Add only places where you can charge. No automatic overnight charging.')}</p>
        {field('watts')}
        <p class="muted">{say('Use average power reaching the battery. Charging may slow down near full.')}</p>
        {options.length > 0 && <label>{say('Stage end or GPX point (unverified)')}
          <select class="btn" value="" onChange={e => { if (e.currentTarget.value) place(decimal(Number(e.currentTarget.value))); e.currentTarget.value = ''; }}>
            <option value="">{say('Choose a location')}</option>
            {options.map(o => <option value={o.km}>{o.name} · {distance(o.km)}</option>)}
          </select></label>}
        <div class="journal-length">
          <label>{say('Route km')}<input name="km" inputMode="decimal" value={km} onInput={e => place(e.currentTarget.value)} /></label>
          <label>{say('Minutes')}<input name="minutes" inputMode="numeric" value={minutes} onInput={e => pause(e.currentTarget.value)} /></label>
        </div>
        {km && !validStop && <p role="alert">{say('Choose a new point before the finish and 1 to 1440 whole minutes. Up to 31 stops.')}</p>}
        <button class="btn" type="button" disabled={!validStop} onClick={() => { update({ stops: added }); place(''); }}>{say('Add charging stop')}</button>
        {d.stops.map((s, i) => <div class="eb-row">
          <span>{distance(s.km)} · {duration(s.min, say)}<br />
            {result && (result.charges[i] == null ? say('Out of range') : '+ ' + Math.floor(result.charges[i]!) + ' Wh')}</span>
          <button type="button" class="btn linky" onClick={() => update({ stops: d.stops.filter(v => v !== s) })}>{say('Remove')}</button>
        </div>)}
        {!!d.stops.length && <p>{say('Planned charging time · %1', duration(d.stops.reduce((a, s) => a + s.min, 0), say))}</p>}
      </details>
      {plan && result && <details data-battery-profile>
        <summary class="btn linky">{say('Battery along the route')}</summary>
        <svg viewBox="0 -2 300 104" aria-hidden="true">
          {span > 0 && !profile.fallback && <polygon fill="var(--muted)" opacity=".18"
            points={'0,100 ' + result.curve.map(p => x(p.km) + ',' + (100 - 90 * (p.elev! - min) / span)).join(' ') + ' 300,100'} />}
          <path stroke="currentColor" stroke-dasharray="4 4" d={'M0 ' + (100 - plan.reserve) + 'H300'} />
          <polyline stroke="var(--sage)" stroke-width="2.5" fill="none" points={result.curve.map(p => x(p.km) + ',' + (100 - p.pct)).join(' ')} />
          <path stroke="currentColor" d={'M' + x(probe) + ' 0v100'} />
        </svg>
        <label>{say('Battery at %1', distance(probe))} · {result.empty !== null && probe > result.empty ? say('Out of range') : percent(batteryAt(result.curve, probe))}
          <input type="range" min="0" max={length} step="any" value={probe} onInput={e => move(e.currentTarget.valueAsNumber)} /></label>
        <small>{say('Dashed line = reserve. Stage values are before charging.')}</small>
        {result.days.map((n, i) => <div class="eb-row"><span>{say('Day %1', travel(trip).number(i + 1))} · {distance(route.stages[i]!.endKm)}</span><b>{percent(n)}</b></div>)}
      </details>}
      {!plan && d.wh && <p role="alert">{say('Check the battery and weight settings.')}</p>}
      <div class="row"><button type="button" class="btn btn-primary" disabled={!plan} onClick={() => plan && void save(plan)}>{say('Save battery plan')}</button>
        {saved && <button type="button" class="btn linky" onClick={() => confirm ? void save(null) : ask(true)}>{say(confirm ? 'Confirm removal' : 'Remove')}</button>}</div>
    </fieldset>
    {error && <p role="alert">{error}</p>}
    {note && <p role="status">{note}</p>}
  </div>;
}
