// @vitest-environment jsdom
import { render } from 'preact';
import { expect, test, vi } from 'vitest';
import { FRI, rainyStop } from './ahead-fixture.ts';
import { click, fakeActions, host, show, viewOf } from './ahead-helpers.tsx';

let finish!: () => void;
const ready = new Promise<void>(resolve => { finish = resolve; });
vi.mock('../../../src/ui/ahead/day-brief.tsx', async original => {
  await ready;
  return original();
});

test('[APP-OLD-OPEN] weather opens right away and keeps focus and details when the day plan loads', async () => {
  try {
    await show(viewOf(rainyStop({ now: FRI + ' 09:00', positions: [] })), fakeActions().actions);
    const toggle = host.querySelector<HTMLButtonElement>('[data-card="weather"] .ah-toggle')!;
    toggle.focus();
    await click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector('[data-day-brief]')).toBeNull();
    finish();
    await vi.waitFor(() => expect(host.querySelector('[data-day-brief]')).not.toBeNull(), { timeout: 5000 });
    const after = host.querySelector('[data-day-brief] [data-card="weather"] .ah-toggle');
    expect(after === toggle).toBe(true);
    expect(document.activeElement === toggle).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  } finally {
    finish();
    render(null, host);
  }
});
