// The Add a route in Trip action is available before the help loads with the subtitle.
import { E } from '../../core/wording/en-enroute.ts';
import { W } from '../../core/wording/en.ts';
import { InfoHelp } from '../info-help.tsx';
import type { Translate } from '../language.ts';

export function EmptyHelp({ say }: { say: Translate }) {
  return (
    <InfoHelp title={say(E.emptyHelp)} closeLabel={say(W.appAheadClose)}>
      <p>{say(E.emptyWhat)}</p>
      <p>{say(E.emptyOffline)}</p>
    </InfoHelp>
  );
}
