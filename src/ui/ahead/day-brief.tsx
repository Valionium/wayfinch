import type { VNode } from 'preact';
import { useState } from 'preact/hooks';
import { dayBrief } from '../../core/screen/day-brief.ts';
import type { CardName, Screen, ScreenParts } from '../../core/screen/screen.ts';
import { showKm, W } from '../../core/wording/en.ts';
import type { LocalizedWords } from '../language.ts';
import './day-brief.css';

type Props = {
  screen: Screen; parts: ScreenParts; copy: LocalizedWords; weather: VNode; open: (card: CardName) => void;
};

const key = 'wf:started-day';
export function DayBrief({ screen, parts, copy: { say, lang }, weather, open }: Props) {
  const [started, setStarted] = useState(() => {
    try { return sessionStorage.getItem(key); } catch { return null; }
  });
  const id = parts.stop.trip.route.id + '/' + screen.ride.date;
  const toggle = (start: boolean) => {
    setStarted(start ? id : null);
    try {
      if (start) sessionStorage.setItem(key, id);
      else sessionStorage.removeItem(key);
    } catch { /* The in-memory choice still works. */ }
    requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(start ? '[data-update-position]' : '[data-day-brief] h2');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ block: 'center' });
    });
  };
  let b;
  try { b = dayBrief(screen, parts); } catch { return weather; }
  if (!b) return weather;
  if (started === id) return (
    <div data-day-brief="folded">
      <button type="button" class="btn" lang={lang} onClick={() => toggle(false)}>{say('Show day plan')}</button>
      {weather}
    </div>
  );
  const km = (n: number) => lang === 'de' ? showKm(n).replace('.', ',') : showKm(n);
  const hint = (name: CardName, text: string, alert = false) => (
    <button class="ah-day-hint" type="button" data-alert={alert} onClick={() => open(name)}>
      {text}<span aria-hidden="true">›</span>
    </button>
  );
  const water = b.checkWater;
  const time = b.minutes && (b.minutes >= 60 ? W.stopSpanHours(Math.floor(b.minutes / 60), b.minutes % 60) : W.stopSpanMinutes(b.minutes));
  return (
    <section class="card" data-day-brief="open" lang={lang} aria-labelledby="ah-day-title">
      <header>
        <p>{b.morning && say('Good morning!') + ' '}{say(b.name ? 'Today’s destination' : 'Your ride today')}</p>
        <h2 id="ah-day-title" tabIndex={-1}>{b.name || say('Today to km %1', km(screen.ride.stopKm))}</h2>
        <strong>{km(b.km)} km{b.up !== null && ' · ' + say('%1 m up', b.up)}</strong>
        {time && <p>{say('About %1 riding', time)}</p>}
      </header>
      {weather}
      <div class="ah-day-stops">
        {b.checkNight && hint('sleep', say('Check tonight’s stay'), true)}
        {water && hint('water', say('Check your water supply'), true)}
        {b.checkFood && hint('food', say('Check food supplies before leaving'), true)}
        {b.refill !== null && (!water || b.beforeClimb) && hint('water', say(b.beforeClimb
          ? 'Km %1 · Last mapped refill before the climb' : 'Next refill at km %1', km(b.refill)))}
        {b.food !== null && !b.checkFood && hint('food', say(b.stockUp ? 'Stock up at km %1' : 'Shop at km %1', km(b.food)))}
        {b.closes && hint('sleep', say('Accommodation closes at %1', b.closes))}
      </div>
      <footer>
        {hint('daylight', b.start ? say('Suggested departure at %1', b.start)
          : b.limit ? say('Latest departure around %1', b.limit) : say('Check departure time'))}
        <button type="button" class="btn btn-primary" onClick={() => toggle(true)}>{say('Start day')}</button>
      </footer>
    </section>
  );
}
