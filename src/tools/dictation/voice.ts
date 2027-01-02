import { dictation, localSpeech } from '../../ui/finch/local-speech.ts';
import { cacheName, download, saved, total } from './pack.ts';
import { record } from './record.ts';

type State = Awaited<ReturnType<typeof dictation>> | 'installing';
type Events = Parameters<typeof localSpeech>[1] & { available: (state: State) => void };

// An embeddable microphone control. Browser speech is only used when the
// browser guarantees local execution. Whisper has its own opt-in and storage.
export function microphone(root: HTMLElement, de: boolean, language: 'en' | 'de', events: Events) {
  const t = (en: string, german: string) => de ? german : en;
  const device = localSpeech(window, events);
  let native: State = 'unavailable';
  let count = 0;
  let disposed = false;
  let pending: AbortController | undefined;
  let stop: (() => void) | undefined;
  const panel = document.createElement('section');
  const status = document.createElement('small');
  status.setAttribute('role', 'status');
  root.replaceChildren(panel, status);
  function button(label: string, click: () => void) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'btn';
    node.textContent = label;
    node.onclick = click;
    panel.append(node);
  }
  function show(message = '') {
    if (disposed) return;
    status.textContent = message;
    panel.replaceChildren();
    const supported = window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === 'function' &&
      ['MediaRecorder', 'AudioContext', 'OfflineAudioContext', 'WebAssembly', 'Worker', 'caches'].every(key => key in window);
    events.available(supported && count === total ? 'available' : native);
    if (supported && count < total && (native !== 'available' || count)) {
      const notice = document.createElement('small');
      notice.textContent = t(
        'English and German · Whisper Tiny (Apache 2.0). Hugging Face and jsDelivr receive your IP during download. Audio stays here. Works without the 501 MB model.',
        'Deutsch und Englisch · Whisper Tiny (Apache 2.0). Hugging Face und jsDelivr erhalten beim Laden deine IP. Das Diktat bleibt auf dem Gerät. Funktioniert ohne das 501-MB-Modell.');
      panel.append(notice);
      button((count ? t('Resume offline voice', 'Sprachpaket weiterladen') : t('Download offline voice', 'Offline-Sprache laden')) + ' · 55 MB', install);
    }
    if (count) button(t('Remove offline voice', 'Sprachpaket löschen'), async () => {
      try {
        await caches.delete(cacheName);
        count = 0;
        show(t('Voice files removed.', 'Sprachdateien gelöscht.'));
      } catch { show(t('Could not remove voice files.', 'Löschen fehlgeschlagen.')); }
    });
  }
  async function check(install = false) {
    native = await dictation(window, language, install);
    count = await saved().catch(() => 0);
    show();
  }
  async function install() {
    const controller = new AbortController();
    pending = controller;
    events.available('installing');
    panel.replaceChildren();
    button(t('Cancel download', 'Download abbrechen'), () => controller.abort());
    const progress = (n: number) => {
      status.textContent = t('Downloading and checking ', 'Laden und prüfen ') + n + '/' + total;
    };
    progress(0);
    try {
      await download(controller.signal, progress);
      count = total;
      show(t('Ready. Tap the microphone to speak.', 'Bereit. Tippe zum Sprechen aufs Mikrofon.'));
    } catch (error) {
      count = await saved().catch(() => 0);
      show(controller.signal.aborted ? '' : error instanceof Error && error.message === 'integrity'
        ? t('Verification failed. Retry on Wi-Fi.', 'Prüfung fehlgeschlagen. Im WLAN erneut versuchen.')
        : error instanceof Error && error.name === 'QuotaExceededError'
          ? t('Free up storage and retry.', 'Speicher freigeben und erneut versuchen.')
          : t('Check connection and browser storage. Retry to resume.', 'Verbindung und Browserspeicher prüfen. Zum Fortsetzen erneut versuchen.'));
    } finally { pending = undefined; }
  }
  function cancel() {
    device.cancel();
    if (!stop) return;
    stop();
    stop = undefined;
    events.listening(false);
    show();
  }
  function listen() {
    cancel();
    if (count !== total || native === 'available') return device.listen(language);
    events.listening(true);
    panel.replaceChildren();
    status.textContent = t('Waiting for microphone…', 'Warte auf Mikrofon…');
    stop = record(language, {
      recording: finish => {
        button(t('Finish speaking', 'Fertig gesprochen'), finish);
        status.textContent = t('Pause to finish · up to 20 seconds', 'Pause zum Beenden · bis 20 Sekunden');
      },
      thinking: () => {
        panel.replaceChildren();
        status.textContent = t('Microphone off. Transcribing locally…', 'Mikrofon aus. Text wird lokal erkannt…');
      },
      final: text => { cancel(); events.transcript(text); },
      fail: reason => {
        cancel();
        if (reason === 'mic') return events.error();
        if (reason === 'worker') void checkAfterFailure();
        else status.textContent = t('No speech detected. Try again.', 'Keine Sprache erkannt. Bitte erneut versuchen.');
      },
    });
  }
  async function checkAfterFailure() {
    count = await saved().catch(() => 0);
    if (!disposed && !stop) show(count === total
      ? t('Could not transcribe. Close other apps and try again.', 'Keine Erkennung. Schließe andere Apps und versuche es erneut.')
      : t('Voice files missing. Resume the download.', 'Sprachdateien fehlen. Setze den Download fort.'));
  }
  void check();
  return {
    cancel, listen, speak: device.speak, install: () => check(true),
    dispose() { disposed = true; pending?.abort(); cancel(); root.replaceChildren(); },
  };
}
