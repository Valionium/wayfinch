// The bike at the top of Trip, with the first-run hint (wish 17, design of 9 Nov 2026): a new rider sees a card saying the bike can be
// made theirs, with Make it yours and Later; nothing pops up, nothing is required, focus never moves on its own. Later, a look into Bike
// details from the card, two places seen (hint-seen.ts) or data already on the phone make it today's one line for good; a saved bike
// makes it gone, and the first return after it says once that the bike is in every tool now (its words load only then).
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Swatch } from '../../core/bike/colour.ts';
import { bikeHint, withLetters } from '../../core/bike/hint.ts';
import { WB } from '../../core/wording/en-bike.ts';
import { W } from '../../core/wording/en.ts';
import { BikeDrawing } from '../bike/drawing.tsx';
import { readHint, usedBefore, writeHint } from '../bike/hint-key.ts';
import { bikeDetailsHref } from '../bike/link.ts';
import type { BikeSource } from '../bike/live.ts';
import { InfoHelp } from '../info-help.tsx';
import { fillText, type Translate } from '../language.ts';

const small = (): void => writeHint(withLetters(readHint(), 's'));

/**
 * `trip`: null until Trip's snapshot is read, then whether a trip is on the phone. Whether the rider already used the app is settled once
 * per visit to Trip, so the card never shrinks under the rider's fingers; the key is written only once the trip is known.
 */
export function TripBike({ bike, trip, say = fillText }: { bike: BikeSource; trip: boolean | null; say?: Translate }) {
  const [said, setSaid] = useState('');
  // Try a colour (design section 4.2): the dots load while idle, on the card only, into the row kept for them; the colour tried is
  // this visit's only, never saved
  const [Dots, setDots] = useState<typeof import('./colour-dots.tsx').ColourDots | null>(null);
  const [tried, setTried] = useState<Swatch | null>(null);
  const [, redo] = useState(0);
  const at = useRef<{ used?: boolean; line?: boolean; had?: boolean; seen?: boolean; gone?: boolean; dots?: boolean }>({}).current;
  const box = useRef<HTMLDivElement>(null);
  const before = usedBefore() || bike.summary !== null;
  // A trip removed in this visit (Remove this trip): Trip starts over, so the hint is settled again, and the one-time line, already
  // shown, goes, as a fresh start would show it.
  if (trip === false && at.had) at.used = at.line = undefined;
  at.had = !!trip;
  if (trip !== null) at.used ??= trip || before;
  const key = readHint();
  // The key gone while this Trip held it (Delete co-pilot data, in this window or another): never written back while it is open (ST-DELETE).
  if (key) at.seen = true;
  else if (at.seen) at.gone = true;
  const h = bikeHint(bike.known.length > 0, at.used ?? before, key);
  at.line ||= h.line;
  useEffect(() => {
    // Letters are only ever added: merged with the key as it is now, so a Later tapped before this ran is never written over.
    const now = readHint();
    if (at.seen && !now) at.gone = true;
    if (trip !== null && !at.gone && withLetters(now, h.key) !== now) writeHint(withLetters(now, h.key));
    at.seen ||= !!readHint();
    if (at.line && !said) import('../../core/wording/en-hint.ts').then((m) => setSaid(m.HN.hintEveryTool), () => undefined);
    if (h.hint === 'new' && !at.dots) {
      at.dots = true;
      (typeof requestIdleCallback === 'function' ? requestIdleCallback : setTimeout)(() => import('./colour-dots.tsx').then((m) => setDots(() => m.ColourDots), () => undefined));
    }
  });
  const title = say(W.bikeHintTitle);
  const colour = tried ? `&colour=${tried.name.toLowerCase()}` : '';
  return h.hint === 'new' ? (
    <section class="trip-bike bike-hint" aria-labelledby="bike-hint" onClick={(e) => { if ((e.target as Element).closest('a')) small(); }}>
      <BikeDrawing bike={null} summary={null} back="trip" caption={false} tryColour={tried} />
      <h2 id="bike-hint">{title}</h2>
      <div class="bike-hint-dots">{Dots ? <Dots tried={tried} pick={setTried} /> : null}</div>
      <div class="bike-hint-acts">
        {/* At Bike details' top, Your frame, where frame style and size are entered (owner, 9 Nov 2026: "Open it at size and frame type"). */}
        <a href={bikeDetailsHref('new', 'trip') + colour}>{say(WB.bikeMakeItYours)}</a>
        <InfoHelp title={title}>{say(W.bikeHintBody)}</InfoHelp>
        {/* Focus goes on to the line's Add your bike, so keyboard and screen reader users are not lost. */}
        <button type="button" aria-label={say(W.bikeHintLaterName)} onClick={() => { small(); redo(1); setTimeout(() => box.current?.querySelector<HTMLElement>('figcaption a')?.focus()); }}>{say(W.bikeHintLater)}</button>
      </div>
    </section>
  ) : (
    <div class="trip-bike" ref={box}>
      {/* A saved bike is named as Tools names it (sweep 2 of 15 Nov 2026, #5); a plan-only bike keeps the drawing's own caption. */}
      <BikeDrawing bike={bike.bike} summary={bike.summary} known={bike.known} back="trip" name={bike.bikes.find((b) => b.id === bike.bike?.id)?.name} say={say} />
      {at.line ? <p class="bike-hint-done" role="status">{say(said)}</p> : null}
    </div>
  );
}
