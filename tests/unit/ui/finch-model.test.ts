import { expect, test, vi } from 'vitest';
import { install, generate, installed, remove, grounded } from '../../../src/ui/finch/model.ts';

test('[FINCH-MODEL] reject newly invented short actions and figures even when surrounded by matching text', () => {
  const ref = 'Open Trip. Choose a GPX file. Up to 20 MB.';
  for (const answer of ['Open Trip. Choose a GPX file via SMS.', 'Open Trip. Choose a GPX file. Up to 2 MB.',
    'Open Trip. Choose a GPX file and pay.', 'Open Trip. Click search. Choose a GPX file.'])
    expect(grounded(answer, ref, false), answer).toBe(false);
});

test('[FINCH-MODEL] reject an invented search bar, quantities and actionable links', () => {
  expect(grounded('Der Gepäckplaner ist in der Taschen & Ausrüstung unter Tour → Gepäck.',
    'Öffne unter „Werkzeuge“ den Gepäckplaner. Die Ausrüstung erreichst du über „Taschen & Ausrüstung“ unter Tour → Gepäck.', true)).toBe(false);
  const ref = 'Open Trip. Choose a GPX file.';
  for (const text of ['Open the search bar in Trip.', 'Open Trip 2', 'Open Trip https://example.com', '<img src=x>', 'Open Trip. Choose a GPX file.'])
    expect(grounded(text, ref, true)).toBe(false);
  expect(grounded('Choose a GPX file in Trip.', ref, false)).toBe(true);
});

test('[FINCH-MODEL] atomic explicit installation, local-only prompts, removal and cancellation', async () => {
  const local = new Map<string, Response>();
  const request = vi.fn(async (requests: Request[]) => {
    for (const r of requests) {
      expect(r.credentials).toBe('omit');
      expect(r.referrerPolicy).toBe('no-referrer');
      expect(r.integrity).toMatch(/^sha256-.{44}$/);
      local.set(r.url, new Response('fixture'));
    }
  });
  const cache = { addAll: request, match: async (url: string) => local.get(url)?.clone() };
  const stores = { open: async () => cache, delete: async () => { local.clear(); return true; } };
  vi.stubGlobal('caches', stores);
  const exit = vi.fn(async () => {});
  const prompt = vi.fn(async () => ({ choices: [{ message: { content: 'Open Trip.' } }] }));
  try {
    expect(await installed()).toBe(false);
    expect(request).not.toHaveBeenCalled();
    const ctrl = new AbortController();
    await install(ctrl.signal);
    expect(request).toHaveBeenCalledTimes(1);
    expect(local.size).toBe(2);
    expect(await installed()).toBe(true);
    const engine = { loadModel: vi.fn(), createChatCompletion: prompt, exit };
    const explain = () => generate('How do I import a track?', 'Choose a GPX file in Trip.', false, ctrl.signal, async () => engine);
    expect(await explain()).toBe('Open Trip.');
    expect(JSON.stringify(prompt.mock.calls)).toContain('Choose a GPX file in Trip.');
    expect(exit).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledTimes(1);
    ctrl.abort();
    await expect(explain()).rejects.toThrow();
    expect(prompt).toHaveBeenCalledOnce();
    await remove();
    expect(await installed()).toBe(false);
  } finally { vi.unstubAllGlobals(); }
});
