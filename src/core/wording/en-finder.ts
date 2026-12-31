// The Bike finder's words (design of 14 November 2026), in its own chunk: neither the first screen nor the Tools chunk carries them (the
// card's two lines are in en-finder-link.ts). Types only, never brands, models or prices. Short on purpose: the chunk has a share of the lazy
// total. Under the banned-words test (tests/unit/core/finder/rank.test.ts).
import type { AnswerKey, FinderType, Question, QUESTIONS } from '../finder/rank.ts';
import resultDetails from './en-finder-details.json';

export const FN_QUESTIONS_LEFT = { one: '1 question left.', many: '%1 questions left.' } as const;

export const FN = {
  title: 'Find a bike type',
  intro: 'Five questions, then the bike types that fit and what to look for. Types only, never brands or models.',
  show: 'Show bike types',
  left: (n: number): string => (n === 1 ? FN_QUESTIONS_LEFT.one : FN_QUESTIONS_LEFT.many.replace('%1', String(n))),
  updated: 'The bike types are updated for your answers.',
  again: 'Start again',
  results: 'Bike types for your answers',
  order: 'Best fit first.',
  why: 'Why it fits',
  mind: 'Keep in mind:',
  look: 'Look for',
  detailsLoading: 'Loading bike details…',
  detailsFailed: "The bike details couldn't be opened.",
  retry: 'Try again',
  learn: 'See its parts in How a bike is built',
  frame: 'Frame size: check each maker\'s size chart.',
  add: 'Add your bike in Bike details',
  addAfter: 'once you have one.',
};

export const FN_QUESTIONS: Readonly<Record<Question, string>> = {
  rides: 'What will you mostly ride?',
  ground: 'On what ground?',
  carry: 'How much will you carry?',
  pace: 'Speed or comfort?',
  motor: 'Would you like a motor (an e-bike)?',
};

export const FN_ANSWERS: { readonly [Q in Question]: Readonly<Record<(typeof QUESTIONS)[Q][number], string>> } = {
  rides: { day: 'Day rides for fun or fitness', commute: 'Commuting and errands', touring: 'Touring with a rack and panniers', bikepacking: 'Bikepacking off-road' },
  ground: { paved: 'Paved roads', mixed: 'Paved and gravel', gravel: 'Gravel and easy trails', trails: 'Rough trails', soft: 'Sand or snow' },
  carry: { little: 'Little: a phone, a jacket', day: 'A day\'s kit', days: 'Kit for several days' },
  pace: { speed: 'Speed first', balance: 'A balance', comfort: 'Comfort first' },
  motor: { yes: 'Yes', no: 'No', unsure: 'Not sure' },
};

export const FN_TYPES: Readonly<Record<FinderType, string>> = {
  road: 'Road bike', gravel: 'Gravel bike', touring: 'Touring bike', city: 'City bike', mtb: 'Mountain bike, hardtail',
  full: 'Mountain bike, full suspension', fat: 'Fat bike', ebike: 'E-bike',
};

const NIMBLE = 'Little to carry keeps it light and nimble.';
const RACK_DAY = 'A rack takes a day\'s kit.';
const WIDE_MIXED = 'Wide tyres handle paved and gravel roads.';
const PAVED = 'Rolls well on paved roads.';
const GRAVEL = 'Handles gravel and easy trails.';
const DAYS = 'Room for kit for several days.';
const BALANCE = 'A good balance of speed and comfort.';

/** The line of a ground that needs its own type, for that type when only the ground speaks for it (review of PR 158, C1 and C2). */
export const FN_NEED: Readonly<Record<string, string>> = {
  'need:trails': 'Wide, knobbly tyres and suspension keep control on rocks and roots.',
  'need:soft': 'Its tyres run at low pressure, so they float where others sink.',
};

// The remaining questions can share their explanations with the answer labels.
export const FN_FIT = {
  'ground:paved': {
    road: 'Narrow tyres roll fast on paved roads.', gravel: PAVED, touring: PAVED, city: 'Made for paved streets and paths.', ebike: PAVED,
  },
  'ground:mixed': {
    gravel: 'Made for paved and gravel roads alike.', touring: WIDE_MIXED, city: 'Copes with smooth gravel paths.',
    mtb: GRAVEL, ebike: WIDE_MIXED,
  },
  'ground:gravel': {
    gravel: 'Made for gravel and easy trails.', touring: GRAVEL, mtb: GRAVEL, full: GRAVEL,
  },
  'ground:trails': {
    mtb: 'Made for trails: grippy tyres and a suspension fork.', full: 'Made for rough trails: suspension front and back.',
    fat: 'Very wide tyres grip on rough trails.',
  },
  'ground:soft': { mtb: 'Wide tyres help on firm sand and snow.', fat: 'Made for sand and snow: very wide tyres.' },
  'carry:little': { road: NIMBLE, city: 'A basket or rack takes what you carry.', mtb: NIMBLE, full: NIMBLE },
  'carry:day': { gravel: 'Bags on its mounts take a day\'s kit.', touring: RACK_DAY, city: RACK_DAY, ebike: RACK_DAY },
  'carry:days': {
    gravel: DAYS, touring: 'Carries kit for days on front and rear racks.', mtb: DAYS, fat: DAYS, ebike: 'The motor helps carry kit for days.',
  },
  'pace:speed': { road: 'Built for speed.', gravel: 'Quick, with drop bars.' },
  'pace:balance': {
    road: BALANCE, gravel: BALANCE, touring: BALANCE, city: BALANCE, mtb: BALANCE, ebike: BALANCE,
  },
  'pace:comfort': {
    gravel: 'Wide tyres smooth the bumps.', touring: 'Comfortable over long days.', city: 'Upright and relaxed.',
    mtb: 'A suspension fork smooths the bumps.', full: 'Suspension front and back: the most comfortable on bumps.',
    fat: 'Big soft tyres smooth the bumps.', ebike: 'Upright, and the motor takes the hills.',
  },
  'motor:yes': { ebike: 'You want a motor: it helps on hills, with loads and into the wind.' },
  'motor:unsure': { ebike: 'A test ride shows what a motor adds.' },
} satisfies Partial<Record<AnswerKey, Partial<Record<FinderType, string>>>>;

/**
 * Why a type fits, for each answer that counts for it (every positive point in the table has its line). A line for an answer other than the
 * ground never names a ground, so it never disagrees with the rider's (review of PR 158, M1).
 */
export const FN_WHY: Readonly<Record<AnswerKey, Partial<Record<FinderType, string>>>> = {
  'rides:day': {
    road: 'Light and quick for day rides.', gravel: 'Quick and fun on day rides.', city: 'Relaxed for an easy day out.',
    mtb: 'Fun and sturdy for day rides.', full: 'Fun and sturdy for day rides.', ebike: 'Longer day rides with less effort.',
  },
  'rides:commute': {
    road: 'Quick for commuting.', gravel: 'Quick for commuting.', touring: 'Sturdy for daily commuting.',
    city: 'Built for commuting: upright, often with mudguards, a rack and lights.', ebike: 'The motor takes the effort out of commuting.',
  },
  'rides:touring': {
    gravel: 'Can tour with a rack, where it has the mounts.', touring: 'Built for touring with a rack and panniers.',
    mtb: 'Strong enough to tour; some have rack mounts.', ebike: 'The motor helps with a loaded bike.',
  },
  'rides:bikepacking': {
    gravel: 'Room for a frame bag, a seat pack and a bar bag.', touring: 'Sturdy enough for bikepacking with bags.',
    mtb: 'Strong and sturdy for bikepacking.', full: 'Comfortable on long bikepacking days.', fat: 'Sturdy for bikepacking, with room for bags.',
  },
  ...FN_FIT,
};

/** The one Keep in mind line: the answer that counts most against a listed type (every negative point in the table has its line). */
export const FN_MIND: Readonly<Record<AnswerKey, string>> = resultDetails.mind;

/** Each line's label, by its key in lookFor (rank.ts). */
export const FN_LOOK_LABEL = {
  tyres: 'Tyres', mounts: 'Mounts', mountsDays: 'Mounts', gears: 'Gears', brakes: 'Brakes', suspension: 'Suspension', motor: 'Motor', motorToo: 'Motor',
} as const;

export type LookWords = { tyres: string; mounts: string; mountsDays: string; gears: string; brakes: string; suspension?: string; motor?: string; motorToo?: string };

/** What to look for on each type. Tyre widths in mm (and inches where riders meet them so); no models or brands. */
export const FN_LOOK: Readonly<Record<FinderType, LookWords>> = resultDetails.look;

/** With a motor wanted, every other type says it is also made with one. */
export const FN_MOTOR_TOO = 'This type is also made with a motor.';
