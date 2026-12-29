// The six topic cards (spec section 3.2). Each shows its
// one-line answer, its status in words and its stamp; a tap expands its items. The words are the screen's; the only things added
// are the controls the items name: Plan tomorrow and Back to today, "Raining anyway? Shelter", Update weather, the water question.
import type { CardName } from '../../core/screen/screen.ts';
import type { Answer } from '../../core/types.ts';
import { W } from '../../core/wording/en.ts';
import type { WeatherRefreshWords } from '../../core/wording/weather-refresh.ts';
import { ListMore } from '../card.tsx';
import { StatusBadge } from '../status.tsx';
import type { LocalizedWords } from '../language.ts';
import type { AheadActions, AheadTrip } from './actions.ts';
import { Basis, Detail, Item } from './answer-parts.tsx';
import { lazy } from '../lazy.tsx';

const WaterQuestion = lazy(() => import('./water-question.tsx').then((module) => module.WaterQuestion));

export const RIDE_DETAILS: readonly CardName[] = ['water', 'food', 'daylight', 'climbing', 'sleep'];
const TOPIC: Record<CardName, string> = {
  water: W.appAheadTopicWater, food: W.appAheadTopicFood, daylight: W.appAheadTopicDaylight,
  weather: W.appAheadTopicWeather, climbing: W.appAheadTopicClimbing, sleep: W.appAheadTopicSleep,
};

type CardContext = { v: AheadTrip; actions: AheadActions; onShelter: () => void; copy: LocalizedWords };

const FOLD_AFTER = 5;

const hasControl = (name: CardName, label: string): boolean =>
  (name === 'daylight' && (label === W.daylightPlanTomorrow || label === W.daylightBackToToday)) || (name === 'weather' && label === W.weatherRainingAnyway);

function ItemControl({ name, label, v, actions, onShelter, copy: { say, lang } }: CardContext & { name: CardName; label: string }) {
  if (name === 'daylight' && label === W.daylightPlanTomorrow) {
    return <button type="button" class="btn" lang={lang} onClick={() => void actions.planTomorrow(v.screen.ride.date)}>{say(label)}</button>;
  }
  if (name === 'daylight' && label === W.daylightBackToToday) {
    return <button type="button" class="btn" lang={lang} onClick={() => void actions.backToToday()}>{say(label)}</button>;
  }
  if (name === 'weather' && label === W.weatherRainingAnyway) {
    return <button type="button" class="btn" lang={lang} onClick={onShelter}>{say(label)}</button>;
  }
  return null;
}

export function TopicCard({ name, open, onToggle, later, v, actions, onShelter, copy, headline, localized, waterReady, weatherWords }: CardContext & {
  name: CardName; open: boolean; onToggle: () => void; later: boolean; headline?: string; localized?: Answer; waterReady: boolean; weatherWords?: WeatherRefreshWords;
}) {
  const { say, lang } = copy;
  if (later) return <LaterCard name={name} copy={copy} />;
  const answer = localized ?? v.screen.cards[name];
  const stamp = v.screen.stamps[name];
  const body = `card-${name}-body`;
  const asksWater = name === 'water' && (answer.title === W.waterConfirm || answer.title === W.waterConfirmAtEnd);
  return (
    <section class={`card ah-card ah-status-${answer.status}`} id={`card-${name}`} data-card={name} lang={localized ? lang : undefined}>
      <div class="ah-card-head">
        <p class="ah-topic" lang={lang}>{say(TOPIC[name])}</p>
        <p class="ah-meta">
          <StatusBadge status={answer.status} copy={copy} />
          {stamp ? <span class="ah-stamp" lang={lang}>{stamp.replace(W.routeStampHere, say(W.routeStampHere))}</span> : null}
        </p>
      </div>
      <h2 class="ah-card-title">
        <button type="button" class="ah-toggle" aria-expanded={open} aria-controls={body} onClick={onToggle} lang={headline || answer.title !== v.screen.cards[name].title ? lang : 'en'}>{headline ?? answer.title}</button>
      </h2>
      {/* A forecast over 12 hours old is labelled on the card itself, not only in its basis (section 8, rule 3). */}
      {answer.freshness.stale ? <p class="ah-stale" data-stale lang={lang}>{say(W.weatherStale)}</p> : null}
      {answer.detail ? <p class="ah-card-detail"><Detail text={answer.detail} /></p> : null}
      {/* "Enter the water you can carry (You) to plan refills." leads there (sweep of 14 Nov 2026, finding 18). */}
      {name === 'water' && answer.title === W.waterEnterCapacity ? <p><a class="btn" lang={lang} href="#/you">{say(W.appAheadSetCapacity)}</a></p> : null}
      {/* "Stopping for the night? Plan tomorrow" asks for the very tap the Daylight card offers. */}
      {name === 'sleep' && v.screen.cards.sleep.detail.includes(W.sleepPlanTomorrow) ? (
        <p><button type="button" class="btn" lang={lang} onClick={() => void actions.planTomorrow(v.screen.ride.date)}>{say(W.daylightPlanTomorrow)}</button></p>
      ) : null}
      {/* Unconfirmed, the closed card asks in full; confirmed, a refill is still one tap (M7 of the group 6 review). */}
      {name === 'water' && waterReady && !open ? <WaterQuestion stillAboutL={v.stillAboutL} actions={actions} quick={!asksWater} copy={copy} /> : null}
      <div id={body} hidden={!open}>
        {open ? (
          <>
            {answer.items.length > 0 ? (
              // Long lists fold after five, and nothing is removed (Decision 6). Weather and Daylight keep their order whole: their
              // last items are controls.
              <div class="ah-items">
                <ListMore
                  items={answer.items} copy={copy} limit={name === 'weather' || name === 'daylight' ? answer.items.length : FOLD_AFTER}
                  render={(item) => hasControl(name, item.label)
                    ? <ItemControl name={name} label={item.label} v={v} actions={actions} onShelter={onShelter} copy={copy} />
                    : <Item item={item} copy={copy} />}
                />
              </div>
            ) : null}
            {name === 'water' && waterReady ? <WaterQuestion stillAboutL={v.stillAboutL} actions={actions} copy={copy} /> : null}
            {name === 'weather' ? (
              <div class="ah-weather-update">
                <button type="button" class="btn" lang={lang} onClick={() => void actions.updateWeather(weatherWords)} aria-busy={v.weatherBusy ? 'true' : undefined}>{say(W.appAheadUpdateWeather)}</button>
                <p role="status" lang={lang}>{v.weatherBusy ? say(W.appAheadUpdatingWeather) : v.weatherSay ?? ''}</p>
              </div>
            ) : null}
            <Basis lines={answer.basis} />
          </>
        ) : null}
      </div>
    </section>
  );
}

/** A card that waits for Get ready offline: its topic and one muted line, no status colour (AH-BEFORE-READY). */
function LaterCard({ name, copy: { say, lang } }: { name: CardName; copy: LocalizedWords }) {
  return (
    <section class="card ah-card ah-later" id={`card-${name}`} data-card={name} lang={lang}>
      <p class="ah-topic">{say(TOPIC[name])}</p>
      <p class="muted">{say(W.appAheadAfterReady)}</p>
    </section>
  );
}
