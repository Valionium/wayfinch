// The Add a route in Trip action is available before the help loads with the subtitle.
import { E } from '../../core/wording/en-enroute.ts';
import { InfoHelp } from '../info-help.tsx';

export function EmptyHelp() {
  return (
    <InfoHelp title={E.emptyHelp}>
      <p>{E.emptyWhat}</p>
      <p>{E.emptyOffline}</p>
    </InfoHelp>
  );
}
