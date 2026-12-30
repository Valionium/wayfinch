import { expect, test, vi } from 'vitest';
import { localSpeech, speechAvailable } from '../../../src/ui/finch/local-speech.ts';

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
