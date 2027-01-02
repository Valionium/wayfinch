import type { Fix } from '../../core/engines/locate.ts';
import { navigation, type Guidance } from '../../core/route/guidance.ts';
import type { Position, Route } from '../../core/types.ts';
import { diagram } from './diagram.ts';

const freshness = 15000;

// One foreground session. No location writes, network calls or automatic
// resume. Late callbacks and fixes from an earlier watch are ignored.
export function mount(root: HTMLElement, { route, recent }: { route: Route; recent: Position | null }, de: boolean) {
  const t = (en: string, german: string) => de ? german : en;
  const km = (n: number) => n.toLocaleString(de ? 'de' : 'en', { maximumFractionDigits: 2 }) + ' km';
  const distance = (m: number) => m < 1000 ? Math.round(m) + ' m' : km(m / 1000);
  const choices = t('Which pass?', 'Welcher Abschnitt?');
  const directions = t('north|north-east|east|south-east|south|south-west|west|north-west',
    'nördlich|nordöstlich|östlich|südöstlich|südlich|südwestlich|westlich|nordwestlich').split('|');
  const intro = t('GPS stays on while this view is open. Your trail stays on this device and is discarded when you stop.',
    'GPS läuft nur in dieser Ansicht. Deine Spur bleibt auf dem Gerät und wird beim Stoppen verworfen.');
  const caution = t('Hints follow the track. Check signs and paths.', 'Hinweise folgen der Strecke. Prüfe Wege und Schilder.');
  const paused = t('GPS paused', 'GPS pausiert');
  const missing = t('Waiting for GPS', 'Warte auf GPS');
  function node<K extends keyof HTMLElementTagNameMap>(tag: K, parent = root) {
    const el = document.createElement(tag);
    parent.append(el);
    return el;
  }
  const card = node('div');
  card.className = 'gn-card';
  const symbol = node('span', card);
  symbol.setAttribute('aria-hidden', 'true');
  const words = node('div', card);
  const title = node('strong', words);
  title.setAttribute('role', 'status');
  const detail = node('b', words);
  const view = node('div');
  const hint = node('p');
  const meta = node('small');
  const control = node('button');
  control.type = 'button';
  const session = navigation(route, recent);
  let generation = 0;
  let watch: number | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let latest = -Infinity;
  function show(heading: string, note: string, icon = '◎', sub = '', warning = false) {
    // Keep the live region stable while distances count down.
    if (title.textContent !== heading) title.textContent = heading;
    symbol.textContent = icon;
    detail.textContent = sub;
    hint.textContent = note;
    card.classList.toggle('gn-warning', warning);
    view.replaceChildren();
    meta.textContent = '';
  }
  function stop(message = paused, explanation = intro) {
    generation++;
    clearTimeout(timer);
    if (watch !== undefined) navigator.geolocation.clearWatch(watch);
    watch = undefined;
    session.reset();
    latest = -Infinity;
    control.textContent = t('Start GPS', 'GPS starten');
    control.className = 'btn btn-primary';
    show(message, explanation);
  }
  function lost() {
    session.reset();
    show(missing, t('No recent position. Stay here to retry.', 'Keine aktuelle Position. GPS sucht weiter.'), '…');
  }
  function display(result: Guidance, fix: Fix, token: number) {
    const accuracy = 'GPS ±' + Math.ceil(fix.accuracyM) + ' m';
    if (result.kind === 'ask') {
      // Keep focus and touch targets stable across successive GPS callbacks.
      if (title.textContent !== choices || view.childElementCount !== result.options.length) {
        show(choices, t('The track passes here more than once. Pick your route kilometre.',
          'Die Route führt mehrmals hier vorbei. Wähle deinen Streckenkilometer.'), '↔');
      }
      for (const [i, option] of result.options.entries()) {
        const button = (view.children[i] as HTMLButtonElement | undefined) ?? node('button', view);
        button.type = 'button';
        button.className = 'btn';
        button.textContent = km(option);
        button.onclick = () => {
          if (token !== generation || !button.isConnected) return;
          if (Date.now() - +fix.at > freshness) return lost();
          display(session.update(fix, option), fix, token);
          control.focus({ preventScroll: true });
        };
      }
      return;
    }
    if (!('km' in result)) {
      if (result.kind === 'far') show(t('Route out of range', 'Route zu weit entfernt'),
        t('Check the selected route. No nearby track found.', 'Prüfe die gewählte Route. Kein Abschnitt in der Nähe.'), '!', '', true);
      else show(t('Weak GPS', 'GPS ungenau'), t('Waiting for a more precise position.', 'Warte auf eine genauere Position.'), '…');
      return;
    }
    if (result.kind === 'on') {
      const { kind } = result.cue;
      const [icon, label] = {
        left: ['↰', t('Left', 'Links')], right: ['↱', t('Right', 'Rechts')],
        reverse: ['↶', t('Hairpin', 'Kehre')], gap: ['⋯', t('Track gap', 'Streckenlücke')],
        stage: ['⚑', t('Stage finish', 'Etappenziel')], finish: ['⚑', t('Destination', 'Ziel')],
      }[kind] as [string, string];
      const m = (result.cue.km - result.km) * 1000;
      const reached = m < 15 && kind === 'finish';
      show(reached ? t('At destination', 'Am Ziel') : label,
        result.rejoined ? t('Back on route', 'Wieder auf der Route') : kind === 'gap'
          ? t('The track stops here. Check the next section.', 'Die Spur endet hier. Prüfe den nächsten Abschnitt.') : caution,
        icon, reached ? '' : m < 15 ? t('Here', 'Hier') : 'in ' + distance(Math.round(m / 10) * 10));
    } else if (result.kind === 'wrong') {
      show(t('Check direction', 'Richtung prüfen'), t('Route kilometres are decreasing.', 'Die Streckenkilometer nehmen ab.'), '!', '', true);
    } else {
      const off = result.kind === 'off';
      const bearing = t('Track ', 'Route ') + distance(result.distance) + ' ' + directions[result.direction];
      const back = result.trail.length >= 2 ? t('Your trail (dashed) ≈ ', 'Deine Rückspur (gestrichelt) ≈ ') + distance(Math.round(result.trailM / 10) * 10)
        : t('Check for a suitable path.', 'Prüfe, welcher Weg zurückführt.');
      show(off ? t('Off route', 'Abseits der Route') : t('Check course', 'Kurs prüfen'),
        t('Distance in a straight line. ', 'Luftlinie, kein Wegvorschlag. ') + back,
        '!', bearing, true);
    }
    view.append(diagram(route, fix, result, de));
    meta.textContent = t('Route ', 'Strecke ') + km(result.km) + ' / ' + km(route.lengthKm) + ' · ' + accuracy;
  }
  function start() {
    if (document.hidden || !root.isConnected) return;
    const token = ++generation;
    control.textContent = t('Stop GPS', 'GPS stoppen');
    control.className = 'btn';
    show(missing, caution, '…');
    const current = () => generation === token && root.isConnected && !document.hidden;
    try {
      const geo = navigator.geolocation;
      const id = geo.watchPosition(p => {
        if (!current() || p.timestamp < latest) return;
        const age = Date.now() - p.timestamp;
        if (!Number.isFinite(age) || age < -1000 || age > freshness) return lost();
        latest = p.timestamp;
        clearTimeout(timer);
        timer = setTimeout(() => { if (current()) lost(); }, freshness - age);
        const fix = { at: new Date(p.timestamp), lat: p.coords.latitude, lon: p.coords.longitude, accuracyM: p.coords.accuracy };
        display(session.update(fix), fix, token);
      }, error => {
        if (!current()) return;
        if (error.code === 1) stop(t('Location denied', 'Standortzugriff verweigert'),
          t('Allow location in your browser and try again, or set your position manually in Overview.',
            'Erlaube den Standort im Browser und versuche es erneut oder trage deine Position im Tacho ein.'));
        else lost();
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: freshness });
      if (current()) watch = id;
      else geo.clearWatch(id);
    } catch {
      stop(t('GPS unavailable', 'GPS nicht verfügbar'),
        t('You can set your position manually in Overview.', 'Du kannst deine Position im Tacho von Hand eintragen.'));
    }
  }
  control.onclick = () => watch === undefined ? start() : stop();
  control.className = 'btn btn-primary';
  control.textContent = t('Start GPS', 'GPS starten');
  show('Navigation', intro, '↱', km(route.lengthKm));
  control.focus({ preventScroll: true });
  const hide = () => { if (document.hidden) stop(); };
  const leave = () => stop();
  const dialog = root.closest('dialog');
  dialog?.addEventListener('close', leave);
  document.addEventListener('visibilitychange', hide);
  window.addEventListener('pagehide', leave);
  window.addEventListener('hashchange', leave);
  return () => {
    dialog?.removeEventListener('close', leave);
    document.removeEventListener('visibilitychange', hide);
    window.removeEventListener('pagehide', leave);
    window.removeEventListener('hashchange', leave);
    stop();
    root.replaceChildren();
  };
}
