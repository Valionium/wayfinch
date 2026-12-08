// The six topic cards (spec section 3.2). Each shows its
// one-line answer, its status in words and its stamp; a tap expands its items. The words are the screen's; the only things added
// are the controls the items name: Plan tomorrow and Back to today, "Raining anyway? Shelter", Update weather, the water question.
import type { CardName } from '../../core/screen/screen.ts';
import { W } from '../../core/wording/en.ts';
import { ListMore } from '../card.tsx';
import { StatusBadge } from '../status.tsx';
import type { AheadActions, AheadTrip } from './actions.ts';
import { Basis, Detail, Item } from './answer-parts.tsx';
import { WaterQuestion } from './water-question.tsx';

const RIDE_DETAILS: readonly CardName[] = ['water', 'food', 'daylight', 'climbing', 'sleep'];
const TOPIC: Record<CardName, string> = {
  water: W.appAheadTopicWater, food: W.appAheadTopicFood, daylight: W.appAheadTopicDaylight,
  weather: W.appAheadTopicWeather, climbing: W.appAheadTopicClimbing, sleep: W.appAheadTopicSleep,
};

type CardContext = { v: AheadTrip; actions: AheadActions; onShelter: () => void };

const FOLD_AFTER = 5;

const hasControl = (name: CardName, label: string): boolean =>
  (name === 'daylight' && (label === W.daylightPlanTomorrow || label === W.daylightBackToToday)) || (name === 'weather' && label === W.weatherRainingAnyway);

function ItemControl({ name, label, v, actions, onShelter }: { name: CardName; label: string; v: AheadTrip; actions: AheadActions; onShelter: () => void }) {
  if (name === 'daylight' && label === W.daylightPlanTomorrow) {
    return <button type="button" class="btn" onClick={() => void actions.planTomorrow(v.screen.ride.date)}>{label}</button>;
  }
  if (name === 'daylight' && label === W.daylightBackToToday) {
    return <button type="button" class="btn" onClick={() => void actions.backToToday()}>{label}</button>;
  }
  if (name === 'weather' && label === W.weatherRainingAnyway) {
    return <button type="button" class="btn" onClick={onShelter}>{label}</button>;
  }
  return null;
}

export function TopicCard({ name, open, onToggle, later, v, actions, onShelter }: CardContext & {
  name: CardName; open: boolean; onToggle: () => void; later: boolean;
}) {
  if (later) return <LaterCard name={name} />;
  const answer = v.screen.cards[name];
  const stamp = v.screen.stamps[name];
  const body = `card-${name}-body`;
  const asksWater = name === 'water' && (answer.title === W.waterConfirm || answer.title === W.waterConfirmAtEnd);
  return (
    <section class={`card ah-card ah-status-${answer.status}`} id={`card-${name}`} data-card={name}>
      <p class="ah-topic">{TOPIC[name]}</p>
      <h2 class="ah-card-title">
        <button type="button" class="ah-toggle" aria-expanded={open} aria-controls={body} onClick={onToggle}>{answer.title}</button>
      </h2>
      <p class="ah-meta">
        <StatusBadge status={answer.status} />
        {stamp ? <span class="ah-stamp">{stamp}</span> : null}
      </p>
      {/* A forecast over 12 hours old is labelled on the card itself, not only in its basis (section 8, rule 3). */}
      {answer.freshness.stale ? <p class="ah-stale" data-stale>{W.weatherStale}</p> : null}
      {answer.detail ? <p class="ah-card-detail"><Detail text={answer.detail} /></p> : null}
      {/* "Enter the water you can carry (You) to plan refills." leads there (sweep of 14 Nov 2026, finding 18). */}
      {name === 'water' && answer.title === W.waterEnterCapacity ? <p><a class="btn" href="#/you">{W.appAheadSetCapacity}</a></p> : null}
      {/* "Stopping for the night? Plan tomorrow" asks for the very tap the Daylight card offers. */}
      {name === 'sleep' && answer.detail.includes(W.sleepPlanTomorrow) ? (
        <p><button type="button" class="btn" onClick={() => void actions.planTomorrow(v.screen.ride.date)}>{W.daylightPlanTomorrow}</button></p>
      ) : null}
      {/* Unconfirmed, the closed card asks in full; confirmed, a refill is still one tap (M7 of the group 6 review). */}
      {name === 'water' && !open ? <WaterQuestion stillAboutL={v.stillAboutL} actions={actions} quick={!asksWater} /> : null}
      <div id={body} hidden={!open}>
        {open ? (
          <>
            {answer.items.length > 0 ? (
              // Long lists fold after five, and nothing is removed (Decision 6). Weather and Daylight keep their order whole: their
              // last items are controls.
              <div class="ah-items">
                <ListMore
                  items={answer.items} limit={name === 'weather' || name === 'daylight' ? answer.items.length : FOLD_AFTER}
                  render={(item) => hasControl(name, item.label)
                    ? <ItemControl name={name} label={item.label} v={v} actions={actions} onShelter={onShelter} />
                    : <Item item={item} />}
                />
              </div>
            ) : null}
            {name === 'water' ? <WaterQuestion stillAboutL={v.stillAboutL} actions={actions} /> : null}
            {name === 'weather' ? (
              <div class="ah-weather-update">
                <button type="button" class="btn" onClick={() => void actions.updateWeather()} aria-busy={v.weatherBusy ? 'true' : undefined}>{W.appAheadUpdateWeather}</button>
                <p role="status">{v.weatherBusy ? W.appAheadUpdatingWeather : v.weatherSay ?? ''}</p>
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
function LaterCard({ name }: { name: CardName }) {
  return (
    <section class="card ah-card ah-later" id={`card-${name}`} data-card={name}>
      <p class="ah-topic">{TOPIC[name]}</p>
      <p class="muted">{W.appAheadAfterReady}</p>
    </section>
  );
}

/** `later`: the cards shown as one muted line until Get ready offline has saved what they need. */
export function TopicCards({ open, onToggle, v, actions, onShelter, later, detailsOpen, onToggleDetails }: CardContext & {
  open: ReadonlySet<CardName>; onToggle: (name: CardName) => void;
  later: ReadonlySet<CardName>; detailsOpen: boolean; onToggleDetails: () => void;
}) {
  return (
    <div class="ah-cards">
      <button type="button" class="btn" aria-expanded={detailsOpen} aria-controls="ah-ride-details" onClick={onToggleDetails}>
        {W.appAheadRideDetails}
      </button>
      <div id="ah-ride-details" aria-label={W.appAheadRideDetails} role="group" hidden={!detailsOpen}>
        {RIDE_DETAILS.map((name) => (
          <TopicCard key={name} name={name} open={open.has(name)} onToggle={() => onToggle(name)} later={later.has(name)} v={v} actions={actions} onShelter={onShelter} />
        ))}
      </div>
    </div>
  );
}
