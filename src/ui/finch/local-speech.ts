// Finch's local speech adapter. The presence of SpeechRecognition alone is
// insufficient: never start a recognition service without local processing.
type Lang = 'de' | 'en';
type Recognition = {
  processLocally: boolean; lang: string; continuous: boolean; interimResults: boolean;
  onresult: (event: { results: SpeechRecognitionResultList }) => void;
  onend: () => void; onerror: () => void; start(): void; abort(): void;
};
type Constructor = {
  new(): Recognition;
  available(options: { langs: string[]; processLocally: true }): Promise<string>;
  install?(options: { langs: string[]; processLocally: true }): Promise<boolean>;
};
type Host = Window & { SpeechRecognition?: Constructor; webkitSpeechRecognition?: Constructor };
type Events = {
  transcript: (value: string) => void; listening: (active: boolean) => void;
  reading: (active: boolean) => void; error: () => void;
};
const tag = { de: 'de-DE', en: 'en-US' };

function recognition(host: Host) {
  if (!host.isSecureContext || /HeadlessChrome\//.test(host.navigator?.userAgent ?? '') && !('chrome' in host)) return;
  return [host.SpeechRecognition, host.webkitSpeechRecognition].find(R => R && typeof R.available === 'function'
    && 'processLocally' in R.prototype);
}
export async function dictation(host: Host, lang: Lang, install = false) {
  try {
    const R = recognition(host);
    const options = { langs: [tag[lang]], processLocally: true as const };
    if (!R || (install && !await R.install?.(options))) return 'unavailable';
    const state = await R.available(options);
    return state === 'available' ? state : R.install && (state === 'downloadable' || state === 'downloading')
      ? 'downloadable' : 'unavailable';
  } catch { return 'unavailable'; }
}
export const speechAvailable = async (host: Host, lang: Lang) => await dictation(host, lang) === 'available';

export function localSpeech(host: Host, events: Events) {
  let mic: Recognition | undefined;
  let output: SpeechSynthesisUtterance | undefined;
  let timer: ReturnType<typeof setTimeout>;
  function cancel() {
    clearTimeout(timer);
    const input = mic;
    mic = undefined;
    if (input) {
      events.listening(false);
      try { input.abort(); } catch { /* Already stopped. */ }
    }
    if (output) {
      output = undefined;
      events.reading(false);
      host.speechSynthesis.cancel();
    }
  }
  function fail() { cancel(); events.error(); }
  function listen(lang: Lang) {
    cancel();
    try {
      const R = recognition(host);
      if (!R) return fail();
      const session = new R();
      session.processLocally = true;
      if (session.processLocally !== true) return fail();
      session.lang = tag[lang];
      session.continuous = session.interimResults = false;
      session.onresult = e => {
        if (mic !== session) return;
        const text = Array.from(e.results).filter(v => v.isFinal).map(v => v[0]?.transcript).join(' ').trim();
        if (text) { cancel(); events.transcript(text.slice(0, 240)); }
      };
      session.onend = session.onerror = () => { if (mic === session) fail(); };
      mic = session;
      events.listening(true);
      timer = setTimeout(fail, 30000);
      session.start();
    } catch { fail(); }
  }
  function speak(answer: string, lang: Lang) {
    cancel();
    try {
      const voice = host.speechSynthesis?.getVoices().find(v => v.localService === true &&
        v.lang.toLowerCase().split(/[-_]/)[0] === lang);
      if (!voice) return fail();
      const line = new (host as Window & typeof globalThis).SpeechSynthesisUtterance(answer);
      line.lang = voice.lang;
      line.voice = voice;
      if (!line.voice?.localService) return fail();
      line.onend = () => { if (output === line) { output = undefined; events.reading(false); } };
      line.onerror = () => { if (output === line) fail(); };
      output = line;
      events.reading(true);
      host.speechSynthesis.speak(line);
    } catch { fail(); }
  }
  return { listen, speak, cancel };
}
