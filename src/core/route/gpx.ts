// GPX reading, ported from Load Check's parseGPX (spec section 7.1): tracks first, routes as a fallback, heights only
// when they are plausible, a new section at every segment, and Load Check's limits of 20 MB, 200,000 points and 500
// sections. The XML parser is injected, so this file needs no DOM: the app passes DOMParser, the tests jsdom.
import { W } from '../wording/en.ts';
import { RF } from '../wording/en-route-file.ts';
import type { GpxStop } from '../types.ts';
import { MAX_STOP_NAME, MAX_STOPS } from './personal-stops.ts';

/** One point as the file gives it. `break` marks the first point of a new section: no distance is counted into it. */
export type RawPoint = { lat: number; lon: number; ele: number | null; break?: true };

/** The little of the DOM that parseGpx reads. A browser Document or a jsdom Document satisfies it. */
export type XmlElementLike = {
  localName: string;
  namespaceURI?: string | null;
  textContent: string | null;
  children: ArrayLike<XmlElementLike>;
  getAttribute(name: string): string | null;
};
export type XmlDocLike = { children: ArrayLike<XmlElementLike>; querySelector(selector: string): unknown };

export type GpxErrorReason = 'too-large' | 'too-many-points' | 'too-many-sections' | 'unreadable' | 'too-long';
/** A file refused with the reason, in words the rider can act on. */
export class GpxError extends Error {
  reason: GpxErrorReason;
  constructor(reason: GpxErrorReason, message: string) {
    super(message);
    this.reason = reason;
    this.name = 'GpxError';
  }
}

export const GPX_MAX_BYTES = 20 * 1024 * 1024;
export const GPX_MAX_POINTS = 200_000;
export const GPX_MAX_SECTIONS = 500;

const MIN_ELE = -500;
const MAX_ELE = 10_000;

// Follow the GPX tree one level at a time. Extensions may use the same local names
// (even the same namespace) without contributing points, heights or labels.
function* children(parent: XmlElementLike, name: string): Generator<XmlElementLike, void> {
  const list = parent.children;
  for (let i = 0; i < list.length; i++) {
    const child = list[i]!;
    if (child.localName === name && child.namespaceURI === parent.namespaceURI) yield child;
  }
}

function field(parent: XmlElementLike, name: string): string {
  for (const child of children(parent, name)) return (child.textContent ?? '').trim();
  return '';
}

// The storage limits are UTF-16 lengths. Avoid splitting the last non-BMP character.
export const clipGpxName = (name: string, limit: number): string => name.slice(0, limit).replace(/[\uD800-\uDBFF]$/u, '');

function byteLength(text: string): number {
  // UTF-8 takes at least one byte per character and at most three per UTF-16 unit.
  if (text.length > GPX_MAX_BYTES) return text.length;
  if (text.length * 3 <= GPX_MAX_BYTES) return text.length * 3;
  return new TextEncoder().encode(text).length;
}

function decimal(text: string | null): number {
  // Keep accepting scientific notation from exporters, never JS integer prefixes such as 0x.
  const value = text?.trim();
  return value && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) ? Number(value) : NaN;
}

function coordinates(n: XmlElementLike): { lat: number; lon: number } | null {
  const lat = decimal(n.getAttribute('lat'));
  const lon = decimal(n.getAttribute('lon'));
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

function waypoints(root: XmlElementLike): { stops: GpxStop[]; skippedStops: number } {
  const stops: GpxStop[] = [];
  const seen = new Set<string>();
  let skippedStops = 0;
  for (const n of children(root, 'wpt')) {
    const point = coordinates(n);
    if (!point) { skippedStops++; continue; }
    const name = clipGpxName(field(n, 'name').replace(/\s+/g, ' '), MAX_STOP_NAME);
    const key = `${point.lat},${point.lon}:${name}`;
    if (seen.has(key)) continue;
    if (stops.length >= MAX_STOPS) { skippedStops++; continue; }
    seen.add(key);
    stops.push({ ...point, name });
  }
  return { stops, skippedStops };
}

function nameFrom(root: XmlElementLike, source: XmlElementLike): string {
  const metadata = children(root, 'metadata').next().value;
  // GPX 1.1 uses metadata, GPX 1.0 has the title directly under gpx.
  return clipGpxName(field(source, 'name') || (metadata && field(metadata, 'name')) || field(root, 'name'), 60);
}

/** How many `<trkpt` (or `<rtept`) start tags the text holds, with or without a namespace prefix. */
function pointTags(text: string, tag: 'trkpt' | 'rtept'): number {
  let n = 0;
  const re = tag === 'trkpt' ? /<(?:[A-Za-z_][\w.-]*:)?trkpt[\s/>]/g : /<(?:[A-Za-z_][\w.-]*:)?rtept[\s/>]/g;
  while (re.exec(text) !== null) if ((n += 1) > GPX_MAX_POINTS) break;
  return n;
}

/**
 * Reads GPX text into points. Throws a GpxError for a file that is too big, has too many points or sections, or is no
 * GPX track or route with valid coordinates. A point with bad coordinates is skipped and starts a new section.
 */
export function parseGpx(text: string, parseXml: (s: string) => XmlDocLike): ParsedGpx {
  const steps = gpxSteps(text, parseXml);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

type ParsedGpx = { points: RawPoint[]; segments: number; name: string; hasElev: boolean; stops: GpxStop[]; skippedStops: number };

/** Yield counts of points examined, including skipped points, without losing section boundaries. */
export function* gpxSteps(
  text: string,
  parseXml: (s: string) => XmlDocLike,
): Generator<number, ParsedGpx> {
  if (typeof text !== 'string' || byteLength(text) > GPX_MAX_BYTES) throw new GpxError('too-large', W.routeGpxTooLarge);
  // Counted in the text first, so a file far over the limit is refused before a document of it is built (a phone's memory).
  if (pointTags(text, 'trkpt') > GPX_MAX_POINTS || pointTags(text, 'rtept') > GPX_MAX_POINTS) throw new GpxError('too-many-points', RF.routeGpxTooManyPoints);
  let doc: XmlDocLike;
  try {
    doc = parseXml(text);
  } catch {
    throw new GpxError('unreadable', W.routeGpxUnreadable);
  }
  const root = doc?.children[0];
  if (root?.localName !== 'gpx' || doc.querySelector('parsererror')) throw new GpxError('unreadable', W.routeGpxUnreadable);

  const points: RawPoint[] = [];
  let source: XmlElementLike | undefined;
  let count = 0;
  let segments = 0;
  function* readSection(owner: XmlElementLike, section: XmlElementLike, tag: 'trkpt' | 'rtept'): Generator<number, void> {
    let boundary = true;
    for (const n of children(section, tag)) {
      if (count && count % 4096 === 0) yield count;
      if (++count > GPX_MAX_POINTS) throw new GpxError('too-many-points', RF.routeGpxTooManyPoints);
      const point = coordinates(n);
      if (!point) { boundary = true; continue; }
      if (boundary && ++segments > GPX_MAX_SECTIONS) throw new GpxError('too-many-sections', RF.routeGpxTooManySections);
      source ??= owner;
      const ele = decimal(field(n, 'ele'));
      points.push({
        ...point, ele: ele >= MIN_ELE && ele <= MAX_ELE ? ele : null,
        ...(points.length > 0 && boundary ? { break: true as const } : {}),
      });
      boundary = false;
    }
  }
  // Tracks first, routes as a fallback: some planners export one, some the other.
  for (const track of children(root, 'trk')) {
    for (const section of children(track, 'trkseg')) yield* readSection(track, section, 'trkpt');
  }
  if (!count) for (const route of children(root, 'rte')) yield* readSection(route, route, 'rtept');
  if (!source || points.length < 2) throw new GpxError('unreadable', W.routeGpxUnreadable);
  return { points, segments, name: nameFrom(root, source), hasElev: points.some((p) => p.ele !== null), ...waypoints(root) };
}
