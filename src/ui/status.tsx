// A status as colour plus its word: colour is never the only signal (spec section 3.6).
import { W } from '../core/wording/en.ts';
import type { Status } from '../core/types.ts';
import type { LocalizedWords } from './language.ts';

export const STATUS_WORD: Record<Status, string> = {
  fine: W.appStatusFine,
  action: W.appStatusAction,
  warning: W.appStatusWarning,
  unknown: W.appStatusUnknown,
};

export function StatusBadge({ status, copy }: { status: Status; copy?: LocalizedWords }) {
  const text = STATUS_WORD[status];
  return <span class={`badge badge-${status}`} lang={copy?.lang}>{copy?.say(text) ?? text}</span>;
}
