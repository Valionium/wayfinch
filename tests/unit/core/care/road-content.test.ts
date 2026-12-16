// Roadside repairs and What to carry (sub-project 12, Tasks 6 and 7): every card has every field of design 3.4, the draft's figures
// reach riders in the field they belong to, no step that could hurt a rider, a source for every card and item, and the search finds
// cards in every form of a word as it finds the plain word.
import { expect, test } from 'vitest';
import { care as germanCare } from '../../../../public/locales/de-gpx.json';
import { careDetails, fitOf } from '../../../../src/core/care/fit.ts';
import { normaliseBike } from '../../../../src/core/bike/normalise.ts';
import { searchCare } from '../../../../src/core/care/search.ts';
import { SOURCES } from '../../../../src/core/care/sources.ts';
import type { CareKey, CareValue, RoadCard } from '../../../../src/core/care/types.ts';
import { linkSegments, STEP_PARTS } from '../../../../src/core/parts/links.ts';
import { C, CARE_TASKS, CARRY, PART_LABEL, PARTS, ROAD_CARDS, STEP_VARIANTS } from '../../../../src/core/wording/en-care.ts';
import { CARRY_NAMES, ROAD_CARRY, ROAD_FIGURES, ROAD_STEP_COUNTS } from './road-figures.ts';
import type { RoadFigure } from './road-figures.ts';

const VALUES: { [K in CareKey]: readonly CareValue[K][] } = {
  brakes: ['rim', 'cable-disc', 'hydraulic-disc'], tyres: ['tubes', 'tubeless'], drive: ['chain', 'belt'], gears: ['derailleur', 'hub'],
  shifting: ['cable', 'electronic'], suspension: ['none', 'front', 'full'], ebike: ['yes', 'no'],
};
const filled = (s: unknown): boolean => typeof s === 'string' && s.trim().length > 0 && s.trim() === s;
/** The cards on a brakes part, the wheels, and the steerer, stem and bar bolts: "If unsure, a shop." (decision 5). */
const CRITICAL_CARDS = ['spoke-snapped', 'brake-rub-rim', 'brake-rub-disc', 'brake-weak-rim', 'brake-weak-disc', 'bolt-loose'];

test('[BC-ROADSIDE-DE] every roadside instruction is translated, including bike variants and linked parts', () => {
  const words: Readonly<Record<string, string>> = germanCare;
  const partsIn = (text: string, links: Parameters<typeof linkSegments>[1]) =>
    linkSegments(text, links).flatMap((piece) => typeof piece === 'string' ? [] : [piece.part]).sort();
  expect(filled(words[C.careUnsure])).toBe(true);
  for (const card of ROAD_CARDS) {
    for (const line of [card.checkFirst, card.rideOn]) expect(filled(words[line]), line).toBe(true);
    for (const [at, text] of card.steps.entries()) {
      const links = STEP_PARTS[card.id]?.[at] ?? [];
      const localized = links.map(([term, part]) => [words['care part:' + term.toLowerCase()] ?? term, part] as const);
      const variant = STEP_VARIANTS[card.id]?.[at];
      for (const line of [text, ...Object.values(variant?.words ?? {})]) {
        expect(filled(words[line]), `${card.id}: ${line}`).toBe(true);
        expect(partsIn(words[line]!, localized), line).toEqual(partsIn(line, links));
      }
    }
  }
});

test('[BC-ROAD] the draft has 12 cards, each with every field of design 3.4 filled; 3 to 7 steps; unique ids; valid parts and conditions', () => {
  expect(ROAD_CARDS.map((c) => c.id)).toEqual(Object.keys(ROAD_FIGURES));
  expect(new Set(ROAD_CARDS.map((c) => c.id)).size).toBe(12);
  for (const c of ROAD_CARDS) {
    expect(c.id, c.id).toMatch(/^[a-z]+(-[a-z]+)+$/);
    for (const text of [c.problem, c.checkFirst, c.rideOn]) expect(filled(text), `${c.id}: ${text}`).toBe(true);
    expect(PARTS, c.id).toContain(c.part);
    expect(c.steps.length, c.id).toBeGreaterThanOrEqual(3);
    expect(c.steps.length, c.id).toBeLessThanOrEqual(7);
    expect(c.steps.length, `${c.id} keeps the draft's steps`).toBe(ROAD_STEP_COUNTS[c.id]);
    for (const s of c.steps) expect(filled(s), `${c.id}: ${s}`).toBe(true);
    expect(c.carry.length, c.id).toBeGreaterThan(0);
    expect(c.words.length, c.id).toBeGreaterThan(0);
    for (const w of c.words) expect(filled(w) && w === w.toLowerCase(), `${c.id}: ${w}`).toBe(true);
    for (const [key, values] of Object.entries(c.applies)) {
      expect(Object.keys(VALUES), c.id).toContain(key);
      expect((values as string[]).length, c.id).toBeGreaterThan(0);
      for (const v of values as string[]) expect(VALUES[key as CareKey] as readonly string[], `${c.id} ${key}`).toContain(v);
    }
  }
});

test('[BC-ROAD] every card\'s carry ids exist in CARRY and match the draft; every carry item is used by a card', () => {
  const ids = CARRY.map((c) => c.id);
  for (const c of ROAD_CARDS) {
    for (const id of c.carry) expect(ids, `${c.id}: ${id}`).toContain(id);
    expect(c.carry, c.id).toEqual(ROAD_CARRY[c.id]);
  }
  for (const id of ids) expect(ROAD_CARDS.some((c) => c.carry.includes(id)), id).toBe(true);
});

test('[BC-ROAD] brakes, wheels and bolt cards are critical, no other is; the screen alone says "If unsure, a shop." and no provenance mark is in the text', () => {
  expect(ROAD_CARDS.filter((c) => c.critical).map((c) => c.id).sort()).toEqual([...CRITICAL_CARDS].sort());
  for (const c of ROAD_CARDS) {
    if (c.part === 'brakes') expect(c.critical, c.id).toBe(true);
    for (const text of [c.problem, c.checkFirst, c.rideOn, ...c.steps, ...c.words]) {
      expect(text, c.id).not.toMatch(/(^|[.!?] )If unsure, a shop./);
      expect(text, c.id).not.toMatch(/\(book|book p\.|Disagree:|no source found|\bS\d+\b/);
    }
  }
});

test('[BC-ROAD] "Ride on?" stands in for "safe to ride on": every card has an answer, and the ones that fail ask for a stop or a walk', () => {
  for (const c of ROAD_CARDS) expect(c.rideOn, c.id).toMatch(/\b(stop|walk)\b/i);
  const ebike = ROAD_CARDS.find((c) => c.id === 'ebike-no-power')!;
  expect(ebike.rideOn).toContain('Stop if the motor smells hot');
});

/** Where the draft's figure must be found: its own field of the card. */
const cardField = (c: RoadCard, fig: RoadFigure): string => {
  switch (fig.field) {
    case 'problem': return c.problem;
    case 'checkFirst': return c.checkFirst;
    case 'rideOn': return c.rideOn;
    case 'step': return c.steps[fig.index!] ?? '';
  }
};
const cardMissing = (c: RoadCard): string[] =>
  (ROAD_FIGURES[c.id] ?? []).filter((fig) => !cardField(c, fig).toLowerCase().includes(fig.text.toLowerCase())).map((fig) => `${fig.field}${fig.index ?? ''}: ${fig.text}`);

test('[BC-ROAD] every card holds each key sentence and figure of its draft row, in the field it belongs to (as PR 58 re-check R2)', () => {
  for (const c of ROAD_CARDS) {
    expect(ROAD_FIGURES[c.id], `${c.id} has no draft figures`).toBeDefined();
    expect(cardMissing(c), c.id).toEqual([]);
  }
});

test('[BC-ROAD] the figure check is pinned to its field: a figure moved to another field fails', () => {
  const card = ROAD_CARDS.find((c) => c.id === 'puncture-tube')!;
  // "Stop if the tyre has a cut or bulge" moved into the first step: its own field no longer holds it
  const moved = { ...card, rideOn: 'Fine if it holds air.', steps: card.steps.map((s, i) => (i === 0 ? `${s} Stop if the tyre has a cut or bulge.` : s)) };
  expect(cardMissing(moved)).toEqual(['rideOn: Stop if the tyre has a cut or bulge']);
  const rub = ROAD_CARDS.find((c) => c.id === 'brake-rub-rim')!;
  expect(cardMissing({ ...rub, steps: rub.steps.map((s, i) => (i === 5 ? 'Open the quick release and ride.' : s)) })).toEqual(['step5: Rim bent and still rubbing', "step5: open the brake's quick release only if you must and ride slowly", 'step5: Until you close it again, this brake works much less: ride slowly and use the other brake.']);
});

test('[BC-ROAD] nothing that could hurt a rider: no flame, solvent, penetrating oil, forcing a wheel straight, or a lever used as a tyre lever', () => {
  const hazards = /\b(flame|burn(ing|t)?|lighter|solvent|degreaser|spirit|penetrating|petrol|white spirit|straighten|hammer)\b|force (it|the|a)\b|hit (it|the) .*ground|quick.release (lever )?(as|for) (a )?(tyre )?lever/i;
  for (const c of ROAD_CARDS) for (const text of [c.problem, c.checkFirst, c.rideOn, ...c.steps, ...c.words]) expect(text, c.id).not.toMatch(hazards);
  for (const c of CARRY) expect(c.name, c.id).not.toMatch(hazards);
  // the centring screw, cut in PR 59 as unsourced (decision 6), is back with its source (care pictures redo, T10, owner's approval of
  // 9 November 2026): Park Tool's dual-pivot and linear-pull service pages
  expect(ROAD_CARDS.find((c) => c.id === 'brake-rub-rim')!.steps.join(' ')).toMatch(/centring screw/i);
  expect(SOURCES['brake-rub-rim']!.urls).toEqual(expect.arrayContaining(['https://www.parktool.com/en-us/blog/repair-help/dual-pivot-brake-service', 'https://www.parktool.com/en-us/blog/repair-help/linear-pull-brake-service']));
});

test('[BC-CARRY] the draft\'s carry items, in its order and words; the clean cloth is back (PR 59 review I3); ids start "carry-" and are unique', () => {
  expect(CARRY.map((c) => [c.id, c.name])).toEqual(CARRY_NAMES);
  expect(new Set(CARRY.map((c) => c.id)).size).toBe(CARRY.length);
  expect(CARRY.filter((c) => /cloth|rag/i.test(c.name)).map((c) => c.id)).toEqual(['carry-cloth']);
});

test('[BC-CARRY] each item\'s conditions are the draft\'s: tubes and tubeless carry a spare tube, only tubes a patch kit, only tubeless plugs and a knife, chain bikes a quick link and chain tool, e-bikes a charger', () => {
  const applies = Object.fromEntries(CARRY.map((c) => [c.id, c.applies]));
  expect(applies).toEqual({
    'carry-spare-tube': { tyres: ['tubes', 'tubeless'] }, 'carry-tyre-levers': {}, 'carry-pump': {}, 'carry-patch-kit': { tyres: ['tubes'] },
    'carry-plug-kit': { tyres: ['tubeless'] }, 'carry-knife': { tyres: ['tubeless'] }, 'carry-tyre-boot': {}, 'carry-quick-link': { drive: ['chain'] },
    'carry-chain-tool': { drive: ['chain'] }, 'carry-multi-tool': {}, 'carry-zip-ties': {}, 'carry-spoke-key': {}, 'carry-cloth': {}, 'carry-charger': { ebike: ['yes'] },
  });
});

const allText = (c: RoadCard): string[] => [c.problem, c.checkFirst, ...c.steps, c.rideOn];

test('[BC-ROAD] no card says "quick release" without "brake\'s" or "wheel\'s" before it (review of PR 59, C1)', () => {
  let seen = 0;
  for (const c of ROAD_CARDS) for (const t of allText(c)) {
    for (const m of t.matchAll(/quick release/gi)) {
      seen += 1;
      expect(t.slice(Math.max(0, m.index! - 8), m.index!), c.id + ': ' + t).toMatch(/(brake|wheel)'s $/i);
    }
  }
  expect(seen).toBeGreaterThanOrEqual(5);
});

test("[BC-ROAD] every card that opens the brake's quick release says it works much less until closed, and has a step to close it again (review of PR 59, I1)", () => {
  const opening = ROAD_CARDS.filter((c) => c.steps.some((s) => /open the brake's quick release/i.test(s)));
  expect(opening.map((c) => c.id)).toEqual(['spoke-snapped', 'brake-rub-rim']);
  for (const c of opening) {
    const i = c.steps.findIndex((s) => /open the brake's quick release/i.test(s));
    expect(c.steps[i], c.id).toContain('Until you close it again, this brake works much less: ride slowly and use the other brake.');
    expect(c.steps.at(-1), c.id).toMatch(/close the brake's quick release once the wheel is fixed./i);
  }
  const spoke = ROAD_CARDS.find((c) => c.id === 'spoke-snapped')!;
  // rim brakes only: disc riders get their own step, and no step tells everybody to open a brake release
  expect(spoke.steps.filter((s) => /quick release/i.test(s)).every((s) => /^Rim brakes:/.test(s))).toBe(true);
  // the disc brake needs no opening: the disc sits on the hub (care pictures redo, T8, owner's approval of 9 November 2026)
  expect(spoke.steps.some((s) => s.startsWith('Disc brakes: the brake needs no opening.'))).toBe(true);
});

test('[BC-ROAD] a step that wipes names a cloth the card carries; the disc card never touches the disc with fingers (review of PR 59, I3)', () => {
  const wiping = ROAD_CARDS.filter((c) => c.steps.some((s) => /\bwipe\b/i.test(s)));
  // T18 (care pictures redo, 9 November 2026): the torn tyre wipes the sealant off round the cut, so it carries the cloth too
  expect(wiping.map((c) => c.id)).toEqual(['brake-weak-rim', 'brake-weak-disc', 'tyre-torn', 'ebike-no-power']);
  for (const c of wiping) expect(c.carry, c.id).toContain('carry-cloth');
  expect(ROAD_CARDS.find((c) => c.id === 'brake-weak-disc')!.steps.join(' ')).toContain('Never touch the disc or pads with your fingers');
});

test('[BC-ROAD] bolt-loose puts the carbon warning first, and tightens only to the printed torque; no unsourced feel-based instruction (review of PR 59, I4)', () => {
  const steps = ROAD_CARDS.find((c) => c.id === 'bolt-loose')!.steps;
  const carbon = steps.findIndex((s) => /carbon/i.test(s));
  const tighten = steps.findIndex((s) => /tighten/i.test(s));
  expect(carbon).toBe(0);
  expect(carbon).toBeLessThan(tighten);
  expect(steps.join(' ')).not.toMatch(/until firm|not forced/i);
  // R1 (re-check of PR 59): the book's twist test is the check; "snug" is nowhere on the card, and the Ride on agrees with the steps
  const card = ROAD_CARDS.find((c) => c.id === 'bolt-loose')!;
  expect([card.checkFirst, ...card.steps, card.rideOn, ...card.words].join(' ')).not.toMatch(/snug/i);
  expect(card.steps[2]).toContain('until the part no longer moves in the twist test');
  expect(card.rideOn).toMatch(/^Only once the part no longer moves in the twist test\./);
  expect(card.rideOn).not.toMatch(/fine/i);
  expect(SOURCES['bolt-loose']!.note).toMatch(/p\. 40.*twist test|twist test.*p\. 40/);
  expect(SOURCES['bolt-loose']!.note).not.toMatch(/snug/i);
  expect(ROAD_CARDS.find((c) => c.id === 'brake-rub-rim')!.steps.join(' ')).not.toMatch(/mounting bolt|loosen/i);
});

test("[BC-ROAD] a tubeless tyre's spare tube needs the whole tubeless valve out, not only its core (review of PR 59, I2)", () => {
  const steps = ROAD_CARDS.find((c) => c.id === 'puncture-tubeless')!.steps.join(' ');
  // T5 (care pictures redo, the owner's approval of 9 November 2026): the valve and any metal-tipped plug come out first
  expect(steps).toContain('take out the tubeless valve');
  expect(steps).toContain('any plug with a metal tip');
  expect(steps).not.toMatch(/valve core/i);
});

test("[BC-ROAD] the torn-tyre card is hidden on tubular bikes, and each fitted card's carry items all fit the same bike (review of PR 59, M2)", () => {
  const tyres = ['unknown', 'tubes', 'tubeless', 'other'];
  const drives = ['unknown', 'derailleur', 'chain-hub', 'belt'];
  let checked = 0;
  for (const t of tyres) for (const d of drives) for (const ebike of [null, true, false]) for (const brakes of ['unknown', 'rim', 'hydraulic-disc', 'other']) {
    const details = careDetails(normaliseBike({ id: 'b1', tyres: t, drive: d, brakes, ...(ebike === null ? {} : { look: { colour: null, bars: null, ebike } }) }));
    const fits = (applies: RoadCard['applies']) => fitOf(applies, details).show;
    if (t === 'other') expect(ROAD_CARDS.filter((c) => fits(c.applies)).map((c) => c.id)).not.toContain('tyre-torn');
    for (const c of ROAD_CARDS.filter((x) => fits(x.applies))) {
      for (const id of c.carry) { expect(fits(CARRY.find((x) => x.id === id)!.applies), c.id + ' ' + id + ' ' + t + ' ' + d).toBe(true); checked += 1; }
    }
  }
  expect(checked).toBeGreaterThan(1000);
});

test('[BC-ROAD] brake-rub-rim checks the pad against the tyre before it says to ride on (re-check of PR 59, R4)', () => {
  const steps = ROAD_CARDS.find((c) => c.id === 'brake-rub-rim')!.steps;
  const tyre = steps.findIndex((s) => /pad is not touching the tyre/i.test(s));
  const ride = steps.findIndex((s) => /ride on/i.test(s));
  expect(tyre).toBeGreaterThanOrEqual(0);
  expect(tyre).toBeLessThan(ride);
});

test('[BC-ROAD] the spoke card names the brake\'s release "(on rim brakes)" and has no "small lever" aside (R3); each ruled sentence has its page in the sources note (R5)', () => {
  const spoke = ROAD_CARDS.find((c) => c.id === 'spoke-snapped')!;
  expect(spoke.steps.join(' ')).toContain("the brake's quick release (on rim brakes)");
  expect(ROAD_CARDS.map((c) => allText(c).join(' ')).join(' ')).not.toMatch(/small lever/i);
  expect(SOURCES['brake-weak-disc']!.note).toMatch(/fingers.*p\. 120|p\. 120.*fingers/);
  expect(SOURCES['spoke-snapped']!.note).toMatch(/disc/i);
});

test('[BC-ROAD] "snug" appears nowhere in the care content: no card, task, carry item or screen string leaves a bolt only snug; the disc caliper goes to its printed torque (coordinator, 7 Nov)', () => {
  const everything = [
    ...ROAD_CARDS.flatMap((c) => [c.problem, c.checkFirst, c.rideOn, ...c.steps, ...c.words]),
    ...CARE_TASKS.flatMap((t) => [t.name, t.signs, t.tools, t.why ?? '', t.note ?? '', ...t.steps, ...t.words]),
    ...CARRY.map((c) => c.name), ...Object.values(C).filter((v): v is string => typeof v === 'string'),
  ];
  expect(everything.length).toBeGreaterThan(200);
  for (const text of everything) expect(text).not.toMatch(/snug/i);
  const disc = ROAD_CARDS.find((c) => c.id === 'brake-rub-disc')!;
  expect(disc.steps[2]).toBe('Loosen both caliper bolts a little, squeeze the lever and hold it, then tighten the bolts to the torque printed on the caliper. Without a torque wrench, tighten them evenly until the caliper no longer moves. Test the brake before riding.');
});

test('[BC-ROAD] every card and carry item has a sources entry (a link or a note); the entries are the tasks, the cards and the items, nothing else', () => {
  for (const id of [...ROAD_CARDS.map((c) => c.id), ...CARRY.map((c) => c.id)]) {
    const entry = SOURCES[id];
    expect(entry, id).toBeDefined();
    expect(entry!.urls.length > 0 || filled(entry!.note), id).toBe(true);
    for (const url of entry!.urls) expect(url, id).toMatch(/^https:\/\/[^\s]+$/);
  }
  expect(Object.keys(SOURCES).sort()).toEqual([...CARE_TASKS.map((t) => t.id), ...ROAD_CARDS.map((c) => c.id), ...CARRY.map((c) => c.id)].sort());
});

// ---- search ----
const text = (c: RoadCard): string[] => [c.problem, PART_LABEL[c.part], ...c.words];
const find = (q: string): string[] => searchCare(q, ROAD_CARDS, text).map((c) => c.id);

test('[BC-ROAD-SEARCH] "puncture" finds both puncture cards, and nothing else; the cards\' words find them', () => {
  expect(find('puncture')).toEqual(['puncture-tube', 'puncture-tubeless']);
  expect(find('flat')).toEqual(['puncture-tube', 'puncture-tubeless']);
  expect(find('snapped')).toContain('chain-broken');
  expect(find('rattle')).toEqual(['bolt-loose']);
  expect(find('hissing')).toEqual(['puncture-tubeless']);
  expect(find('zzz')).toEqual([]);
});

test('[BC-ROAD-SEARCH] "no brakes" lists the brake-failure cards first, in the content\'s order, and not the rubbing card that only has "noisy" (review of PR 59, M3)', () => {
  expect(find('no brakes')).toEqual(['brake-weak-rim', 'brake-weak-disc']);
  expect(find('no brake')).toEqual(['brake-weak-rim', 'brake-weak-disc']);
  // a short word still finds by its start when it is the one being typed
  expect(find('noi')).toContain('brake-rub-disc');
  expect(find('no')).toContain('brake-weak-rim');
  expect(find('brakes')[0]).toBe('brake-rub-rim');
});

test('[BC-ROAD-SEARCH] filler words ("is", "my", "a", "the") are skipped: "brake is rubbing", "my chain broke", "tyre is flat" (re-check of PR 59, R6)', () => {
  const pairs: [string, string][] = [['brake is rubbing', 'brake rubbing'], ['my chain broke', 'chain broke'], ['tyre is flat', 'tyre flat'], ['a flat', 'flat'], ['the spoke is broken', 'spoke broken']];
  for (const [q, plain] of pairs) {
    expect(find(plain).length, plain).toBeGreaterThan(0);
    expect(find(q), q).toEqual(find(plain));
  }
});

test('[BC-ROAD-SEARCH] every form of a word finds what its plain word finds on the cards (review of PR 58, R1)', () => {
  const pairs: [string, string][] = [
    ['punctures', 'puncture'], ['Punctured', 'puncture'], ['  PUNCTURE ', 'puncture'], ['puncturé', 'puncture'], ['flats', 'flat'], ['flatted', 'flat'],
    ['rubbing', 'rub'], ['rubbed', 'rub'], ['rubs', 'rub'], ['skipping', 'skip'], ['skips', 'skip'], ['slips', 'slip'], ['slipping', 'slip'],
    ['spokes', 'spoke'], ['batteries', 'battery'], ['brakes', 'brake'], ['jumping', 'jump'], ['jumps', 'jump'], ['fading', 'fade'], ['fades', 'fade'],
    ['leaking', 'leak'], ['leaks', 'leak'], ['bulging', 'bulge'], ['bulges', 'bulge'], ['tubes', 'tube'], ['patches', 'patch'], ['patching', 'patch'],
    ['rattling', 'rattle'], ['rattles', 'rattle'], ['hissing', 'hiss'], ['plugs', 'plug'], ['plugged', 'plug'], ['bolts', 'bolt'], ['cuts', 'cut'],
  ];
  for (const [form, base] of pairs) {
    expect(find(base).length, `${base} finds a card (two empty results prove nothing)`).toBeGreaterThan(0);
    expect(find(form), `${form} / ${base}`).toEqual(find(base));
  }
  // and not more: a short stem never start-matches
  expect(find('spring')).toEqual([]);
  expect(find('shoes')).toEqual([]);
});
