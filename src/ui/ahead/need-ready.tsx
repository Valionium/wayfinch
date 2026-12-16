// En route shares Trip's prepare action and progress. Only riders who need to prepare or retry load this card.
import { W } from '../../core/wording/en.ts';
import { english, TR } from '../../core/wording/en-trip.ts';
import { appTripPrepareHelp, OFFLINE } from '../../core/wording/en-trip-fields.ts';
import { InfoHelp } from '../info-help.tsx';
import { useGermanTripText } from '../language.ts';
import { NotSaved, RunProgress, usePrepareRun } from '../trip/run.tsx';
import type { AheadActions } from './actions.ts';

/** `failed`: the steps the stored record says were not saved; right after a run here, its own reports say it. */
export function NeedReady({ actions, failed, before = true }: { actions: AheadActions; failed: { step: string; ok: boolean; note: string | null }[]; before?: boolean }) {
  const german = useGermanTripText();
  const say = german?.say ?? english;
  const run = usePrepareRun(actions.getReady, () => actions.retry());
  const missing = run.reports ? run.reports.filter((s) => !s.ok) : failed;
  return (
    <section class="card ah-need" data-need-ready aria-labelledby="ah-need-title" lang={german ? 'de' : 'en'}>
      <h2 class="ah-need-title" id="ah-need-title">{say(before ? OFFLINE.title : W.appTripMissingHeading)}</h2>
      {before ? <p>{say(OFFLINE.body)}</p> : null}
      <div class="with-info">
        {/* While a run is going (here or on Trip), a tap joins it: never a second run (review of PR 73, I1). */}
        <button type="button" class="btn btn-primary" onClick={() => void run.go()} aria-busy={run.progress ? 'true' : undefined}>
          {say(run.failure || missing.length > 0 ? W.appTripRetryButton : W.appTripGetReadyButton)}
        </button>
        <InfoHelp title={say(appTripPrepareHelp)} closeLabel={say(W.appAheadClose)}>
          <p>{say(TR.appTripPrepareLine)}</p>
          {before ? <p>{say(OFFLINE.until)}</p> : null}
        </InfoHelp>
      </div>
      <RunProgress run={run} say={say} />
      {/* After a partial run "Not saved" is already the card's heading. */}
      {run.progress ? null : <NotSaved failed={missing} head={before} say={say} />}
    </section>
  );
}
