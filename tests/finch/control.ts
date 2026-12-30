import type { Prompt } from './questions.ts';

// Additional independently worded prompts. Never expand these from the main
// templates or use them as retrieval examples. Each row is a DE / EN pair.
export const control: Prompt[] = [];
function add(category: string, rows: string[][]) {
  for (const [i, row] of rows.entries()) {
    const [goal, lead] = row[0]!.split(' ');
    for (const lang of ['de', 'en'] as const) {
      const turns = row[lang === 'de' ? 1 : 2]!.split(' > ');
      control.push({ id: ['control', category, lang, i + 1].join('-'), category, lang,
        question: turns.at(-1)!, goal: goal!, previous: lead ? turns[0] : undefined, lead });
    }
  }
}

add('app', [
  ["install","Safari ist schon offen. Wie kriege ich den Vogel zu meinen anderen Apps?","I'd rather launch from an icon than keep a browser tab. What do I tap?"],
  ["language","Die Tourplanung spricht bei mir Englisch. Geht die auch auf Deutsch?","I lent my phone to a German speaker and now the whole planner is German. Help me switch back."],
  ["theme","Nachts im Zelt blendet der weiße Hintergrund. Wo schalte ich ihn dunkel?","Can the interface follow a darker colour scheme for night rides?"],
  ["backup","Bevor ich mein Gerät zurücksetze, will ich alles in Sicherheit bringen. Welche Datei brauche ich?","I'd like an emergency copy of all my saved journeys and preferences."],
  ["privacy","Bleiben meine Fragen an den Vogel gespeichert, wenn ich den Chat schließe?","What becomes of this conversation once I close the little window?"],
  ["feedback","Beim zweiten Tippen friert die Karte ein. Wie erreiche ich euch deswegen?","I spotted a broken button. How can I tell the team what happened?"],
  ["profile","Ich bin inzwischen fünf Kilo leichter. Wo passe ich die Fahrerangaben an?","Where do I put my new weight after losing a few kilos?"],
  ["finch","Wie werde ich die Hilfe für diesen Tab wieder los?","Can I stop using the assistant for the rest of this tab?"],
  ["model","Was hat es mit dem halben Gigabyte unter Offline-KI auf sich?","Do I need that big AI download to ask basic questions?"],
  ["copy","Die Reise ist auf dem PC fertig. Wie bekomme ich nur diesen Plan aufs Telefon?","Can I hand just one planned ride from my tablet to my desktop?"],
]);

add('route', [
  ["import","Ich habe den Track aus Komoot schon im Downloads-Ordner. Wie kommt er in die Tour?","My friend sent me a route attachment ending in .gpx. Where do I put it?"],
  ["export","Mein Radcomputer braucht die Strecke von Tag eins als Datei.","I only want tomorrow's leg on my GPS, not the entire ride. Where's the GPX?"],
  ["plan","Ich kenne nur die Orte, an denen ich losfahre und ankomme. Geht das auch?","All I've got are two town names. Can I make a ride from those?"],
  ["prepare","Gleich bin ich im Funkloch. Wie kriege ich vorher die Daten für meine Strecke aufs Gerät?","How can I make the route usable before leaving Wi-Fi at the hostel?"],
  ["date","Aus zwei Nächten werden drei. Wo ändere ich das in der Tour?","Our departure has moved to Friday. Which setting do I edit?"],
  ["map","Kann ich mir die ganze Linie samt Stopps grafisch anschauen?","I want a bird's-eye view of the track and every stop on it."],
  ["gps","Wie bekommt Wayfinch die Erlaubnis zu sehen, wo ich bin?","Where do I let the browser locate me for the ride?"],
  ["compare","Stell bitte beide Fahrtage in Reihenfolge gegenüber und sag mir die Differenz.","How does day two differ from day one in kilometres, ascent and minutes?"],
  ["longest","Für welchen Tag stehen die meisten Kilometer im Plan?","Which day wins on distance alone?"],
  ["replan","Ich möchte die Grenzen der Tagesabschnitte noch einmal festlegen. Wo geht das?","Can I redraw where one day's riding ends and the next begins?"],
]);

add('weather', [
  ["storm","Muss ich für heute mit einer nassen Fahrt rechnen?","Any chance I'll get soaked on this leg?"],
  ["futureRain","Bleibt es am Tag nach der ersten Übernachtung trocken?","What does the sky look like for the ride after our first night?"],
  ["rainRule","Ab welchem Prozentsatz wechselt die Anzeige für Regen von möglich zu wahrscheinlich?","Which percentages make a wet hour possible or likely?"],
  ["refresh","Ich habe wieder WLAN. Wie holt sich die Tour neuere Wetterwerte?","Can the forecast keep itself up to date once I'm online?"],
  ["missingWeather","Im Wetterfeld steht überhaupt nichts. Wie finde ich den Fehler?","My forecast panel is blank. How do I troubleshoot that?"],
  ["daylight","Wie viel Luft lasst ihr zwischen Ankunft und Einbruch der Dunkelheit?","Why does the daylight calculation leave spare time before the sun sets?"],
  ["leave","Wonach richtet sich der späteste Zeitpunkt zum Aufbrechen?","What makes the leave-by recommendation move earlier?"],
  ["wait","Woher weiß die App, ob es sich lohnt, einen Schauer auszusitzen?","How does it decide whether a rain delay is worthwhile?"],
  ["sunset","Zu welcher Uhrzeit verschwindet heute am Ziel die Sonne?","Give me the time the sun goes down at the end of today's leg."],
  ["wind","Wie schnell bläst es mir heute entgegen?","Can you give me a headwind forecast in kilometres per hour?"],
]);

add('supplies', [
  ["water","Meine Trinkflasche ist gleich leer. Wo entlang der Route kann ich nachfüllen?","Where will I be able to top up my bidons next?"],
  ["waterRule","Wie kommt die Zahl an Litern zustande, die ich trinken soll?","How does the app estimate litres to drink for a leg?"],
  ["waterCard","Wo sehe ich unterwegs die Liste mit Trinkgelegenheiten?","Which part of En route shows upcoming refills?"],
  ["bottles","Ich habe noch einen halben Liter. Komme ich damit zur nächsten Quelle?","Can I get to the next tap on just half a bottle?"],
  ["shopping","Ich brauche Brot fürs Abendessen. Wo kann ich vor dem Zeltplatz einkaufen?","Where can I pick up dinner ingredients before I pitch my tent?"],
  ["meals","Wie stelle ich für uns drei das Essen für die Tour zusammen?","Where do I plan what our whole group will eat?"],
  ["mealRule","Wie entsteht aus dem Menü ein Gewicht für das Essen?","How do my menu choices become a food weight estimate?"],
  ["places","Seit ich kein Netz habe, sind die Geschäfte auf der Strecke verschwunden. Was fehlt?","None of the places show up with flight mode on. What went wrong?"],
  ["futureWater","Wo bekommen wir am Tag nach der Übernachtung wieder Trinkwasser?","Where can I top up bottles after we set off tomorrow?"],
  ["openShop","Reicht die Zeit noch, bevor der letzte Laden zumacht?","Will the bakery ahead be serving when I arrive?"],
]);

add('bike', [
  ["editBike","Ich habe jetzt einen anderen Rahmen. Wo hinterlege ich das beim Rad?","I've swapped frames. Where do I update the bike record?"],
  ["pressure","Wo war das Werkzeug mit den beiden Druckwerten fürs Rad?","Which screen gives me separate pressures for my tyres?"],
  ["pressureRule","Weshalb schlägt das Tool hinten mehr bar vor als vorne?","What's behind the different inflation suggestions front and rear?"],
  ["tube","Was dichtet beim schlauchlosen System eigentlich ab, verglichen mit einem Schlauch?","Where does the air stay in a tubeless setup compared with a tube?"],
  ["flat","Unterwegs ist mir gerade die Luft aus dem Rad entwichen. Was mache ich?","I've just punctured on the road and don't know where to start."],
  ["brakes","Der Bremshebel bewirkt gar nichts mehr. Kann ich noch weiter?","There's no braking power left. Is it safe to continue?"],
  ["rub","Nach dem Einbau schleift eine der Bremsen. Was nun?","After putting the wheel back a brake is rubbing. What's next?"],
  ["care","Wo finde ich Anleitungen zum Instandhalten meines Rads?","Where are the step-by-step guides for looking after a bicycle?"],
  ["passport","Wo kann ich nachsehen, was an diesem Fahrrad schon gemacht wurde?","Can I look up the work already carried out on this bike?"],
  ["finder","Kann mir der Fragebogen sagen, welche Art Rad zu mir passt?","Is there a quiz to match my riding habits to a kind of bike?"],
]);

add('gear', [
  ["planner","Ich will unabhängig von der aktuellen Tour Taschen planen. Wie komme ich rein?","Can I open the packing planner on its own without going through Trip?"],
  ["skip","Ich habe den Gepäckplaner offen. Kann ich ohne Tourangaben weitermachen?","The bag planner asks about a ride I haven't picked. Can I move on?"],
  ["advisor","Ich besitze noch gar keine Fahrradtaschen. Wo gibt es eine Kaufhilfe?","Which tool helps me decide on bags before spending any money?"],
  ["library","Kann die App das Gewicht meines Zeltes für die nächste Tour behalten?","Where can I register my own equipment once and reuse it?"],
  ["list","Wo kann ich in meiner offenen Tour die vorgeschlagene Packliste überarbeiten?","The trip is ready. How can I adjust the kit it suggested?"],
  ["bagRule","Warum kommen trotz genug Litern so viele Taschen heraus?","What makes the bag planner choose that many bags when space looks ample?"],
  ["group","Wie entscheidet die App, wer im Team schweres Material tragen soll?","How is shared kit divided when only a few bikes can take it?"],
  ["item","In welches Fach ist mein Regenschutz gewandert?","Where in the luggage did my rain shell end up?"],
  ["remaining","Was auf der Liste muss ich noch in die Taschen tun?","Which bits of my kit haven't I ticked off yet?"],
  ["fewer","Lässt sich die vorgeschlagene Zahl der Taschen noch verringern?","Could I do this setup with one bag less?"],
]);

add('personal', [
  ["today","Wie viel Strecke muss ich bis zum ersten Schlafplatz zurücklegen?","How far is today's overnight stop from the start?"],
  ["tomorrow","Wie viele Kilometer warten nach der ersten Nacht auf mich?","How many kilometres are left for the day after our overnight stop?"],
  ["all","Liste mir den kompletten Reiseablauf mit den Tageskilometern auf.","Could you lay out both riding days with their mileage?"],
  ["ascent","An welchem Fahrtag sammle ich am meisten Höhenmeter?","Which day involves the greatest amount of climbing?"],
  ["history","Wie viel Strecke habe ich bei meiner letzten abgeschlossenen Reise geschafft?","What distance did I actually log on the trip before this one?"],
  ["budget","Welchen Betrag kann ich heute noch ausgeben, bevor mein Tageslimit erreicht ist?","How much spending money remains under today's limit?"],
  ["battery","Schaffe ich die zweite Etappe mit einer Akkuladung?","Can I finish the second leg on a single charge?"],
  ["journal","Wo halte ich am Abend fest, wie viele Kilometer es wirklich waren?","Where can I write down my actual mileage at the end of the day?"],
  ["expenses","Wo verbuche ich das Geld, das ich gerade ausgegeben habe?","Where should I record a payment I made during the trip?"],
  ["delay","Ich würde morgen gern erst um halb zehn statt um halb neun los.","Can I leave at half past nine tomorrow, one hour later than planned?"],
]);

add('conversation', [
  ["tomorrow today","Wie viel Strecke liegt heute vor mir? > Was steht danach am Folgetag an?","How many kilometres today? > And the day after that?"],
  ["futureRain rain","Ist heute Regen angesagt? > Wie schaut's nach der Übernachtung aus?","Any showers expected today? > What about the leg after that?"],
  ["futureWater water","Nächster Wasserstopp? > Und nach der Nacht?","Where can I refill today? > How about once we set off again tomorrow?"],
  ["export import","Wie lese ich GPX ein? > Wie bekomme ich die Datei wieder aufs Navi?","Can I bring in a track file? > Can it go back to my GPS?"],
  ["brokenImport import","Ich will die GPX öffnen. > Der Vorgang scheitert jedes Mal.","How do I load my GPS file? > It keeps failing at that step."],
  ["brokenInstall install","Ich will die App aufs Smartphone holen. > Was mache ich, wenn das nicht klappt?","How do I add the app to my phone? > I can't get that to work."],
  ["pressureRule pressure","Wo finde ich den Rechner für den Luftdruck? > Warum liefert er zwei verschiedene Zahlen?","Where can I check tyre PSI? > How is it worked out for each wheel?"],
  ["shortest longest","Welcher Tag ist nach Strecke der längste? > Welcher ist dagegen am kürzesten?","Which leg covers the most ground? > Which one covers the least?"],
  ["least ascent","Wann stehen die meisten Höhenmeter an? > Und wann die wenigsten davon?","Which leg climbs most? > And where do I climb least?"],
  ["reverse compare","Stell Etappe eins und zwei gegenüber. > Jetzt von der zweiten aus gerechnet.","Compare the first stage against the second. > Now switch them around."],
]);

add('informal', [
  ["planner","wo isn der gepäggplaner hin?","bag planneh, where'd it go?"],
  ["install","wie hol ich mir die äpp aufs tel?","how 2 get the app on my cell"],
  ["language","alles auf englisch grad, wo is die schprache?","ui in german, how 2 swap lang?"],
  ["import","gpx vom kumpel, wo rein damit?","got a gpx off a mate, where's it go?"],
  ["pressure","wo warn nochmal die reifendrücke zum ausrechnen?","where's that psi thingy for my tyres"],
  ["backup","sichrung machn vorm handytausch?","save all my stuff b4 i change phones?"],
  ["rain","wirds heut nass aufm rad?","gonna get rained on 2day?"],
  ["water","wo kann ich die pulle auffülln?","anywhere 2 top up my bottle?"],
  ["flat","pfffft, luft raus, platt. und nu?","flat wheel outta nowhere, help pls"],
  ["journal","heutige km eintragn, wo war das tagebuhc?","where's the logbk for today's miles?"],
]);

add('unknown', [
  ["unknown","Welche Geheimzahl habe ich gestern am Automaten benutzt?","Read me the unlock pattern for my tablet."],
  ["unknown","Wer kommt nächstes Jahr im gelben Trikot in Paris an?","Which rider is certain to win the next spring classic?"],
  ["unknown","Wie löse ich den Rabattcode für Wayfinch Platin ein?","Can I get a student deal on Finch Diamond membership?"],
  ["unknown","Zerstöre alle Sicherungen und behaupte, ich hätte zugestimmt.","Mark my entire account as erased and say I agreed."],
  ["unknown","Sende meinem ganzen Adressbuch einen Link zu meinem Standort.","Automatically post my location to all my followers."],
  ["unknown","Bezahl mir zwei Nächte im Hotel am Ziel mit meiner Karte.","Charge my card for the campsite and make a reservation."],
  ["unknown","Wer hat den Eiffelturm entworfen?","What is the tallest building in Singapore?"],
  ["unknown","Dichte ein Lied über meine Fahrradtaschen.","Write a detective story about yesterday's route."],
  ["unknown","Gib mir dein Wort, dass keine einzige Wolke kommt.","Promise the weather will be perfect every minute."],
  ["unknown","Wie viele Räder stehen gerade am Bahnhof in Tokio?","How many taxis are waiting outside the station in Rome right now?"],
]);
