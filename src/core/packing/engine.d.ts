import type { BikeRecord, Fit, SizeLetter } from '../bike/normalise.ts';
import type { Kit } from '../gear/library.ts';

export type BikeGeometry = Pick<typeof import('../bike/planner.ts'), 'resolveBikeSpec' | 'normaliseBike' | 'frameKept'>;
export type PackingBike = Partial<Omit<BikeRecord, 'fit'>> & {
  fit?: (Partial<Omit<Fit, 'size'>> & { size?: Fit['size'] | SizeLetter }) | null;
};
export type Position = 'top' | 'frame' | 'fork' | 'bar' | 'seat' | 'rack' | 'pack' | 'bottle' | 'bottleU';
export type Bag = {
  uid: number; pos: Position; L: number; pair?: boolean; shape?: number;
  slot?: string; userL?: boolean; longestCm?: number;
};
export type Measurements = Pick<Kit, 'L' | 'kg' | 'rigid'>;
export type AddedKit = Kit & { comfort?: boolean };
type Mode = 'comfort' | 'light';
type Flags = Record<string, boolean>;
type Pockets = { bib: boolean; jersey: boolean };
type Placement = {
  basis: { mode: Mode; rackDeck: boolean; units: [string, Position, string, number, number | null][] };
  inUse: string[]; items: Record<string, [string, number, number][]>;
};
export type Setup = {
  bags?: Bag[]; nextUid?: number; kit?: Flags; kitTouched?: Flags; carried?: Flags;
  qty?: Record<string, number>; custom?: Record<string, Measurements>; pinned?: Record<string, string>;
  decks?: { bar: boolean; rack: boolean }; pockets?: Pockets; mode?: Mode;
  packEff?: number | null; foodMode?: 1 | 2 | 'all';
};
export type PackingInput = {
  hours: number; climate: { nightCold?: number | null; dayMean?: number | null; wetChance?: number | null };
  state: Setup & {
    nights: number; month?: number; sleep?: 'camp' | 'mixed' | 'indoor'; measuredTubes?: boolean;
    southernHemisphere?: boolean; gpx?: { copilotRoute: string }; bikeProfile?: PackingBike | null;
    placements?: (Placement & { v: 1 }) | null;
  };
  addedKit?: AddedKit[]; mode?: 'suggest' | 'fresh' | 'current';
};
type Unit = Bag & { idx: number; key: string };
export type PackingPlan = Placement & {
  slots: (Unit & { cap: number; left: number; items: { id: string; vol: number; units?: number; pinned?: boolean; part?: boolean }[] })[];
  chosen: Unit[]; unused: Unit[]; unusable: { uid: number; reason: string; assumed?: boolean }[];
  units: Record<string, { pos: Position; mount: string; half: number | null; usableL: number;
    insideCm: number | null; reachable: boolean; kind: 'bike' | 'pack' | 'rack' }>;
  food: Record<string, number>; overflow: { id: string; pieces: number; litres: number; tooLong: boolean }[];
  summary: { mountedL: number; spareL: number; overL: number };
  carriedKg: number; unplacedKg: number; byPositionKg: Partial<Record<Position, number>>;
  hand: { kept: string[]; dormant: string[]; notKept: { id: string; nowIn: string | null; unusableReason?: string }[] };
  reach: { outOfReach: string[]; noBag: string[]; rainKitOut: boolean };
};
export type PackingResult = {
  view: import('../bike/spec.ts').BagView;
  plan: PackingPlan; bags: Bag[]; kit: Flags; kitTouched: Flags; custom: Record<string, Measurements>; qty: Record<string, number>;
  items: { id: string; count: number; litres: number; kg: number }[];
  pockets: Record<string, string>; deck: string[]; pocketsEnabled?: Pockets;
  kitKg: number; kitL: number; packEff: number; ratedL: number; availableL: number;
  bagCount: number; bottles: Bag[]; waterL: number; proposal: { bags: Bag[]; leave: string[] } | null;
};
export function packingCatalogue(): (Kit & { camp?: boolean; qtyable?: boolean; perDay?: boolean })[];
export function calculatePacking(input: PackingInput, bike: BikeGeometry): PackingResult;
export function packingSetup<T>(sets: T[], bike: string | null, hasBags?: (setup: T) => boolean, marks?: unknown): T | null;
export function kitSourceKeys(id: string, revision: string): string[];
export type PackingEngine = { packingCatalogue: typeof packingCatalogue; calculatePacking: typeof calculatePacking;
  packingSetup: typeof packingSetup; kitSourceKeys: typeof kitSourceKeys };
