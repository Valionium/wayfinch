// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';

test('[FINCH-HINT] tab-only preferences, clear all on switch-off, and keep the older ride-only consent narrow', async () => {
  sessionStorage.setItem('wf:finch:1', 'hints');
  const first = await import('../../../src/ui/finch/session.ts');
  expect(first.planning.value).toBe(false);
  expect(first.topics.value).toEqual(['weather', 'daylight', 'water', 'food']);
  first.toggle('gear');
  first.toggle('food');
  first.quiet.value = 'private-trip';
  expect(Object.values(sessionStorage).join(' ')).not.toContain('private-trip');
  vi.resetModules();
  const next = await import('../../../src/ui/finch/session.ts');
  expect(next.planning.value).toBe(true);
  expect(next.topics.value).toEqual(['weather', 'daylight', 'water', 'gear']);
  expect(next.quiet.value).toBe('');
  next.remember('');
  expect(next.planning.value).toBe(false);
  expect(sessionStorage.length).toBe(0);
  expect(localStorage.length).toBe(0);
  next.remember('on');
  expect(next.topics.value).toEqual(['weather', 'daylight', 'water', 'food', 'gear', 'offline']);
  next.remember('hints');
  vi.resetModules();
  const last = await import('../../../src/ui/finch/session.ts');
  expect(last.planning.value).toBe(true);
  expect(last.topics.value).toEqual(next.topics.value);
});
