import { decodeTravel, emptyTravel, habits, pastCosts, suggest, type Distance, type Habits, type Suggestion, type TravelProfile } from '../../core/route/travel-profile.ts';
import { cents } from '../../core/route/trip-budget.ts';
import { travel } from '../../core/route/travel.ts';
import { decodeLibrary, libraryKey } from '../../core/gear/library.ts';
import type { RideDay } from '../../core/engines/personal-pace.ts';
import type { Tour } from '../../store/trip-library.ts';

type Sources = () => Promise<[RideDay[], Tour[], typeof import('../../store/trip-budget.ts').validBudget]>;
export type ProfileTool = typeof open;
const key = 'copilot:travel-profile:v1';

async function learnFromDevice(read: Sources, loaded: boolean) {
  const [rides, tours, valid] = await read();
  const now = new Date();
  const today = new Date(+now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const raw = localStorage.getItem(libraryKey);
  const gear = raw === null ? null : decodeLibrary(JSON.parse(raw));
  if (raw !== null && !gear) throw Error();
  const plans = tours.map(({ plan, budget, copiedAt, proposalNote }) => ({
    plan, copiedAt, proposalNote, ...pastCosts(valid(budget), travel(plan).count),
  }));
  return habits(rides, plans, gear, loaded, today);
}

// Only the opt-in and deliberately entered defaults are persisted. Historical
// observations are recalculated locally and expire when the dialog closes.
export function open(opener: HTMLButtonElement, de: boolean, route: Distance | undefined,
  apply: ((s: Suggestion) => void) | undefined, ask: (b: HTMLButtonElement) => void, read: Sources) {
  if (document.querySelector('[data-travel-editor]')) return;
  const t = (en: string, german: string) => de ? german : en;
  const number = (v: number, maximumFractionDigits = 1) => v.toLocaleString(de ? 'de' : 'en', { maximumFractionDigits });
  const euros = (v: number) => number(v / 100, 2) + ' €';
  const nights = {
    camping: t('Camping', 'Zelt'), accommodation: t('Accommodation', 'Unterkunft'), mixed: t('Either', 'Gemischt'),
  };
  function node<K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, text = '') {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  const box = node('dialog', document.body);
  box.dataset.travelEditor = '';
  box.lang = de ? 'de' : 'en';
  const top = node('header', box);
  const title = node('h2', top, t('Travel profile', 'Reiseprofil'));
  box.setAttribute('aria-label', title.textContent!);
  const close = node('button', top, '×');
  close.className = 'btn';
  close.setAttribute('aria-label', t('Close', 'Schließen'));
  const form = node('form', box);
  const result = node('div', form);
  result.setAttribute('role', 'status');
  const load = node('select', node('label', form, t('Compare rides', 'Fahrten vergleichen')));
  load.add(new Option(t('With luggage', 'Mit Gepäck'), 'yes'));
  load.add(new Option(t('Without luggage', 'Ohne Gepäck'), 'no'));
  const toggle = node('label', form);
  const learn = node('input', toggle);
  learn.type = 'checkbox';
  toggle.append(t('Learn from past trips', 'Aus bisherigen Touren lernen'));
  node('small', form, t('Uses local riding times, trip plans, EUR budgets and gear reviews.',
    'Nutzt lokale Fahrzeiten, Reisepläne, Euro-Budgets und Gepäckbewertungen.'));
  const facts = node('div', form);
  const fieldset = node('fieldset', form);
  node('legend', fieldset, t('My targets · optional', 'Meine Ziele · optional'));
  const fields = node('div', fieldset);
  const field = (name: string, money = false) => {
    const input = node('input', node('label', fields, name));
    input.inputMode = money ? 'decimal' : 'numeric';
    input.placeholder = '–';
    return input;
  };
  const km = field(t('km / day', 'km / Tag'));
  const up = field(t('Ascent m / day', 'Höhenmeter / Tag'));
  const limit = field(t('Limit € / day', 'Limit € / Tag'), true);
  const stay = node('select', node('label', fields, t('Nights', 'Übernachtung')));
  stay.add(new Option('–', ''));
  for (const [value, name] of Object.entries(nights)) stay.add(new Option(name, value));
  node('small', fieldset, t('Leave blank for suggestions.', 'Für Vorschläge leer lassen.'));
  node('small', form, apply ? t('Preview only. Your chosen days and stays take priority.',
    'Nur für die Vorschau. Gewählte Fahrtage und Übernachtungen haben Vorrang.') :
    t('Only on this device. No backup or changes to your trip.',
      'Nur auf diesem Gerät. Kein Backup, keine Änderung an deiner Tour.'));
  const reset = node('button', form, t('Delete profile', 'Profil löschen'));
  reset.type = 'button';
  reset.className = 'btn linky';
  const footer = node('footer', box);
  const error = node('small', footer);
  error.setAttribute('role', 'alert');
  const bird = node('button', footer);
  bird.className = 'wf-bird';
  bird.dataset.askFinch = '';
  bird.setAttribute('aria-label', t('Ask Finch', 'Finch fragen'));
  bird.setAttribute('aria-haspopup', 'dialog');
  bird.onclick = () => ask(bird);
  const save = node('button', footer, apply ? t('Apply to preview', 'In Vorschau übernehmen') : t('Save profile', 'Profil speichern'));
  save.className = 'btn btn-primary';
  save.type = 'submit';
  form.id = 'travel-targets';
  save.setAttribute('form', form.id);
  let original: string | null;
  let prefs: TravelProfile = emptyTravel;
  let history: Habits | undefined;
  let version = 0;
  let pending = false;
  let failed = false;
  let broken = false;
  try {
    original = localStorage.getItem(key);
    if (original !== null) {
      const current = decodeTravel(original);
      if (current) prefs = current;
      else broken = true;
    }
  } catch { broken = true; original = null; }
  reset.hidden = !!apply || original === null;
  load.value = prefs.loaded ? 'yes' : 'no';
  learn.checked = prefs.learn;
  km.value = String(prefs.km ?? '');
  up.value = String(prefs.up ?? '');
  limit.value = prefs.limit === null ? '' : String(prefs.limit / 100).replace('.', de ? ',' : '.');
  stay.value = prefs.stay ?? '';
  const leave = () => box.close();
  const changed = (e: StorageEvent) => { if (!e.key || e.key === key) leave(); };
  close.onclick = leave;
  box.onclose = () => {
    version++;
    window.removeEventListener('hashchange', leave);
    window.removeEventListener('storage', changed);
    window.removeEventListener('copilot:deleted', leave);
    box.remove();
    if (opener.isConnected) opener.focus({ preventScroll: true });
  };
  function targets() {
    const whole = (el: HTMLInputElement) => !el.value.trim() ? null : /^\d+$/.test(el.value.trim()) ? Number(el.value) : -1;
    return decodeTravel(JSON.stringify({
      loaded: load.value === 'yes', learn: learn.checked, km: whole(km), up: whole(up),
      limit: limit.value.trim() ? cents(limit.value) ?? -1 : null, stay: stay.value || null,
    }));
  }
  function render() {
    result.replaceChildren();
    facts.replaceChildren();
    const p = targets();
    error.textContent = broken ? t('Profile unavailable. Check storage or delete the damaged profile.',
      'Profil nicht lesbar. Speicher prüfen oder das beschädigte Profil löschen.') : !p ?
      t('Use whole km (1–1500), ascent (1–30000 m) and a EUR amount with up to two decimals.',
        'Ganze km (1–1500), Höhenmeter (1–30000) und Euro mit bis zu zwei Nachkommastellen eingeben.') :
      failed ? t('Could not read past trips. Turn learning off to use your own targets.',
        'Bisherige Touren nicht lesbar. Schalte das Lernen aus, um eigene Ziele zu nutzen.') : '';
    save.disabled = broken || !p || failed || pending;
    if (pending) node('p', facts, t('Reading on this device…', 'Lese Daten auf diesem Gerät…'));
    if (history) {
      const h = history;
      node('strong', facts, h.count ? t('Recent riding days', 'Letzte Fahrtage') + ' · ' + h.count :
        t('No matching rides yet', 'Noch keine passenden Fahrten'));
      if (h.count) node('p', facts, 'Ø ' + number(h.speed!) + ' km/h · ' + t('Typical day', 'Typischer Tag') +
        ' · ' + number(h.km!) + ' km · ' + number(h.up!) + ' m ↑');
      if (h.count < 3) node('small', facts, t('For a suggestion, log three past days with this luggage in Trip → Personal riding time.',
        'Für einen Vorschlag trage unter Tour → Persönliche Fahrzeitprognose drei vergangene Tage mit dieser Gepäckwahl ein.'));
      if (h.plans) node('p', facts, t('Past overnight plans', 'Frühere Mehrtagespläne') + ' · ' + h.plans +
        (h.stay ? ' · ' + nights[h.stay] : '') + (h.limit === undefined ? '' : ' · Limit ' + euros(h.limit) + t('/day', '/Tag')));
      if (h.spent !== undefined) node('small', facts, t('Recorded spending per day', 'Erfasst pro Tag') + ' · ' + euros(h.spent));
      if (h.leave.length) node('p', facts, t('Marked to leave behind more than once. Review before packing', 'Mehrfach zum Weglassen markiert. Vor dem Packen prüfen') + ' · ' + h.leave.join(', '));
      const more = node('details', facts);
      node('summary', more, t('How this works', 'So wird gerechnet'));
      node('small', more, t('Up to 12 past riding days with this luggage. Speed is total distance over moving time. Typical days use the median. Every 100 m climbed adds 4 km of effort. Stay and EUR limits use up to 12 older plans. Spending only counts trips with entries every day.',
        'Bis zu 12 vergangene Fahrtage mit dieser Gepäckwahl. Tempo aus Strecke und reiner Fahrzeit, typische Tage aus dem Median. Je 100 Höhenmeter zählen wie 4 weitere km. Unterkunft und Euro-Limits aus bis zu 12 älteren Plänen. Ausgaben nur bei Einträgen für jeden Tag.'));
    }
    if (!p || !route || pending || failed) return;
    const s = suggest(route, p, history);
    const values = [s.days && (s.days === 1 ? t('1 riding day', '1 Fahrtag') : s.days + t(' riding days', ' Fahrtage')),
      s.stay && nights[s.stay], s.limit !== undefined && euros(s.limit) + t('/day', '/Tag')].filter(Boolean);
    if (values.length) {
      node('small', result, t('Profile suggestion', 'Profilvorschlag') + ' · ' + number(route.lengthKm) + ' km');
      node('strong', result, values.join(' · '));
    } else if (apply && !s.tooLong) node('small', result, t('Enter a target or use past trips.', 'Trage ein Ziel ein oder nutze bisherige Touren.'));
    if (s.minutes !== undefined) node('small', result, t('Moving time', 'Reine Fahrzeit') + ' ≈ ' + number(s.minutes / 60) + ' h');
    if (route.ascentM === null && (p.up || history?.count)) node('small', result, t('No elevation data. Distance only.', 'Höhendaten fehlen. Nur die Strecke zählt.'));
    if (s.tooLong) node('small', result, t('Over 31 days. Try a shorter route or adjust your targets.', 'Über 31 Tage. Strecke kürzen oder Ziele ändern.'));
    if (apply && (!values.length || s.tooLong)) save.disabled = true;
  }
  async function refresh() {
    const token = ++version;
    history = undefined;
    failed = false;
    pending = learn.checked;
    render();
    if (!pending) return;
    try {
      const next = await learnFromDevice(read, load.value === 'yes');
      if (token !== version) return;
      history = next;
    } catch { if (token !== version) return; failed = true; }
    pending = false;
    render();
  }
  form.oninput = e => {
    if (e.target === learn || e.target === load) void refresh();
    else render();
  };
  function commit(value: TravelProfile | null) {
    try {
      if (!opener.isConnected || original !== localStorage.getItem(key)) {
        error.textContent = t('Profile changed. Reopen it.', 'Profil geändert. Bitte erneut öffnen.');
        return;
      }
      if (!value) localStorage.removeItem(key);
      else if (apply && route) apply(suggest(route, value, history));
      else localStorage.setItem(key, JSON.stringify(value));
      leave();
    } catch {
      error.textContent = t('Could not save. Check device storage.', 'Speichern fehlgeschlagen. Gerätespeicher prüfen.');
    }
  }
  reset.onclick = () => {
    if (confirm(t('Delete this profile? Logged rides and saved trips stay.', 'Profil löschen? Fahrzeiten und gespeicherte Reisen bleiben erhalten.'))) commit(null);
  };
  form.onsubmit = e => {
    e.preventDefault();
    const next = targets();
    if (next && !save.disabled) commit(next);
  };
  window.addEventListener('hashchange', leave);
  window.addEventListener('storage', changed);
  window.addEventListener('copilot:deleted', leave);
  box.showModal();
  void refresh();
}
