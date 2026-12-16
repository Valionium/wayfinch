// How a bike is built (design of 14 November 2026): the page's words, in its own chunk, never the first screen's. Each part's short name
// (the guide's parts keep theirs, the bike view's PART_SHORT, here as a copy a test keeps equal: importing it would add a chunk to the
// first screen's list), the descriptions in en-learn-parts.json, the list's headings, the build's steps and
// how their parts attach. Under the banned-words test (tests/unit/core/parts/learn.test.ts).
import type { LearnGroup, LearnId, LearnKind, LearnStep, LearnTag } from '../parts/learn.ts';
import { TAG_WORDS } from './en-parts.ts';

const NAMES: Readonly<Record<LearnId, string>> = {
  frame: 'Frame', fork: 'Fork', headset: 'Headset', stem: 'Stem', handlebar: 'Handlebar', seatpost: 'Seatpost',
  wheel: 'Wheel', hub: 'Hub', 'wheel-qr': 'Wheel quick release', 'thru-axle': 'Thru-axle', spokes: 'Spokes', rim: 'Rim', dropouts: 'Dropouts',
  tyre: 'Tyre', bead: 'Tyre bead', tube: 'Inner tube', valve: 'Valve', 'tubeless-valve': 'Tubeless valve',
  'brake-lever': 'Brake lever', 'rim-brake': 'Rim brake', pads: 'Brake pads', 'brake-qr': 'Brake quick release', barrel: 'Barrel adjuster',
  caliper: 'Disc caliper', disc: 'Brake disc', 'pad-adjuster': 'Pad adjuster',
  chain: 'Chain', 'quick-link': 'Quick link', chainring: 'Chainring', cassette: 'Rear gears', derailleur: 'Rear derailleur',
  hanger: 'Derailleur hanger', 'gear-cable': 'Gear cable', 'hub-gears': 'Hub gears',
  battery: 'Battery', display: 'Display', stanchions: 'Fork legs',
  'head-tube': 'Head tube', 'top-tube': 'Top tube', 'down-tube': 'Down tube', 'seat-tube': 'Seat tube', chainstay: 'Chainstay',
  seatstay: 'Seatstay', shock: 'Rear shock', 'bottom-bracket': 'Bottom bracket', crank: 'Crank', pedal: 'Pedal',
  'front-derailleur': 'Front derailleur', belt: 'Belt', 'brake-cable': 'Brake cable or hose', shifter: 'Shifter', grips: 'Grips',
  'bar-tape': 'Bar tape', 'seat-clamp': 'Seat clamp', saddle: 'Saddle', motor: 'Motor',
};

/** A part's short name, for its label, its button and its heading. */
export const nameOf = (id: LearnId): string => NAMES[id];

const MORE_TAGS: Readonly<Record<Exclude<LearnTag, keyof typeof TAG_WORDS>, string>> = {
  'two-rings': 'two or three chainrings', 'full-suspension': 'full suspension', belt: 'a belt drive', 'drop-bars': 'drop bars', 'flat-bars': 'flat or upright bars',
};
export const tagWords = (tag: LearnTag): string => (MORE_TAGS as Record<string, string>)[tag] ?? TAG_WORDS[tag as keyof typeof TAG_WORDS];

export const GROUP_NAMES: Readonly<Record<LearnGroup, string>> = {
  frame: 'Frame and fork', wheels: 'Wheels', drive: 'Drivetrain', brakes: 'Brakes', cockpit: 'Cockpit', saddle: 'Saddle', ebike: 'E-bike',
};

export const STEP_NAMES: Readonly<Record<LearnStep, string>> = {
  frame: 'Frame', fork: 'Fork and headset', wheels: 'Wheels', drive: 'Drivetrain', brakes: 'Brakes', cockpit: 'Cockpit',
  saddle: 'Saddle and seatpost', ebike: 'Motor, battery and display',
};

export const KIND_NAMES: Readonly<Record<LearnKind, string>> = {
  road: 'Road', gravel: 'Gravel', touring: 'Touring', city: 'City', mtb: 'Mountain hardtail', full: 'Mountain full suspension', fat: 'Fat',
  ebike: 'E-bike',
};

export const LN = {
  title: 'How a bike is built',
  intro: 'Tap any part to see what it is and what it connects to.',
  yourBike: 'Your bike',
  kinds: 'Bike to show',
  modes: 'Way to learn',
  explore: 'Explore',
  build: 'Build-up',
  // How it works (design of 14 Nov 2026): the switch's name and what shows if its chunk can't be loaded; its own words are en-works.ts's
  works: 'How it works',
  partLesson: 'Open the matching lesson',
  backPart: 'Back to the selected part',
  worksFailed: 'How it works couldn\'t be opened.',
  worksRetry: 'Try again',
  stepNumber: (n: number, of: number) => `Step ${n} of ${of}`,
  step: (n: number, of: number, name: string) => `${LN.stepNumber(n, of)}: ${name}`,
  back: 'Back',
  next: 'Next',
  again: 'Start again',
  built: 'Your bike is complete.',
  stepParts: 'Parts in this step',
  add: 'Add your bike',
  // A bike always has brakes and gears (review of PR 127/128, I2 and I3): what the page shows for an answer not given, said plainly.
  showsBrakes: (why: 'unset' | 'other') => (why === 'unset'
    ? 'Your bike\'s brakes aren\'t set, so this shows disc brakes.'
    : 'Your bike\'s brakes are set as Other (a coaster or drum brake, say); this shows disc brakes.'),
  showsDrive: 'Your bike\'s gears aren\'t set, so this shows derailleur gears.',
  setThem: 'Set them in Bike details',
  single: 'Your bike has one gear, a single speed: nothing to shift.',
  list: 'Bike parts',
  find: 'Find a part',
  clear: 'Clear search',
  expand: 'Expand all',
  collapse: 'Collapse all',
  none: 'No parts found on this bike.',
  results: (n: number) => n === 1 ? '1 part' : `${n} parts`,
  close: 'Close part details',
  labels: 'Labels',
  unavailable: 'Part descriptions couldn’t load.',
  connects: 'Connects to',
  onlyOn: (tag: string) => `Only on bikes with ${tag}.`,
  tapHint: 'Tap a part to see what it does.',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  whole: 'Whole bike',
  zoomHint: 'Zoom in to separate nearby labels.',
  zoomGroup: 'Zoom the drawing',
  drawing: (bike: string, picked: string | null, zoomed: boolean) =>
    `${bike}.${picked ? ` Marked: ${picked}.` : ''}${zoomed ? ' Zoomed in.' : ''}`,
  typical: (kind: string) => `A typical ${kind.toLowerCase()} bike`,
  said: (name: string, first: string) => `${name}: ${first}`,
};
