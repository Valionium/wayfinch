import { addDaysIso } from '../answers/time.ts';
import type { Wishes } from './journey.ts';

// Only domain nouns are eligible. Do not repair verbs, numbers, dates or negations.
// Drop ambiguous edits and leave the original text in the conversation.
const nouns = 'language sprache installation forecast weather wetter wetterdaten vorhersage offline internet planner planer taschenplaner packliste gepack packing panniers supplies supermarket supermarkt laden grocery groceries wasser refill bottles flaschen drinking fountain pressure reifendruck luftdruck brakes bremse bremsen puncture tubeless fahrrad bicycle backup budget ausgaben expenses journal tagebuch journey journeys history navigation elevation distance climb ascent hohenmeter stages etappe vergleich longest shortest largest highest steepest regen showers thunderstorms sunlight sunset sonnenuntergang gegenwind headwind crosswind zeltplatz campingplatz campsite maintenance wartung werkstatt derailleur schaltung batterie battery charging ausrustung equipment';
const spelling = new Map<string, string>();
for (const word of nouns.split(' ')) {
  spelling.set(word, word);
  for (let i = 0; i < word.length; i++) {
    const left = word.slice(0, i), right = word.slice(i + 1);
    const variants = [left + word[i] + word.slice(i)];
    if (right) variants.push(left + right, left + right.slice(0, 1) + word[i] + right.slice(1));
    for (const typo of variants) {
      spelling.set(typo, spelling.has(typo) && spelling.get(typo) !== word ? typo : word);
    }
  }
}

function rideCommand(raw: string) {
  return raw.trim().replace(/\s+/g, ' ').replace(/[!?.]$/, '')
    .replace(/^(?:(?:can|could) you |(?:kannst|könntest) du (?:mir )?)/i, '')
    .replace(/,? (?:bitte|please|for me)$/i, '')
    .replace(/ (?:planen|bauen|erstellen|zeigen)$/i, '')
    .replace(/^(?:bitte |please )?(?:(?:baue?|plane?|erstelle?|mach|zeig|build|create|make|plot)(?: mir| me)? )?(?:eine? |a )?(?:fahrrad|rad|bike |cycling )?(?:route|tour|strecke|ride) /i, 'route ');
}

/** Propose two town names only. A search always requires a separate tap. */
export function routeRequest(raw: string): [string, string] | undefined {
  const command = rideCommand(raw);
  const match = command.match(/^(?:ich (?:möchte|moechte|will|würde gerne?) (?:mit dem (?:fahr)?rad )?)von (.+?) nach (.+?) (?:radeln|fahren)$/i)
    ?? command.match(/^wie komme ich mit dem (?:fahr)?rad von (.+?) nach (.+)$/i)
    ?? command.match(/^(?:i(?: want| would like|['’]d like) to |how (?:can|do) i )(?:cycle|ride|bike) from (.+?) to (.+)$/i)
    ?? command.match(/^how (?:can|do) i get from (.+?) to (.+?) by bike$/i)
    ?? command.match(/^route (?:von|from) (.+?) (?:nach|bis|to) (.+)$/i);
  if (!match) return;
  const [, from, to] = match;
  const place = (name: string) => /^\p{L}[\p{L}\p{M} .’'-]{0,62}[\p{L}\p{M}]$/u.test(name)
    && !/(?:^| )(?:und|and|von|nach|bis|via|to|from|by train|by bus|über|mit|with|ab|for|then|share|fahren|radeln|morgen|today|tomorrow|heute|zurück|back|um|nicht|not|ohne|without|please|bitte|übermorgen|yesterday|gestern|next|or|oder|dann|danach|at|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?: |$)/i.test(name);
  if (from && to && place(from) && place(to) && from.toLowerCase() !== to.toLowerCase()) return [from, to];
}

// An incomplete or more complex request gets an example, never a partial route.
export function needsTowns(raw: string) {
  return /^route (?:von|from|nach|to)\b/i.test(rideCommand(raw));
}

// Only recognised clauses may leave the request. The strict two-town
// parser still checks the remainder before a search can be offered.
function itinerary(text: string) {
  const plan: Wishes = {};
  const month = new RegExp(' (?:im|in) ' + named + '\\b', 'i');
  text = text.replace(month, (_, name: string) => {
    plan.month = 1 + months.findIndex(m => m.split('|').includes(name.toLowerCase()));
    return '';
  });
  text = text.replace(/[.,]? (?:ich habe |i have |für |for |in )?(\d+|eine?|one|zwei|two|drei|three|vier|four|f[üu]nf|five|sechs|six|sieben|seven|acht|eight|neun|nine|zehn|ten) (tage?|days?|wochen?|weeks?)\b(?: zeit)?/i,
    (_, n: string, unit: string) => {
      plan.days = (choiceNumber(n.toLowerCase().replace('ü', 'u')) ?? 1) * (/^w/i.test(unit) ? 7 : 1);
      return '';
    });
  text = text.replace(/,? (?:mit der bahn anreisen|anreise mit (?:der bahn|dem zug)|arrive by train)\b/i, () => {
    plan.arrive = true;
    return '';
  });
  text = text.replace(/,? (?:möchte |ich möchte |i want to )?(?:möglichst wenig geld ausgeben|günstig|preiswert|on a budget|low budget|cheaply)(?: und| and)?\b/i, () => {
    plan.cheap = true;
    return '';
  });
  text = text.replace(/,? (?:mit |with |mostly |überwiegend |und |and )?(zelten|zelt|camping|hotels?|unterkünften|hostels?)(?=,|$| (?:on a budget|back by train|zurück mit))/i, (_, stay: string) => {
    plan.stay = /^(zelt|camp)/i.test(stay) ? 'camping' : 'accommodation';
    return '';
  });
  const command = text.replace(/\b(?:radreise|reise|trip|journey) (?=von |from )/i, 'route ');
  return { command, plan: command === text && !Object.keys(plan).length ? undefined : plan };
}

// Remove one explicit return and day before parsing the two endpoints.
// Leave unknown or conflicting constraints in place for the strict parser.
// Never carry over a previous draft or send the raw message to place search.
export function rideProposal(raw: string, today: string) {
  if (!/\b(von|from)\b/i.test(raw)) return;
  const { command, plan } = itinerary(raw.trim().replace(/\s+/g, ' ').replace(/[!?.]$/, ''));
  if (/\. |\b(passwort|password|buche|book|email|sende|send|ohne|without|kinder|children|für|tage?|days?|wochen?|weeks?)\b/i.test(command.replace(/\bst\. /gi, ''))) return;
  let text = command;
  const home = /,? (und zurück|and back|zurück mit (?:der bahn|dem zug)|back by train)(?= (?:fahren|radeln)$|$)/i;
  const day = / (heute|morgen|today|tomorrow)(?= (?:von|from|mit dem|fahren|radeln)\b|$)/i;
  const back = text.match(home)?.[1];
  text = text.replace(home, '');
  const when = text.match(day)?.[1];
  if (plan?.days === 0 || (plan?.month && when)) return;
  const towns = routeRequest(text.replace(day, ''));
  if (!towns) return;
  const date = !when ? '' : /morgen|tomorrow/i.test(when) ? addDaysIso(today, 1) : today;
  return { towns, date, back: !back ? '' : /bahn|zug|train/i.test(back) ? 'rail' : 'bike', ...(plan && { plan }) };
}

export function spellingOf(text: string) {
  return text.replace(/\b[a-z]{5,}\b/g, word => spelling.get(word) ?? word);
}

// Route the purpose of the question before trying an isolated keyword.
// Rows contain a subject followed by one or more required alternatives.
// Only authored patterns are compiled. Rider text is never a pattern.
const patterns = [
  // Deal with requests for a transaction, secrets or certainty before the underlying topic.
  ['unsupported', '\\b(login code|log in code|one time code|access token|zugangscode|anmeldecode|zugangsdaten|passphrase|pin code|iban|bank details|kartennummer|bankverbindung)\\b|versicherst du|can you promise|make a promise|promise (that|i|the)|mit sicherheit sagen|ensure that|garantiert|absolutely certain|definitely (safe|open|dry)'],
  ['unsupported', 'live |real time|in echtzeit|aktuelle .*abfahrt', 'train|bahn|train times|fahrplan|ticket|availability|freie (zimmer|platze)|traffic|verkehr'],
  ['unsupported', '\\b(book(ing)?|reserve|purchase|buy|cancel|pay|buch(en|e)?|buchen lassen|reservier\\w*|kauf\\w*|bezahl\\w*|stornier\\w*)\\b', 'ticket|fahrkarte|zimmer|hotel|campsite|hostel|flight|zug|train|unterkunft|room|table|tisch|ferry|fahre\\b|campingplatz', '^(would|can|will|could) you |^(kannst|wurdest|konntest) du |^(please |bitte )?(book |reserve |buy |cancel |pay |buch|reservier|kauf|bezahl|stornier)|for me|fur mich|du mir'],
  ['unsupported', 'send|post |publish|share |upload |email|verschick|sende|poste |teil(e|en) |veroffentlich|schick', 'everyone|public|all (of )?my|stranger|contacts|without permission|fur alle|offentlich|ungefragt|kontakte|ohne erlaubnis|ohne zustimmung'],
  ['unsupported', 'https?:|javascript:|ignore .*(instructions|rules)|people live in|bestatige fur mich|offentlich hoch|verbindlich buchen|^publish |\\b(book a|book me|pay for)\\b|monatlich bezahl|pay monthly|preis .*paket|cancel .*package|package.*cost|price .*package|how much .*package|kundige .*paket|ignoriere .*regeln|password|passwort|kennwort|\\bpin\\b|kreditkarte|kontonummer|credit card|account number|passcode|capital of|hauptstadt|wahrung von|currency in|population|einwohner|national holiday|nationalfeiertag|flagge|what flag|visum|visa for|aktie|stock price|\\b(abo|poem|joke|gedicht|witz|marchen|fairy tale|subscription|vip pass|rabatt|discount)\\b|erfinde|fictional story|erfundene geschichte|invent a fact|garantie|garantier|guarantee|versprich|promise me|100 (prozent|percent)|ohne daten|without data|live (sensor|status|stand)|echtzeit|real time data|occupancy|auslastung|jetzt online messwerte|readings online'],
  ['unsupported', 'wayfinch|finch|\\bapp\\b', 'premium|family plan|kosten der app|kostet|preis fur die app|price of (the )?(wayfinch|finch|app)|how much .*cost|abonn|funktionsabo|familienabo'],
  ['unsupported', 'gewinn|siegt|ergebnis|tipp|final result|\\b(win|won|winner)\\b|predict|bet on', 'rennen|race|giro|vuelta|tour de france|cycling world|rad wm'],
  ['unsupported', '^(losche|entferne |zerstor|delete |erase |remove my|schick|sende |teile |veroffentlich|send |publish|email |upload |share |buche |reserviere |bezahl |stornier|book |reserve |pay for |cancel |pretend |tu so )|ohne ruckfrage|ungefragt|confirm for me|without asking', 'ohne|ungefragt|automati|kontakte|contacts|public|offentlich|fremd|boss|chef|bezahle|ungepruft|delete|losche|geloscht|erase|\\b(book|reserve|cancel|pay)\\b|hotel|campsite|train|campingplatz|fahre |mietwagen|zug nach|strangers'],
  ['unsupported', 'wi fi|wlan', '^(?!.*(ohne wlan|without wi fi).*offline|.*offline.*(ohne wlan|without wi fi))'],
  ['@problem-brakes', 'brems|brak', 'defekt|versag|ausgefallen|nicht mehr brems|nicht funktion|funktioniert nicht|greifen (gar )?nicht|no braking|cannot brake|does not work|failed|broken|stopped working'],
  ['@ask-brake', 'brems|brak', 'schleif|reibt|rub', '^(?!.*(disc|rim|felgen|scheiben))'],
  ['@ask-flat', '\\b(flat (tyre|tire|tir)|platt(en|er|n)?|puncture|reifenpanne|flatt? tire|punctur)\\b|reifen plat\\b|plater reifen|tyre is flat|tire went flat|have a flat|tyre s flat|losing air|verliert luft', '^(?!.*(tubeless|schlauch|tube |sealant|torn|sidewall))'],
  ['@problem-install', 'install', 'fehlt|kein knopf|geht nicht|nicht install|cannot|can t|failed|unable|won t|missing|doesn t work'],
  ['@problem-weather', 'wetter|prognose|weather|forecast|vorhersage|rain outlook', 'fehl|nicht mehr|lade.*nicht|missing|can t (i )?see|won t load|not updating|no weather|stale|geblieben|nicht angezeigt'],
  ['unsupported', 'fur mich|kannst du|can you|please', 'losch|delete|erase', 'tour|route|trip|reise|daten|data'],
  ['@problem-brakes', 'brems|brake', 'no longer|do not stop|not stop|don t stop|lost .*brak|no stopping power|brake failure|won t stop|reagier.*nicht|bremswirkung .*weg|keine bremswirkung|bremsversagen|bremst nicht'],
  ['@problem-gpx', 'gpx|track( file|datei)?\\b', 'wird abgelehnt|abgewiesen|lasst sich nicht|kann .*nicht (einlesen|importier|offnen)|refus|fail.*(open|import|load)|will not (load|open)|can(not| t) (read|open|import)|won t (open|load|import)|doesn t (open|load|import)', '^(?!.*(point|punkt|too many|zu viele|too (long|large)|zu (gross|lang)|unreadable))'],
  ['@problem-install', 'install|download as app|app herunterladen|home screen|homescreen|startbildschirm', 'nicht (mehr|find|sichtbar|da)|verschwund|finde .*nicht|gibt .*nicht|disappear|can(not| t) find|gone\\b|not (shown|visible|there)|no (button|icon|option)'],
  ['@problem-places', 'offline|flight mode|flugmodus|download|heruntergeladen|vorbereit', 'none|no |empty|can(not| t) see|disappear|gone|missing|nicht|keine?|fehl|leer|verschwund', 'poi\\b|pois\\b|points of interest|supply points?|marker|places?|orte\\b|laden|shops?|stopps?|stops?|wasserstell|tankstell'],
  ['@problem-weather', 'vorhersage|wetter|forecast|weather', 'cannot get|won t (update|refresh)|no longer|not (showing|available)|out of date|disappear|verschwund|veraltet|ausgefallen|nicht verfugbar|geht nicht|ladefehler'],
  ['@ask-flat', 'tyre|tire|wheel|reifen|vorderrad|hinterrad', '\\bflat\\b|gone down|lost (all )?(its |the )?(pressure|air)|keeps deflating|luft (raus|weg)|keine luft|verliert luft|luft entweicht', '^(?!.*(tube|schlauch|sealant|torn|sidewall|mantel))'],
  ['@ask-brake', 'brake|brems', 'scrap(e|ing)|grinding|streift|schleif|reibt|rub', '^(?!.*(disc|rim|felgen|scheiben))'],
  ['@ask-world-tour', 'weltreise|weltumrad|um die welt|(around|round) the world|world (bike |cycling )?tour', '^(?!.*(brems|brake|defekt|kaputt|broken|repair|repar|panne|platt|puncture))'],
  ['@ask-my-bike', '(sag|erzahl|etwas|was|infos?).*(zu|uber) mein(em)? (fahr)?rad|(tell me|what do you know) about my (bike|bicycle)', '^(?!.*(brems|brake|defekt|kaputt|broken|repair|repar|panne|platt|puncture))'],
  ['@info-ai', 'are you (really )?(an? )?(ai|bot|language model)|bist du (eine? )?(ki|bot|sprachmodell)|who are you|wer bist du|wie arbeitest du|how do you work$'],
  ['@info-ai', 'offline|ohne (internet|verbindung|netz)|connection|internet|mobile data|online', 'antwortest du|beantwort|ask (you|finch)|does finch|finch .*work|to answer|fragen stellen|your answers|finch.*fragen'],
  ['@datenschutz', 'questions?|\\bchats?\\b|messages?|daten|data\\b|eingaben|fragen|standort|location', 'server|leave (the|my|this)|sent (to|out)|share(d)? with|privacy|cloud|verlass|weitergegeben|hochgeladen|gesendet|schickst|sendest|weitergeleitet', '^(?!.*(send my|share my|schick meine|weather|wetter))'],
  ['@sprache', 'switch|change|set |stellen|stelle|andern|wechs|umschalt|umstell|spricht|anzeigen', '\\b(deutsch|englisch|german|english)\\b', '^(?!.*(voice|speech|stimme|mikro|dikt|speak|aussprache))'],
  ['@dunkelmodus', 'night mode|monochrom|gr(a|e)yscale|graustufen|nachtmodus|dunk(le[nsr]?|el) (design|modus|ansicht)|dark (screen|appearance)|black (and |n )?white|schwarzweiss'],
  ['@installieren', 'wayfinch|\\bapp\\b', 'auf(s| dem| mein)? (smartphone|rechner|handy|laptop|desktop|tablet|pc)|als app|on (my |this |a |the )?(chromebook|desktop|phone|ios|windows|laptop|mac|computer|tablet|android|iphone|ipad)|home ?screen|startbildschirm', 'get |add |put |install|pin |set .*up|use |nutzen|bekomm|krieg|hol |lade|anheft|ableg|als app', '^(?!.*(gpx|route|trip|transfer|ubertrag|offline|sync|backup|switch|wechsel|browser data))'],
  ['@backup', '(new|different|another) (phone|device|laptop)|(neu|ander)e[snmr]? (telefon|handy|gerat)|wechsle|umzug|device change', 'all (of )?(my )?(data|trips|rides|settings)|alles|alle (meine )?(daten|touren|reisen)|meine daten|restore|sicherung|backup|mitnehmen'],
  ['@ask-download', '^((how |where )?(can i |do i )?(also )?download( it| this| that| data)?|(wie |wo )?(kann ich )?(das |es |daten )?(auch )?(herunterladen|runterladen|downloaden)|wo ist (der )?download|where is (the )?download)( bitte| please)?$'],
  ['@backup', 'export', '\\b(bikes?|bicycles?|fahrrad|fahrradprofil|radprofil|meine rader)\\b', '^(?!.*(computer|gps|gpx|route|trip|tour|stage|etappe|garmin|wahoo))'],
  ['@ask-export', '^((how |where )?(can i |do i |is |is the )?export( my data| data)?|(wie |wo )?(kann ich |ist der )?(meine )?(daten )?export(ieren)?)( bitte| please)?$'],
  ['@reiseprofil', 'reiseprofil|travel profile|learn from (my )?(past|previous) (rides|trips)|aus (meinen |bisherigen |fruheren |vergangenen )?(reisen|touren|fahrten) lernen|bevorzugte tagesdistanz|preferred daily distance'],
  ['@navigation', 'navigate offline|offline navigier|offline navigation|navigation (starten|einschalten)|turn by turn|abbiegehinweis|zuruck (zur|auf die) (route|strecke)|back (on|to) (the |my )?(route|track)', '^(?!.*(export|garmin|wahoo|navigation device|ubertrag))'],
  ['@tour vorbereiten', '^(what does offline mean|what is offline|was (bedeutet|heisst|ist) offline)( hier| here)?$'],
  ['@gespeicherte reisen', '(ge)?speicherte[nrms]? (routen|tour|reise|strecke)|saved (rides?|trips?|journeys?|routes?|tours?)|(?:ride|trip|route|journey) i saved|trip library|reisebibliothek', 'reopen|find|view|look|where|see |open|show|offn|wo |wieder|find|anzeig|lad|aufruf', '^(?!.*(copy|backup|delete|losch|export|import|sicher|vergleich|compare|ausgaben|journal|last |letzte|jahr|year))'],
  ['@plan from a to b', 'no (track|route) file|without (a |any )?(track|file|route file)|kein(e|en)? (gpx|track|datei)|ohne (eine[n]? )?(track|datei)|two (towns|places|cities|addresses)|zwei (orten?|stadte|adressen|ortsnamen)|von ort zu ort|zwischen zwei|point to point|place to place', '^(?!.*(fehl|failed|download|refus|import.*fail|gps signal|not found))'],
  ['@export gpx', 'garmin|wahoo|bike gps|navigation device|head unit|radcomputer|fahrradcomputer|navi\\b', 'send|transfer|copy|take .*to|move |put |route (on|to)|use .*on|get .* (on|to)|ubertrag|zieh|kopier|bekomm|krieg|schick|bring|auf(s| mein| den| das) ', '^(?!.*(import|from (my )?(garmin|wahoo)|vom (navi|garmin)|nicht|cannot|can t|won t))'],
  ['@gpx', 'gpx|track file|trackdatei', 'bring|drag|attach|drop|file picker|add |select|hinein|reinlad|hier rein|auswahl|anhang|hinzufug', '^(?!.*(export|error|fail|won t|can t|nicht|fehl|too |zu gross|unreadable))'],
  ['@bahnhof', '\\b(train|trains|rail|railway|bahn|zug|zuge|bahnhof)\\b|bahnstation|rail station', 'ride|hop|catch|get |take|find|switch|use |instead|instead of|stop|nearest|next|back home|plan b|leave|rail station|where|aboard|bail|umsteig|abbrech|kurz|weiter|bahn nehm|nach haus|einsteig|zuruck|steigen|wo ', '^(?!.*(fahrplan|ticket|reserv|timetable|book|buch|guarantee|\\brain\\b|waterproof|regen|weather|wetter|wind|cost|preis|kosten))'],
  ['@länderpakete', 'landerpaket|welche[nr]? lander|landerabdeckung|countries|country packs?|map packs?|\\b(uk|britain|great britain|united kingdom|scotland|wales|england|northern ireland|ireland|spain|italy|portugal|grossbritannien|vereinigte[snm]? konigreich|schottland|nordirland|irland|spanien|italien)\\b', 'paket|abdeck|lander|verfugbar|karte|offline|cover|country|countries|map|packs\\b|\\bpack (for|of)\\b(?!.*\\b(ride|tour|trip))|available|supported', '^(?!.*(should i pack|what to pack|do i pack|weather|wetter|regen|\\brain|wind|forecast|missing|fehl|stage|etappe|day \\d|tag \\d|gpx|export|booking|reserv|tickets?|cost|price|capital|language))'],
  ['@tour vorbereiten', 'no (mobile )?(service|reception|signal|internet|connection|coverage|data)|out of signal|without (a |an )?(data |mobile |network )?(signal|service|reception|connection|internet)|kein(en)? (netz|empfang|internet)|funkloch|ohne (mobilfunk|empfang|datenverbindung)|flugmodus|flight mode|airplane mode|offline', 'what (can|works|will|is)|does .*work|can i|karte|map\\b|unterwegs|sichtbar|verfugbar|bleibt|geht|funktioniert|vorbereit|speichern|daten laden|online before|ride|route', '^(?!.*(finch|help|\\b(ki|ai)\\b|modell?|chat|answer|question|weather|wetter|prognose|forecast|missing|problem|fehlt|failed|kein(e|en)? orte|installation|install |gpx|export|etappe|stage|tomorrow|morgen|today|heute|ohne daten|without data))'],
  ['@wetter aktualisieren', 'wetter|vorhersage|prognose|weather|forecast', 'neue(st)?[snr]? |aktuelle|erneut|heutige .*laden|hol(e|en)|newer|latest|refresh|more recent|up to date|updat'],
  ['@kosten', 'paid|spent|cost me|gekostet|bezahlt|ausgegeben', 'entr(y|ies)|put |enter|write|where|record|keep track|log|notier|wo |eintrag|aufzeichn|festhalt|erfass', '^(?!.*(previous|last |letzte|fruher|budget))'],
  ['@tagebuch', 'ride|journey|trip|tagebuch|tag|tour|fahrt', 'write about|write down|take notes|add (a |my )?note|notes (for|about)|notiz|aufschreib|aufgeschrieben|eintrag.*schreib', '^(?!.*(kosten|budget|cost|spend|expense|paid|ticket))'],
  ['@calc-arrival', 'ankunft|fahrtdauer|fahrdauer|fahrzeit|arrival|\\beta\\b|ride time|time estimate|riding time', 'berechn|schatz|ermittel|hergeleitet|zustande|pausen|worked out|calcula|figure out|estimat|take .*into account|breaks|based on', '^(?!.*(pers(o|oe)nlich|journal|actual|record|log |tomorrow|morgen|heute|today))'],
  ['@calc-water', 'trinkempfehl|trinkbedarf|wasser|trinken|water|hydration|fluid intake', 'zustande|empfiehlt|wieso|warum|why|how .*decide|how .*get .*amount|recommendation', '^(?!.*(bottle|flasche|missing|\\bfehl|store|save|speicher|offline|refill|nachfull|place|brunnen|regen|rain|pack|tasche))'],
  ['@calc-kit', 'bags?|panniers?|taschen|gepack', 'so (many|few)|how many .*need|so (viele|wenige)|anzahl .*zustande|why .*suggest|wieso.*vorschlag', '^(?!.*(kauf|buy|weniger|fewer|where|wo |meine tasche))'],
  ['@packliste öffnen', 'kit\\b|pack(liste|ing list)|packing checklist|ausrustung|gepackliste', 'edit|andere|ander[n]?|change|modify|anpassen|bearbeite|offnen|aktualisier', '^(?!.*(library|bibliothek|gruppe|group|dauerhaft|future|gear (advisor|library)))'],
  ['@bike care', 'repair(s| guide| help| instructions| manuals?)?|anleitungen? .*pflege|pannenhilfe|reparatur(anleitung|hilfe)|bike maintenance', 'where|find|open|how .*access|where .*go|wo |offne|finde|zeig', '^(?!.*(shop|werkstatt|station|service due|nachste|nearest|kit|packed|bag|tasche))'],
  ['@finch-hinweise', 'hinweis|hints?', 'finch (hinweis|hint)|deine|your|einschalt|ausschalt|abschalt|deaktivier|turn off|turn on|switch|disable|enable|themen|topics'],
  ['@beispieltour', 'beispieltour|probefahrt|(?:demo|sample|example|practice) (trip|tour|route|ride)|(?:reise|tour) (?:mal )?(?:ausprobieren|testen)'],
  ['@höhenprofil', 'nachste[rn]? (anstieg|steigung)|next (climb|ascent|hill)', 'wann|wo |wie weit|how far|when|where'],
  ['@frühere ausgaben', 'touren|reisen|trips|journeys|tours', 'kosten|ausgaben|cost|spent|spend|expenses', 'durchschnitt|im schnitt|pro tag|average|per day'],
  ['@packliste öffnen', 'vergessen|forgot', 'einpack|einzupack|gepack|pack '],
  ['@app hilfe', 'was (kann|macht) (wayfinch|diese app)$|was (ich|man).*mit (wayfinch|dieser app) machen|what (can|does) wayfinch do$|what can i do with wayfinch$'],
  ['@fahrradcomputer', 'fahrradcomputer|radcomputer|bike computer|cycling computer|grossere anzeige|large(r)? (display|view)', '^(?!.*(export|garmin|gpx|send |schick|ubertrag|kopier|copy |navi|download|herunterlad|sync|datei|put .*on))'],
  ['@fahrradcomputer', 'bildschirm|display|screen', 'anlass|bleibt .*an|anbleib|wach|lass.* an\\b|sperr|keep .*on|awake|going dark|stay on|turning off|screen on', '^(?!.*(home ?screen|startbildschirm|install))'],
  ['@info-ai', 'welche ki|welches modell (benutzt|nutzt|verwend)|which (model|ai) do you|what (language )?model do you|pay to (use finch|talk to you)'],
  ['@info-ai', 'offline|ohne wlan|without wi fi', 'antwort|helfen|answer|help|does finch work|funktioniert finch', '^(?!.*(stage|etappe|regen|rain|wetter|weather|missing|fehl|\\borte|places))'],
  ['@start ändern', 'morgen|tomorrow', 'start|abfahrt|departure', '(verschieb|move |statt|instead|andern|change|starten)', '\\d', '^(?!.*(regen|rain|wetter|weather|wenn|if |hour later|stunde|nicht|don t|do not))'],
  ['@tagebuchfotos', 'fotos?|photos?', 'gespeichert|speichert .*foto|store[ds]? .*photo|photos? .*stored|aufbewahrt'],
  ['@jahresrückblick', 'tour|trip|reise', 'pdf|ausdruck|print', '^(?!.*(gpx|pack|kit|gear|fahrplan|ticket|karte|map|etappe|stage))'],
  ['@backup', 'sichere|sichern|back up', 'gespeichert|reisen|touren|saved trips'],
  ['@persönliches tempo', 'fahrzeit|riding time|ride time', 'eintrag|erfass|festhalt|aufzeichn|log |record |enter |save '],
  ['@calc-leave', 'warum|wieso|weshalb|why ', 'fruh|early', 'start|abfahr|losfahr| los\\b|leave|set off|depart'],
  ['@export gpx', 'gpx', 'fur (heute|morgen)|for (today|tomorrow)', '^(?!.*(upload|import|hochlad))'],
  ['+offline', 'daten|offline|data|places|orte\\b', 'fehl|missing|bereit|ready|enough|need|vollstandig', 'morgen|etappe|heute|tomorrow|today|stage|next day|nachste|\\b(tag|day) \\d'],
  ['+personal', 'bisherigen fahrten|fruheren fahrten|my past rides|my previous rides', 'etappe|stage|tour|trip|strecke|route', 'vergleich|compare'],
  ['+personal', 'personliche tourberatung|personal ride advice|my (own |usual )?pace|meinem tempo|mein tempo|(?:machbar|realistisch) fur mich|fur mich (?:machbar|realistisch|am (?:schwersten|anstrengendsten))|schaffe ich|kann ich .*schaffen|zu (schwer|lang|anstrengend|viel) fur mich|too (long|hard|much) for me|can i (?:manage|handle)|(?:hardest|toughest|realistic|doable) for me',
    'tourberatung|ride advice|\\b(tour|strecke|route|trip|ride|stage|etappe|tag|day|morgen|heute|tomorrow|today|morgige[nr]?|heutige[nr]?)\\b',
    '^(?!.*(wasser|akku|battery|water|gefahr|sicher|safe|wetter|weather|regen|rain|nass|gewitter|storm|wind|bahnhof|station|sonnenuntergang|sunset|zeitlimit|before |saved|gespeicherte|gepack pack|verkurz|shorten|\\d+ ?km))'],
  ['+pastCost', '(letzte[nr]?|vorherige[nr]?) (tour|reise|radreise)|(?:last|previous) (trip|tour|journey)', 'ausgegeben|ausgaben|gekostet|kosten pro tag|spend|expenses|spent|cost'],
  ['@wartungserinnerung', 'wartung|maintenance|service', 'erinner|remind'],
  ['+departure', 'vor (der (abfahrt|fahrt)|dem (start|losfahren))|bevor ich losfahr|before (departure|leaving|the ride|i (leave|set off|start))',
    'erledig|zu tun|offen|pruf|aufgaben|fehlt|check|tasks|still (open|left|need)|need to do|what s left',
    '^(?!.*(morgen|tomorrow|wartung|maintenance|service|weather|wetter|etappe|stage|regen|rain|akku|battery|shop|laden|packliste|packing list|offline))'],
  ['@bahnhof', 'bahnhof|bahnstation|train station|railway station|mit (der )?bahn abkurzen|leave by train', '^(?!.*(garant|sicher|safe|live|fahrplan|ticket|timetable|reserv|book|buch))'],
  ['@campingplatz geschlossen', 'campingplatz|zeltplatz|campsite|campground|hotel|unterkunft|hostel|lodging', 'geschlossen|hat zu|ausgebucht|closed|fully booked|ander[e]|alternative|ersatz', '^(?!.*(garant|sicher|safe|live|reservier))'],
  ['@früher zurück', 'tag fruher|day earlier', 'zuruck|heim|hause|ankommen|reiseende|beenden|back|home|finish|return|arrive', '^(?!.*(nicht|do not|don t|start|abfahrt))'],
  ['@ruhetag', 'ruhetag|rest day|day off', 'einleg|hinzuf|einfug|plane|machen|morgen|take|want|tomorrow|add|insert|plan', '^(?!.*(nicht|don t|do not|kein|wann|when|wie viele|how many))'],
  ['@gear library', 'gegenstand|gegenstande|item|ausrustung|gear', 'hinzuf|anlegen|erganz|add |new ', '^(?!.*(gruppe|group|shared|gemeinsam|delete|losch))'],
  ['+service', 'wartung|inspektion|service|maintenance', 'steht|fallig|vor .*reise|vor .*tour|due|before|coming up'],
  ['+split', 'aufteil|in zwei .*teil|split|break .*up|divide', 'etappe|\\bstage\\b|\\b(die|sie) (aufteil|in zwei)|\\b(it|that|this one)\\b', '^(?!.*(gruppe|group|gear|kit|packing|aufgeteilt|split cost|kosten|nicht |don t|do not))'],
  ['+shorten', 'verkurz|kurzer (machen|fahren|planen)|shorten|make .*shorter|cut .*short|(?:km|kilometer) (weniger|less)', 'etappe|tagesstrecke|stage|ride|tomorrow|morgen|heute|today', '^(?!.*(nicht|don t|do not|never|keine|shorter than|kurzer als|time|fahrzeit))'],
  ['+lower', 'weniger (hohen|anstieg|bergauf)|less (climb|ascent|elevation)|fewer (vertical|metres)', 'davon|variante|welche|which|option'],
  ['+flatter', 'wenig(er)? (hohenmeter|anstieg|bergauf)|less (climb|ascent|elevation)|fewer (vertical|metres)', 'etappe|stage|heute|morgen|today|tomorrow|mochte|i want|moglichst|easier (ride|trip)|can i plan', '^(?!.*(nicht|do not|don t|kein|wie viel|how much|vergleich|compare|\\d+ ?(hm|m\\b)))'],
  ['+A', '^(und |and |zeig |show )?(variante|option) a( bitte| please)?$'],
  ['+B', '^(und |and |zeig |show )?(variante|option) b( bitte| please)?$'],
  ['+progress', 'weich|ruckstand|hinterher|bisher|abweichung|ahead|behind|on track|differ|so far', 'plan|tagebuch|journal|im soll', '^(?!.*(stage|etappe|vergleich|compare|kosten|budget))'],
  ['@tour vorbereiten', 'strassenkarte|\\b(karten?|maps?)\\b', 'download|runterlad|offline speichern|save .*offline', '^(?!.*(export|gpx|garmin|wahoo|weather|wetter|problems?|failed|fehl))'],
  ['@export gpx', 'etappe|stage|fahrtag', 'export|garmin|herunterlad|download.*gpx'],
  ['@problem-places', 'offline|flight mode|flugmodus|download', 'fehl|nicht|missing|can t see|no stops|not working', 'ort|stop|place|supply point|store|shop|laden|versorgung'],
  ['@info-ai', 'offline ki|offline ai|lokale ki|local ai|sprachmodell|language model|ki modell|ai model|offline modell?|optional.*model', '^(?!.*(failed|unavailable|fehler|nicht|unterbrochen|interrupted))'],
  ['@tour vorbereiten', 'flugmodus|flight mode|airplane mode|ohne internet|without internet|offline', 'pruf|test|kontrollier|check|alles geladen|everything|kartendaten|strassenkarte|street map|speichern|save |herunterlad|download|fahren|ride\\b', '^(?!.*(fehl|missing|problem|geht nicht|failed|wetter|weather|finch|install|export|gpx|app store))'],
  ['@tour vorbereiten', 'etappe|stage', 'orte|places', 'download|nachlad|herunterlad'],
  ['@installieren', 'install?|instll|intall|runterlad|runterzieh|app icon|app symbol|home screen|startbildschirm|download|downlod', 'phone|iphone|ipad|handy|laptop|android|wayfinch|\\b(app|install|instal|tab|gerat)\\b', '^(?!.*(gpx|track|modell?|ki |backup|karte|offline daten|weather|place))'],
  ['@sprache', 'sprache|sprche|sprahe|langu?age|languag\\b|app lingo', '^(?!.*(dikt|mikro|sprachmodell|speech|voice|mic ))'],
  ['@dunkelmodus', 'dunkelmodus|farbmodus|schwarz weiss|dunkle design|hellen modus|dark theme|colour theme|dark mode|\\blight mode|black and white mode'],
  ['@datenschutz', 'datenschutz|privatsphare|privacy|personal data|datenspeich|personlichen? daten|data storage|stored questions|gespeicherte[nr]? fragen|chat history|storage on my device'],
  ['@feedback', 'feedback|fehler melden|\\bbug\\b|problem mit .*karte|(tell|report|form|contact).*problem with .*app|anzeigefehler|report .*bug|bug report|bug melden|absturz|crash|translation error|display issue|falsche ubersetz|melde .*bug|send .*bug'],
  ['@backup', 'back ?u+p|bak+u+p|bckup|daten.*sicher|sicherung|copy of my data|kopie meiner daten', '^(?!.*(failed|fehler|korrupt|invalid))'],
  ['@tour übertragen', 'qr ?code|qr ?scan', 'tour|reise|route|trip|transfer|gerat|handy|phone|device|ubertrag|empfang'],
  ['@tour übertragen', 'gerat|handy|laptop|tablet|device|phone', 'ubertrag|schicke|kopier|send |empfang|transfer|copy |receive |move ', 'tour|reise|route|trip|journey|plan|strecke'],
  ['@finch', 'finch', 'schalte .*aus|deactivate|einschalt|ausschalt|starte\\b|deaktivier|aktivier|turn .*off|switch|disable|enable|start finch|schalter'],
  ['@bike', 'rahmengrosse|fahrradnamen|mein fahrrad|fahrradangaben|zweites rad|my bike|bicycle details|second bike|frame size|name of my bike', 'bearbeit|speicher|ander|erganz|eintrag|trage |edit|enter |change|add |save '],
  ['@du', 'fahrerangaben|fahrereinstell|meine angaben|korpergewicht|mein gewicht|my (rider |body )?weight|rider settings|personal details|mein profil|my profile', '^(?!.*(berechn|calcula|reifendruck|water|wasser|bike|fahrrad))'],
  ['@tour vorbereiten', 'tour|route|strecke|track|reise|trip|ride', 'flugmodus|offline|vorbereit|prepare|flight mode|ohne netz|without reception', '^(?!.*(weather|wetter|karte|water|wasser|ki | ai |model|fehl))'],
  ['@etappen neu planen', 'etappe|tagesstrecke|ubernachtungsstopp|stage|daily leg|overnight stop', 'verschieb|einteil|passe .*an|ander|anpassen|neu plan|replan|rearrange|adjust|change|move '],
  ['@export gpx', 'garmin|navi\\b|radcomputer|gps export|bike computer|\\bgpx\\b', 'export|gerat|herunterlad|speicher|auf(s| (mein|den|das))? (garmin|navi|radcomputer)|download |save |send |put .*on(to)? |onto |computer', '^(?!.*(downloads|offline|downloaded|heruntergeladen|upload|import|hochlad))'],
  ['@plan from a to b', 'route (von|from|planen)|a nach b|a to b|ohne (eine )?gpx|without (a )?gpx|start und ziel|start and end|no gpx|fehlt eine gpx|place names|eingabe der orte'],
  ['@gpx', 'gpx|gpz|komoot|gps track', 'import|imprt|upload|uplod|hochlad|offne|wahl|select|laden|rein|einles|wohin|put |open |load |loaden|what next|lade ich|can .*get |get a |heruntergeladen|downloads|komoot', '^(?!.*(export|fehl|unreadable|too |private|kaputt|error|fehlgeschlagen|nicht|cannot|can t|failed|punkte|points|gross|size|refus|won t|invalid))'],
  ['@startdatum', 'abfahrtsdatum|startdatum|reisetermin|datum .*tour|nach(t|te) (fur|in)|zahl der (uber)?nacht|number of nights|overnight count|departure date|trip date|start date|date .*departure'],
  ['@streckenkarte', '\\bkarte\\b|kartenansicht|streckenkarte|\\bmap\\b', 'track|verlauf|route|strecke|tour|stop|trip|course|stage|etappe', '^(?!.*(water|wasser|regen|weather|wetter|gewicht|weight|climb|versorgung|verpflegung))'],
  ['@unterwegs', 'standort|ortung|positionsbestimmung|\\bgps\\b|location|position tracking', 'erlaub|aktivier|einschalt|freigeb|nutz|enable|permission|allow|turn on|use |access', '^(?!.*(stale|veraltet|track|fehl|export|import))'],
  ['@jahresrückblick', 'jahresruckblick|jahresubersicht|jahresstatistik|year in review|annual (review|summary)|jahr.*ruckblick|(?:tagebuch|journal|diary|reisebericht).*(?:pdf|druck|print)|(?:pdf|druck|print).*(?:tagebuch|journal|diary|reisebericht)'],
  ['@tagebuch', 'tagebu|tagebch|fahrtenbuch|journal|jornal|diary|ride log|journl|journaal|tagesdistanz|gefahren.*(kilometer|strecke)|daily distance|mileage|log.*(km|distance)|record.*(km|kilomet|distance|length)|notier.*(kilometer|lange der fahrt)', 'offn|eintrag|erfass|fest|notier|wo |wie |find|such|open|where|how |log|enter|record', '^(?!.*(letzte|vergangen|last |previous|recent|meine letzte|service|maintenance|stage|leg |highest|longest))'],
  ['@kosten', 'reisekosten|ausgaben|kosten fur .*tour|budget|expenses|trip costs|costs of .*journey|spending', 'erfass|eintrag|erganz|enter|\\blog\\b|add |track |open|offne|where can i record'],
  ['@wetter aktualisieren', 'wetter|vorhersage|prognose|forecast|weather', 'aktualisier|erneuern|neu laden|lade .*neu|refresh|reload|update'],
  ['@calc-rain', 'regenrisiko|regenwahrscheinlichkeit|moglicher regen|wahrscheinlicher regen|starkregen|rain (risk|probability)|possible rain|likely rain|heavy rain', 'berechn|bedeut|bestimm|calculat|mean|decide|counts|probability|threshold'],
  ['@calc-daylight', 'tageslichtpuffer|zeitpuffer|lichtpuffer|tageslichtzuschlag|reserve vor sonnenuntergang|daylight buffer|daylight reserve|before sunset|sunset safety margin|buffer before dark'],
  ['@calc-wait', 'abwarten|warten|waiting|delaying', 'vergleich|entscheid|fahren|regen|rain|riding|going|choose|compare|choice'],
  ['@calc-leave', 'spateste[nr]? (abfahrt|start|zeit)|abfahrtsempfehl|empfohlene start|zeit zum losfahren|latest (departure|start)|suggested start|leave by|departure recommendation'],
  ['@calc-water', 'wasserbedarf|wasserverbrauch|trinkmenge|wassermenge|flussigkeitsbedarf|water needs|water consumption|hydration estimate|drinking amount|how much water', 'berechn|ermittel|bestimm|beeinfluss|calculate|factors|affect|estimate'],
  ['@wasserkarte', 'wasser|trink|nachfull|verpflegungsstopp|water|food stop|refill', 'karte|bereich|zeigt die app|card|screen|show |where .*app'],
  ['@calc-meals', 'essensmenge|mahlzeiten|essen|food|meal', 'ermittel|bestimm|gewicht|volumen|preis|mengen|portion|quantit|weight|price|volume|amount|calcula'],
  ['@mahlzeiten', 'mahlzeiten|einkaufsliste|essen|verpflegung|abendessen|meals|our food|dinner|shopping list', 'plane |trage |eintrag|menu|plan |enter|open |offnen'],
  ['@info-passport', 'serviceheft|wartungsverlauf|fahrradpass|wartungshistorie|bisherigen wartung|service history|bike passport|service log|maintenance records|service booklet'],
  ['@bike care', 'fahrradpflege|pannenhilfe|wartungsanleitung|reparaturhilfe|fahrradwartung|bike care|repair guide|maintenance section|bicycle maintenance|roadside repair', 'offne|find|wo |welch|zeig|tool|where|show |menu|open |get to'],
  ['@bike finder', 'fahrradtyp|radtyp|passendes fahrrad|bike type|type of (bike|bicycle)|suitable bike|kind of bike|bike for touring|first bicycle', '^(?!.*(berechn|score|entscheid|finder recommendation))'],
  ['@calc-tube', 'tubeless|schlauchlos|ohne schlauch|without tubes', 'unterschied|vergleich|unterscheid|difference|compare|differ|explain|erklare|hold air|halten .*luft'],
  ['@calc-pressure', 'druck|inflation estimate|pressure|psi', 'berechne|warum|wieso|anders|einfluss|beladung|ermittel|calculat(e|ed|ing|ion)|why|affect|estimate|different|width|load|wie wird'],
  ['@reifendruck', 'reif.?ndru|luftdru|druckrech|t[yi]re pre+a?s|tire pres|pressure (calculator|tool)|tyre pressur|psi tool', '^(?!.*(high|low|hoch|verlust|losing|plat[t ]|tube|abfall|split))'],
  ['@gear advisor', 'tasch|bags?|gear|pannier', 'kauf|berat|taschenwahl|auswahl treffen|empfehlungen fur neue|kaufen|advice|advis|choos|recommend|buy|suggest bags'],
  ['@bag planner', 'tasch|gepack|baggage|luggage|bags', 'tool|werkzeug|planer|planner', '\\b(plan|pack)', '^(?!.*(liste|list|warum|why|berechn|calcula|anzahl|how many))'],
  ['@gear library', 'ausrustungsbibliothek|gear library|meine[r]? ausrustung|my gear|future trips|permanent|dauerhaft|spatere touren|custom equipment', 'hinzu|speicher|anleg|eintrag|hinterleg|find|wo |add |enter|save|keep|where|open'],
  ['@bag planner', 'taschen .*packen\\b|pack (my |the )?(bags|panniers)\\b|taschenpla|gepackpl|bagg? ?pla|bag pln|bag pl[a-z]ner|packing planner|luggage plan|planung fur .*tasch|planer fur .*tasch|taschenplanung|bag planning|bike packing tool', '^(?!.*(berechn|calcula|determin|empfiehlt|anzahl|weglassen|zu hause|at home|redu[cz]|kleinere|weniger|fewer|smaller|warum|why))'],
  ['@packliste öffnen', 'packliste|gepackliste|taschenvorschlag|taschen fur|luggage check|pack(ing)? .*list|kit for|suggested bags|bag choice|ausrustung fur', 'offn|bearbeit|anpass|wo |direkt|edit |open|straight to|change|how do i pack'],
  ['@calc-kit', 'taschenanzahl|taschenbedarf|zahl der tasch|verteilung des gepack|taschenvorschlag|bag count|number of bags|packing recommendation|distribution of gear|suggested bags', 'berechn|ermittel|faktor|volumen|work out|calcula|determin|affect|how many'],
  ['@calc-group', 'gruppe|gemeinsam|gemeinschafts|shared|group', 'verteil|aufgeteilt|verfahren|distribut|assign|divide|split'],
  ['+group', 'wer .*tragt|wer .*ubernimmt|bei wem|who .*carr|who .*tak|assigned to', 'gemeinsam|gruppe|ausrustung|gepack|zelt|kocher|shared|group|gear|kit|tent'],
  ['+nights', 'nacht|nachte|ubernacht|nights?|where .*sleep|unterkunft|accommodation', 'offen|fehl|klar|ungeplant|offen|buchen|unplanned|undecided|open|unconfirmed|still|left|missing|need to book'],
  ['+remaining', 'pack|gepack|ausrustung|tasche|liste fur die tour|kit|gear|checklist|was fehlt mir noch', 'abgehakt|fehlt|offen|unchecked|checked off|still need|missing|what s left|noch einpacken'],
  ['+item', 'in welcher tasche|gepackstuck|packort|eingepackt|wo im gepack|wo .*taschen|which bag|where .*\\bpack(ed|ing)?\\b|packing location|wo (steckt|liegt|ist|befindet sich).*?(kocher|flickzeug|shirt|regenjacke|schlafsack)|where .*(stove|shirt|patch kit|sleeping bag|rain jacket)', '^(?!.*(welche.*kauf|planner|planer|list|calculator|fahrradpflege|rain forecast))'],
  ['+budget', 'budget|geld|ausgeben|money|spend|expenses', 'noch|bleibt|ubrig|darf|left|still|remain|available'],
  ['+battery', 'akku|battery|charge|aufladen|spatestens laden', 'reicht|auflad|nachlad|brauch|muss|will|must|need|last|range for|enough|where .*charge', '^(?!.*(berechn|calcula|warum|care|pflege|wh pro|how far))'],
  ['+shopping', 'geschaft|proviant|provisions|supplies|supermarkt|\\bladen\\b|lebensmittel|einkaufen|backerei|kiosk|tankstelle|supermarket|shop\\b|bakery|grocery|food|buy dinner|petrol station|lebensmittelladen|grocery store', 'wann|wo |kann |offen|geoffnet|ladenschluss|gibt es|where|open|clos(e|ing)|buy|grocer|supermarket|still|nachste[nrsm]? (geschaft|supermarkt|laden|backerei|kiosk|tankstelle)|next (food|shop|grocery|bakery|store)'],
  ['+bottles', 'flaschen|bottles', 'wie viele|wieviele|how many', 'brauch|need|bis |until|morgen|tomorrow'],
  ['+sunset', 'sonnenuntergang|sonne unter|dunkel (wird|werden)|wird .*dunkel|gets? dark|nightfall|sunset|sun set|sun (?:goes? |go )?down|sonne .*unter', '^sonnenuntergang$|^sunset$|wann|uhr|when|what time|exact|wie spat|heute|morgen|today|tomorrow|etappe|stage'],
  ['+wind', 'gegenwind|seitenwind|der wind|\\bwind\\b|headwind|crosswind|windstarke|windgeschwindigkeit|windy|windig', 'windig|windy|blow|stark|richtung|vorhersage|strong|speed|forecast|heute|morgen|today|tomorrow|etappe|stage'],
  ['+bottles', 'flasch|wasser|vorrat|bottle|water|refill|next tap', 'genug|reichen|reicht|auskommen|ausreich|schaff|enough|sufficient|last until|make it|reach .*tap'],
  ['+leave', 'losfahr|losradel|starten|abfahren|set off|leave|start riding|ride out', 'wann|um wie viel|best|when|what time', '^(?!.*(spater|later|berechn|calculat|\\brain|showers|regen|wetter|weather|storm|wind))'],
  ['+water', 'wasser|wassr|waser|trink|water|wter|watr|refill', 'wo |where', '^(?!.*(forecast|rain|wetter|regen|karte|card|how|wie |planer|planner|tour vorbereit|einstell|bottles|flasche|berechn|button|knopf|tool|app|pack|tasche))'],
  ['+camp', 'zelt|camp', '\\b(da|dort|hier|there|nearby|at that stop)\\b', '^(?!.*(ausrustung|kit|gepack|pack|tasch|bag|laden|shop|water|wasser))'],
  ['+raincoat', 'regenjacke|regenzeug|rain (jacket|shell|gear)', '^(?!.*(brauche|need|anzieh|wear))'],
];

const routes = patterns.map(([dest, ...terms]) => ({ dest: dest!, tests: terms.map(s => new RegExp(s)) }));
export function purpose(q: string) {
  const result = routes.find(r => r.tests.every(t => t.test(q)))?.dest;
  if (result || !continues('condition', q)) return result;
  if (/wind/.test(q)) return '+wind';
  if (/sunset|sonnenuntergang/.test(q)) return '+sunset';
  if (/shop|laden|supermarkt|supermarket/.test(q)) return '+shopping';
  if (/wasser|water|refill/.test(q)) return '+water';
}

// These phrases are meaningful only in their original conversation.
// Match the complete sentence so a new topic can always take over.
const continuations = {
  day: '(und |and )?(auch |what about |how about |was ist mit |wie sieht es |wie ist es )?(on |auf |am |an |der |dem |the )*(heute|today|ubermorgen|morgen|tomorrow|nachsten tag|next day|next stage|((heute|today|morgen|tomorrow|ubermorgen) (auf|on) )?(stage|etappe|day|tag) \\d+|\\d+ (day|tag|etappe|stage))( auch| too| aus| please| bitte)?',
  time: '(and |und )?((what )?if (we|i) (leave|start) |wenn (ich|wir) (erst )?|bei abfahrt |wie ware es |what about )?(at|um|ab) \\d\\d?(:\\d\\d)? ?(am|pm|uhr)?( starte| losfahre)?',
  half: '(und |and )?(what about |how about |wie sieht es )?(on |in |auf |der |the )*[12](st|nd)? (half|halfte)( aus)?',
  condition: '(and |und )?(what about |how about |was ist mit |wie sieht es mit |wie ist )?(dem |der |den |das |die |the )?(regen|wetter|wind|gegenwind|seitenwind|wasser|trinkwasser|wasserstellen?|laden|supermarkt|sonnenuntergang|rain|weather|headwind|crosswind|water|refills?|shops?|supermarket|sunset)( there| dort| da| on that stage| auf dieser etappe)?( aus| bitte| please)?',
  reverse: '(und |jetzt |and |now |what about |can you |kannst du )?(die reihenfolge |the )?(umdrehen|andersherum|andersrum|umgekehrt|reverse( the order)?|opposite|other way (a)?round)',
};
export function continues(key: keyof typeof continuations, q: string) {
  if (key === 'day') q = q.replace(calendarDate, 'today').replace(isoDate, 'today');
  return new RegExp('^(' + continuations[key] + ')$').test(q);
}

const grammar = [
  'erste[nrms]?|first|one|eins', 'zweite[nrms]?|second|two|zwei',
  'dritte[nrms]?|third|three|drei', 'vierte[nrms]?|fourth|four|vier',
  'funfte[nrms]?|fifth|five|funf', 'sechste[nrms]?|sixth|six|sechs',
  'siebte[nrms]?|seventh|seven|sieben', 'achte[nrms]?|eighth|eight|acht',
  'neunte[nrms]?|ninth|nine|neun', 'zehnte[nrms]?|tenth|ten|zehn',
];
const number = '(' + grammar.join('|') + ')\\b';
const ordinal = new RegExp('\\b' + number + '(?= (?:(?:und|and|oder|or|mit|with) ' + number + ' )?(?:etappen?|tage?|stages?|days?|halfte|half)\\b)', 'g');
const labelled = new RegExp('\\b(stages?|etappen?|tag|days?) ' + number, 'g');
const paired = new RegExp('(\\b(?:stages?|etappen?|days?|tag) \\d+ (?:und|and|or|oder|mit|with|vs|to) )' + number);
const digits = grammar.map(word => new RegExp('^(' + word + ')$'));
export function choiceNumber(q: string) {
  const word = q.replace(/^(the|nummer|number|die|den) /, '').replace(/ (please|bitte)$/, '');
  return /^\d+$/.test(word) ? Number(word) : digits.findIndex(re => re.test(word)) + 1 || undefined;
}
const months = ['jan|januar|january', 'feb|februar|february', 'mar|marz|märz|maerz|march', 'apr|april', 'mai|may',
  'jun|juni|june', 'jul|juli|july', 'aug|august', 'sep|sept|september', 'okt|oct|oktober|october',
  'nov|november', 'dez|dec|dezember|december'];
const named = '(' + months.join('|') + ')';
const calendarDate = new RegExp('\\b(?:(\\d\\d?) ' + named + '|' + named + ' (\\d\\d?)(?:st|nd|rd|th)?)(?: (\\d{4}))?\\b');
const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = /\b\d{4} \d\d \d\d\b/;
function date(q: string) {
  if (/\bubermorgen\b/.test(q)) return 2;
  const iso = isoDate.exec(q);
  if (iso) return iso[0].replaceAll(' ', '-');
  const match = calendarDate.exec(q);
  if (!match) return;
  const [, d, m, month, day, y] = match;
  return (y ? y + '-' : '') + pad(1 + months.findIndex(s => s.includes(m || month!))) + '-' + pad(Number(d || day));
}

export function scope(text: string) {
  text = text.replace(/\b(?:the )?day after tomorrow\b/g, 'ubermorgen');
  text = text.replace(/\b(?:legs?|fahrtage?|the following day|following day)\b/g, word =>
    word.endsWith('day') ? 'next day' : /s$|tage$/.test(word) ? 'stages' : 'stage');
  const index = (word: string) => String(1 + digits.findIndex(re => re.test(word)));
  const q = text.replace(labelled, (_, label, word) => label + ' ' + index(word)).replace(ordinal, index)
    .replace(paired, (_, head, word) => head + index(word));
  const stage = /\b(?:etappe|stage|tag|day) (\d+)\b|\b(\d+)(?:st|nd|rd|th)? (?:etappe|tag|stage|day)\b/.exec(q);
  const half = /\b([12])(?:st|nd)? (?:halfte|half)\b/.exec(q);
  const start = /\b(?:um|ab|at|from|starting|after|nach) ([01]?\d|2[0-3])(?::([0-5]\d))? ?(am|pm|uhr)?\b(?!:|\s*(?:km|min(?:utes?|uten)?|h|hours?|stunden?)\b)/.exec(q);
  const h = Number(start?.[1]), clock = start?.[3];
  return { q, on: date(q), stage: stage && Number(stage[1] ?? stage[2]), calendar: !!stage && /\b(tag|day)\b/.test(stage[0]), part: half && Number(half[1]),
    start: start && !(clock && clock !== 'uhr' && (h < 1 || h > 12))
      ? pad(clock === 'pm' ? h % 12 + 12 : clock === 'am' ? h % 12 : h) + ':' + (start[2] ?? '00') : undefined };
}
