import { expect, test, vi } from 'vitest';
import { localSpeech, speechAvailable } from '../../../src/ui/finch/local-speech.ts';
import { dictation } from '../../../src/ui/finch/local-speech.ts';

test('[FINCH-VOICE] offer a local language pack only on request, and verify it after installation', async () => {
  let state = 'downloadable';
  const install = vi.fn(async () => { state = 'available'; return true; });
  class Device {
    static available = async () => state;
    static install = install;
    get processLocally() { return true; }
  }
  const host = { isSecureContext: true, SpeechRecognition: Device } as unknown as Window;
  expect(await dictation(host, 'de')).toBe('downloadable');
  expect(install).not.toHaveBeenCalled();
  expect(await dictation(host, 'de', true)).toBe('available');
  expect(install).toHaveBeenCalledExactlyOnceWith({ langs: ['de-DE'], processLocally: true });
  state = 'downloadable';
  install.mockResolvedValueOnce(false);
  expect(await dictation(host, 'en', true)).not.toBe('available');
  expect(await dictation({ isSecureContext: false } as Window, 'en', true)).toBe('unavailable');
});

test('[FINCH-VOICE] interim, cancelled and repeated results cannot submit a second question', () => {
  const transcript = vi.fn();
  let active!: (event: unknown) => void;
  class Device {
    static available = async () => 'available';
    get processLocally() { return true; }
    set processLocally(value: boolean) { expect(value).toBe(true); }
    onresult!: (event: unknown) => void;
    start() { active = this.onresult; }
    abort() {}
  }
  const api = localSpeech({ isSecureContext: true, SpeechRecognition: Device } as unknown as Window, {
    listening: vi.fn(), reading: vi.fn(), error: vi.fn(), transcript,
  });
  const result = (isFinal: boolean) => ({ results: [{ isFinal, 0: { transcript: 'Route von Heidelberg nach Mannheim' } }] });
  api.listen('de');
  const first = active;
  first(result(false));
  api.cancel();
  api.listen('de');
  first(result(true));
  expect(transcript).not.toHaveBeenCalled();
  active(result(true));
  active(result(true));
  expect(transcript).toHaveBeenCalledExactlyOnceWith('Route von Heidelberg nach Mannheim');
});

test('[FINCH-VOICE] never start remote-only recognition or synthesise through a remote voice', async () => {
  const start = vi.fn(), speak = vi.fn(), error = vi.fn();
  const host = { isSecureContext: true, SpeechRecognition: class {
    static available = async () => 'available';
    start = start;
  }, speechSynthesis: { speak, getVoices: () => [{ lang: 'de-DE', localService: false }] }, SpeechSynthesisUtterance: class {} };
  const events = { error, listening: vi.fn(), submit: vi.fn(), reading: vi.fn(), transcript: vi.fn() };
  const browser = host as unknown as Window;
  expect(await speechAvailable(browser, 'de')).toBe(false);
  const api = localSpeech(browser, events);
  api.listen('de');
  expect(start).not.toHaveBeenCalled();
  vi.useFakeTimers();
  try {
    api.speak('Plan', 'de');
    vi.advanceTimersByTime(6000);
    expect(error).toHaveBeenCalled();
    expect(speak).not.toHaveBeenCalled();
  } finally { api.cancel(); vi.useRealTimers(); }
});
