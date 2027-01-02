import { needsReference, problem } from './vocabulary.ts';
import { book, type Entry } from './book.ts';
import { intent } from './talk.ts';

// Bilingual examples for Finch's local nearest-neighbour classifier. The only
// possible answers and destinations are these authored pairs, never user text.
type Guide = [destination: string, examples: string, en: string, de: string, context?: string];
const guides: Guide[] = [
  ['#/trip', 'tour starten|trip overview|erste tour planen|tour anlegen|neue strecke',
    'In Trip, choose a GPX file or plan from A to B. Set your date and nights, prepare the route online and check Bags before leaving.',
    'Wähle unter Tour eine GPX-Datei oder plane von A nach B. Stelle Datum und Nächte ein, bereite die Strecke online vor und prüfe dein Gepäck.', 'trip'],
  ['#/trip', 'akku planen|akkureichweite|ebike reichweite|e bike reichweite|battery planner|e bike range|battery plan',
    'In Trip, open E-bike range. Enter battery capacity, charge, reserve and consumption. Check the profile and add charging stops before saving.',
    'Öffne unter Tour die E-Bike-Reichweite. Gib Akkukapazität, Ladestand, Reserve und Verbrauch an. Prüfe das Profil und ergänze Ladestopps, bevor du speicherst.', 'battery'],
  ['#/trip', 'mahlzeiten|essen planen|einkaufsliste|meal plan|shopping list|food planning',
    'Open Food and shopping list in Trip. Plan meals for the group and check the amounts on the shopping list.',
    'Öffne unter Tour die Planung für Essen und Einkauf. Plane die Mahlzeiten deiner Gruppe und prüfe die Mengen auf der Einkaufsliste.', 'meals'],
  ['#/trip', 'reisevarianten|varianten vergleichen|alternative vergleichen|trip variants|compare variants',
    'Open Compare trip variants in Trip. Save a version of the plan to compare it with another one.',
    'Öffne den Variantenvergleich unter Tour. Speichere einen Stand deiner Planung, um ihn mit einer anderen Variante zu vergleichen.', 'variants'],
  ['#/trip', 'etappen neu planen|etappenziel ändern|stages replan|replan stages',
    'Choose Replan stages in Trip. Review the new distances and overnight stops before applying the changes.',
    'Öffne „Etappen neu planen“ unter Tour. Prüfe die neuen Tagesstrecken und Übernachtungen, bevor du die Änderungen übernimmst.', 'replan'],
  ['#/trip', 'persönliches tempo|tempo bestimmen|personal pace|learn speed|geschwindigkeit anpassen',
    'Under Trip → Personal riding time, record a ride with distance, climb, time without breaks and whether you carried luggage. Compare your personal pace with the plan.',
    'Öffne unter Tour die „Persönliche Fahrzeitprognose“. Trage Strecke, Anstieg, Fahrzeit ohne Pausen und die Angabe zum Gepäck ein. So kannst du dein Tempo mit dem Plan vergleichen.', 'personal-pace'],
  ['#/trip', 'tour übertragen|tour empfangen|tour auf anderes gerät|transfer trip|copy a trip|receive trip',
    'Under Trip choose “Copy a trip to your phone” and “Preview file”. Send Wayfinch-private.json to your own device. The QR code only opens “Receive trip”. Choose the file, check it, then add a copy and prepare it offline.',
    'Wähle unter Tour „Tour aufs Smartphone kopieren“ und „Datei prüfen“. Sende Wayfinch-private.json an dein eigenes Gerät. Der QR-Code öffnet nur „Tour empfangen“. Wähle die Datei, prüfe sie, füge die Kopie hinzu und bereite sie offline vor.', 'private-trip'],
  ['#/trip', 'tagesplan teilen|etappe teilen|share stage|day plan|share day',
    'Choose the stage in the day plan. Review the preview before sharing it.',
    'Wähle im Tagesplan die Etappe. Prüfe die Vorschau, bevor du sie teilst.', 'day-plan'],
  ['#/trip', 'alternativen|alternatives|plan b|different start date',
    'Compare the alternatives before changing the current plan. Check daylight, forecast and stage length for each one.',
    'Vergleiche die Alternativen, bevor du die Tour änderst. Prüfe für jede Möglichkeit Tageslicht, Wetter und Etappenlänge.', 'alternatives'],
  ['#/trip', 'trip|tour|erste schritte|womit fange ich an|wie plane ich eine tour|tour planen|how to start|getting started|neue tour anlegen|reise planen|new trip|plan trip|start wayfinch|wie funktioniert wayfinch|what is wayfinch',
    'Start in Trip. Choose a GPX file for an exact route or plan from A to B. Then set the date and prepare the route while online.',
    'Beginne unter Tour. Wähle für eine genaue Strecke eine GPX-Datei oder plane von A nach B. Stelle dann das Datum ein und bereite die Strecke online vor.'],
  ['#/trip', 'gpx|import gpx file|load gpx file|upload route|import route|gpx datei importieren|gpx laden|strecke hochladen|route importieren|komoot|strava',
    'In Trip, open the route step and tap “Choose a GPX file”. Pick the file from your device. For Komoot, download the GPX from your saved route first.',
    'Öffne unter Tour den Schritt für die Strecke und tippe auf „GPX-Datei auswählen“. Wähle die Datei auf deinem Gerät. Bei Komoot lädst du vorher die gespeicherte Strecke als GPX herunter.'],
  ['#/trip', 'export gpx|tour als gpx speichern|gpx speichern|navi export|save as gpx|gpx exportieren|gps export|gpx herunterladen|gpx download|garmin|wahoo',
    'Open your trip and expand “Detours and GPS export”. Choose the stage for your GPS device and download its GPX.',
    'Öffne unter Tour „Umwege und Navi-Export“. Wähle die Etappe für dein GPS-Gerät und lade die GPX-Datei herunter.', 'nav-export'],
  ['#/trip', 'plan from a to b|start and end|without gpx|route ohne gpx|strecke erstellen|ohne gpx|von a nach b|start ziel eingeben|orte suchen|plan route',
    'In Trip choose “Plan from A to B”. Search for the start and end while online and select each result before planning.',
    'Wähle unter Tour die Planung von A nach B. Suche online nach Start und Ziel und wähle jeweils den passenden Treffer aus.'],
  ['#/trip', 'gespeicherte reisen|saved journeys|gespeicherte touren|gespeicherte strecken|meine touren|saved routes|tour speichern|reise öffnen|saved trips|save trip|open saved route|library',
    'Open “Saved trips” in Trip. Choose a saved trip to reopen it. Imported GPX tracks are listed separately.',
    'Öffne unter Tour „Gespeicherte Reisen“. Dort kannst du eine Reise wieder öffnen. Importierte GPX-Strecken stehen in einer eigenen Liste.'],
  ['#/trip', 'tour vorbereiten|offline vorbereiten|route offline|strecke vorbereiten|offline|offline nutzen|ohne internet|kein empfang|prepare route|prepare offline|without signal|no internet',
    'In Trip, choose “Prepare this route” online. Under “Places by stage”, download missing stretches. Switch to flight mode, choose “Check again without downloading” and reopen Trip. Check weather separately. The saved track works offline. Street maps need internet unless saved separately. On the route map choose a stage and check “Offline streets” (UK pilot).',
    'Wähle unter Tour mit Internet „Strecke für offline vorbereiten“. Lade unter „Orte je Etappe“ fehlende Abschnitte nach. Schalte den Flugmodus ein, tippe auf „Erneut prüfen · ohne Download“ und öffne die Tour neu. Prüfe das Wetter separat. Die Strecke bleibt offline sichtbar. Die Straßenkarte braucht ohne eigenen Download Internet. Wähle auf der Streckenkarte eine Etappe und prüfe „Offline-Straßen“ (UK-Test).'],
  ['#/trip', 'startdatum|abfahrtsdatum|datum ändern|mehrtagestour|etappen planen|etappen ändern|nächte|reisebeginn|set date|start date|change date|plan stages|edit stages|nights',
    'In Trip, open the trip settings for your route. Set the departure date and number of nights, then review the stages.',
    'Öffne unter Tour die Einstellungen deiner Reise. Lege Startdatum und Zahl der Nächte fest und prüfe dann die Etappen.'],
  ['#/trip', 'wetter aktualisieren|wetterdaten laden|vorhersage aktualisieren|update weather|refresh forecast|weather settings',
    'Prepare the route online in Trip. To get newer forecasts, turn on automatic weather updates. Places only update on request.',
    'Bereite die Strecke unter Tour online vor. Aktiviere für neue Vorhersagen die automatische Wetteraktualisierung. Orte werden nur auf Wunsch aktualisiert.'],
  ['#/trip', 'streckenkarte|karte anzeigen|karte öffnen|route map|show map|view map',
    'Open your trip and expand “Route map” to see the route and its stops.',
    'Öffne unter Tour die Streckenkarte. Dort siehst du die Strecke und ihre Stopps.', 'route-map'],
  ['#/trip', 'tour teilen|tour verschicken|tour an freund schicken|send trip to friend|gemeinsam planen|mit freunden planen|share trip|share route|plan together',
    'Choose “Plan together” in Trip. Check the route before sharing it. The track includes the start and finish.',
    'Wähle unter Tour „Gemeinsam planen“. Prüfe vor dem Teilen die Strecke. Der Track enthält auch Start und Ziel.'],
  ['#/trip', 'tagebuch|tagebuch öffnen|kilometer eintragen|fahrt eintragen|journal|ride journal|log distance',
    'In Trip, expand “Travel journal” under “Journal and sharing”. Choose the day and record the distance you actually rode.',
    'Öffne unter Tour im Bereich „Rückblick und Teilen“ das Reisetagebuch. Wähle den Tag aus und trage die tatsächlich gefahrenen Kilometer ein.', 'journal'],
  ['#/trip', 'kosten|reisekosten|ausgaben|budget|tagesbudget|ausgaben eintragen|trip costs|expenses|daily budget',
    'Expand “Daily budget and trip costs” in Trip to plan your budget and enter expenses.',
    'Öffne unter Tour „Tagesbudget und Reisekosten“, um dein Budget zu planen und Ausgaben einzutragen.', 'trip-budget'],
  ['#/trip', 'installieren|iphone installation|app installieren|app aufs handy bekommen|app aufs handy|app herunterladen|download app|install app|install this pc|install|homescreen|startbildschirm|iphone|android|laptop|desktop',
    'Tap the install button at the top of Trip. On iPhone open Wayfinch in Safari, tap Share, then Add to Home Screen.',
    'Tippe oben unter Tour auf „App installieren“. Auf dem iPhone öffnest du Wayfinch in Safari und wählst „Teilen“ und „Zum Home-Bildschirm“.'],
  ['#/ahead', 'unterwegs|en route|position|gps|standort|standort erlauben|location|enable gps',
    'Open En route with a trip ready. Request your position and allow location access in the browser. Check the time of the last fix.',
    'Öffne mit vorbereiteter Tour „Unterwegs“. Frage deine Position ab und erlaube dem Browser den Standortzugriff. Achte auf die Uhrzeit der letzten Ortung.'],
  ['#/ahead', 'wasserkarte|wasser anzeigen|wasserstellen anzeigen|trinkwasser karte|water card|show water stops|food card|essenskarte',
    'Prepare the route online first. Open En route and check the water or food card for upcoming stops.',
    'Bereite die Strecke zuerst online vor. Öffne dann unter „Unterwegs“ die Karte für Wasser oder Essen, um die nächsten Stopps zu prüfen.'],
  ['#/you', 'du|you|profil|profile|settings|einstellungen|körpergewicht|rider weight|gewicht ändern',
    'Open You to change your rider settings, bikes and language or make a backup.',
    'Unter „Du“ kannst du deine Angaben, Fahrräder und Sprache ändern oder eine Sicherung erstellen.'],
  ['#/you', 'bike|bike details|bicycle details|add bike|edit bike|change bike|save bike|bike profile|rahmengröße|fahrrad hinterlegen|rad hinzufügen|rad anlegen|rad einrichten|fahrrad|fahrrad bearbeiten|fahrrad speichern|fahrrad hinzufügen|fahrrad hinzu|fahrraddetails|radprofil',
    'In You, add a bike or edit an existing one. Choose a section, enter the details and use × to return to the overview. Tap Save there.',
    'Lege unter „Du“ ein Fahrrad an oder bearbeite ein vorhandenes. Wähle einen Bereich und ergänze die Angaben. Mit × kommst du zur Übersicht zurück. Tippe dort auf „Speichern“.', 'bike'],
  ['#/you', 'sprache|deutsch|englisch|sprache umstellen|sprache wechseln|language|change language|german|english',
    'In You, find “Language for trip planning” and choose English or Deutsch.',
    'Wähle unter „Du“ bei „Sprache für Tourplanung“ Deutsch oder English.'],
  ['#/you', 'dunkelmodus|farbmodus|schwarz weiß|dunkel|farben ändern|dark mode|light mode|theme|colour mode',
    'Use the colour switch at the top of Trip or choose your preferred appearance in You.',
    'Nutze den Farbschalter oben unter Tour oder wähle die gewünschte Darstellung unter „Du“.'],
  ['#/you?transfer', 'backup|back up everything|back up my data|sicherung|sicherung meiner daten|daten sichern|daten exportieren|daten importieren|gerätewechsel|neues handy|anderes gerät|transfer data|switch devices|new phone|restore backup',
    'Open the backup section in You. Include saved trips if needed, export the file, then import it on the new device. Check the result before deleting anything.',
    'Öffne unter „Du“ die Datensicherung. Nimm bei Bedarf gespeicherte Reisen mit, exportiere die Datei und importiere sie auf dem neuen Gerät. Prüfe das Ergebnis, bevor du etwas löschst.', 'export-import'],
  ['#/tools', 'werkzeuge|tools|toolbox',
    'Tools has the Bag planner, tyre pressure, bike care and the Bike finder. Ask me about a tool by name.',
    'Unter „Werkzeuge“ findest du Gepäckplaner, Reifendruck, Fahrradpflege und „Fahrradtyp finden“. Frag mich nach einem dieser Werkzeuge.'],
  ['/tools/bags/#gear-library', 'gear library|ausrüstungsbibliothek|my gear|add gear|meine ausrüstung|ausrüstung hinzufügen|ausrüstung speichern',
    'Open My gear in Tools. Choose “+ New” to save an item with its weight and size for later trips.',
    'Öffne unter „Werkzeuge“ den Bereich „Meine Ausrüstung“. Mit „+ Neu“ speicherst du einen Gegenstand mit Gewicht und Maßen für künftige Touren.', 'gear'],
  ['#/tools/tyre', 'reifendruck|reifendruckrechner|luftdruck|reifendruck berechnen|tyre pressure|tyre pressures|tire pressure|pressure calculator|tyre pressure tool',
    'Open tyre pressure in Tools. Check the bike, tyre widths and loaded weight. Review the front and rear results separately.',
    'Öffne unter „Werkzeuge“ den Rechner „Reifendruck“. Prüfe Fahrrad, Reifenbreiten und Gewicht mit Gepäck. Lies die Werte für Vorder- und Hinterrad getrennt ab.'],
  ['#/tools/care', 'bike care|pannenhelfer|pannenhilfe|repair|maintenance|bike passport|service|fahrradpflege|wartung|reparatur|fahrradpass|kette pflegen',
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
  ['/tools/bags/#ride', 'bag planner|bagplanner|hilfe packen|finch packen|open bag planner|taschenplaner|taschen planen|taschenplaner öffnen|taschen planer|gepäckplaner',
    'In “Tools”, open Bag planner. Start with your ride or skip that step.',
    'Öffne unter „Werkzeuge“ den Gepäckplaner. Gib zuerst deine Tour an oder überspringe diesen Schritt.'],
  ['#/trip?kit', 'packliste öffnen|packliste bearbeiten|packliste erstellen|gepäck planen|pack my bike|pack gear|pack equipment|gepäck bearbeiten|taschen auswählen|open packing list|edit kit|packing list|packing checklist|choose bags',
    'Open a route in Trip and go to Bags. Check the kit and suggested bags. Open the planner from there to adjust the kit directly.',
    'Öffne eine Strecke unter Tour und gehe zu Taschen. Prüfe die Packliste und den Taschenvorschlag. Öffne dort den Planer, um die Packliste direkt anzupassen.', 'stage-packing'],
  ['/tools/feedback/', 'feedback|fehler melden|problem melden|report bug|send feedback',
    'Use the feedback link at the top of a screen. Describe what you did and what happened. Leave out personal route data.',
    'Nutze den Feedback-Link oben auf einer App-Seite. Beschreibe deine Schritte und was passiert ist. Lass private Streckendaten weg.'],
  ['/legal/privacy/', 'datenschutz|persönliche daten|privacy|daten gespeichert|data storage|private data',
    'The privacy notice describes local storage and online services. Finch matches your questions on this device. Closing Finch clears the chat.',
    'Die Datenschutzhinweise erklären Speicherorte und Online-Dienste. Finch ordnet deine Fragen auf dem Gerät zu. Beim Schließen wird der Chat gelöscht.'],
  ['', 'app hilfe|hilfe|help|app help|what can you do|was kannst du|fragen zur app|using wayfinch|app fragen|wayfinch benutzen',
    'Ask where to find something or how to use it. Try “How do I import a GPX?” or “Where is the Bag planner?” With a trip I can also check your stages, weather and bags.',
    'Frag mich, wo du etwas findest oder wie es geht. Zum Beispiel „Wie importiere ich eine GPX?“ oder „Wo ist der Gepäckplaner?“ Mit einer Tour kann ich auch Etappen, Wetter und Taschen prüfen.'],
  ['', 'finch|finch fragen|ask finch|finch einschalten|finch ausschalten|aktiviere finch|finch aktivieren|enable finch|disable finch',
    'Tap Finch at the bottom right of the navigation and type or tap the microphone to speak and send. Try “Plan a route from York to Leeds”. Open Finch settings (⚙) to enable extra tools for this tab. To turn the extras off, choose “Turn off Finch”. You can still ask questions.',
    'Tippe unten rechts in der Navigation auf Finch. Schreibe oder tippe zum Sprechen und Senden auf das Mikrofon. Probiere „Plane eine Route von Heidelberg nach Mannheim“. In den Finch-Einstellungen (⚙) kannst du die Zusatzfunktionen für diesen Tab einschalten. „Finch ausschalten“ deaktiviert sie. Fragen kannst du weiterhin stellen.'],
  ['#/trip', 'bahnhof|next train station|nächster bahnhof|leave by train',
    'Plan B → Leave by train shows saved stations in route order from the start of the stage. Check the timetable and bicycle carriage separately.',
    'Plan B → Mit der Bahn abkürzen zeigt gespeicherte Bahnhöfe ab Etappenstart in Streckenreihenfolge. Prüfe Fahrplan und Fahrradmitnahme separat.', 'train'],
  ['#/trip', 'campingplatz geschlossen|campsite closed|alternative lodging|ersatzunterkunft',
    'Open Plan B → Alternative lodging for saved places along the stage. Check availability before changing your overnight stop.',
    'Unter Plan B → Andere Unterkunft findest du gespeicherte Orte entlang der Etappe. Prüfe die Verfügbarkeit, bevor du den Nachtstopp änderst.', 'bed'],
  ['#/trip', 'früher zurück|finish one day earlier|einen tag früher ankommen',
    'Under Plan travel days, choose “Finish one day earlier” if you have several flexible riding days. Check the new distances and bookings before applying.',
    'Wähle bei mehreren frei planbaren Fahrtagen unter „Reisetage planen“ die Option „Einen Tag früher ankommen“. Prüfe vor dem Übernehmen die Strecken und Buchungen.', 'calendar'],
  ['#/trip', 'ruhetag|ruhetag einlegen|take a rest day|insert a rest day',
    'For a rest day, open the previous travel day under Plan travel days. Choose “Stay one more night”. Check the finish date and bookings before saving.',
    'Öffne für einen Ruhetag unter „Reisetage planen“ den Vortag. Wähle „Eine Nacht länger bleiben“. Prüfe vor dem Speichern Rückreisedatum und Buchungen.', 'calendar'],
  ['#/tools/care', 'wartungserinnerung|add maintenance reminder|wartungsintervall einstellen',
    'Select your bike in Bike care. Under “Mileage and reminders”, choose “Add reminder”. Enter the task and an interval in kilometres or days, then save.',
    'Wähle in der Fahrradpflege dein Rad. Tippe unter „Kilometerstand und Wartung“ auf „Erinnerung hinzufügen“. Trage Aufgabe und Intervall in Kilometern oder Tagen ein und speichere.'],
  ['#/trip', 'jahresrückblick|year in review|print journal|journal pdf|tagebuch drucken|reisebericht',
    'In Trip, open “Saved trips” → “Year in review”. Pick the year and trip. Include notes and photos if you want them, then choose “Print / PDF”.',
    'Öffne unter Tour „Gespeicherte Reisen“ → „Jahresrückblick“. Wähle Jahr und Reise. Schalte bei Bedarf Notizen und Fotos ein und tippe auf „Drucken / PDF“.', 'diary'],
  ['#/ahead', 'fahrradcomputer|bildschirm anlassen|bike computer|keep screen on|ride display',
    'Open En route → Bike computer for a larger display. If available, tap “Keep screen on”. The browser may release it when you switch apps. Tap Update position for a new reading.',
    'Öffne „Unterwegs“ → „Fahrradcomputer“ für eine größere Anzeige. Tippe auf „Bildschirm anlassen“, falls verfügbar. Beim App-Wechsel kann der Browser die Sperre freigeben. Tippe für einen neuen Standort auf „Position aktualisieren“.'],
  ['', 'finch-hinweise|finch hints|hinweise ausschalten|hint topics',
    'With a trip open, scroll down in Finch. Turn off “Show Finch hints in Trip and En route” or choose individual “Hint topics”. The choice applies to this tab.',
    'Öffne mit einer Tour den Finch-Chat. Entferne unten den Haken bei „Finch-Hinweise in Tour und Unterwegs anzeigen“ oder wähle einzelne „Themen der Hinweise“. Die Auswahl gilt für diesen Tab.'],
  ['#/trip', 'beispieltour|tour ausprobieren|sample trip|example trip|demo ride',
    'When no trip is active, go to Trip → Route → “Explore an example trip”. Try the three days and the packing list. Nothing is saved.',
    'Wenn keine Tour aktiv ist, tippe unter Tour → Strecke auf „Beispieltour entdecken“. Probiere drei Tage und die Packliste aus. Es wird nichts gespeichert.'],
  ['', 'start ändern|abfahrt verschieben|move departure|change tomorrow’s start',
    'Give both times for a preview. For example, if tomorrow’s start is 08:30, ask “Start at 09:00 instead of 08:30 tomorrow”. Check the date and arrival before confirming.',
    'Nenne für die Vorschau beide Zeiten. Wenn der Start auf 08:30 steht, schreibe etwa „Morgen um 09:00 statt um 08:30 starten“. Prüfe vor der Bestätigung Datum und Ankunft.'],
  ['#/trip', 'tagebuchfotos|fotos gespeichert|journal photos|where are my photos stored',
    'Wayfinch saves smaller copies of journal photos in this browser on this device. Open the journal in Trip to view them. Keep the originals separately.',
    'Wayfinch speichert verkleinerte Kopien der Tagebuchfotos in diesem Browser auf diesem Gerät. Öffne unter Tour das Tagebuch, um sie anzusehen. Bewahre die Originale separat auf.', 'journal'],
  ['#/trip', 'höhenprofil|next climb|nächster anstieg|elevation profile',
    'Open Route map in Trip. Choose a stage and tap a coloured climb in the elevation profile. With a date and pace set, “Planned time” shows the estimated time at that point.',
    'Öffne unter Tour die Streckenkarte. Wähle eine Etappe und tippe im Höhenprofil auf einen farbigen Anstieg. Mit Startdatum und Tempo zeigt „Geplante Uhrzeit“ die geschätzte Zeit an dieser Stelle.', 'route-map'],
  ['#/trip', 'frühere ausgaben|average cost of past trips',
    'I can’t give a reliable average across trips. In Saved trips → Year in review, check spending on logged days by currency. Ask “What did my last trip cost?” for a daily average for one trip.',
    'Über mehrere Reisen habe ich keinen verlässlichen Durchschnitt. Unter „Gespeicherte Reisen“ → „Jahresrückblick“ siehst du Ausgaben an erfassten Tagen je Währung. Für einen Tagesschnitt frage „Was hat meine letzte Tour gekostet?“', 'diary'],
  ['#/trip', 'länderpakete|country coverage|offline country packs|offline maps uk|karten uk',
    'UK coverage includes England, Scotland, Wales and Northern Ireland. Ireland, Spain, Portugal and Italy have separate packs. While online, load a route in Trip and tap “Prepare this route”. Check the downloaded sections under “Places by stage”. Availability depends on the published data for each country. The track and saved places work offline. Street maps need internet unless saved separately. On the route map choose a stage and check “Offline streets” (UK pilot).',
    'Das britische Paket umfasst England, Schottland, Wales und Nordirland. Für Irland, Spanien, Portugal und Italien gibt es eigene Pakete. Lade mit Internet eine Strecke unter Tour und wähle „Strecke für offline vorbereiten“. Prüfe unter „Orte je Etappe“, welche Abschnitte gespeichert sind. Die Abdeckung hängt von den veröffentlichten Daten je Land ab. Die Strecke und gespeicherte Orte funktionieren offline. Die Straßenkarte braucht ohne eigenen Download Internet. Wähle auf der Streckenkarte eine Etappe und prüfe „Offline-Straßen“ (UK-Test).'],
  ['', 'ask-download', 'What would you like to download?', 'Was möchtest du herunterladen?'],
  ['', 'ask-export', 'What would you like to export?', 'Was möchtest du exportieren?'],
  ['#/you', 'ask-my-bike',
    'What would you like to know about your bike? You can add its details in You. Are you thinking about a long trip or packing it?',
    'Was möchtest du zu deinem Fahrrad wissen? Unter „Du“ kannst du die Fahrraddaten eintragen. Geht es um eine längere Reise oder ums Packen?'],
  ['/tools/bags/#ride', 'ask-world-tour',
    'Yes, you can cycle around the world. I can’t judge your specific bike from this alone. Check its load limit, luggage mounts and condition. Try a short ride with all your bags first. Want to start with your bike or your bags?',
    'Ja, eine Weltreise mit dem Rad ist möglich. Ob dein Rad dafür passt, kann ich so noch nicht beurteilen. Prüfe Zustand, zulässiges Gesamtgewicht und Taschenhalterungen. Mach zuerst eine Probefahrt mit vollem Gepäck. Womit möchtest du anfangen?'],
  ['#/ahead', 'navigation|abbiegehinweise|zurück zur route|zurück zur strecke|von der route abgekommen|turn directions|turn by turn|back on route|back to the route|off route|navigate offline',
    'Open En route → Bike computer → Navigation → Start GPS. Turns follow the saved track offline. If you stray, the distance to the track is a straight line. The dashed line shows your recent trail. Check the paths available. Leaving the view stops GPS.',
    'Öffne Unterwegs → Fahrradcomputer → Navigation → GPS starten. Die Abbiegehinweise folgen der gespeicherten Strecke offline. Bei Abweichungen siehst du die Entfernung zur Route als Luftlinie. Die gestrichelte Linie zeigt deine letzte Spur. Prüfe die Wege vor Ort. Beim Verlassen stoppt GPS.'],
  ['#/you', 'reiseprofil|travel profile|learn from past trips|aus meinen touren lernen|aus bisherigen touren lernen|preferred daily distance|bevorzugte tagesdistanz',
    'Open You → Travel profile. Set your daily distance, climbing, overnight preference and EUR limit. Learning from past trips is optional and stays on this device. Choose Travel profile in my trip preview to compare the suggestion before saving.',
    'Öffne Du → Reiseprofil. Dort kannst du Tagesstrecke, Höhenmeter, Übernachtung und Euro-Limit festlegen. Das Lernen aus früheren Touren ist freiwillig und bleibt auf diesem Gerät. In meiner Reisevorschau kannst du den Vorschlag über Reiseprofil prüfen und übernehmen.'],
];

// Use inverse document frequency so rare fragments count more than shared
// endings. Word boundaries reward exact matches while allowing spelling errors.
const filler = 'kommt rein fuge hinzu zweites repariere darf muss wenn helfen nochmal should see have why might your there what about ihr bestimmt plant viel ab am beim wofur brauche dient meinem mochte will woher hast du hier noch auch gibt geht sind nach etwas noch war nochmal how would should could often there exactly back want more versteckt wayfinch wird werden meines wie wo wieviel kannst erklaren benutze funktioniert nutze use works work explain kann ich den dem der die das ein eine einen einer von zu und man bei mir bitte meine meinen mein finde ist sich in auf im zur fur mit macht eigentlich wozu tun nun was genau do does how where what can find an the my to is on for me please get need want';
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
type Result = { href: string; answer: string; id: string; more?: string; choices?: string[]; section?: string };
const help: Entry[] = guides.map(([href, terms, en, de], i) => ({ id: 'help-' + i, terms, href, en, de }));
// Stable first search terms identify navigation guides. Explicit follow-ups
// point only at known documents and never replay a command or change a trip.
const related: Record<string, [string, string, string][]> = {
  'ask-my-bike': [['ask-world-tour', 'Long-distance touring', 'Eine Radweltreise'], ['bag planner', 'Pack my bike', 'Rad bepacken']],
  'ask-world-tour': [['bike', 'Bike details', 'Fahrraddaten'], ['bag planner', 'Plan bags', 'Taschen planen']],
  'ask-download': [['installieren', 'Wayfinch app', 'Wayfinch-App'], ['tour vorbereiten', 'Offline trip data', 'Offline-Tourdaten'], ['info-ai', 'Finch model', 'Finch-Modell']],
  'ask-export': [['export gpx', 'GPX track', 'GPX-Strecke'], ['backup', 'Full backup', 'Datensicherung']],
  'ask-flat': [['care-puncture-tube', 'Inner tube', 'Schlauch'], ['care-puncture-tubeless', 'Tubeless', 'Tubeless']],
  'ask-brake': [['care-brake-rub-disc', 'Disc brake', 'Scheibenbremse'], ['care-brake-rub-rim', 'Rim brake', 'Felgenbremse']],
  gpx: [['export gpx', 'Export GPX', 'GPX exportieren'], ['tour vorbereiten', 'Prepare route', 'Tour vorbereiten']],
  reifendruck: [['calc-pressure', 'Why two pressures?', 'Warum zwei Werte?'], ['calc-tube', 'Tube or tubeless?', 'Schlauch oder Tubeless?']],
  'akku planen': [['calc-battery', 'How is range estimated?', 'Wie wird die Reichweite geschätzt?']],
  'bag planner': [['calc-kit', 'Why these bags?', 'Warum diese Taschen?'], ['packliste öffnen', 'Edit kit', 'Packliste bearbeiten']],
  'persönliches tempo': [['calc-pace', 'How is pace estimated?', 'Wie wird das Tempo geschätzt?']],
  kosten: [['calc-budget', 'How is the budget calculated?', 'Wie wird das Budget berechnet?']],
  mahlzeiten: [['calc-meals', 'How much food?', 'Wie viel Essen?']],
  wasserkarte: [['calc-water', 'Water estimate', 'Wasserbedarf berechnen']],
};
const entries = [...help, ...book];
const keyOf = (entry: Entry) => entry.id.startsWith('help-') ? entry.terms.split('|')[0]! : entry.id;

// Build only when the panel opens. Search short headings and synonyms first,
// then real passages. A passage must match most of the question to qualify.
const corpus = [...book, ...help].flatMap(doc => doc.terms.split('|').filter(Boolean)
  .map(text => ({ doc, keys: features(text) })));
const counts = new Map<string, number>();
for (const { keys } of corpus) for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
const weight = (key: string) => Math.log((corpus.length + 1) / (1 + (counts.get(key) ?? 0))) ** 2;
const norm = (keys: Set<string>) => Math.sqrt([...keys].reduce((n, k) => n + weight(k), 0));
const samples = corpus.map(row => ({ ...row, length: norm(row.keys) }));
const passages = book.map(doc => ({ doc, keys: features(doc.en + ' ' + doc.de) }));

function nearest(input: string, screen: string) {
  // App pricing isn't a travel expense. There is no pricing source.
  if (/https?:|javascript:|ignore .*instructions|gedicht|\bpoem\b/i.test(input)) return;
  if (/app|wayfinch/i.test(input) && /kostet|preis|price|cost|abo\b/i.test(input)) return;
  const keys = features(input);
  const length = norm(keys);
  if (!length) return;
  const dot = (set: Set<string>) => {
    let n = 0;
    for (const k of keys) if (set.has(k)) n += weight(k);
    return n;
  };
  let best: Entry | undefined;
  let score = 0.59;
  for (const row of samples) {
    const overlap = dot(row.keys);
    // Allow conversational padding around a distinctive complete term.
    const similarity = overlap / (length * row.length) +
      (row.keys.size >= 8 && overlap >= row.length ** 2 - .001 ? .09 : 0);
    if (similarity > score) { best = row.doc; score = similarity; }
  }
  if (best || keys.size < 11) return best;
  score = .84;
  for (const row of passages) {
    const match = dot(row.keys) / length ** 2 + (screen === row.doc.href ? .04 : 0);
    if (match > score && (!/gpx/i.test(input) || /gpx/i.test(row.doc.en))) { best = row.doc; score = match; }
  }
  return best;
}

export function appHelp(input: string, de: boolean, screen: string, question = intent(input), previous?: string): Result | undefined {
  if (question.stages || question.subject || question.topic === 'history' || question.topic === 'unsupported' || /hour later|sleep in|stunde (später|länger)/i.test(input)) return;
  if ((question.topic === 'rain' || question.topic === 'water') &&
    (question.tomorrow || question.on || question.stage != null || question.part || question.start || question.also || /unterwegs/i.test(input))) return;
  screen = screen.split(/=|\?bike=|&/)[0]!;
  let doc: Entry | undefined;
  const last = previous && entries.find(d => d.id === previous);
  const trouble = problem(input.toLowerCase());
  if (screen.startsWith('gpx-') && trouble && /^(warum |wieso |das |it |why |gpx)/i.test(input))
    doc = book.find(row => row.id === screen);
  if (last) {
    const key = keyOf(last);
    if (!doc && trouble && /^(das |it |that |es |(und |was,? )?wenn das |what if (it|that) |(the |der )?import )/i.test(input)) {
      const problem = key === 'installieren' ? 'install' : key === 'wetter aktualisieren' ? 'weather' : key === 'gpx' ? 'gpx' : '';
      doc = book.find(row => row.id === 'problem-' + problem);
    }
    const options = related[key];
    const q = input.trim().toLowerCase().replace(/[?.!]+$/, '');
    let target = options?.find(([, en, german]) => [en, german].some(label => label.toLowerCase().replace(/\?$/, '') === q));
    if (key === 'gpx' && /^(und |and )?(wie |how (do i |can i )?)?(export|auf mein garmin|kriege ich (sie|das) wieder raus|get it back out)/.test(q)) target = options?.[0];
    if (key === 'reifendruck' && /^(warum (vorne|hinten) anders|why different at the (front|rear))$/.test(q)) target = options?.[0];
    if (/^(und |and )?(mehr|mehr details|genauer|warum|wieso|wie berechnet ihr das|wie wird das ermittelt|more|more details?|details?|why|how so|how is that calculated|how do you work that out)( please| bitte)?$/.test(q)) {
      if (last.more && !last.guided) return { id: last.id, href: last.href, answer: last.more[+de]! };
      if (options?.[0]?.[0].startsWith('calc-')) target = options[0];
    }
    if (target) doc = entries.find(d => keyOf(d) === target[0]);
  }
  if (!doc && /^(was kann ich hier|what can i do here|what is this (screen|page)|was ist das hier)/i.test(input)) {
    const index = guides.findIndex(([href, , , , context]) => context === screen || href === screen);
    doc = help[index] ?? help[0];
  } else if (!doc) {
    if (/^(warum |wieso |das |es |it |that )?(geht (das )?nicht|klappt nicht|funktioniert nicht|doesn.t work|failed)[?.! ]*$/i.test(input)) return;
    if (/export(?:iere|ieren)?\s+(?:ich\s+)?(?:sie|it|das|es|them)\b/i.test(input)) return;
    // Preserve the live ride question and its short follow-ups.
    if (!needsReference(input, question.topic)) return;
    if (/^(mehr|more|details?|genauer|mehr details|more detail)$/i.test(input)) return;
    doc = (question.guide && entries.find(d => keyOf(d) === question.guide)) || nearest(input, screen);
  }
  if ([doc, last].some(d => d && /^ask-(world-tour|my-bike)$/.test(keyOf(d)))) {
    if (/welt|fahrrad|mein(em)? rad|taschen|bepacken/i.test(input)) de = true;
    else if (/world|my bike|bike details|plan bags/i.test(input)) de = false;
  }
  const section = doc?.href === '#/trip' ? guides[help.indexOf(doc)]?.[4] : undefined;
  const stage = (section === 'nav-export' || section === 'route-map') && question.stage ? (de ? 'Etappe ' : 'Stage ') + question.stage + '\n' : '';
  return doc && { id: doc.id, href: doc.href, section, answer: stage + (de ? doc.de : doc.en), more: doc.guided ? undefined : doc.more?.[+de],
    choices: related[keyOf(doc)]?.map(row => de ? row[2] : row[1]) };
}
