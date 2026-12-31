// Static bilingual terms travel with Finch’s offline dictionary. They are
// literal substrings. Grammar and capture groups stay in the code.
const words = {
  history: 'letzte tour|letzten tour|letzte radreise|letzten radreise|letzter tour|letzten ausflug|letzte fahrt|letzten fahrt|letzte reise|letzten reise|vorherigen tour|ruckblick|last ride|last trip|last tour|last journey|previous ride|previous trip|recent bike trip|recap|history',
  weather: 'waterproofs| regen| regn|reegn|schauer|schietwetter|niedersch|nass|wetter|gewitter| rain|storm|weather|showers|shwrs|wet | be wet|drizzle|precipitation|ranin',
  bags: 'tasch|gepack|rucksack| bag|luggage|pannier|packliste',
  water: 'wasser|wassr|waser|auffull|nachfullstation|nachfullstopp|brunnen|trink|water|watr|drinking wter|waater|refill|fill up|top up my bottle|bottle|next tap',
  plan: 'etappen|gesamt|ganze tour|whole trip|overview|uberblick|all stages|both stages|planned stages|tagesstrecken|alle stages|daily stages|all riding days',
  ride: 'kilomet|distanz|hohen|wie lang|anstieg|ankunft|ankomm|ziel|etappe|lange|tempo|dauer|fahrzeit|distance|climb|ascent|arrival|arrive| long| ride|stage|pace',
  stage: 'etappe|fahrtag|stage|riding day',
  other: 'heute|morgen|today|tomorrow|berechn|calculat|bearbeit|edit |gpx|journal|last trip|last ride|last tour|letzte tour|letzten tour|ruckblick|startzeit|start time',
  ascent: 'hoehenmeter|hohenmeter|bergauf|anstieg|climb|ascent|elevation|hohengewinn|steigleistung|uphill|vertical|hilliest|klettern|bergigste',
  low: 'kurzest|kuerzest|wenigst|geringst|shortest|least|fewest',
  high: 'grosst|hochst|greatest|highest|hilliest|bergigste|langst|laengst|weitest|meist|anstrengendst|longest|farthest|furthest|most|hardest',
  distance: 'kilomet|km|distance|mileage|route|strecke|distanz|entfernung|weitest|farthest|furthest',
  time: 'zeit|dauer|dauert|stunde|anstrengend|time|hour|takes|hardest|sattel|saddle',
  trouble: 'fehlschl|bricht ab|import stops|fails|nicht geklappt|no weather|klappt nicht|geht nicht|geht das nicht|funktioniert nicht|fehlt|fehlen|fehler|failed|is missing|not working',
  app: 'bremse|brake|rain risk|regenrisiko|regenwahrscheinlichkeit|warten|wait |group gear|gruppengepäck|where|journal|estimate|planer|planner|advisor|beratung|kaufen|buy |gpx|öffnen|bearbeiten|anzeigen|aktualisier|find|einstell|karte|card|open|edit|update|refresh|change|set |plan |planen|eintragen|laden|show|tool|funktioniert|berechn|calculat|how does|reichweite',
};
export function mentions(text: string, key: keyof typeof words) {
  const phrase = ' ' + text;
  return words[key].split('|').some(term => phrase.includes(term));
}

export const problem = (lower: string) => mentions(lower, 'trouble') || /doesn.t work|didn.t work|won.t work/.test(lower);

// Keep the gate beside its vocabulary so the panel can skip downloading and
// indexing the manuals for a ride question. Follow-ups may need the last entry.
export function needsReference(input: string, topic: string) {
  const lower = input.toLowerCase();
  return topic === 'help' || problem(lower) || mentions(lower, 'app') || /^(wo |wieso|warum|wann wird)/.test(lower);
}
