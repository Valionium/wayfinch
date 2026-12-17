import { useEffect, useState } from 'preact/hooks';
import { confirmCarry, readCarry, type Carry } from '../store/carry.ts';
import { selectedLitres } from '../store/carry-state.ts';
import { onChanged } from '../store/changed.ts';
import type { LocalizedWords } from './language.ts';
import './carry-check.css';

const places = { st: 'Seat tube', dt: 'Down tube', un: 'Under the down tube', extra: 'Extra water in bags', profile: 'Profile' };

function Bottles({ plan, say, lang, profile }: LocalizedWords & { plan: Carry; profile: boolean }) {
  const [edit, setEdit] = useState(plan.pending);
  const [slots, setSlots] = useState(plan.slots ?? []);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const litres = (n: number) => (lang === 'de' ? String(n).replace('.', ',') : String(n)) + ' L';
  const source = say(plan.manual ? 'Profile' : 'Bag planner');
  const total = selectedLitres(plan.options, slots);
  const save = async () => {
    setBusy(true);
    try {
      if (await confirmCarry(plan, slots)) { setEdit(false); setFailed(false); }
      else setFailed(true);
    } catch { setFailed(true); }
    finally { setBusy(false); }
  };
  if (plan.invalid) return <p role="status">{say('Bottle details incomplete. Check your bag plan.')}</p>;
  if (!plan.options.length) return profile ? <p>{say('No bottles in the plan. Enter your capacity above.')}</p>
    : <a class="btn" href="#/you">{say('Enter bottle capacity in You')}</a>;
  if (!edit) return (
    <button class="btn" type="button" onClick={() => setEdit(true)}>
      {source} · {say('%1 reachable · Change', litres(plan.capacity ?? 0))}
    </button>
  );
  return (
    <fieldset disabled={busy}>
      <legend>{say(plan.manual ? 'Still the right capacity?' : 'Which bottles can you reach?')}</legend>
      <p class="muted">{plan.pending && plan.previous ? say('Packing changed') : source} · {say('Enter water on hand separately.')}</p>
      {!plan.manual && plan.profileL ? <p>{say('Profile value %1 is not used.', litres(plan.profileL))}</p> : null}
      {plan.options.map(({ slot, litres: amount }) => (
        <label key={slot}>
          <input type="checkbox" checked={slots.includes(slot)} onChange={(e) => {
            setSlots(e.currentTarget.checked ? [...slots, slot] : slots.filter((s) => s !== slot));
          }} />
          <span>{say(places[slot])}</span><strong>{litres(amount)}</strong>
        </label>
      ))}
      <button type="button" class={total ? 'btn btn-primary' : 'btn'} onClick={() => void save()}>
        {total ? say('Confirm %1', litres(total)) : say('None reachable')}
      </button>
      {!plan.pending && <button class="btn" type="button" onClick={() => {
        setSlots(plan.slots ?? []); setEdit(false);
      }}>{say('Cancel')}</button>}
      {failed && <p role="alert">{say('Not saved. Check your bag plan and try again.')}</p>}
    </fieldset>
  );
}

/** Re-read on a return from packing, an edit in another tab, or a profile edit in You. */
export function CarryCheck({ say, lang, profileL }: LocalizedWords & { profileL?: number | null }) {
  const [plan, setPlan] = useState<Carry | null>(null);
  useEffect(() => {
    let seq = 0;
    const load = () => {
      const n = ++seq;
      void readCarry().then((p) => { if (n === seq) setPlan(p); }, () => { if (n === seq) setPlan(null); });
    };
    load();
    const stop = onChanged((what) => { if (what === 'profile' || what === 'all') load(); });
    return () => { seq++; stop(); };
  }, [profileL]);
  return plan?.visible ? <div data-carry-check lang={lang}>
    <Bottles key={JSON.stringify([plan.layout, plan.slots])} plan={plan} profile={profileL !== undefined} say={say} lang={lang} />
  </div> : null;
}
