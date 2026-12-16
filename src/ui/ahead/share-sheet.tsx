// The editable share step (spec sections 6.14 and 6.9). The rider sends it in the chosen app.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { W } from '../../core/wording/en.ts';
import { fillText } from '../language.ts';
import type { LocalizedWords } from '../language.ts';
import type { AheadActions } from './actions.ts';

export type ShareSheetProps = {
  id: string;
  title: string;
  text: string;
  copy?: LocalizedWords;
  textLang?: LocalizedWords['lang'];
  edit?: (text: string) => void;
  notice?: ComponentChildren;
  option?: ComponentChildren;
  canShare: boolean;
  actions: AheadActions;
  onClose: () => void;
};

export function ShareSheet(p: ShareSheetProps) {
  const say = p.copy?.say ?? fillText;
  const [draft, setDraft] = useState(p.text);
  const text = p.edit ? p.text : draft;
  const [said, setSaid] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const copy = async (): Promise<void> => setSaid((await p.actions.copy(text)) ? W.appAheadShareCopied : W.appAheadShareCopyFailed);
  return (
    <div class="ah-sheet card" role="dialog" aria-labelledby={p.id + '-title'} data-share={p.id} lang={p.copy?.lang}
      onKeyDown={(event) => { if (p.id === 'progress' && event.key === 'Escape') { event.preventDefault(); p.onClose(); } }}>
      <h2 id={p.id + '-title'} tabIndex={-1} ref={heading}>{say(p.title)}</h2>
      {p.notice}
      <label class="ah-field">
        <span>{say(W.appAheadShareText)}</span>
        <textarea rows={5} lang={p.textLang ?? 'en'} value={text} onInput={(event) => (p.edit ?? setDraft)(event.currentTarget.value)} />
      </label>
      {p.option}
      <div class="row">
        {p.canShare ? <button type="button" class="btn btn-primary" onClick={() => void p.actions.share(text)}>{say(W.appAheadShareSystem)}</button> : null}
        <a class="btn" href={p.actions.smsHref(text)}>{say(W.appAheadShareSms)}</a>
        <button type="button" class="btn" onClick={() => void copy()}>{say(W.appAheadShareCopy)}</button>
        <button type="button" class="btn" onClick={p.onClose}>{say(W.appAheadClose)}</button>
      </div>
      {said ? <p role="status">{say(said)}</p> : null}
      <p class="muted">{say(W.appAheadShareNothingSent)}</p>
    </div>
  );
}
