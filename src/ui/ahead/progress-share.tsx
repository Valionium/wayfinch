// Progress sharing opens only on request. The emergency location editor keeps its own immediate path.
import { useState } from 'preact/hooks';
import { W } from '../../core/wording/en.ts';
import { PE } from '../../core/wording/en-progress-editor.ts';
import { germanProgress } from '../../core/wording/de-share.ts';
import { agoText } from '../trip/trip-info.ts';
import type { AgeWords, LocalizedWords } from '../language.ts';
import { ShareSheet } from './share-sheet.tsx';
import type { ShareSheetProps } from './share-sheet.tsx';
import type { AheadTrip } from './actions.ts';

type Props = Pick<ShareSheetProps, 'text' | 'canShare' | 'actions' | 'onClose'> & {
  mapText: string | null;
  shareIn: AheadTrip['shareIn'];
  mapLink: boolean;
  old: AheadTrip['shareOld'];
  copy: LocalizedWords;
  age?: AgeWords;
};

export function ProgressShare(p: Props) {
  const { say } = p.copy;
  const [original] = useState(() => {
    const translated = p.copy.lang === 'de' ? p.shareIn(germanProgress) : null;
    return translated?.text ? { text: translated.text, map: translated.mapText, lang: 'de' as const }
      : { text: p.text, map: p.mapText, lang: 'en' as const };
  });
  const [text, setText] = useState(p.mapLink && original.map !== null ? original.map : original.text);
  const [linked, setLinked] = useState(p.mapLink && original.map !== null);
  // Add or remove only the map line. Edits to the rest of the text stay with the rider.
  const mapLine = original.map?.startsWith(original.text) ? original.map.slice(original.text.length) : null;
  const choose = (on: boolean): void => {
    setLinked(on);
    p.actions.setMapLink(on);
    if (!mapLine?.trim()) return;
    setText((was) => {
      if (on) return was.includes(mapLine.trim()) ? was : was.replace(/\s+$/, '') + mapLine;
      const at = was.indexOf(mapLine);
      if (at >= 0) return was.slice(0, at) + was.slice(at + mapLine.length);
      return was.split('\n').filter((line) => line.trim() !== mapLine.trim()).join('\n');
    });
  };
  return (
    <ShareSheet id="progress" title={W.appAheadShare} text={text} textLang={original.lang} edit={setText} copy={p.copy}
      canShare={p.canShare} actions={p.actions} onClose={p.onClose}
      notice={p.old ? (
        <p class="notice">
          {say(PE.appAheadShareOld, p.old.time, agoText(p.old.at, p.old.now, p.age))}{' '}
          <button type="button" class="btn" onClick={() => void p.actions.updatePosition()}>{say(W.appAheadUpdatePosition)}</button>
        </p>
      ) : null}
      option={mapLine?.trim() ? (
        <label class="choice-option">
          <input type="checkbox" checked={linked} onChange={(event) => choose(event.currentTarget.checked)} />
          <span>{say(PE.appAheadShareMapLink)} <span class="muted">{say(PE.appAheadShareMapNote)}</span></span>
        </label>
      ) : null}
    />
  );
}
