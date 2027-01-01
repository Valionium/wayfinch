// The shared pieces: a card, a list that folds after a limit, and the notice for a degraded situation (spec section 8).
import { useContext, useLayoutEffect, useState } from 'preact/hooks';
import { createContext, type ComponentChildren } from 'preact';
import { W } from '../core/wording/en.ts';
import type { Status } from '../core/types.ts';
import { StatusBadge } from './status.tsx';
import { useGermanTripText, type LocalizedWords } from './language.ts';
import { InfoHelp } from './info-help.tsx';

// A group choice applies on entry and when toggled. Individual cards remain independent.
export const CardsExpanded = createContext(true);

export function Card({ title, help, status, children, lang, fold }: { title: string; fold?: boolean; help?: ComponentChildren; status?: Status; children?: ComponentChildren; lang?: string }) {
  const all = useContext(CardsExpanded);
  const [expanded, expand] = useState(all);
  useLayoutEffect(() => expand(all), [all]);
  return (
    <section data-folded={fold && !expanded || undefined} class={help ? 'card card-with-info' : 'card'} lang={lang}>
      <h2 aria-label={fold ? title : undefined}>{fold ? <button type="button" aria-expanded={expanded}
        aria-label={lang === 'de' ? title + (expanded ? ' einklappen' : ' ausklappen') : (expanded ? 'Collapse ' : 'Expand ') + title}
        onClick={() => expand(!expanded)}>{title}</button> : title}</h2>
      {typeof help === 'string' ? <InfoHelp title={title}>{help}</InfoHelp> : help}
      {status ? <StatusBadge status={status} /> : null}
      {children}
    </section>
  );
}

/** The first `limit` items, then "Show N more". Nothing is removed (Decision 6). */
export function ListMore<T>({ items, limit = 5, render, copy }: {
  items: readonly T[]; limit?: number; render: (item: T, index: number) => ComponentChildren; copy?: LocalizedWords;
}) {
  const [open, setOpen] = useState(false);
  const hidden = items.length - limit;
  const shown = open || hidden <= 0 ? items : items.slice(0, limit);
  return (
    <>
      <ul>{shown.map((item, index) => <li key={index}>{render(item, index)}</li>)}</ul>
      {hidden > 0 ? (
        <button type="button" class="btn" lang={copy?.lang} aria-expanded={open} onClick={() => setOpen(!open)}>
          {copy ? copy.say(open ? W.appListFewer : 'Show %1 more', hidden) : open ? W.appListFewer : W.appListMore(hidden)}
        </button>
      ) : null}
    </>
  );
}

/** One of section 8's degraded situations that can happen with no trip. */
export function Notice({ children }: { children: ComponentChildren }) {
  return <p class="notice" role="status">{children}</p>;
}

/** A short visual copy of an inline outcome. The inline message stays available and announces it once. */
export function ActionNotice({ text, error }: { text: string; error?: boolean }) {
  return <span key={text} class="action-notice" aria-hidden="true" data-notice={text} data-error={error || undefined} />;
}

export type DegradedKind = 'noRoute' | 'storageBlocked' | 'noSignalNoTrip';
const DEGRADED_TEXT: Record<DegradedKind, string> = {
  noRoute: W.appNoRoute,
  storageBlocked: W.appStorageBlocked,
  noSignalNoTrip: W.appNoSignalNoTrip,
};

export function Degraded({ kind }: { kind: DegradedKind }) {
  const text = DEGRADED_TEXT[kind];
  return <Notice>{useGermanTripText()?.say(text) ?? text}</Notice>;
}
