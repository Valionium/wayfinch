// The Emergency card (spec section 6.9), in large text, in every state: 112 and the fallback line always, the numbers as call
// buttons, the position with its coordinates when there is one. Opening it sends nothing, and nothing is ever sent by itself:
// Share my location is the rider's own, through the share step. It works offline from what is stored.
import { useState } from 'preact/hooks';
import { translatedEmergency } from './emergency-copy.ts';
import type { EmergencyCard } from '../../core/engines/emergency.ts';
import { W } from '../../core/wording/en.ts';
import { fillText, useGermanTripText } from '../language.ts';
import { ListMore } from '../card.tsx';
import type { AheadActions, PositionState } from './actions.ts';
import { CallButton, telOf } from '../call.tsx';
import { Basis, Item } from './answer-parts.tsx';
import { ShareSheet } from './share-sheet.tsx';

export function EmergencyPanel({ card: base, canShare, actions, position, onClose }: {
  card: EmergencyCard; canShare: boolean; actions: AheadActions; position?: PositionState; onClose?: () => void;
}) {
  const [sharing, setSharing] = useState(false);
  const german = useGermanTripText();
  const say = german?.say ?? fillText;
  const copy = { say, lang: german ? 'de' : 'en' } as const;
  const card = translatedEmergency(base, german?.emergency);
  const numbers = card.items.filter((x) => card.numbers.includes(x.label));
  const rest = card.items.filter((x) => !card.numbers.includes(x.label));
  return (
    <section class="card ah-chip-panel ah-large ah-emergency" id="chip-emergency" lang={copy.lang} aria-label={say(W.appAheadChipEmergency)} data-emergency>
      {/* Each call asks first (owner's iPhone check, 6 Nov 2026); the numbers come from the app's own dated table. */}
      {/* The panel's heading, for heading navigation; the call button stands where it was (review of PR 53, M3). */}
      <h2 class="visually-hidden">{say(W.appAheadChipEmergency)}</h2>
      <div class="ah-emergency-title"><CallButton de={!!german} cls="btn btn-primary ah-call" href={telOf('112')} shown={card.title} who={say(W.emergencyGeneralName)} /></div>
      <p class="ah-emergency-fallback">{card.detail}</p>
      <ul class="ah-numbers">
        {numbers.map((x, i) => (
          <li key={i}>
            <CallButton de={!!german} cls="btn ah-call" href={telOf(x.label)} shown={x.label} who={x.detail ?? ''} /> <span>{x.detail}</span>
          </li>
        ))}
      </ul>
      {card.notes.length > 0 ? <ul class="ah-notes">{card.notes.map((n, i) => <li key={i}>{n}</li>)}</ul> : null}
      {/* Always here, with or without a route (owner's iPhone check, 6 Nov 2026); with one it is Ahead's own. */}
      <p><button type="button" class="btn" onClick={() => void actions.updatePosition()} aria-busy={position?.kind === 'watching' ? 'true' : undefined}>{say(W.emergencyUpdatePosition)}</button></p>
      {/* The same words as at the top of Ahead, here where the tap was: the rider may not see the top from here. */}
      {position ? (
        <div role="status" aria-live="polite">
          {position.kind === 'watching' ? <p>{say(W.appAheadFinding)}</p> : null}
          {position.kind === 'said' ? <p class="notice">{say(position.text)}</p> : null}
        </div>
      ) : null}
      {rest.length > 0 ? <ListMore copy={copy} items={rest} render={(x) => <Item item={x} plain />} /> : <p class="muted">{say(W.appAheadEmergencyNoPosition)}</p>}
      {card.share ? (
        sharing
          ? <ShareSheet id="location" copy={copy} textLang={copy.lang} title={W.appAheadEmergencyShare} text={card.share} canShare={canShare} actions={actions} onClose={() => setSharing(false)} />
          : <p><button type="button" class="btn" onClick={() => setSharing(true)}>{say(W.appAheadEmergencyShare)}</button></p>
      ) : null}
      <Basis lines={card.basis} />
      <p class="muted">{card.sources.map((s, i) => <span key={s}>{i > 0 ? ' · ' : ''}<a class="btn ah-link" href={s} rel="noopener noreferrer" target="_blank" aria-label={i > 0 ? undefined : say(W.emergencySourceName)}>{say(i > 0 ? W.emergencyMountainSource : W.emergencySource)}</a></span>)}</p>
      {onClose ? <button type="button" class="btn" onClick={onClose}>{say(W.appAheadClose)}</button> : null}
    </section>
  );
}
