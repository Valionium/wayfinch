import { intent } from './talk.ts';

// Bilingual examples for Finch's local nearest-neighbour classifier. The only
// possible answers and destinations are these authored pairs, never user text.
type Guide = [destination: string, examples: string, en: string, de: string, context?: string];
const guides: Guide[] = [
  ['#/trip', 'trip|tour|erste schritte|womit fange ich an|wie plane ich eine tour|tour planen|how to start|getting started|neue tour anlegen|reise planen|new trip|plan trip|start wayfinch|wie funktioniert wayfinch|what is wayfinch',
    'Start in Trip. Choose a GPX file for an exact route or plan from A to B. Then set the date and prepare the route while online.',
    'Beginne unter Tour. Wähle für eine genaue Strecke eine GPX-Datei oder plane von A nach B. Stelle dann das Datum ein und bereite die Strecke online vor.'],
  ['#/trip', 'gpx|import gpx file|load gpx file|upload route|import route|gpx datei importieren|gpx laden|strecke hochladen|route importieren|komoot|strava',
    'In Trip, open the route step and tap “Choose a GPX file”. Pick the file from your device. For Komoot, download the GPX from your saved route first.',
    'Öffne unter Tour den Schritt für die Strecke und tippe auf „GPX-Datei auswählen“. Wähle die Datei auf deinem Gerät. Bei Komoot lädst du vorher die gespeicherte Strecke als GPX herunter.'],
  ['#/trip', 'export gpx|tour als gpx speichern|gpx speichern|navi export|save as gpx|gpx exportieren|gps export|gpx herunterladen|gpx download|garmin|wahoo',
    'Open your trip and expand “Detours and GPS export”. Choose the stage for your GPS device and download its GPX.',
    'Öffne unter Tour „Umwege und Navi-Export“. Wähle die Etappe für dein GPS-Gerät und lade die GPX-Datei herunter.'],
  ['#/trip', 'plan from a to b|start and end|without gpx|ohne gpx|von a nach b|start ziel eingeben|orte suchen|plan route',
    'In Trip choose “Plan from A to B”. Search for the start and end while online and select each result before planning.',
    'Wähle unter Tour die Planung von A nach B. Suche online nach Start und Ziel und wähle jeweils den passenden Treffer aus.'],
  ['#/trip', 'gespeicherte reisen|gespeicherte touren|gespeicherte strecken|meine touren|saved routes|tour speichern|reise öffnen|saved trips|save trip|open saved route|library',
    'Open “Saved trips” in Trip. Choose a saved trip to reopen it. Imported GPX tracks are listed separately.',
    'Öffne unter Tour „Gespeicherte Reisen“. Dort kannst du eine Reise wieder öffnen. Importierte GPX-Strecken stehen in einer eigenen Liste.'],
  ['#/trip', 'tour vorbereiten|strecke vorbereiten|offline|offline nutzen|ohne internet|kein empfang|prepare route|prepare offline|without signal|no internet',
    'With a route open in Trip, choose “Prepare this route” while online. Check which places and weather were saved before losing signal.',
    'Öffne deine Strecke unter Tour und wähle mit Internet „Strecke für offline vorbereiten“. Prüfe vor der Abfahrt, welche Orte und Wetterdaten gespeichert wurden.'],
  ['#/trip', 'startdatum|datum ändern|mehrtagestour|etappen planen|etappen ändern|nächte|reisebeginn|set date|start date|change date|plan stages|edit stages|nights',
    'In Trip, open the trip settings for your route. Set the departure date and number of nights, then review the stages.',
    'Öffne unter Tour die Einstellungen deiner Reise. Lege Startdatum und Zahl der Nächte fest und prüfe dann die Etappen.'],
  ['#/trip', 'wetter aktualisieren|wetterdaten laden|vorhersage aktualisieren|update weather|refresh forecast|weather settings',
    'Prepare the route online in Trip. To get newer forecasts, turn on automatic weather updates. Places only update on request.',
    'Bereite die Strecke unter Tour online vor. Aktiviere für neue Vorhersagen die automatische Wetteraktualisierung. Orte werden nur auf Wunsch aktualisiert.'],
  ['#/trip', 'streckenkarte|karte anzeigen|karte öffnen|route map|show map|view map',
    'Open your trip and expand “Route map” to see the route and its stops.',
    'Öffne unter Tour die Streckenkarte. Dort siehst du die Strecke und ihre Stopps.'],
  ['#/trip', 'tour teilen|gemeinsam planen|mit freunden planen|share trip|share route|plan together',
    'Choose “Plan together” in Trip. Check the route before sharing it. The track includes the start and finish.',
    'Wähle unter Tour „Gemeinsam planen“. Prüfe vor dem Teilen die Strecke. Der Track enthält auch Start und Ziel.'],
  ['#/trip', 'tagebuch|tagebuch öffnen|kilometer eintragen|fahrt eintragen|journal|ride journal|log distance',
    'In Trip, expand “Travel journal” under “Journal and sharing”. Choose the day and record the distance you actually rode.',
    'Öffne unter Tour im Bereich „Rückblick und Teilen“ das Reisetagebuch. Wähle den Tag aus und trage die tatsächlich gefahrenen Kilometer ein.'],
  ['#/trip', 'kosten|ausgaben|budget|tagesbudget|ausgaben eintragen|trip costs|expenses|daily budget',
    'Expand “Daily budget and trip costs” in Trip to plan your budget and enter expenses.',
    'Öffne unter Tour „Tagesbudget und Reisekosten“, um dein Budget zu planen und Ausgaben einzutragen.'],
  ['#/trip', 'installieren|app installieren|app aufs handy bekommen|app aufs handy|app herunterladen|download app|install app|install this pc|install|homescreen|startbildschirm|iphone|android|laptop|desktop',
    'Tap the install button at the top of Trip. On iPhone open Wayfinch in Safari, tap Share, then Add to Home Screen.',
    'Tippe oben unter Tour auf „App installieren“. Auf dem iPhone öffnest du Wayfinch in Safari und wählst „Teilen“ und „Zum Home-Bildschirm“.'],
  ['#/ahead', 'unterwegs|en route|position|gps|standort|standort erlauben|location|enable gps|navigation',
    'Open En route with a trip ready. Request your position and allow location access in the browser. Check the time of the last fix.',
    'Öffne mit vorbereiteter Tour „Unterwegs“. Frage deine Position ab und erlaube dem Browser den Standortzugriff. Achte auf die Uhrzeit der letzten Ortung.'],
  ['#/ahead', 'wasserkarte|wasser anzeigen|wasserstellen anzeigen|trinkwasser karte|water card|show water stops|food card|essenskarte',
    'Prepare the route online first. Open En route and check the water or food card for upcoming stops.',
    'Bereite die Strecke zuerst online vor. Öffne dann unter „Unterwegs“ die Karte für Wasser oder Essen, um die nächsten Stopps zu prüfen.'],
  ['#/you', 'du|you|profil|profile|settings|einstellungen|körpergewicht|rider weight|gewicht ändern',
    'Open You to change your rider settings, bikes and language or make a backup.',
    'Unter „Du“ kannst du deine Angaben, Fahrräder und Sprache ändern oder eine Sicherung erstellen.'],
  ['#/you', 'bike|bike details|add bike|edit bike|change bike|save bike|bike profile|rahmengröße|fahrrad hinterlegen|rad hinzufügen|rad anlegen|rad einrichten|fahrrad|fahrrad bearbeiten|fahrrad speichern|fahrrad hinzufügen|fahrraddetails|radprofil',
    'In You, add a bike or edit an existing one. Choose a section, enter the details and use × to return to the overview. Tap Save there.',
    'Lege unter „Du“ ein Fahrrad an oder bearbeite ein vorhandenes. Wähle einen Bereich und ergänze die Angaben. Mit × kommst du zur Übersicht zurück. Tippe dort auf „Speichern“.', 'bike'],
  ['#/you', 'sprache|deutsch|englisch|sprache umstellen|language|change language|german|english',
    'In You, find “Language for trip planning” and choose English or Deutsch.',
    'Wähle unter „Du“ bei „Sprache für Tourplanung“ Deutsch oder English.'],
  ['#/you', 'dunkelmodus|farbmodus|schwarz weiß|dunkel|farben ändern|dark mode|light mode|theme|colour mode',
    'Use the colour switch at the top of Trip or choose your preferred appearance in You.',
    'Nutze den Farbschalter oben unter Tour oder wähle die gewünschte Darstellung unter „Du“.'],
  ['#/you?transfer', 'backup|sicherung|sicherung meiner daten|daten sichern|daten exportieren|daten importieren|gerätewechsel|neues handy|anderes gerät|transfer data|switch devices|new phone|restore backup',
    'Open the backup section in You. Include saved trips if needed, export the file, then import it on the new device. Check the result before deleting anything.',
    'Öffne unter „Du“ die Datensicherung. Nimm bei Bedarf gespeicherte Reisen mit, exportiere die Datei und importiere sie auf dem neuen Gerät. Prüfe das Ergebnis, bevor du etwas löschst.'],
  ['#/tools', 'werkzeuge|tools|toolbox',
    'Tools has the Bag planner, tyre pressure, bike care and the Bike finder. Ask me about a tool by name.',
    'Unter „Werkzeuge“ findest du Gepäckplaner, Reifendruck, Fahrradpflege und „Fahrradtyp finden“. Frag mich nach einem dieser Werkzeuge.'],
  ['/tools/bags/#gear-library', 'gear library|my gear|add gear|meine ausrüstung|ausrüstung hinzufügen|ausrüstung speichern',
    'Open My gear in Tools. Choose “+ New” to save an item with its weight and size for later trips.',
    'Öffne unter „Werkzeuge“ den Bereich „Meine Ausrüstung“. Mit „+ Neu“ speicherst du einen Gegenstand mit Gewicht und Maßen für künftige Touren.', 'gear'],
  ['#/tools/tyre', 'reifendruck|reifendruckrechner|luftdruck|reifendruck berechnen|tyre pressure|tire pressure|pressure calculator|tyre pressure tool',
    'Open tyre pressure in Tools. Check the bike, tyre widths and loaded weight. Review the front and rear results separately.',
    'Öffne unter „Werkzeuge“ den Rechner „Reifendruck“. Prüfe Fahrrad, Reifenbreiten und Gewicht mit Gepäck. Lies die Werte für Vorder- und Hinterrad getrennt ab.'],
  ['#/tools/care', 'bike care|repair|maintenance|bike passport|service|fahrradpflege|wartung|reparatur|fahrradpass|kette pflegen',
    'Open bike care in Tools. Pick the bike, then choose the part or maintenance task to see its steps.',
    'Öffne unter „Werkzeuge“ die „Fahrradpflege“. Wähle das Fahrrad und dann das Bauteil oder die Wartungsaufgabe für die einzelnen Schritte.'],
  ['#/tools?learn', 'fahrradteile|aufbau|bauteile|fahrrad verstehen|bike parts|how a bike works|how a bike is built',
    'In Tools, open “How a bike is built”. Choose a bike type and select a part to explore it.',
    'Öffne unter „Werkzeuge“ „Fahrradteile erklärt“. Wähle einen Fahrradtyp und dann das Bauteil, das du kennenlernen möchtest.'],
  ['#/tools?finder', 'bike finder|find a bike|which bike|find a bike type|fahrradfinder|welches fahrrad|fahrrad finden|fahrradtyp finden|kaufberatung',
    'Open “Find a bike type” in Tools. Answer the questions about your rides to compare bike types.',
    'Öffne unter „Werkzeuge“ „Fahrradtyp finden“. Beantworte die Fragen zu deinen Fahrten, um Fahrradtypen zu vergleichen.'],
  ['/tools/bags/#gear-advisor&back=tools', 'gear advisor|bag advice|buy bags|taschenberatung|taschen kaufen|welche taschen kaufen',
    'Open Gear advisor in Tools for help choosing bags. To plan with bags you already own, open Bag planner instead.',
    'Öffne unter „Werkzeuge“ die Taschenberatung, um passende Taschen auszuwählen. Mit deinen vorhandenen Taschen planst du im Gepäckplaner.'],
  ['/tools/bags/#ride', 'bag planner|bagplanner|open bag planner|taschenplaner|taschen planen|taschenplaner öffnen|taschen planer|gepäckplaner',
    'In Tools, open Bag planner. Start with your ride or skip that step. To see the kit for an existing trip, open “Bag details & kit” in Trip → Bags.',
    'Öffne unter „Werkzeuge“ den Gepäckplaner. Gib zuerst deine Tour an oder überspringe diesen Schritt. Die Ausrüstung einer bestehenden Tour erreichst du über „Taschen & Ausrüstung“ unter Tour → Gepäck.'],
  ['#/trip?kit', 'packliste öffnen|packliste bearbeiten|packliste erstellen|gepäck planen|pack my bike|gepäck bearbeiten|taschen auswählen|open packing list|edit kit|packing list|packing checklist|choose bags',
    'Open a route in Trip and go to Bags. Check the kit and suggested bags. Open the planner from there to adjust the kit directly.',
    'Öffne eine Strecke unter Tour und gehe zu Taschen. Prüfe die Packliste und den Taschenvorschlag. Öffne dort den Planer, um die Packliste direkt anzupassen.'],
  ['/tools/feedback/', 'feedback|fehler melden|problem melden|report bug|send feedback',
    'Use the feedback link at the top of a screen. Describe what you did and what happened. Leave out personal route data.',
    'Nutze den Feedback-Link oben auf einer App-Seite. Beschreibe deine Schritte und was passiert ist. Lass private Streckendaten weg.'],
  ['/legal/privacy/', 'datenschutz|privacy|daten gespeichert|data storage|private data',
    'The privacy notice describes local storage and online services. Finch matches your questions on this device. Closing Finch clears the chat.',
    'Die Datenschutzhinweise erklären Speicherorte und Online-Dienste. Finch ordnet deine Fragen auf dem Gerät zu. Beim Schließen wird der Chat gelöscht.'],
  ['', 'app hilfe|hilfe|help|app help|what can you do|was kannst du|fragen zur app|using wayfinch|app fragen|wayfinch benutzen',
    'Ask where to find something or how to use it. Try “How do I import a GPX?” or “Where is the Bag planner?” With a trip I can also check your stages, weather and bags.',
    'Frag mich, wo du etwas findest oder wie es geht. Zum Beispiel „Wie importiere ich eine GPX?“ oder „Wo ist der Gepäckplaner?“ Mit einer Tour kann ich auch Etappen, Wetter und Taschen prüfen.'],
  ['', 'finch|finch fragen|ask finch|finch einschalten|finch ausschalten|aktiviere finch|finch aktivieren|enable finch|disable finch',
    'Tap Finch in the navigation. On a separate page like Bag planner it’s in the top bar. Enable Finch for this tab, then type a question. You can turn it off at the bottom of the chat.',
    'Tippe in der Navigation auf Finch. Auf eigenen Seiten wie dem Gepäckplaner findest du Finch oben. Schalte Finch für diesen Tab ein und tippe deine Frage ein. Unten im Chat kannst du Finch wieder ausschalten.'],
];

// Use inverse document frequency so rare fragments count more than shared
// endings. Word boundaries reward exact matches while allowing spelling errors.
const filler = 'wie wo kannst erklaren benutze funktioniert nutze use works kann ich den dem der die das ein eine einen einer von zu und man bei mir bitte meine meinen mein finde ist sich in auf im zur fur mit do how where what can find an the my to is on for me please get need want';
const ignore = new Set(filler.split(' '));
function features(input: string) {
  const keys = new Set<string>();
  for (const word of input.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '').split(/[^a-z0-9]+/)) {
    if (word.length < 2 || ignore.has(word)) continue;
    const padded = ' ' + word + ' ';
    for (let i = 0; i < word.length; i++) keys.add(padded.slice(i, i + 3));
  }
  return keys;
}
const corpus = guides.flatMap(guide => guide[1].split('|').map(sample => ({ guide, keys: features(sample) })));
const counts = new Map<string, number>();
for (const { keys } of corpus) for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
const weight = (key: string) => Math.log((corpus.length + 1) / (1 + (counts.get(key) ?? 0))) ** 2;
const norm = (keys: Set<string>) => Math.sqrt([...keys].reduce((n, k) => n + weight(k), 0));

const samples = corpus.map(row => ({ ...row, length: norm(row.keys) })).filter(row => row.length);

export function appHelp(input: string, de: boolean, screen: string, question = intent(input)) {
  let best: Guide | undefined;
  if (/^(was kann ich hier|what can i do here|what is this (screen|page)|was ist das hier)/i.test(input))
    best = guides.find(([href, , , , context]) => (context ?? href) === screen) ?? guides[0];
  else {
    // Keep ride data and its short follow-ups in the ride conversation.
    if (question.topic !== 'help' && !/planer|planner|advisor|beratung|kaufen|buy |gpx|öffnen|bearbeiten|anzeigen|aktualisier|find|einstell|karte|card|open|edit|update|refresh|change|set |plan |planen|eintragen|laden|show|tool/i.test(input)) return;
    const query = features(input);
    const length = norm(query);
    if (!length || /^(mehr|more|details?|genauer|mehr details|more detail)$/i.test(input)) return;
    // Minimum cosine similarity. Leave low-confidence questions for clarification.
    let score = 0.59 * length;
    for (const { keys, guide, length: size } of samples) {
      let dot = 0;
      for (const k of keys) if (query.has(k)) dot += weight(k);
      const similarity = dot / size;
      if (similarity > score) { best = guide; score = similarity; }
    }
  }
  if (best) return { href: best[0], answer: best[de ? 3 : 2] };
}
