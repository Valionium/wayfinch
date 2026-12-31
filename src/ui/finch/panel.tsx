import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { localSpeech, speechAvailable } from './local-speech.ts';
import { rideFacts, type Facts } from '../../core/finch/ride.ts';
import { outlook, period } from '../../core/finch/outlook.ts';
import { readInputs } from '../../store/inputs.ts';
import { intent, reply, unavailable } from '../../core/finch/talk.ts';
import { needsReference } from '../../core/finch/vocabulary.ts';
import { tryBags } from './packing.ts';
import { delay, stamp, startRequest, type Change } from '../../core/finch/delay.ts';
import type { Thread } from './split.ts';
import { confirmStart, previousRide } from '../../store/finch.ts';
import { access, remember, toggle, topics } from './session.ts';
import { Assistant } from './assistant.tsx';
import './panel.css';

// Only known section identifiers leave the view. Never scrape arbitrary
// text, field values, journal entries or identifiers from the URL.
function currentSection() {
  const frame = window.frameElement?.getAttribute('data-finch-frame');
  if (frame) return frame;
  const refusal = document.querySelector<HTMLElement>('[data-gpx-refusal]')?.dataset.gpxRefusal;
  if (refusal) return refusal;
  for (const element of document.querySelectorAll('main details[open]')) {
    const box = element.getBoundingClientRect();
    if (box.bottom > 0 && box.top < innerHeight)
      for (const key of element.getAttributeNames()) if (key.startsWith('data-')) return key.slice(5);
  }
  return location.hash || '#/' + (document.querySelector('main')?.dataset.screen || 'trip');
}

export function Panel({ de, close, install }: { de: boolean; close: () => void; install?: boolean }) {
  const t = (en: string, german: string) => de ? german : en;
  const dialog = useRef<HTMLDialogElement>(null);
  const on = !!access.value;
  const [facts, show] = useState<Facts | null>();
  const [text, edit] = useState('');
  const [busy, wait] = useState(false);
  const [turns, chat] = useState<(Thread & { text: string; answer: string; href?: string; more?: string; id?: string; choices?: string[]; open?: () => void; consent?: string })[]>([]);
  const page = window.frameElement?.getAttribute('data-finch-frame');
  const last = turns.at(-1);
  const [change, propose] = useState<Change | null>(null);
  const [mic, available] = useState(false);
  const [listening, listen] = useState(false);
  const [reading, read] = useState(false);
  const [error, fail] = useState(false);
  const lang = de ? 'de' : 'en';
  const voice = useMemo(() => localSpeech(window, {
    listening: listen, reading: read, error: () => fail(true), transcript: value => {
      edit(value);
      dialog.current?.querySelector<HTMLInputElement>('form input')?.focus();
    },
  }), []);
  useEffect(() => {
    if (!on) return;
    let active = true;
    void speechAvailable(window, lang).then(ok => { if (active) available(ok); });
    const stop = () => { if (document.hidden) voice.cancel(); };
    document.addEventListener('visibilitychange', stop);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', stop);
      voice.cancel();
    };
  }, [on, lang, voice]);
  async function apply(proposal: Change) {
    voice.cancel();
    propose(null);
    wait(true);
    const success = await confirmStart(proposal, () => new Date()).catch(() => false);
    if (success && facts) show({ ...facts, start: proposal.time });
    const answer = success ? t('Saved for tomorrow only.', 'Nur für morgen gespeichert.') + ' · ' + proposal.time :
      t('Not saved. Please check the current trip.', 'Nicht gespeichert. Prüfe bitte die aktuelle Tour.');
    chat([...turns.slice(0, -1), { ...last!, answer }]);
    wait(false);
  }
  async function ask(raw: string, reset = false, loaded?: boolean) {
    if (!raw.trim() || busy) return;
    voice.cancel();
    fail(false);
    wait(true);
    edit('');
    propose(null);
    const question = loaded === undefined ? intent(raw, last?.question) : last!.question;
    const now = new Date();
    try {
      if (question.topic === 'unsupported') {
        chat([...turns.slice(-2), { text: raw, question, answer: unavailable(de) }]);
        return;
      }
      const start = reset || startRequest(raw);
      const lookup = !start && !question.stages && !question.subject && (last?.id || needsReference(raw, question.topic));
      const section = lookup && currentSection();
      const reference = lookup && await import('../../core/finch/help.ts').catch(() => null);
      if (reference === null) {
        const answer = t('App help could not load. Reopen Wayfinch when online. Ride questions still work.',
          'Die App-Hilfe konnte nicht geladen werden. Öffne Wayfinch erneut mit Internet. Tourfragen funktionieren weiterhin.');
        chat([...turns.slice(-2), { text: raw, question, answer }]);
        return;
      }
      const guide = reference && reference.appHelp(raw, de, section || '', question, last?.id);
      if (guide) {
        if (guide.id === 'calc-pressure') {
          const split = document.querySelector('.tyre-split strong')?.textContent;
          if (split) guide.answer = split + '\n' + guide.answer;
        }
        const { section } = guide;
        const byDate = question.today || question.tomorrow || question.on || question.calendar;
        let day = ['nav-export', 'route-map', 'bed', 'train'].includes(section ?? '') ? byDate ? 0 : question.stage : null;
        let guard: string | undefined;
        if (day != null) {
          const current = await readInputs(now, 'readonly');
          if (current && byDate) day = period(current, question).stage;
          if (!current?.trip.route.stages[day - 1]) {
            chat([...turns.slice(-2), { text: raw, question, answer: t('No such stage in this trip.', 'Diese Etappe gibt es nicht in der Tour.') }]);
            return;
          }
          guard = stamp(current.trip);
        }
        const open = !page && section && section !== 'trip' ? () => {
          void import('../trip/inspect.ts').then(({ jump }) => {
            jump.value = { section, day: day ?? 0, valid: trip => !guard || guard === stamp(trip) };
          }).catch(() => undefined);
        } : undefined;
        chat([...turns.slice(-2), { text: raw, question: { topic: 'help', tomorrow: false, details: false }, ...guide, open }]);
        return;
      }
      const inputs = await readInputs(now, 'readonly');
      if (!inputs) throw Error();
      const bags = question.topic === 'bags' ? await tryBags(inputs.trip, now).catch(() => null) : null;
      const current = rideFacts(inputs, bags);
      show(current);
      if (question.subject === 'personal') {
        const reply = await (await import('./details.ts')).personal(inputs, question, de, loaded, last?.consent);
        chat([...turns.slice(-2), { text: raw, question, ...reply }]);
        return;
      }
      if (question.subject && ['split', 'shorten', 'flatter', 'lower', 'camp', 'A', 'B'].includes(question.subject)) {
        const reply = await (await import('./details.ts')).suggestions(inputs, question, last, de);
        chat([...turns.slice(-2), { text: raw, question, guard: stamp(inputs.trip), ...reply }]);
        return;
      }
      const previous = question.topic === 'history' ? await previousRide(current.today) : null;
      const request = delay(raw, inputs, reset);
      propose(request);
      const answer = request ? [request.date + ' · ' + request.before + ' → ' + request.time,
        t('Stage finish around ', 'Etappenziel gegen ') + request.arrival,
        request.light === 'fine' ? t('Check opening times and weather.', 'Prüfe Öffnungszeiten und Wetter.') :
          t('Check daylight, opening times and weather.', 'Prüfe Tageslicht, Öffnungszeiten und Wetter.')].join('\n')
        : /schlafen|später starten|sleep in|hour later/.test(raw.toLowerCase()) || start
          ? t('I can’t shift this stage. Check the date and the 04:00–14:00 start range.', 'Ich kann diese Etappe nicht verschieben. Prüfe das Datum und die Startzeit von 04:00 bis 14:00 Uhr.')
          : outlook(inputs, question, de) ?? (question.subject &&
            await (await import('./details.ts')).details(inputs, question, raw, de)) ?? reply(current, question, de, previous);
      const href = question.subject === 'service' ? '#/tools/care' : undefined;
      const choices = question.subject === 'remaining' || question.subject === 'item' || question.subject === 'departure'
        ? [t('How do I open the packing list?', 'Wie öffne ich die Packliste?')] : undefined;
      chat([...turns.slice(-2), { text: raw, question, answer, href, choices, guard: question.stages && stamp(inputs.trip) }]);
    } catch {
      show(null);
      const answer = question.topic === 'help' && !question.subject
        ? t('Do you mean importing a route, installing the app or using a tool? Try naming the feature.', 'Meinst du den Streckenimport, die Installation oder ein Werkzeug? Nenne mir die Funktion.')
        : t('Open a trip for ride details. I can already help with the app.', 'Öffne für Fahrtdaten eine Tour. Fragen zur App kann ich schon jetzt beantworten.');
      chat([...turns.slice(-2), { text: raw, question, answer }]);
    }
    finally { wait(false); }
  }
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => {
    if (!on) return;
    let active = true;
    if (install) void ask(t('Cannot install the app', 'Kann die App nicht installieren'));
    void readInputs(new Date(), 'readonly').then(i => i && rideFacts(i, null)).catch(() => null)
      .then(result => { if (active) show(result); });
    return () => { active = false; };
  }, [on]);
  function suggestions() {
    if (last?.choices) return last.choices;
    if (facts && facts.stages.length > 1 && last?.question.topic === 'plan') return [
      t('Compare stages 1 and 2', 'Vergleiche Etappe 1 und 2'),
      t('Longest stage?', 'Längste Etappe?'), t('Which stage takes the longest?', 'Welche Etappe dauert am längsten?'),
      t('Most climbing?', 'Meiste Höhenmeter?'), t('All stages', 'Alle Etappen'),
    ];
    if (last && last.href !== '') {
      return facts && last.question.topic !== 'help' ? [t('More detail', 'Mehr Details'), t('App help', 'App-Hilfe')] : [];
    }
    if (facts && !last) return [t('How far?', 'Wie weit?'), t('Rain?', 'Regen?'), t('Water', 'Wasser'), t('Bags', 'Taschen'),
      t('Personal ride advice', 'Persönliche Tourberatung'), t('Last trip', 'Letzte Tour'), t('All stages', 'Alle Etappen'), t('What can I do here?', 'Was kann ich hier tun?'), t('App help', 'App-Hilfe')];
    return [t('What can I do here?', 'Was kann ich hier tun?'), t('Import GPX', 'GPX importieren'),
      t('Edit bike', 'Fahrrad bearbeiten'), t('Bag planner', 'Gepäckplaner'), facts ? t('How far?', 'Wie weit?') : t('Install app', 'App installieren')];
  }
  function enable(next: boolean) {
    if (!next) dialog.current?.close();
    remember(next ? 'on' : '');
  }
  return <dialog data-finch ref={dialog} lang={de ? 'de' : 'en'} aria-labelledby="finch-name" onClose={close}>
    <header>
      <svg viewBox="0 0 42 42" width="38" height="38" aria-hidden="true">
        <path fill="var(--sage)" d="M1 34 12 19Q20-1 32 10L35 16Q35 36 13 32Z"/>
        <path fill="var(--blaze)" d="m34 12 8 4-8 3Z"/>
        <path fill="var(--ground)" d="m8 30 10-12 10 5Z"/><circle cx="28" cy="13" r="2" fill="var(--ground)"/>
      </svg>
      <h2 id="finch-name">Finch</h2>
      <small>Offline · Beta</small>
      <button class="btn" type="button" onClick={() => dialog.current?.close()} aria-label={t('Close', 'Schließen')}>×</button>
    </header>
    {!on ? <>
      <h3>{t('Questions about Wayfinch?', 'Fragen zu Wayfinch?')}</h3>
      <p>{t('I can help you use the app, even without a trip. With a trip I can also check your route, last position, saved weather and bags. Questions and trip data stay on this device.',
        'Ich zeige dir, wie du die App nutzt, auch ohne Tour. Mit einer Tour kann ich auch Strecke, letzte Position, gespeichertes Wetter und Gepäck prüfen. Fragen und Tourdaten bleiben auf diesem Gerät.')}</p>
      <p class="muted">{t('On request I compare saved ride totals and costs. Enabled for this tab. Closing clears the conversation.', 'Auf Wunsch vergleiche ich frühere Fahrdaten und Kosten. Gilt für diesen Tab. Beim Schließen wird der Chat gelöscht.')}</p>
      <button type="button" class="btn btn-primary" onClick={() => enable(true)}>{t('Enable Finch', 'Finch einschalten')}</button>
    </> : <>
      <div role="status">{facts ? <strong>{facts.km.toLocaleString(lang, { maximumFractionDigits: 1 })} km · {facts.stages.length} {facts.stages.length === 1 ? t('stage', 'Etappe') : t('stages', 'Etappen')}</strong> :
        facts === null ? t('App help', 'App-Hilfe') : '…'}</div>
      <div class="finch-log" tabIndex={0} role="log" aria-live="polite" aria-busy={busy} ref={el => { if (el) el.scrollTop = el.scrollHeight; }}>
        {!last && <p>{t('What would you like to do in Wayfinch?', 'Was möchtest du in Wayfinch machen?')}</p>}
        {turns.map(turn => <div>
          <small>{turn.text}</small>
          <p>{turn.answer}</p>
          {turn.more && <details><summary>{t('Original instructions', 'Originalanleitung')}</summary><p>{turn.more}</p></details>}
        </div>)}
      </div>
      {last?.href && page !== 'bike' && page !== 'gear' && last.href !== page && <a class="btn" href={page && last.href.startsWith('#') ? '/' + last.href : last.href}
        target={page ? '_parent' : undefined} onClick={() => { last.open?.(); dialog.current?.close(); }}>{t('Open section', 'Zum Bereich')} →</a>}
      {last?.review && !page && <button class="btn btn-primary" type="button" disabled={busy} onClick={() => {
        last.review!();
        dialog.current?.close();
        location.hash = '#/trip';
      }}>{t('Review in Trip', 'In Tour prüfen')}</button>}
      {change && <div class="finch-options">
        <button type="button" class="btn btn-primary" onClick={() => void apply(change)}>{t('Save for tomorrow', 'Für morgen speichern')}</button>
        <button type="button" class="btn" onClick={() => propose(null)}>{t('Cancel', 'Abbrechen')}</button>
      </div>}
      <div class="finch-options">
        {last?.consent && [t('With luggage', 'Mit Gepäck'), t('Without luggage', 'Ohne Gepäck')].map((label, i) =>
          <button type="button" class="btn" key={label} disabled={busy} onClick={() => void ask(label, false, i === 0)}>{label}</button>)}
        {last?.consent && <button type="button" class="btn" disabled={busy} onClick={() =>
          chat([...turns.slice(0, -1), { ...last, consent: undefined, answer: t('No comparison.', 'Kein Vergleich.') }])}>{t('Cancel', 'Abbrechen')}</button>}
        {suggestions().map(label =>
          <button type="button" class="btn" key={label} disabled={busy} onClick={() => void ask(label)}>{label}</button>)}
      </div>
      {facts?.next && !change && (facts.start === facts.usual ?
        <button class="btn linky" type="button" disabled={busy}
          onClick={() => void ask(t('Start an hour later tomorrow', 'Morgen eine Stunde später starten'))}>
          {t('Tomorrow +1 h?', 'Morgen +1 Std.?')}
        </button> :
        <button class="btn linky" type="button" disabled={busy}
          onClick={() => void ask(t('Restore usual start', 'Übliche Startzeit wiederherstellen'), true)}>
          {t('Reset tomorrow to ', 'Morgen zurück auf ')}{facts.usual}
        </button>)}
      <form onSubmit={e => { e.preventDefault(); void ask(text); }}>
        <input aria-label={t('Question', 'Frage')} placeholder={t('Ask Finch…', 'Frag Finch…')} maxLength={240}
          autoComplete="off" value={text} onInput={e => edit(e.currentTarget.value)} />
        <button type="submit" class="btn btn-primary" disabled={busy || listening || !text.trim()}>{busy ? '…' : t('Ask', 'Fragen')}</button>
      </form>
      <div class="finch-options">
        {listening || reading ? <button class="btn" type="button" onClick={voice.cancel}>{t('Stop', 'Stopp')}</button> : <>
          {mic && <button class="btn" type="button" disabled={busy} onClick={() => { fail(false); voice.listen(lang); }}>
            {t('Dictate', 'Diktieren')}</button>}
          {last && <button type="button" class="btn" disabled={busy} onClick={() => { fail(false); voice.speak(last.answer, lang); }}>
            {t('Read aloud', 'Vorlesen')}</button>}
        </>}
      </div>
      <small role="status">{listening ? t('Listening on device…', 'Ich höre lokal zu…') : error
        ? t('Device speech unavailable. Use text.', 'Lokale Sprache nicht verfügbar. Nutze das Textfeld.')
        : !mic ? t('No offline dictation on this device.', 'Offline-Diktat hier nicht verfügbar.') : ''}</small>
      <Assistant de={de} source={last} />
      {facts && <label class="finch-opt"><input type="checkbox" checked={access.value === 'hints'}
        onChange={e => remember(e.currentTarget.checked ? 'hints' : 'on')} />
        {t('Show Finch hints in Trip and En route', 'Finch-Hinweise in Tour und Unterwegs anzeigen')}</label>}
      {facts && access.value === 'hints' && <details data-finch-topics>
        <summary>{t('Hint topics', 'Themen der Hinweise')}</summary>
        <small>{t('One hint at a time in this tab. The ride cards stay the same.', 'Ein Hinweis auf einmal in diesem Tab. Die Fahrtkarten bleiben unverändert.')}</small>
        <div class="finch-options">{Object.entries({
          weather: t('Weather changes', 'Wetteränderungen'), daylight: t('Daylight', 'Tageslicht'),
          water: t('Water', 'Wasser'), food: t('Food and shops', 'Essen und Einkauf'),
          gear: t('Packing list', 'Packliste'), offline: t('Offline data', 'Offline-Daten'),
        }).map(([id, label]) => {
          const on = topics.value.includes(id);
          return <button key={id} type="button" class="btn" aria-pressed={on} onClick={() => toggle(id)}>{on && <span aria-hidden="true">✓ </span>}{label}</button>;
        })}</div>
      </details>}
      <button class="btn linky" type="button" onClick={() => enable(false)}>{t('Turn off Finch', 'Finch ausschalten')}</button>
    </>}
  </dialog>;
}
