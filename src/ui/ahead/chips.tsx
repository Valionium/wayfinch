// The chips for less frequent questions (spec section 3.2): Bike shop, Pharmacy, Bail out by train, Toilets, Shelter, Emergency.
// One opens at a time, below the row. Long lists fold after five, and nothing is removed (Decision 6).
import type { ChipName, Screen } from '../../core/screen/screen.ts';
import { W } from '../../core/wording/en.ts';
import { ListMore } from '../card.tsx';
import { useGermanTripText, type LocalizedWords } from '../language.ts';
import { StatusBadge } from '../status.tsx';
import type { AheadActions, PositionState } from './actions.ts';
import { Basis, Detail, Item } from './answer-parts.tsx';
import { EmergencyPanel } from './emergency.tsx';

export type ChipKey = ChipName | 'emergency';
export const CHIP_ORDER: ChipKey[] = ['bike', 'pharmacy', 'train', 'toilets', 'shelter', 'emergency'];
const CHIP_LABEL: Record<ChipKey, string> = {
  bike: W.appAheadChipBike, pharmacy: W.appAheadChipPharmacy, train: W.appAheadChipTrain, toilets: W.appAheadChipToilets,
  shelter: W.appAheadChipShelter, emergency: W.appAheadChipEmergency,
};

export function ChipRow({ shown, open, onOpen, copy: { say, lang } }: { shown: ChipKey[]; open: ChipKey | null; onOpen: (c: ChipKey | null) => void; copy: LocalizedWords }) {
  return (
    <div class="ah-chips" role="group" aria-label={say(W.appAheadChipsLabel)} lang={lang}>
      {shown.map((c) => (
        <button
          key={c} type="button" class={`btn ah-chip${c === 'emergency' ? ' ah-chip-emergency' : ''}`} aria-expanded={open === c} aria-controls={`chip-${c}`}
          onClick={() => onOpen(open === c ? null : c)}
        >{say(CHIP_LABEL[c])}</button>
      ))}
    </div>
  );
}

export function ChipPanel({ chip, screen, canShare, actions, onClose, position, copy }: {
  chip: ChipKey; screen: Screen; canShare: boolean; actions: AheadActions; onClose: () => void; position?: PositionState; copy: LocalizedWords;
}) {
  const german = useGermanTripText();
  if (chip === 'emergency') {
    return <EmergencyPanel card={screen.chips.emergency} canShare={canShare} actions={actions} position={position} onClose={onClose} />;
  }
  const a = german?.stop(screen.chips[chip]) ?? screen.chips[chip];
  const { say, lang } = copy;
  const title = `chip-${chip}-topic`;
  return (
    <section class={`card ah-chip-panel ah-status-${a.status}`} lang={lang} id={`chip-${chip}`} aria-labelledby={title} data-chip={chip}>
      <p class="ah-topic" id={title} lang={lang}>{say(CHIP_LABEL[chip])}</p>
      <h2 class="ah-card-title">{a.title}</h2>
      <p class="ah-meta">
        <StatusBadge status={a.status} copy={copy} />
        {screen.stamps[chip] ? <span class="ah-stamp">{screen.stamps[chip]}</span> : null}
      </p>
      {a.freshness.stale ? <p class="ah-stale" data-stale lang={lang}>{say(W.weatherStale)}</p> : null}
      {a.detail ? <p class="ah-card-detail"><Detail text={a.detail} /></p> : null}
      {a.items.length > 0 ? <ListMore items={a.items} copy={copy} render={(x) => <Item item={x} copy={copy} />} /> : null}
      <Basis lines={a.basis} />
      <button type="button" class="btn" lang={lang} onClick={onClose}>{say(W.appAheadClose)}</button>
    </section>
  );
}
