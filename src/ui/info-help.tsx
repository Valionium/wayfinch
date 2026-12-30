import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';
import { W } from '../core/wording/en.ts';
import './info-help.css';
import { FinchButton } from './finch/button.tsx';

export function InfoHelp({ title, children, closeLabel = W.appAheadClose }: { title: string; children: ComponentChildren; closeLabel?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" class="info-help" aria-label={title} aria-haspopup="dialog" onClick={() => dialog.current?.showModal()} />
      <dialog ref={dialog} class="info-help-dialog" aria-label={title}>
        {children}
        <FinchButton />
        <button type="button" class="btn" onClick={() => dialog.current?.close()}>{closeLabel}</button>
      </dialog>
    </>
  );
}
