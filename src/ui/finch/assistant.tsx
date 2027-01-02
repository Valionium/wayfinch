import { useEffect, useRef, useState } from 'preact/hooks';
import { canRewrite, generate, install, parts, remove, savedParts } from './model.ts';

type Source = { text: string; answer: string; id?: string };

// This extra explanation is plain text. It cannot navigate, update the plan
// or replace the original. Never send live trip facts or repairs to the model.
export function Assistant({ source, de }: { source?: Source; de: boolean }) {
  const t = (en: string, german: string) => de ? german : en;
  const [done, set] = useState(0);
  const ready = done === parts;
  const [pending, wait] = useState(false);
  const [result, say] = useState('');
  const active = useRef<AbortController | null>(null);
  const allowed = !!source && /^(help-|part-|build-|finder-)/.test(source.id ?? '') && canRewrite(source.answer);
  function stop() {
    active.current?.abort();
    active.current = null;
    wait(false);
    say('');
  }
  useEffect(() => {
    let open = true;
    void savedParts().then(value => { if (open && !active.current) set(value); }).catch(() => {});
    return () => { open = false; active.current?.abort(); };
  }, []);
  // A new question invalidates a paraphrase, not the requested download.
  useEffect(() => { if (ready) stop(); }, [source]);
  async function run(explain: boolean, discard = false) {
    stop();
    wait(true);
    const ctrl = active.current = new AbortController();
    try {
      if (explain && source && allowed) {
        const reply = await generate(source.text, source.answer, de, ctrl.signal);
        if (!ctrl.signal.aborted) say(reply ?? t('I couldn’t verify the wording. Please use the original answer above.',
          'Diese Formulierung konnte ich nicht prüfen. Nutze bitte die Originalantwort oben.'));
      } else {
        if (ready || discard) await remove();
        else await install(ctrl.signal, n => { if (!ctrl.signal.aborted) set(n); });
        if (!ctrl.signal.aborted) {
          const saved = await savedParts();
          if (!ready && !discard && saved !== parts) throw Error('storage');
          if (!ctrl.signal.aborted) set(saved);
        }
      }
    } catch (e) {
      if (!ctrl.signal.aborted) {
        const cause = e instanceof Error ? e.message : '';
        say(t('Model unavailable. ', 'Modell nicht verfügbar. ') + (
          cause === 'offline' ? t('Connect to Wi-Fi and try again.', 'Verbinde dich mit WLAN und versuche es erneut.') :
          cause === 'space' || e instanceof DOMException && e.name === 'QuotaExceededError' ?
            t('Free at least 502 MB in browser storage.', 'Schaffe mindestens 502 MB freien Browserspeicher.') :
          cause === 'storage' || e instanceof DOMException && e.name === 'SecurityError' ?
            t('Allow site storage in a regular browser tab.', 'Erlaube Websitedaten in einem normalen Browser-Tab.') :
          explain ? t('Close other apps to free memory.', 'Schließe andere Apps, um Arbeitsspeicher freizugeben.') :
          cause === 'integrity' ? t('Verification failed. The invalid part was discarded.', 'Prüfung fehlgeschlagen. Der fehlerhafte Teil wurde verworfen.') :
          cause === 'range' ? t('This connection does not support partial downloads. Try another network.', 'Diese Verbindung unterstützt keine Teildownloads. Versuche ein anderes Netz.') :
            t('Download interrupted. Try again on Wi-Fi. Verified parts are saved.', 'Download unterbrochen. Versuche es im WLAN erneut. Geprüfte Teile bleiben gespeichert.')));
        const saved = await savedParts().catch(() => 0);
        if (!ctrl.signal.aborted) set(saved);
      }
    } finally { if (!ctrl.signal.aborted) wait(false); }
  }
  return <section class="finch-model">
    {pending ? <button class="btn" type="button" onClick={stop}>{ready ? t('Stop AI', 'KI stoppen') : t('Cancel download', 'Download abbrechen')}</button>
      : ready && allowed && <button class="btn" type="button" onClick={() => void run(true)}>{t('Explain with local AI', 'Mit lokaler KI erklären')}</button>}
    <div role="status">{pending ? (ready ? t('Thinking on this device…', 'Ich formuliere auf diesem Gerät…') :
      t('Downloading and checking… ', 'Laden und prüfen… ') + done + '/' + parts) : result}</div>
    <details>
      <summary>{t('Offline AI', 'Offline-KI')} · {ready ? t('Installed', 'Installiert') : '501 MB'}</summary>
      <p>{t('Finch Basic answers questions and calculates your trip offline without a model download.',
        'Finch Basic beantwortet Fragen und berechnet deine Tour offline ohne Modelldownload.')}</p>
      <strong>Finch Standard</strong>
      <p>{t('Qwen2.5 0.5B can rephrase app help and parts explanations. It can make mistakes. For repairs and calculations use the original instructions.',
        'Qwen2.5 0.5B kann die App-Hilfe und Bauteile anders erklären. Die KI kann sich irren. Bei Reparaturen und Berechnungen gilt die Originalanleitung.')}</p>
      <p>{t('An optional download from Hugging Face and jsDelivr. They receive your IP, never questions or trip data. Files stay in browser storage until removed or cleared. Use Wi-Fi. May be slow on phones.',
        'Optionaler Download von Hugging Face und jsDelivr. Sie erhalten deine IP-Adresse. Fragen und Tourdaten bleiben lokal. Die Dateien bleiben bis zum Löschen im Browserspeicher. Nutze WLAN. Auf Handys kann die KI langsam sein.')}</p>
      <p><a href="/vendor/wllama-4.1.0/LICENCE.txt" target="_blank" rel="noreferrer">wllama 4.1.0 · MIT</a> · <a
        href="https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF" target="_blank" rel="noreferrer">{t('Qwen licence (online)', 'Qwen-Lizenz (online)')}</a></p>
      <button class="btn" type="button" disabled={pending} onClick={() => void run(false)}>{ready ? t('Remove model', 'Modell entfernen') :
        done ? t('Resume download · ', 'Weiterladen · ') + done + '/' + parts :
        t('Download model · 501 MB', 'Modell laden · 501 MB')}</button>
      {!pending && !ready && done > 0 && <button class="btn" type="button" onClick={() => void run(false, true)}>
        {t('Remove partial download', 'Teildownload löschen')}</button>}
    </details>
  </section>;
}
