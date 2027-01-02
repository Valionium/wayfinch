import { useEffect, useRef, useState } from 'preact/hooks';
import type { microphone } from '../../tools/dictation/voice.ts';
import { localIsoDate } from '../../core/answers/time.ts';
import { deviceZone } from '../../store/rules.ts';
import { needsTowns, rideProposal } from '../../core/finch/query.ts';
import { rideRequest } from '../trip/inspect.ts';
import { rideFacts, selectedStages, type Facts } from '../../core/finch/ride.ts';
import { outlook, period } from '../../core/finch/outlook.ts';
import { readInputs } from '../../store/inputs.ts';
import { intent, reply, unavailable } from '../../core/finch/talk.ts';
import { needsReference } from '../../core/finch/vocabulary.ts';
import { tryBags } from './packing.ts';
import { delay, stamp, startRequest, type Change } from '../../core/finch/delay.ts';
import type { Thread } from './split.ts';
import { confirmStart, previousRide } from '../../store/finch.ts';
import { access, remember, toggle, topics } from './session.ts';
import { setWelcome, welcomeEnabled } from './invitation.ts';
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
  const [settings, configure] = useState(on || !!install);
  const [welcomeError, warn] = useState(false);
  const submit = useRef<((value: string) => void) | null>(null);
  const [date, depart] = useState('');
  const [back, returnBy] = useState('');
  const [plan, setPlan] = useState<import('../../core/finch/journey.ts').Wishes>();
  const [facts, show] = useState<Facts | null>();
  const [text, edit] = useState('');
  const [busy, wait] = useState(false);
  const [turns, chat] = useState<(Thread & { text: string; answer: string; towns?: [string, string]; href?: string; more?: string; id?: string; choices?: string[]; open?: () => void; consent?: string })[]>([]);
  const page = window.frameElement?.getAttribute('data-finch-frame');
  const last = turns.at(-1);
  const [change, propose] = useState<Change | null>(null);
  const [mic, available] = useState<'available' | 'unavailable' | 'downloadable' | 'installing'>();
  const [language, choose] = useState<'de' | 'en'>(de || /^de/i.test(navigator.language) ? 'de' : 'en');
  const [listening, listen] = useState(false);
  const [reading, read] = useState(false);
  const [error, fail] = useState(false);
  const lang = de ? 'de' : 'en';
  const control = useRef<HTMLDivElement>(null);
  const voice = useRef<ReturnType<typeof microphone> | undefined>(undefined);
  useEffect(() => {
    let active = true;
    available(undefined);
    const url = '/tools/dictation/voice.js';
    void import(/* @vite-ignore */ url).then(module => {
      if (!active || !control.current) return;
      const mount: typeof microphone = module.microphone;
      voice.current = mount(control.current, de, language, {
        available: state => { available(state); if (state === 'available') fail(false); },
        listening: listen, reading: read, error: () => fail(true), transcript: value => {
          if (submit.current) return submit.current(value);
          edit(value);
          dialog.current?.querySelector<HTMLInputElement>('form input')?.focus();
        },
      });
    }).catch(() => { if (active) available('unavailable'); });
    const stop = () => { if (document.hidden) voice.current?.cancel(); };
    document.addEventListener('visibilitychange', stop);
    window.addEventListener('pagehide', cancel);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', stop);
      window.removeEventListener('pagehide', cancel);
      voice.current?.dispose();
      voice.current = undefined;
    };
  }, [language, de, settings && !on]);
  function cancel() { voice.current?.cancel(); }
  function speak(send: boolean) {
    if (listening) return cancel();
    fail(mic !== 'available');
    submit.current = send ? value => void ask(value) : null;
    if (mic === 'available') voice.current?.listen();
    else if (mic !== 'downloadable') dialog.current?.querySelector<HTMLInputElement>('form input')?.focus();
  }
  async function apply(proposal: Change) {
    cancel();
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
    cancel();
    fail(false);
    wait(true);
    edit('');
    propose(null);
    const question = loaded === undefined ? intent(raw, last?.question) : last!.question;
    const now = new Date();
    try {
      const draft = rideProposal(raw, localIsoDate(now, deviceZone()));
      const towns = draft?.towns;
      if (towns && page) {
        chat([...turns.slice(-2), { text: raw, question, href: '#/trip', answer: t('Open Trip and ask Finch there to plan this ride.', 'Öffne Tour und bitte Finch dort, diese Fahrt zu planen.') }]);
        return;
      }
      if (towns) {
        depart(draft.date);
        returnBy(draft.back);
        setPlan(draft.plan);
        chat([...turns.slice(-2), { text: raw, question, towns, answer: towns.join(' → ') }]);
        return;
      }
      if (question.topic === 'unsupported') {
        chat([...turns.slice(-2), { text: raw, question, answer: unavailable(de) }]);
        return;
      }
      if (needsTowns(raw)) {
        const answer = t('Please give just the start and destination, for example “Plan a ride from York to Leeds”. You can choose a day and return next.',
          'Nenne bitte nur Start und Ziel, zum Beispiel „Plane eine Tour von Heidelberg nach Mannheim“. Danach kannst du Tag und Rückweg wählen.');
        chat([...turns.slice(-2), { text: raw, question, answer }]);
        return;
      }
      const start = reset || startRequest(raw);
      const lookup = !start && !question.stages && !question.subject && !question.relative && !question.pick &&
        (last?.id || needsReference(raw, question.topic));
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
      if (!inputs && question.subject === 'personal') {
        chat([...turns.slice(-2), { text: raw, question, href: '#/trip',
          answer: t('Plan a route or import a GPX in Trip first. Then I can compare it with your rides.',
            'Plane zuerst unter Tour eine Strecke oder importiere eine GPX-Datei. Dann kann ich sie mit deinen Fahrten vergleichen.') }]);
        return;
      }
      if (!inputs) throw Error();
      const bags = question.topic === 'bags' ? await tryBags(inputs.trip, now).catch(() => null) : null;
      const current = rideFacts(inputs, bags);
      show(current);
      if (question.relative && last?.question.stages) {
        if (stamp(inputs.trip) !== last.guard) {
          chat([...turns.slice(-2), { text: raw, question: { topic: 'help', tomorrow: false, details: false },
            answer: t('The plan changed. Choose a stage again.', 'Der Plan hat sich geändert. Wähle die Etappe neu.') }]);
          return;
        }
        const numbers = selectedStages(current.stages, last.question.stages);
        question.relative = false;
        if (numbers.length === 1) question.stage = numbers[0];
        else question.pick = numbers;
      }
      if (question.pick) {
        const day = question.calendar || question.pick === 'dates';
        const label = day ? t('Day ', 'Tag ') : t('Stage ', 'Etappe ');
        const choices = question.pick === 'dates' ? [
          ...(question.today ? [t('Today', 'Heute')] : []),
          ...(question.tomorrow ? [t('Tomorrow', 'Morgen')] : []),
          ...(question.on === 2 ? [t('Day after tomorrow', 'Übermorgen')] : []),
        ] :
          question.pick.length <= 4 ? question.pick.map(n => label + n) : [];
        const answer = day ? t('Which day do you mean?', 'Welchen Tag meinst du?') : t('Which stage do you mean?', 'Welche Etappe meinst du?');
        chat([...turns.slice(-2), { text: raw, question, answer, choices }]);
        return;
      }
      if (question.subject === 'personal') {
        const reply = await (await import('./advice.ts')).personal(inputs, question, de, loaded, last?.consent);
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
      // A smaller set is a what-if, not the saved standalone planner. Offer
      // the current trip's packing list, where the rider can check the kit.
      const href = question.subject === 'service' ? '#/tools/care' : undefined;
      const choices = question.topic === 'bags' || question.subject === 'remaining' || question.subject === 'item' || question.subject === 'departure'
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
    if (!settings) return [];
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
      <div><h2 id="finch-name">Finch</h2><small>{t('AI assistant', 'KI-Assistent')}</small></div>
      <button class="btn" type="button" aria-label={t('Finch settings', 'Finch-Einstellungen')} aria-pressed={settings}
        onClick={() => { cancel(); configure(!settings); }}>{settings ? '←' : '⚙'}</button>
      <button class="btn" type="button" onClick={() => dialog.current?.close()} aria-label={t('Close', 'Schließen')}>×</button>
    </header>
    {settings && <label class="finch-opt">
      <input role="switch" type="checkbox" checked={welcomeEnabled()} onChange={event => {
        const box = event.currentTarget;
        const saved = setWelcome(box.checked);
        if (!saved) box.checked = !box.checked;
        warn(!saved);
      }} />
      {t('Show the speech bubble for 5 seconds at startup', 'Sprechblase beim Start 5 Sekunden zeigen')}
    </label>}
    {settings && welcomeError && <p role="alert">{t('Could not save this setting.', 'Einstellung konnte nicht gespeichert werden.')}</p>}
    {settings && !on ? <>
      <h3>{t('Extra features for this tab', 'Zusatzfunktionen für diesen Tab')}</h3>
      <p>{t('Enable suggestions, dictation with review and the optional offline model settings. Finch can use your route, last position, saved weather and packing plan to answer questions locally.',
        'Schalte Vorschläge, Diktat mit Vorschau und die Einstellungen für die Offline-KI frei. Finch kann deine Strecke, letzte Position, gespeichertes Wetter und Gepäck für lokale Antworten nutzen.')}</p>
      <p class="muted">{t('On request I compare saved ride totals and costs. Enabled for this tab. Closing clears the conversation.', 'Auf Wunsch vergleiche ich frühere Fahrdaten und Kosten. Gilt für diesen Tab. Beim Schließen wird der Chat gelöscht.')}</p>
      <button type="button" class="btn btn-primary" onClick={() => enable(true)}>{t('Enable Finch', 'Finch einschalten')}</button>
    </> : <>
      {settings && <div role="status">{facts ? <strong>{facts.km.toLocaleString(lang, { maximumFractionDigits: 1 })} km · {facts.stages.length} {facts.stages.length === 1 ? t('stage', 'Etappe') : t('stages', 'Etappen')}</strong> :
        facts === null ? t('App help', 'App-Hilfe') : '…'}</div>}
      <div class="finch-log" tabIndex={0} role="log" aria-live="polite" aria-busy={busy} ref={el => {
        if (el) el.scrollTop = el.scrollHeight - (el.lastElementChild?.clientHeight ?? 0);
      }}>
        {settings && !last && <p>{t('What would you like to do in Wayfinch?', 'Was möchtest du in Wayfinch machen?')}</p>}
        {turns.map(turn => <div>
          <small>{turn.text}</small>
          <p>{turn.answer}</p>
          {turn.more && <details><summary>{t('Original instructions', 'Originalanleitung')}</summary><p>{turn.more}</p></details>}
        </div>)}
      </div>
      {last?.towns && <div class="finch-plan">
        <label><input type="checkbox" checked={!!plan} onChange={e => setPlan(e.currentTarget.checked ? {} : undefined)} />{' '}
          {t('Plan stages, nights and supplies', 'Etappen, Nächte und Versorgung planen')}</label>
        {plan?.month && <strong>{new Intl.DateTimeFormat(lang, { month: 'long' }).format(new Date(2028, plan.month - 1, 1))}</strong>}
        <label>{t('When are you riding? For the forecast', 'Wann fährst du? Für die Wettervorhersage')}
          <input type="date" value={date} onInput={e => depart(e.currentTarget.value)} />
        </label>
        {plan && <label>{t('Riding days · blank for my pace', 'Fahrtage · leer für mein Tempo')} (1–31)
          <input type="number" min="1" max="31" placeholder="1–31" value={plan.days ?? ''}
            onInput={e => setPlan({ ...plan, days: e.currentTarget.value ? +e.currentTarget.value : undefined })} /></label>}
        <label>{t('How will you get back to ', 'Wie kommst du zurück nach ')}{last.towns[0]}?
          <select value={back} onChange={e => returnBy(e.currentTarget.value)}>
            <option value="">{t('Choose return', 'Rückweg wählen')}</option>
            <option value="bike">{t('Cycle back too', 'Auch zurück mit dem Rad')}</option>
            <option value="rail">{t('Train', 'Bahn')}</option>
            <option value="one">{t('One way', 'Nur Hinfahrt')}</option>
            <option value="later">{t('Decide later', 'Später entscheiden')}</option>
          </select>
        </label>
        <small>{plan ? t('Choose a date and return. Only the two town names go to the place search. Review your trip before saving.',
          'Wähle Datum und Rückweg. Nur die beiden Ortsnamen gehen an die Suche. Vor dem Speichern prüfst du die Reise.') :
          t('Search sends both names to the place services. Pick the matching towns to plan. Without a date we use today.',
          'Die Ortssuche sendet beide Namen an die Suchdienste. Wähle die passenden Orte aus. Ohne Datum gilt heute.')}</small>
        <button class="btn btn-primary" type="button" disabled={!back || busy || !!plan && (!date ||
          plan.days !== undefined && (!Number.isInteger(plan.days) || plan.days < 1 || plan.days > 31))} onClick={() => {
          rideRequest.value = { towns: last.towns!, date: date || undefined, back, plan };
          dialog.current?.close();
          location.hash = '#/trip';
        }}>{t('Find places online', 'Orte online suchen')}</button>
      </div>}
      {last?.href && page !== 'bike' && page !== 'gear' && last.href !== page && <a class="btn btn-primary" href={page && last.href.startsWith('#') ? '/' + last.href : last.href}
        target={page ? '_parent' : undefined} onClick={() => { last.open?.(); dialog.current?.close(); }}>{last.href === '/tools/bags/#ride' ? t('Open Bag Planner', 'Bag Planner öffnen') : t('Open section', 'Zum Bereich')} →</a>}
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
      {settings && facts?.next && !change && (facts.start === facts.usual ?
        <button class="btn linky" type="button" disabled={busy}
          onClick={() => void ask(t('Start an hour later tomorrow', 'Morgen eine Stunde später starten'))}>
          {t('Tomorrow +1 h?', 'Morgen +1 Std.?')}
        </button> :
        <button class="btn linky" type="button" disabled={busy}
          onClick={() => void ask(t('Restore usual start', 'Übliche Startzeit wiederherstellen'), true)}>
          {t('Reset tomorrow to ', 'Morgen zurück auf ')}{facts.usual}
        </button>)}
      <form class={settings ? '' : 'finch-quick'} onSubmit={e => { e.preventDefault(); void ask(text); }}>
        <input aria-label={t('Question', 'Frage')} readOnly={listening} placeholder={t('How can I help?', 'Wie kann ich helfen?')} maxLength={240}
          autoComplete="off" value={text} onInput={e => edit(e.currentTarget.value)} />
        {!settings && <button type="button" class="btn" disabled={busy || !mic || mic === 'installing' || !!text.trim()} aria-pressed={listening}
          aria-label={listening ? t('Stop', 'Stopp') : t('Speak and send', 'Sprechen und senden')}
          onClick={() => speak(true)}>{listening ? '■' : <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5m-4 0h8"/></svg>}</button>}
        <button type="submit" class="btn btn-primary" aria-label={t('Ask', 'Fragen')} disabled={busy || listening || !text.trim()}>{busy ? '…' : settings ? t('Ask', 'Fragen') : '↑'}</button>
      </form>
      {settings && <div class="finch-options">
        {listening || reading ? <button class="btn" type="button" onClick={cancel}>{t('Stop', 'Stopp')}</button> : <>
          {mic === 'available' && <button class="btn" type="button" disabled={busy} onClick={() => speak(false)}>
            {t('Dictate', 'Diktieren')}</button>}
          {last && <button type="button" class="btn" disabled={busy} onClick={() => { fail(false); voice.current?.speak(last.answer, lang); }}>
            {t('Read aloud', 'Vorlesen')}</button>}
        </>}
      </div>}
      {(settings || error) && !listening && <div class="finch-options">
        <select aria-label={t('Dictation language', 'Diktiersprache')} value={language} disabled={mic === 'installing'}
          onChange={e => choose(e.currentTarget.value === 'de' ? 'de' : 'en')}>
          <option value="de">Deutsch</option><option value="en">English</option>
        </select>
        {mic === 'downloadable' && <button type="button" class="btn" onClick={async () => {
          available('installing');
          await voice.current?.install();
        }}>{t('Install offline dictation', 'Offline-Diktat installieren')}</button>}
      </div>}
      <div ref={control} class="finch-voice" data-compact={!settings && !error && !listening && mic !== 'installing'} />
      <small role="status">{listening ? t('On-device dictation…', 'Lokales Diktat…') :
        mic === 'installing' ? t('Installing speech pack…', 'Sprachpaket wird installiert…') :
        error && mic === 'available' ? t('Check microphone access and try again.', 'Prüfe den Mikrofonzugriff und versuche es erneut.') :
        (settings || error) && mic === 'unavailable' ? t('The browser has no built-in offline dictation. You can also use the keyboard mic. Its privacy settings apply.',
          'Der Browser hat kein eigenes Offline-Diktat. Du kannst auch das Tastaturmikrofon nutzen. Dafür gelten die Einstellungen der Tastatur.') : ''}</small>
      {settings && <><Assistant de={de} source={last} />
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
      <button class="btn linky" type="button" onClick={() => enable(false)}>{t('Turn off Finch', 'Finch ausschalten')}</button></>}
    </>}
  </dialog>;
}
