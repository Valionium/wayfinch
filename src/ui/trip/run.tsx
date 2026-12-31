// One run of Get ready offline, shared by Trip's step and Ahead's card (guided Trip design §2.3): the same prepare, the same
// progress, the same words. There is one run per page at a time (review of PR 73, I1): its state lives here, not in a component,
// so a step folded and opened again, or Ahead after Trip, shows the run that is going, and a second tap joins it.
import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { W } from '../../core/wording/en.ts';
import { appTripProgress, appTripStepPlaces, appTripStepSave, english, TR } from '../../core/wording/en-trip.ts';
import type { StepName, StepReport, Stretch } from '../../data/prepare.ts';
import type { TripServices } from './services.ts';
import { ActionNotice } from '../card.tsx';
import { runningSignal } from './run-state.ts';

const LABEL: Record<StepName, string> = {
  heights: TR.appTripStepHeights, places: appTripStepPlaces, hours: TR.appTripStepHours,
  weather: TR.appTripStepWeather, baseline: TR.appTripStepBaseline, save: appTripStepSave,
};
export const STEP_ORDER = Object.keys(LABEL) as StepName[];
export const labelOf = (step: string): string => (LABEL as Record<string, string>)[step] ?? step;

export type Prepare = TripServices['prepare'];
type Progress = { step: StepName; done: number; total: number; partial?: boolean };
type State = { progress: Progress | null; notice: string | null };
type Ended = { reports: StepReport[] | null; failure: string | null };
export type Run = {
  go: (stretch?: Stretch) => Promise<void>;
  progress: Progress | null; notice: string | null; reports: StepReport[] | null; failure: string | null;
};

const state = signal<State>({ progress: null, notice: null });
let inFlight: Promise<void> | null = null;
/**
 * The screens showing a run now: once it ends, each reads what was stored and then gets the reports (so they never sit beside
 * "nothing is saved"). A screen opened later shows what was stored instead.
 */
type Reader = { after: () => Promise<void>; ended: (e: Ended) => void };
const readers = new Set<{ current: Reader }>();

const set = (part: Partial<State>): void => { state.value = { ...state.value, ...part }; };

function start(prepare: Prepare, stretch?: Stretch): Promise<void> {
  // A second tap, here or on the other screen, joins the run that is going.
  if (inFlight) return inFlight;
  const partial = !!stretch;
  set({ notice: null, progress: { step: partial ? 'places' : 'heights', done: 0, total: 1, partial } });
  for (const r of readers) r.current.ended({ reports: null, failure: null });
  runningSignal.value = true;
  const end = async (e: Ended): Promise<void> => {
    const now = [...readers];
    await Promise.all(now.map((r) => r.current.after().catch(() => undefined)));
    for (const r of now) r.current.ended(e);
  };
  inFlight = (async () => {
    try {
      const result = await prepare((step, done, total) => set({ progress: { step, done, total, partial } }), (notice) => set({ notice }), stretch);
      // Earlier steps can have succeeded for a trip that is no longer active.
      // Its places and forecast were cleared when the new route was accepted.
      await end(result.some((s) => s.note === W.appPrepRouteReplaced)
        ? { reports: null, failure: W.appPrepRouteReplaced }
        : { reports: result, failure: null });
    } catch {
      await end({ reports: null, failure: W.appPrepSaveFailed });
    } finally {
      inFlight = null;
      runningSignal.value = false;
      set({ progress: null });
    }
  })();
  return inFlight;
}

/** `after` reads what was stored once the run ends. */
export function usePrepareRun(prepare: Prepare, after: () => Promise<void>): Run {
  const s = state.value;
  const [ended, setEnded] = useState<Ended>({ reports: null, failure: null });
  const reader = useRef<Reader>({ after, ended: setEnded });
  reader.current = { after, ended: setEnded };
  useEffect(() => {
    readers.add(reader);
    return () => { readers.delete(reader); };
  }, []);
  return { go: stretch => start(prepare, stretch), progress: s.progress, notice: s.notice, ...ended };
}

/** "Working…", "Step 2 of 6: Map data and places — 3 of 14", the bar and the notice; or why it could not be saved. */
export function RunProgress({ run, showPartialNotice = true, say = english }: { run: Run; showPartialNotice?: boolean; say?: typeof english }) {
  const { progress, notice, failure, reports } = run;
  const steps = progress?.partial ? STEP_ORDER.slice(1, 3) : STEP_ORDER;
  const index = progress ? steps.indexOf(progress.step) : 0;
  const saveFailed = reports?.some((step) => !step.ok && step.step === 'save');
  const outcome = failure ?? (saveFailed ? W.appPrepSaveFailed : showPartialNotice && reports?.some((step) => !step.ok) ? TR.appTripPartial : null);
  const message = outcome && say(outcome);
  return (
    <div role="status" aria-live="polite">
      {progress ? (
        <>
          <p>{say(W.appTripWorking)}</p>
          <p>{appTripProgress(index + 1, steps.length, say(labelOf(progress.step)), progress.done, progress.total, say)}</p>
          <progress max={steps.length} value={index + (progress.total > 0 ? Math.min(1, progress.done / progress.total) : 0)} />
          {notice ? <p class="notice">{say(notice)}</p> : null}
        </>
      ) : null}
      {!progress && message ? <>
        <p class={failure ? 'notice' : 'visually-hidden'}>{message}</p>
        <ActionNotice text={message} error={!!failure || !!saveFailed} />
      </> : null}
    </div>
  );
}

/**
 * The steps that were not saved, with their reasons (design §2.2: each step says what was done and what was not); without signal
 * it says so plainly. Trip's step and Ahead's card both show it.
 */
export function NotSaved({ failed, head = true, say = english }: { failed: { step: string; note: string | null }[]; head?: boolean; say?: typeof english }) {
  if (failed.length === 0) return null;
  const noSignal = failed.every((s) => s.note === W.appPrepNoConnection);
  return (
    <>
      {head ? <h3>{say('Not saved this time')}</h3> : null}
      <ul class="trip-steps">{failed.map((s) => {
        const note = s.note && say(s.note);
        return <li key={s.step}><strong>{say(labelOf(s.step))}</strong> <span lang={note === s.note ? 'en' : undefined}>{note}</span></li>;
      })}</ul>
      <p>{say(noSignal ? W.appPrepNoSignal : TR.appTripPartial)}</p>
    </>
  );
}
