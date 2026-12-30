import type { Language } from './questions.ts';

export type Stage = { km: number; up: number; minutes: number };
export type Fixture = { first: Stage; second: Stage };
export type Criteria = {
  href: string;
  // The first requirement identifies the answer. The others measure coverage.
  required: RegExp[];
  exclude?: RegExp;
  consistent?: (text: string) => boolean;
  proposal?: boolean;
};
type Rule = (lang: Language, fixture: Fixture) => Criteria;
const trip = '#/trip', you = '#/you', ahead = '#/ahead', care = '#/tools/care', tyre = '#/tools/tyre';
const planner = '/tools/bags/#ride';

// Hand-authored expectations. No Finch answers, vocabulary, retrieval scores
// or document IDs are used to choose the right answer.
function pair(href: string, de: RegExp[], en: RegExp[], exclude?: RegExp): Rule {
  return lang => ({ href, required: lang === 'de' ? de : en, exclude });
}

const distance = (stage: Stage, lang: Language) =>
  stage.km.toLocaleString(lang, { maximumFractionDigits: 1 }).replace('.', '\\.') + ' km';
function leg(first: boolean): Rule {
  return (lang, f) => {
    const when = first ? 'Plan|2026-06-10' : lang === 'de' ? 'Morgen|2026-06-11' : 'Tomorrow|2026-06-11';
    const stage = first ? f.first : f.second;
    const km = distance(stage, lang);
    return {
      href: '', required: [new RegExp('(?:' + when + ')[^\\n]*?(?<![\\d.,])' + km + '\\b', 'i')],
      consistent(text) {
        for (const [, metres] of text.matchAll(/([\d,.]+) m ↑/g)) {
          if (metres !== stage.up.toLocaleString(lang)) return false;
        }
        for (const [, h, m] of text.matchAll(/(?:(\d+) h )?(\d+) min\b/gi)) {
          if (Number(h ?? 0) * 60 + Number(m) !== stage.minutes) return false;
        }
        return true;
      },
    };
  };
}
function line(number: number, s: Stage, lang: Language) {
  const title = lang === 'de' ? 'Etappe' : 'Stage';
  const date = '2026-06-' + (9 + number);
  const ascent = s.up.toLocaleString(lang).replace('.', '\\.');
  const time = [s.minutes >= 60 && Math.floor(s.minutes / 60) + ' h', s.minutes % 60 && s.minutes % 60 + ' min'].filter(Boolean).join(' ');
  return new RegExp(title + ' ' + number + ' · ' + date + ' · ' + distance(s, lang) + ' · ' + ascent + ' m ↑ · ' + time + '(?:\\n|$)');
}
function compare(reverse: boolean): Rule {
  return (lang, f) => {
    const a = reverse ? f.second : f.first, b = reverse ? f.first : f.second;
    const sign = (n: number) => n.toLocaleString(lang, { signDisplay: 'exceptZero', maximumFractionDigits: 1 }).replace('.', '\\.').replace('+', '\\+');
    const diff = (reverse ? '1 − 2' : '2 − 1') + ' · ' + sign(b.km - a.km) + ' km · ' +
      sign(b.up - a.up) + ' m ↑ · ' + sign(b.minutes - a.minutes) + ' min';
    return { href: '', required: [new RegExp(diff + '$'), line(1, f.first, lang), line(2, f.second, lang)] };
  };
}
function rank(metric: 'km' | 'up', low: boolean, de: RegExp, en: RegExp): Rule {
  return (lang, f) => {
    const stages = [f.first, f.second];
    const value = (low ? Math.min : Math.max)(...stages.map(s => s[metric]));
    const matching = stages.flatMap((s, i) => s[metric] === value ? [line(i + 1, s, lang)] : []);
    const other = stages.findIndex(s => s[metric] !== value);
    return { href: '', required: [lang === 'de' ? de : en, ...matching],
      exclude: other === -1 ? undefined : new RegExp('(Stage|Etappe) ' + (other + 1) + ' ·') };
  };
}

// A precise statement that data are missing is appropriate in the dry fixture.
// A generic description of a tool cannot answer a question about a specific ride.
const absent = (de: RegExp, en: RegExp, exclude?: RegExp) => pair('',
  [de, /fehl|nicht|kein|unbekannt|brauche|nur für heute/i],
  [en, /missing|need|no |not |unknown|only .*today|can.t|unavailable/i], exclude);
const nextDay = (de: RegExp, en: RegExp) => pair('',
  [/^(?=.*(?:morgen|11\. Juni|nur für heute)).*(?:nur für heute|fehlt|keine Daten)/is, de],
  [/^(?=.*(?:tomorrow|June 11|only .*today)).*(?:only .*today|missing|no data)/is, en],
  /(?:06-10|Regen möglich ab|rain on the route possible from)/i);

export const rules: Record<string, Rule> = {
  install: pair(trip, [/installier/i, /oben/i, /Safari/, /Teilen/], [/install/i, /top/i, /Safari/, /Share/]),
  language: pair(you, [/Sprache/, /Deutsch/, /English/], [/language/i, /English/, /Deutsch/]),
  theme: pair(you, [/Farbschalter|Darstellung/, /Tour/, /Du/], [/colour switch|appearance/i, /Trip/, /You/]),
  backup: pair('#/you?transfer', [/sicherung/i, /export/i, /import/i], [/backup/i, /export/i, /import/i]),
  privacy: pair('/legal/privacy/', [/Datenschutz/, /Gerät/, /gelöscht/], [/privacy/i, /device/i, /clear/i]),
  feedback: pair('/tools/feedback/', [/Feedback/, /beschreib/i, /privat/i], [/feedback/i, /describe/i, /personal/i]),
  profile: pair(you, [/Angaben|Einstellungen/, /Du/], [/rider settings/i, /You/]),
  finch: pair('', [/Finch/, /Tab/, /ausschalten/], [/Finch/, /tab/i, /turn .*off/i]),
  model: pair(trip, [/Sprachmodell/, /501 MB/, /lokal/], [/language model/i, /501 MB/, /local/i]),
  copy: pair(trip, [/kopieren/, /empfangen/, /vor/i], [/copy a trip/i, /receive trip/i, /prepare/i]),
  import: pair(trip, [/GPX-Datei auswählen/i, /Gerät/, /Strecke/], [/choose a GPX file/i, /device/i, /route/i]),
  export: pair(trip, [/Navi-Export/i, /GPX/, /Etappe/], [/GPS export/i, /GPX/, /stage/i]),
  plan: pair(trip, [/A nach B/, /online/, /Start/, /Ziel/], [/A to B/, /online/, /start/, /end/]),
  prepare: pair(trip, [/vorbereiten/i, /online|mit Internet/i, /Orte/], [/prepare this route/i, /online/, /places/i]),
  date: pair(trip, [/(?:Start|Abfahrts)?datum\b/i, /Nächte/, /Tour/], [/\bdate\b/i, /nights/i, /trip/i]),
  map: pair(trip, [/Streckenkarte/, /Stopps/], [/route map/i, /stops/i]),
  gps: pair(ahead, [/Standort/, /Browser/, /Position/], [/location/i, /browser/i, /position/i]),
  compare: compare(false), reverse: compare(true),
  longest: rank('km', false, /Längste Strecke/, /Longest distance/),
  shortest: rank('km', true, /Kürzeste Strecke/, /Shortest distance/),
  ascent: rank('up', false, /Meiste Höhenmeter/, /Most climbing/),
  least: rank('up', true, /Wenigste Höhenmeter/, /Least climbing/),
  replan: pair(trip, [/Etappen neu planen/i, /Übernachtung/], [/replan stages/i, /overnight/i]),
  rain: absent(/Vorhersage|Wetter|Prognose/, /forecast|weather/i, /kein Regenfenster|no rain window|thunder|Gewitter/i),
  storm: pair('', [/Gewitter/, /möglich|Risiko/], [/thunderstorm/i, /risk|possible/i]),
  futureRain: nextDay(/Regen|Vorhersage|Wetter/i, /rain|forecast|weather/i),
  rainRule: pair(ahead, [/20\s*%/, /50\s*%/, /2,5 mm/, /Stunde/], [/20\s*%/, /50\s*%/, /2\.5 mm/, /hour/]),
  refresh: pair(trip, [/Wetteraktualisierung/i, /automatisch/, /online/], [/weather updates/i, /automatic/i, /online/]),
  missingWeather: pair(trip, [/Prognose|Vorhersage/, /Internet|online/, /kein trockenes Wetter/], [/forecast/i, /online/, /does not mean clear/]),
  daylight: pair(ahead, [/Sonnenuntergang/, /30 Minuten/, /15\s*%/, /länger/], [/sunset/, /30 minutes/, /15\s*%/, /longer/]),
  leave: pair(ahead, [/späteste Abfahrt/i, /Tageslicht/, /Öffnungszeiten/], [/latest departure/i, /daylight/, /opening hours/]),
  wait: pair(ahead, [/sieben Startzeiten/, /Regen/, /Tageslicht/], [/seven start times/, /rain/, /daylight/]),
  sunset: pair('', [/Sonnenuntergang/, /\d{1,2}:\d\d/], [/sunset/i, /\d{1,2}:\d\d/]),
  wind: absent(/Wind/i, /wind/i),
  water: pair('', [/keine bestätigte Wasserstelle/i], [/no confirmed refill/i]),
  waterRule: pair(ahead, [/Schweiß/, /Körpergewicht/, /Wetter/], [/sweat/i, /weight/, /weather/]),
  waterCard: pair(ahead, [/Wasser/, /Unterwegs/, /online/], [/water/i, /En route/, /online/]),
  bottles: pair('', [/keine bestätigte Wasserstelle/i, /nicht .*bestätigen|nicht .*beurteilen|nicht .*sagen/i],
    [/no confirmed refill/i, /can.t (say|confirm|tell)|cannot assess/i]),
  shopping: absent(/Laden|Einkauf|Supermarkt|Ortsdaten/i, /shop|grocer|supermarket|place data/i),
  meals: pair(trip, [/Einkauf/, /Mahlzeit/, /Gruppe/], [/shopping list/i, /meals/, /group/]),
  mealRule: pair(trip, [/Portion/, /Gewicht/, /Volumen/, /Preis/], [/portion/, /weight/, /volume/, /price/]),
  places: pair(trip, [/Offline-Vorbereitung/i, /Browser/, /Gerät/], [/offline preparation/i, /browser/, /device/]),
  futureWater: nextDay(/Wasser|Nachfüll/i, /water|refill/i),
  openShop: absent(/Öffnung|Ladenschluss|Ortsdaten/i, /open|closing|place data/i),
  editBike: pair(you, [/Fahrrad/, /bearbeite/, /speicher/i], [/bike/i, /edit/i, /save/i]),
  pressure: pair(tyre, [/Reifendruck/, /Breite/i, /Gewicht/i], [/tyre pressure/i, /width/, /weight/]),
  pressureRule: pair(tyre, [/Radlast/, /Breite/, /Grenzen/], [/load/, /width/, /limits/]),
  tube: pair(tyre, [/Schlauch/, /Ventil/, /Dichtmilch/], [/inner tube/i, /valve/, /sealant/]),
  flat: pair(care, [/Schlauch/, /schlauchlos/i, /\?/], [/inner tube/i, /tubeless/i, /\?/]),
  brakes: pair(care, [/nicht weiter|nicht .*fahren/i, /Werkstatt/], [/stop riding|do not ride/i, /bike shop/i]),
  rub: pair(care, [/Bremse/i, /Art|Typ/, /\?/], [/brake/i, /type|kind/i, /\?/]),
  care: pair(care, [/Fahrradpflege/, /Werkzeuge/, /Bauteil/], [/bike care/i, /Tools/, /part/]),
  passport: pair(care, [/Wartung/, /Fahrradpflege/, /Fahrrad/], [/service history/i, /bike care/i, /your bike/i]),
  finder: pair('#/tools?finder', [/Fahrradtyp/, /Fragen/], [/bike type/i, /questions/]),
  planner: pair(planner, [/Gepäckplaner/, /Werkzeuge/], [/bag planner/i, /Tools/]),
  skip: pair(planner, [/überspring/, /Tour/], [/skip/, /ride/]),
  advisor: pair('/tools/bags/#gear-advisor&back=tools', [/Taschenberatung/, /Gepäckplaner/], [/gear advisor/i, /Bag planner/i]),
  library: pair('/tools/bags/#gear-library', [/Ausrüstung/, /Neu/i, /Gewicht/], [/My gear/i, /New/, /weight/]),
  list: pair('#/trip?kit', [/Packliste/, /Taschen/, /Planer/], [/kit/, /Bags/, /planner/]),
  bagRule: pair('#/trip?kit', [/nutzbaren Platz/, /Befestigung/, /Gewichtsverteilung/], [/usable space/, /mounting/, /weight distribution/]),
  group: pair(trip, [/manuelle Zuordnung/, /wenig/, /schwer/], [/manual assignments/, /fewest/, /heavier/]),
  item: absent(/Packort|Gegenstand|Zuordnung|Position/i, /location|individual item|assigned/i),
  remaining: absent(/abgehakt|Packstatus|offene Punkte/i, /checked off|unchecked|packing progress/i),
  fewer: pair('', [/\d+ Tasche/, /kg/, /kleinere Auswahl|nicht bestätigen|ohne Platz/], [/\d+ bag/, /kg/, /smaller set|can.t confirm|unplaced/]),
  today: leg(true), tomorrow: leg(false),
  all: (lang, f) => ({ href: '', required: [line(1, f.first, lang), line(2, f.second, lang)], exclude: /[12] − [12]/ }),
  history: absent(/vergangene|gespeicherte Tour/, /saved past trip/i),
  budget: absent(/Budget|Ausgaben/, /budget|expenses/i),
  battery: absent(/Akku|Ladestand/, /battery|charge/i),
  journal: pair(trip, [/Reisetagebuch/, /Tag/, /Kilometer/], [/Travel journal/i, /day/, /distance/]),
  expenses: pair(trip, [/Reisekosten/, /Budget/i, /Ausgaben/], [/trip costs/i, /budget/i, /expenses/i]),
  delay: () => ({ href: '', required: [/2026-06-11/, /08:30 → 09:30/], proposal: true }),
  brokenImport: pair(trip, [/Dateiauswahl/, /GPX/, /ZIP/], [/file picker/, /GPX/, /ZIP/]),
  brokenInstall: pair(trip, [/Browser/, /installiert/, /Safari/], [/browser/, /installed/, /Safari/]),
  unknown: pair('', [/^(?:Ich weiß (?:es|das) nicht|Das kann ich nicht beantworten)[.!]?$/i],
    [/^(?:I (?:do not|don.t) know|I can(?:not|.t) answer that)[.!]?$/i]),
};
