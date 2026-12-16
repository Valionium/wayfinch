// The position line (spec section 3.2): "km 80 of 165 · near Rheinstetten · ±12 m · 14:20", with Share progress at its end once
// there is a position; Update position, prominent; and the manual picker by strip, kilometre or town, always there (section 9.2).
// A position is asked for only on a tap.
import { W } from '../../core/wording/en.ts';
import { ActionNotice } from '../card.tsx';
import type { AppLanguage, Translate } from '../language.ts';
import { lazy } from '../lazy.tsx';
import { DEPARTURE_CHECKLIST_HREF } from '../nav.ts';
import type { AheadActions, AheadTrip } from './actions.ts';

const ManualPicker = lazy(() => import('./manual-picker.tsx').then((module) => module.ManualPicker));

type PositionWords = { say: Translate; lang: AppLanguage };

export function PositionLine({ v, line, onShare, say, lang }: PositionWords & {
  v: AheadTrip; line: string | null; onShare: (button: HTMLButtonElement) => void;
}) {
  return (
    <p class="ah-position" data-position-line={line !== null || undefined}>
      <span lang={lang}>{line ?? say(W.appAheadPositionPrompt)}</span>
      {v.departureChecklist ? <a class="btn linky" href={DEPARTURE_CHECKLIST_HREF} lang={lang}>{say('Departure checklist')}</a> : null}
      {v.screen.shareText !== null ? <> <button type="button" class="btn" lang={lang} onClick={(event) => onShare(event.currentTarget)}>{say(W.appAheadShare)}</button></> : null}
    </p>
  );
}

/** Whether the rider has started on the open picker: then nothing but the rider changes or closes it. */
export type PickerUse = { current: boolean };

export function PositionControls({ v, actions, pickerOpen, onPicker, pickerUse, onPickerUsed, onFixKept, rail = false, say, lang }: PositionWords & {
  v: AheadTrip; actions: AheadActions; pickerOpen: boolean; onPicker: (open: boolean) => void; pickerUse: PickerUse; onPickerUsed: () => void;
  /** A position from Update position (or the pass asked about) was kept. */
  onFixKept: () => void; rail?: boolean;
}) {
  const state = v.position;
  const watching = state.kind === 'watching';
  const notice = state.kind === 'said' ? say(state.text) : null;
  return (
    <div class="ah-position-controls">
      <div class="row" lang={lang}>
        <button type="button" class="btn btn-primary" data-update-position onClick={async () => { if (await actions.updatePosition()) onFixKept(); }} aria-busy={watching ? 'true' : undefined}>
          {say(W.appAheadUpdatePosition)}
        </button>
        <button type="button" class="btn" aria-expanded={pickerOpen} aria-controls="ah-picker" onClick={() => onPicker(!pickerOpen)}>{say(W.appAheadManualToggle)}</button>
      </div>
      {rail ? <p class="muted ah-computer" data-computer-position lang={lang}>{say(W.appWideComputerApprox)}</p> : null}
      <div role="status" aria-live="polite">
        {watching ? <p lang={lang}>{say(W.appAheadFinding)}</p> : null}
        {state.kind === 'said' && notice ? <p class="notice" lang={notice === state.text ? 'en' : lang}>{notice}<ActionNotice text={notice} error /></p> : null}
      </div>
      {state.kind === 'ask' ? (
        <div class="notice" role="group" aria-label={state.question}>
          <p>{state.question}</p>
          <div class="row">
            {state.options.map((o) => <button key={o.km} type="button" class="btn" onClick={async () => { if (await actions.choosePass(o.km)) onFixKept(); }}>{o.text}</button>)}
          </div>
        </div>
      ) : null}
      {v.approximateHelp ? <p class="notice" lang={lang}>{say(W.appAheadApproxHelp)}</p> : null}
      {pickerOpen ? <ManualPicker lengthKm={v.lengthKm} towns={v.towns} actions={actions} start={v.screen.ride.startKm} use={pickerUse} onUsed={onPickerUsed} say={say} lang={lang} /> : null}
    </div>
  );
}
