// Route the purpose of the question before trying an isolated keyword.
// Rows contain a subject followed by one or more required alternatives.
// Only authored patterns are compiled. Rider text is never a pattern.
const patterns = [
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
  ['+offline', 'daten|offline|data', 'fehl|missing|bereit|ready|enough|need|vollstandig', 'morgen|etappe|heute|tomorrow|today|stage|next day|nachste|\\b(tag|day) \\d'],
  ['+personal', 'bisherigen fahrten|fruheren fahrten|my past rides|my previous rides', 'etappe|stage', 'vergleich|compare'],
  ['+personal', 'personliche tourberatung|personal ride advice|my own pace|my usual pace|meinem tempo|mein tempo|realistisch fur mich|schaffe ich .*etappe|zu (schwer|lang|anstrengend) fur mich|too (long|hard|much) for me|can i manage .*stage|realistic for me', 'tourberatung|ride advice|stage|etappe|morgen|heute|tomorrow|today', '^(?!.*(wasser|akku|battery|water|gefahr|sicher|safe|wetter|weather|regen|rain|nass|gewitter|storm|bahnhof|station))'],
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
  ['@export gpx', 'etappe|stage|fahrtag', 'export|garmin|herunterlad|download.*gpx'],
  ['@problem-places', 'offline|flight mode|flugmodus|download', 'fehl|nicht|missing|can t see|no stops|not working', 'ort|stop|place|supply point|store|shop|laden|versorgung'],
  ['@info-ai', 'offline ki|offline ai|lokale ki|local ai|sprachmodell|language model|ki modell|ai model|offline modell?|optional.*model', '^(?!.*(failed|unavailable|fehler|nicht|unterbrochen|interrupted))'],
  ['@tour vorbereiten', 'flugmodus|flight mode|airplane mode|ohne internet|without internet|offline', 'pruf|test|kontrollier|check|alles geladen|everything|kartendaten|strassenkarte|street map|speichern|save |herunterlad|download|fahren|ride\\b', '^(?!.*(fehl|missing|problem|geht nicht|failed|wetter|weather|finch|install|export|gpx|app store))'],
  ['@tour vorbereiten', 'etappe|stage', 'orte|places', 'download|nachlad|herunterlad'],
  ['@installieren', 'install?|instll|intall|herunterlad|runterzieh|app icon|app symbol|home screen|startbildschirm|download|downlod', 'phone|iphone|ipad|handy|laptop|android|wayfinch|\\b(app|install|instal|tab|gerat)\\b', '^(?!.*(gpx|track|modell?|ki |backup|karte|offline daten|weather|place))'],
  ['@sprache', 'sprache|sprche|sprahe|langu?age|langauge|languge|languag\\b|app lingo', '^(?!.*(dikt|mikro|sprachmodell|speech|voice|mic ))'],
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
  ['@plan from a to b', 'a nach b|a to b|ohne (eine )?gpx|without (a )?gpx|start und ziel|start and end|no gpx|fehlt eine gpx|place names|eingabe der orte'],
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
  ['@reifendruck', 'reif.?ndru|luftdru|druckrech|tyre pres|tire pres|pressure (calculator|tool)|tyre pressur|psi tool', '^(?!.*(high|low|hoch|verlust|losing|plat[t ]|tube|abfall|split))'],
  ['@gear advisor', 'tasch|bags?|gear|pannier', 'kauf|berat|taschenwahl|auswahl treffen|empfehlungen fur neue|kaufen|advice|advis|choos|recommend|buy|suggest bags'],
  ['@gear library', 'ausrustungsbibliothek|gear library|meine[r]? ausrustung|my gear|future trips|permanent|dauerhaft|spatere touren|custom equipment', 'hinzu|speicher|anleg|eintrag|hinterleg|find|wo |add |enter|save|keep|where|open'],
  ['@bag planner', 'taschenpla|gepackpl|bagg? ?pla|bag pln|bag pl[a-z]ner|packing planner|luggage plan|planung fur .*tasch|planer fur .*tasch|taschenplanung|bag planning|bike packing tool', '^(?!.*(berechn|calcula|determin|empfiehlt|anzahl|weglassen|zu hause|at home|redu[cz]|kleinere|weniger|fewer|smaller|warum|why))'],
  ['@packliste öffnen', 'packliste|gepackliste|taschenvorschlag|taschen fur|luggage check|pack(ing)? .*list|kit for|suggested bags|bag choice|ausrustung fur', 'offn|bearbeit|anpass|wo |direkt|edit |open|straight to|change|how do i pack'],
  ['@calc-kit', 'taschenanzahl|taschenbedarf|zahl der tasch|verteilung des gepack|taschenvorschlag|bag count|number of bags|packing recommendation|distribution of gear|suggested bags', 'berechn|ermittel|faktor|volumen|work out|calcula|determin|affect|how many'],
  ['@calc-group', 'gruppe|gemeinsam|gemeinschafts|shared|group', 'verteil|aufgeteilt|verfahren|distribut|assign|divide|split'],
  ['+group', 'wer .*tragt|wer .*ubernimmt|bei wem|who .*carr|who .*tak|assigned to', 'gemeinsam|gruppe|ausrustung|gepack|zelt|kocher|shared|group|gear|kit|tent'],
  ['+nights', 'nacht|nachte|ubernacht|nights?|where .*sleep|unterkunft|accommodation', 'offen|fehl|klar|ungeplant|offen|buchen|unplanned|undecided|open|unconfirmed|still|left|missing|need to book'],
  ['+remaining', 'pack|gepack|ausrustung|tasche|liste fur die tour|kit|gear|checklist|was fehlt mir noch', 'abgehakt|fehlt|offen|unchecked|checked off|still need|missing|what s left|noch einpacken'],
  ['+item', 'in welcher tasche|gepackstuck|packort|eingepackt|wo im gepack|wo .*taschen|which bag|where .*\\bpack(ed|ing)?\\b|packing location|wo (ist|befindet sich).*?(kocher|flickzeug|shirt|regenjacke|schlafsack)|where .*(stove|shirt|patch kit|sleeping bag|rain jacket)', '^(?!.*(welche.*kauf|planner|planer|list|calculator|fahrradpflege|rain forecast))'],
  ['+budget', 'budget|geld|ausgeben|money|spend|expenses', 'noch|bleibt|ubrig|darf|left|still|remain|available'],
  ['+battery', 'akku|battery|charge|aufladen|spatestens laden', 'reicht|auflad|nachlad|brauch|muss|will|must|need|last|range for|enough|where .*charge', '^(?!.*(berechn|calcula|warum|care|pflege|wh pro|how far))'],
  ['+shopping', 'supermarkt|\\bladen\\b|lebensmittel|einkaufen|backerei|kiosk|tankstelle|supermarket|shop\\b|bakery|grocery|food|buy dinner|petrol station|lebensmittelladen|grocery store', 'wann|wo |kann |offen|geoffnet|ladenschluss|gibt es|where|open|clos(e|ing)|buy|grocer|supermarket|still|nachsten supermarkt|next shop'],
  ['+bottles', 'flaschen|bottles', 'wie viele|wieviele|how many', 'brauch|need|bis |until|morgen|tomorrow'],
  ['+sunset', 'sonnenuntergang|sonne unter|sunset|sun set', 'wann|uhr|when|what time|exact|wie spat|heute|morgen|today|tomorrow|etappe|stage'],
  ['+wind', 'gegenwind|seitenwind|der wind|\\bwind\\b|headwind|crosswind|windstarke|windgeschwindigkeit|windy', 'stark|richtung|vorhersage|strong|speed|forecast|heute|morgen|today|tomorrow|etappe|stage'],
  ['+bottles', 'flasch|wasser|vorrat|bottle|water|refill|next tap', 'genug|reichen|reicht|auskommen|ausreich|schaff|enough|sufficient|last until|make it|reach .*tap'],
  ['+leave', 'losfahr|losradel|starten|abfahren|set off|leave|start riding|ride out', 'wann|um wie viel|best|when|what time', '^(?!.*(spater|later|berechn|calculat))'],
  ['+water', 'wasser|wassr|waser|trink|water|wter|watr|refill', 'wo |where', '^(?!.*(forecast|rain|wetter|regen|karte|card|how|wie |planer|planner|tour vorbereit|einstell|bottles|flasche|berechn|button|knopf|tool|app|pack|tasche))'],
  ['+camp', 'zelt|camp', '\\b(da|dort|hier|there|nearby|at that stop)\\b', '^(?!.*(ausrustung|kit|gepack|pack|tasch|bag|laden|shop|water|wasser))'],
  ['+raincoat', 'regenjacke|regenzeug|rain (jacket|shell|gear)', '^(?!.*(brauche|need|anzieh|wear))'],
];

const routes = patterns.map(([dest, ...terms]) => ({ dest: dest!, tests: terms.map(s => new RegExp(s)) }));
export function purpose(q: string) {
  return routes.find(r => r.tests.every(t => t.test(q)))?.dest;
}

// These phrases are meaningful only in their original conversation.
// Match the complete sentence so a new topic can always take over.
const continuations = {
  day: '(and |und |auch |what about |how about |was ist mit |wie sieht es |wie ist es )?(on |auf |am |an |der |dem |the )*(heute|today|morgen|tomorrow|nachsten tag|next day|next stage|(stage|etappe|day|tag) \\d+|\\d+ (day|tag|etappe|stage))( auch| too| aus| please| bitte)?',
  time: '(and |und )?(what if i (leave|start) |wenn ich |wie ware es |what about )?(at|um|ab) \\d\\d?(:\\d\\d)? ?(am|pm|uhr)?( starte| losfahre)?',
  reverse: '(und |jetzt |and |now |what about |can you |kannst du )?(die reihenfolge |the )?(umdrehen|andersherum|andersrum|umgekehrt|reverse( the order)?|opposite|other way (a)?round)',
};
export function continues(key: keyof typeof continuations, q: string) {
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
const ordinal = new RegExp('\\b' + number + '(?= (?:(?:und|and|mit|with) ' + number + ' )?(?:etappen?|tage?|stages?|days?|halfte|half)\\b)', 'g');
const labelled = new RegExp('\\b(stage|etappe|tag|day) ' + number, 'g');
const digits = grammar.map(word => new RegExp('^(' + word + ')$'));
const months = ['jan|januar|january', 'feb|februar|february', 'mar|marz|maerz|march', 'apr|april', 'mai|may',
  'jun|juni|june', 'jul|juli|july', 'aug|august', 'sep|sept|september', 'okt|oct|oktober|october',
  'nov|november', 'dez|dec|dezember|december'];
const named = '(' + months.join('|') + ')';
const calendarDate = new RegExp('\\b(?:(\\d\\d?) ' + named + '|' + named + ' (\\d\\d?)(?:st|nd|rd|th)?)(?: (\\d{4}))?\\b');
const pad = (n: number) => String(n).padStart(2, '0');
function date(q: string) {
  const iso = /\b\d{4} \d\d \d\d\b/.exec(q);
  if (iso) return iso[0].replaceAll(' ', '-');
  const match = calendarDate.exec(q);
  if (!match) return;
  const [, d, m, month, day, y] = match;
  return (y ? y + '-' : '') + pad(1 + months.findIndex(s => s.includes(m || month!))) + '-' + pad(Number(d || day));
}

export function scope(text: string) {
  const index = (word: string) => String(1 + digits.findIndex(re => re.test(word)));
  const q = text.replace(labelled, (_, label, word) => label + ' ' + index(word)).replace(ordinal, index);
  const stage = /\b(?:etappe|stage|tag|day) (\d+)\b|\b(\d+)(?:st|nd|rd|th)? (?:etappe|tag|stage|day)\b/.exec(q);
  const half = /\b([12])(?:st|nd)? (?:halfte|half)\b/.exec(q);
  const start = /\b(?:um|ab|at|from|starting) ([01]?\d|2[0-3])(?::([0-5]\d))? ?(am|pm|uhr)?\b(?!:|\s*(?:km|min|h)\b)/.exec(q);
  const h = Number(start?.[1]), clock = start?.[3];
  return { q, on: date(q), stage: stage && Number(stage[1] ?? stage[2]), calendar: !!stage && /\b(tag|day)\b/.test(stage[0]), part: half && Number(half[1]),
    start: start && !(clock && clock !== 'uhr' && (h < 1 || h > 12))
      ? pad(clock === 'pm' ? h % 12 + 12 : clock === 'am' ? h % 12 : h) + ':' + (start[2] ?? '00') : undefined };
}
