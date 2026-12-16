// How a bike is built (design of 14 November 2026): the page's words, in its own chunk, never the first screen's. Each part's short name
// (the guide's parts keep theirs, the bike view's PART_SHORT, here as a copy a test keeps equal: importing it would add a chunk to the
// first screen's list), the descriptions in en-learn-parts.json, the list's headings, the build's steps and
// how their parts attach. Under the banned-words test (tests/unit/core/parts/learn.test.ts).
import type { LearnGroup, LearnId, LearnKind, LearnStep, LearnTag, StepLine } from '../parts/learn.ts';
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

/** How a step's parts attach, one short line. */
export const STEP_LINES: Readonly<Record<StepLine, string>> = {
  frame: 'The frame comes first because it holds the bike together.',
  fork: 'The fork turns inside the head tube on a set of bearings called the headset.',
  'fork-suspension': 'The suspension fork turns inside the head tube on a set of bearings called the headset.',
  'wheels-thru': 'A thru-axle runs through each hub to hold the wheel in place.',
  'wheels-qr': 'A quick release through each hub clamps the wheel in place.',
  'wheels-nuts': 'Nuts on the axles hold the wheels in place.',
  'wheels-thru-nuts': 'A thru-axle holds the front wheel, while axle nuts secure the rear wheel with its hub gears.',
  'wheels-qr-nuts': 'A quick release holds the front wheel, while axle nuts secure the rear wheel with its hub gears.',
  'drive-derailleur': 'The chain runs from the chainring to the rear gears through a derailleur attached to the hanger.',
  'drive-two': 'The chain links the chainrings to the rear gears, with a derailleur at each end to shift it.',
  'drive-hub': 'The chain links the front chainring to a single sprocket on the hub gears.',
  'drive-belt': 'The belt passes through a gap in the frame and connects the front ring to the hub gears.',
  'drive-chain': 'On a single speed the chain links the chainring to one sprocket on the rear wheel.',
  'brakes-disc': 'Each caliper bolts to the frame or fork beside a disc on the wheel hub.',
  'brakes-rim': 'Each rim brake attaches to the fork or frame so its pads can grip the rim.',
  'cockpit-drop': 'The stem holds the curved bar, with tape for grip and shifters built into the brake levers.',
  'cockpit-flat': 'The stem holds the bar, with grips at the ends and shifters within reach.',
  'cockpit-drop-plain': 'The stem holds the curved bar, with brake levers attached and tape for grip.',
  'cockpit-flat-plain': 'The stem holds the bar, with grips at the ends and brake levers within reach.',
  saddle: 'The seat clamp holds the seatpost in the frame, and the saddle sits on top.',
  'ebike-cranks': 'The motor holds the cranks, the battery sits on the down tube and the display clips onto the bar.',
  'ebike-hub': 'The motor sits in a wheel hub, the battery on the down tube and the display on the bar.',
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
