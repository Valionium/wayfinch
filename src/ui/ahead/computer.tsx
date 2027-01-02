import type { ComponentChildren } from 'preact';
import { useAwake, type Awake } from '../awake.ts';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { CardName } from '../../core/screen/screen.ts';
import { W, showKm } from '../../core/wording/en.ts';
import { FinchButton } from '../finch/button.tsx';
import { fillText, useGermanTripText } from '../language.ts';
import type { AheadTrip } from './actions.ts';
import './computer.css';

export function BikeComputer({ v, close, open, children }: {
  v: AheadTrip; close: () => void; open: (card: CardName | 'emergency') => void; children: ComponentChildren;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const guide = useRef<HTMLDivElement>(null);
  const [following, follow] = useState(false);
  const german = useGermanTripText();
  const say = german?.say ?? fillText;
  const [hold, keep] = useState(false);
  const [status, report] = useState<Awake>('off');
  const data = useMemo(() => v.computer?.(), [v.computer]);
  useLayoutEffect(() => { box.current?.showModal(); }, []);
  const nav = v.navigation;
  useLayoutEffect(() => {
    const root = guide.current;
    if (!following || !root || !nav) return;
    const url = '/tools/navigation/guide.js';
    let active = true;
    let dispose: (() => void) | undefined;
    void import(/* @vite-ignore */ url).then((tool: typeof import('../../tools/navigation/guide.ts')) => {
      if (active) dispose = tool.mount(root, nav, !!german);
    }).catch(() => { if (active) root.textContent = german ? 'Navigation nicht verfügbar' : 'Navigation unavailable'; });
    return () => { active = false; dispose?.(); };
  }, [following, nav?.route.id, nav?.route.hash, !!german]);

  useAwake(hold, state => {
    report(state);
    if (state !== 'on') keep(false);
  });

  const jump = (name: CardName | 'emergency') => {
    box.current?.close();
    close();
    open(name);
  };
  const distance = (n: number | null) => n === null ? '—' : (german ? showKm(n).replace('.', ',') : showKm(n)) + ' km';
  const position = german && v.readout ? german.positionLine(v.readout) : v.screen.positionLine;
  const weather = v.screen.cards.weather;
  return <dialog data-computer ref={box} onClose={close} aria-label={say('Bike computer')} lang={german ? 'de' : 'en'}>
    <header>
      <button class="btn ah-emergency-link" type="button" onClick={() => jump('emergency')}>{say(W.appAheadChipEmergency)}</button>
      {nav && <button class="btn bc-guide" type="button" disabled={v.position.kind === 'watching'}
        onClick={() => follow(!following)}>{following ? german ? 'Tacho' : 'Overview' : 'Navigation'}</button>}
      <button class="btn" type="button" onClick={() => box.current?.close()}>{say('Close')}</button>
    </header>
    {following ? <div data-guidance ref={guide} /> : data ? <>
      <div class="bc-main">
        <b>{data.stage && say('Stage %1', data.stage) + ' / ' + data.total} · {data.time}</b>
        <strong data-remaining>{distance(data.km)}</strong>
        <span>{say('To stage finish')}</span>
        <div class="bc-stats">
          <span>{say('Ascent')}<b>{data.up === null ? '—' : data.up + ' m'}</b></span>
          <span>{say('Time left')}<b>{data.minutes == null ? '—' : Math.floor(data.minutes / 60) + ' h ' + String(data.minutes % 60).padStart(2, '0')}</b></span>
          <span>{say('ETA')}<b>{data.arrival ? '~' + data.arrival : '—'}</b></span>
        </div>
      </div>
      <p class="bc-position">{position || say('From stage start') + (data.start ? ' · ' + data.start : '')}</p>
      <div class="bc-stops">
        <button class="btn" type="button" onClick={() => jump('water')}>{say('Water')}<b>{distance(data.water)}</b></button>
        <button class="btn" type="button" onClick={() => jump('food')}>{say('Grocery stop')}<b>{distance(data.shop)}</b></button>
      </div>
      <button class="btn bc-sky" type="button" data-alert={weather.status} onClick={() => jump('weather')}>
        {weather.freshness.stale && say(W.weatherStale) + ' · '}{german?.headline('weather', v) ?? weather.title}
      </button>
    </> : <p>{say('No active stage.')}</p>}
    {!following && children}
    <footer><FinchButton />
      {navigator.wakeLock && <button class="btn" type="button" aria-pressed={status === 'on'} aria-busy={hold && status !== 'on'}
        onClick={() => { report('off'); keep(!hold); }}>{say('Keep screen on')}</button>}
    </footer>
    {status === 'failed' && <p role="status">{say('Screen lock unavailable')}</p>}
  </dialog>;
}
