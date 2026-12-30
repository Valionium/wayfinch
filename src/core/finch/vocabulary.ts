// Static bilingual terms travel with Finch’s offline dictionary. They are
// literal substrings. Grammar and capture groups stay in the code.
const words = {
  weather: 'regen|schauer|wetter|gewitter|rain|storm|weather|showers',
  bags: 'tasch|gepack|rucksack|bag|luggage|pannier|packliste',
  water: 'wasser|auffull|trink|water|refill|bottle',
  plan: 'etappen|gesamt|ganze tour|whole trip|overview|uberblick|all stages',
  ride: 'kilomet|distanz|hohen|anstieg|ankunft|ankomm|ziel|etappe|lange|tempo|dauer|fahrzeit|distance|climb|ascent|arrival|arrive|long|ride|stage|pace',
  stage: 'etappe|fahrtag|stage|riding day',
  other: 'heute|morgen|today|tomorrow|berechn|calculat|bearbeit|edit |gpx|journal|last trip|last ride|last tour|letzte tour|letzten tour|ruckblick|startzeit|start time',
  ascent: 'hoehenmeter|hohenmeter|bergauf|anstieg|climb|ascent|elevation|hohengewinn',
  low: 'kurzest|kuerzest|wenigst|geringst|shortest|least|fewest',
  high: 'langst|laengst|weitest|meist|anstrengendst|longest|farthest|furthest|most|hardest',
  distance: 'kilomet|km|distance|strecke|weitest|farthest|furthest',
  time: 'zeit|dauer|dauert|stunde|anstrengend|time|hour|takes|hardest|sattel|saddle',
  trouble: 'no weather|klappt nicht|geht nicht|geht das nicht|funktioniert nicht|fehlt|fehlen|fehler|failed|is missing|not working',
  app: 'bremse|brake|rain risk|regenrisiko|regenwahrscheinlichkeit|warten|wait |group gear|gruppengepäck|where|journal|estimate|planer|planner|advisor|beratung|kaufen|buy |gpx|öffnen|bearbeiten|anzeigen|aktualisier|find|einstell|karte|card|open|edit|update|refresh|change|set |plan |planen|eintragen|laden|show|tool|funktioniert|berechn|calculat|how does|reichweite',
};
export function mentions(text: string, key: keyof typeof words) {
  return words[key].split('|').some(term => text.includes(term));
}

export const problem = (lower: string) => mentions(lower, 'trouble') || /doesn.t work|won.t work/.test(lower);

// Keep the gate beside its vocabulary so the panel can skip downloading and
// indexing the manuals for a ride question. Follow-ups may need the last entry.
export function needsReference(input: string, topic: string) {
  const lower = input.toLowerCase();
  return topic === 'help' || problem(lower) || mentions(lower, 'app') || /^(wo |wieso|warum|wann wird)/.test(lower);
}
