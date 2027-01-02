import { expect, test, vi } from 'vitest';
import { install, generate, installed, remove, grounded } from '../../../src/ui/finch/model.ts';

test('[FINCH-MODEL] mobile downloads reject wrong ranges and corrupt bytes, then resume only verified parts', async () => {
  const saved = new Map<string, Response>();
  const cache = {
    keys: async () => [...saved.keys()].map(url => new Request(url)),
    match: async (url: string) => saved.get(url)?.clone(),
    put: async (key: string, value: Response) => { saved.set(key, value); },
    addAll: async (requests: Request[]) => {
      expect(requests).toHaveLength(1);
      expect(requests[0]!.integrity).toMatch(/^sha256-/);
      saved.set(requests[0]!.url, new Response('wasm'));
    },
  };
  vi.stubGlobal('caches', { open: async () => cache, has: async () => true, delete: async () => saved.clear() });
  const network = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response('wrong file'));
  vi.stubGlobal('fetch', network);
  const ctrl = new AbortController();
  try {
    await expect(install(ctrl.signal)).rejects.toThrow('range');
    expect(await installed()).toBe(false);
    network.mockImplementation(async () => new Response('bad', { status: 206 }));
    await expect(install(ctrl.signal)).rejects.toThrow('integrity');
    expect(saved.size).toBe(1);
    const options = network.mock.calls[0]![1];
    expect(options).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctrl.signal });
    expect(new Headers(options.headers).get('Range')).toBe('bytes=0-16777215');
    const part = new Uint8Array(16 * 1024 * 1024);
    network.mockImplementation(async () => new Response(part, { status: 206 }));
    await expect(install(ctrl.signal)).rejects.toThrow('integrity');
    expect(saved.size).toBe(1);
    const hash = Uint8Array.from(atob('KLITaWh5j92RXGSmP38eCkGDk0RzWfzXOniqXWfd3Uc='), c => c.charCodeAt(0));
    vi.spyOn(crypto.subtle, 'digest').mockResolvedValueOnce(hash.buffer);
    await expect(install(ctrl.signal)).rejects.toThrow('integrity');
    expect(saved.size).toBe(2);
    expect(await installed()).toBe(false);
    network.mockClear();
    await expect(install(ctrl.signal)).rejects.toThrow('integrity');
    expect(new Headers(network.mock.calls[0]![1].headers).get('Range')).toBe('bytes=16777216-33554431');
    await remove();
    expect(saved.size).toBe(0);
  } finally { vi.restoreAllMocks(); vi.unstubAllGlobals(); }
});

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

test('[FINCH-MODEL] rephrasing cannot reverse a restriction, separate a quantity from its limit or swap named controls', () => {
  for (const [source, candidate, german] of [
    ['Do not delete the trip.', 'Delete the trip.', false],
    ['Without internet the street map is not available.', 'The street map is available.', false],
    ['Choose a GPX file up to 20 MB.', 'Choose a GPX file 20 MB.', false],
    ['Open “Trip”, then “Route map”.', 'Open Trip.', false],
    ['Open “Trip”, then “Route map”.', 'Open Route map then Trip.', false],
    ['Open "Trip", then "Route map".', 'Open Trip.', false],
    ['Du kannst hier keine Tour löschen.', 'Du kannst hier eine Tour löschen.', true],
    ['Tour nicht löschen.', 'Tour löschen.', true],
    ['Das geht nur offline.', 'Das geht offline.', true],
    ['Wähle „Tour“ und „Buchungen“.', 'Wähle Tour.', true],
    ['Die Grenze ist 2,5 MB.', 'Die Grenze ist 5,2 MB.', true],
    ['Open Trip. See https://example.com', 'Open Trip.', false],
    ['Open Trip.', 'Open Trip. Open Trip.', false],
    ['Open Trip.', 'Open Trip. Open Trip. Open Trip.', false],
    ['Open “Trip”. Choose “Map”.', 'Open Triplet Map.', false],
    ['Open “Trip”. Choose “Map”. Triplet.', 'Open Triplet Map.', false],
    ['Download the map before leaving.', 'Download the map.', false],
    ['Open Trip.', 'Open Trip \u202e', false],
  ] as const) {
    expect(grounded(candidate, source, german), candidate).toBe(false);
  }
  expect(grounded('Open Trip then Route map.', 'Open “Trip”, then “Route map”.', false)).toBe(true);
  expect(grounded('Wähle Tour und Buchungen.', 'Wähle „Tour“ und „Buchungen“.', true)).toBe(true);
  expect(grounded('Unter Tour findest du die Streckenkarte.', 'Öffne unter Tour die Streckenkarte.', true)).toBe(true);
});

test('[FINCH-MODEL] do not start a large download offline or with too little browser space', async () => {
  const request = vi.fn();
  const ctrl = new AbortController();
  vi.stubGlobal('caches', { open: async () => ({ addAll: request }) });
  try {
    vi.stubGlobal('navigator', { onLine: false });
    await expect(install(ctrl.signal)).rejects.toThrow('offline');
    vi.stubGlobal('navigator', { onLine: true, storage: { estimate: async () => ({ quota: 800_000_000, usage: 350_000_000 }) } });
    await expect(install(ctrl.signal)).rejects.toThrow('space');
    expect(request).not.toHaveBeenCalled();
    ctrl.abort();
    await expect(install(ctrl.signal)).rejects.toMatchObject({ name: 'AbortError' });
  } finally { vi.unstubAllGlobals(); }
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
  const stores = { open: vi.fn(async () => cache), has: vi.fn(async () => local.size !== 0),
    delete: async () => { local.clear(); return true; } };
  vi.stubGlobal('caches', stores);
  const exit = vi.fn(async () => {});
  const prompt = vi.fn(async () => ({ choices: [{ message: { content: 'Open Trip.' } }] }));
  try {
    expect(await installed()).toBe(false);
    expect(request).not.toHaveBeenCalled();
    expect(stores.open).not.toHaveBeenCalled();
    const ctrl = new AbortController();
    await install(ctrl.signal);
    expect(request).toHaveBeenCalledTimes(1);
    expect(local.size).toBe(2);
    expect(await installed()).toBe(true);
    const engine = { loadModel: vi.fn(), createChatCompletion: prompt, exit };
    const explain = () => generate('How do I import a track?', 'Choose a GPX file in Trip.', false, ctrl.signal, async () => engine);
    expect(await explain()).toBe('Open Trip.');
    expect(JSON.stringify(prompt.mock.calls)).toContain('Choose a GPX file in Trip.');
    expect(JSON.stringify(prompt.mock.calls)).not.toContain('How do I import a track?');
    expect(exit).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledTimes(1);
    ctrl.abort();
    await expect(explain()).rejects.toThrow();
    expect(prompt).toHaveBeenCalledOnce();
    await remove();
    stores.open.mockClear();
    expect(await installed()).toBe(false);
    expect(stores.open).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});
