import { useEffect, useRef, useState } from 'preact/hooks';
import { streetCells, streetPlan, type Roads, type StreetPlan } from '../../core/route/street-map.ts';
import type { Route } from '../../core/types.ts';
import { checkStreets, streetTile } from '../../data/street-map.ts';
import { streetStore } from '../../store/street-map.ts';
import type { Translate } from '../language.ts';
import type { RouteView } from './map-view.ts';

type Props = { day: number; route: Route; view: RouteView; say: Translate; online: boolean; streets: boolean };
type Pack = { plan: StreetPlan; saved: boolean; done: number; roads?: Roads };

export function StreetDownload({ day, route, view, say, online, streets }: Props) {
  const [pack, setPack] = useState<Pack>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(!!day);
  const [hidden, hide] = useState(false);
  const current = useRef<AbortController | undefined>(undefined);
  const store = streetStore(route, day);

  // Only an explicit check asks for the regional catalogue. Reopening the
  // map (even when online) reads the saved plan and local cells exclusively.
  async function run(action: 'open' | 'check' | 'save' | 'remove') {
    current.current?.abort();
    const job = current.current = new AbortController();
    const { signal } = job;
    setBusy(true);
    setMessage('');
    try {
      if (action === 'remove') {
        await store.remove();
        setPack(undefined);
        hide(false);
        return;
      }
      const keys = streetCells(route.points);
      // Samples are at most a quarter cell apart. Half that step covers
      // even a short corner crossing between two samples.
      const track = streetCells(route.points, .125);
      if (action === 'check') {
        const plan = keys.length ? await checkStreets(keys, signal, track) : undefined;
        if (plan) setPack({ plan, saved: false, done: 0 });
        else setMessage(say('No offline streets for this stage. Your track and stops still work.'));
        return;
      }
      if (action === 'save' && pack && !pack.saved) await store.start(pack.plan);
      const saved = await store.read();
      if (!saved) { setPack(undefined); return; }
      const plan = streetPlan(saved.plan, keys, track);
      if (!plan || plan.bytes !== saved.plan.bytes) {
        setMessage(say('This map no longer matches the stage. Delete it and check again.'));
        setPack({ plan: saved.plan, saved: true, done: -1 });
        return;
      }
      const roads: Roads = [[], [], [], []];
      let done = 0;
      const progress = () => setPack({ plan, saved: true, done, roads: done === plan.bytes ? roads : undefined });
      progress();
      // Check cached cells first. Count only complete, verified downloads.
      for (const local of [true, false]) {
        if (!local && action !== 'save') break;
        for (const key of keys.filter(k => !!saved.tiles[k] === local)) {
          signal.throwIfAborted();
          try {
            const tile = await streetTile(plan, key, signal, saved.tiles[key]);
            signal.throwIfAborted();
            if (!local) await store.save(plan, key, tile.bytes);
            tile.roads.forEach((lines, i) => roads[i]!.push(...lines));
            done += tile.bytes.length;
            if (!local) progress();
          } catch (error) {
            if (!local || signal.aborted) throw error;
            delete saved.tiles[key];
          }
        }
        if (local) progress();
      }
    } catch (error) {
      if (!signal.aborted) setMessage((error as Error).name === 'QuotaExceededError'
        ? say('Storage full. Free up space and resume.')
        : say('Could not load streets. Try again. Your track is still available.'));
    } finally {
      if (current.current === job) setBusy(false);
    }
  }
  useEffect(() => {
    if (day) void run('open');
    return () => current.current?.abort();
  }, []);
  useEffect(() => { view.roads(!hidden && !streets ? pack?.roads : undefined); }, [view, pack?.roads, streets, hidden]);

  return <details class="wf-street-pack">
    <summary>{say('Offline streets')} · {pack?.roads ? say('Saved') : pack?.saved ? say('Incomplete') : day ? say('Stage %1', day) : say('Choose a stage')}</summary>
    {!day ? <small>{say('Choose a stage above to save its street map.')}</small> : <>
      {pack && pack.done >= 0 && <small>{pack.plan.date} · {say('%1 bytes', pack.plan.bytes)}</small>}
      <small>{pack?.roads ? say('Orange · main roads. Grey · streets. Brown · paths. Check access locally.')
        : say('Checking and saving share approximate map areas with Wayfinch. Your GPX stays here.')}</small>
      {message && <small role="status">{message}</small>}
      {busy && pack && <progress aria-label={say('Offline streets')} value={pack.done} max={pack.plan.bytes} />}
      {busy ? <button type="button" onClick={() => current.current?.abort()}>{say('Cancel')}</button>
        : !pack ? <button type="button" class="btn" disabled={!online} onClick={() => void run('check')}>{say('Check availability')}</button>
        : pack.roads ? <button type="button" class="btn" disabled={streets} onClick={() => hide(!hidden)}>
          {say(hidden ? 'Show saved map' : 'Hide saved map')}</button>
        : pack.done >= 0 && <button type="button" class="btn btn-primary" disabled={!online} onClick={() => void run('save')}>
          {say(pack.saved ? 'Resume · %1 bytes' : 'Save · %1 bytes', pack.plan.bytes - pack.done)}</button>}
      {!busy && pack?.saved && <button type="button" class="btn linky" onClick={() => void run('remove')}>{say('Delete street map')}</button>}
    </>}
  </details>;
}
