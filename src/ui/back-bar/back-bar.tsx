// <BackBar>: the one top bar of Wayfinch's tools (back-bar.ts), here for the tyre tool and, when it merges, Bike care. In the tool's own
// chunk with its words (en-tools.ts): the first screen carries none of it.
import { useEffect, useRef } from 'preact/hooks';
import { TL } from '../../core/wording/en-tools.ts';
import { watchBar } from './back-bar.ts';
import { toolOrigin } from '../tool-return.ts';
import { language } from '../language.ts';
// The style comes with this chunk, never in the first screen's stylesheet (the app's CSS is one file: review of PR 70, M2).
import css from './back-bar.css?inline';

export function ToolBack() {
  const from = toolOrigin();
  const de = language.value === 'de';
  const label = from === '#/trip' ? (de ? 'Tour' : 'Trip') : from === '#/you' ? (de ? 'Du' : 'You')
    : from === '#/tools?finder' ? (de ? 'Fahrradtyp' : 'Bike finder') : de ? 'Werkzeuge' : 'Tools';
  return <BackBar href={from ?? '#/tools'} label={'← ' + label} lang={language.value} />;
}

export function BackBar({ href, label = TL.toolsBack, lang }: { href: string; label?: string; lang?: string }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => (bar.current ? watchBar(bar.current) : undefined), []);
  useEffect(() => {
    const leave = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.repeat || document.querySelector('dialog[open]')) return;
      if (e.target instanceof HTMLInputElement && e.target.type === 'search' && e.target.value) return;
      bar.current?.querySelector('a')?.click();
    };
    window.addEventListener('keydown', leave);
    return () => window.removeEventListener('keydown', leave);
  }, []);
  return (
    <div class="wf-bar wf-bar-app" ref={bar} lang={lang}>
      <style>{css}</style>
      <a href={href} onClick={e => {
        if (e.button || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey || href !== toolOrigin()) return;
        e.preventDefault();
        history.back();
      }}>{label}</a>
    </div>
  );
}
