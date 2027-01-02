import { haversineKm, type LatLng } from '../../core/geo/haversine.ts';
import type { Guidance } from '../../core/route/guidance.ts';
import { isSectionBreak } from '../../core/route/sections.ts';
import type { Route } from '../../core/types.ts';

// North up. Draw only the local portion of the saved line and actual fixes.
// In particular, never draw a shortcut from a rider to a rejoin point.
export function diagram(route: Route, fix: LatLng, match: Extract<Guidance, { km: number }>, de: boolean) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 320 172');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', de ? 'Routenverlauf und GPS-Position, Norden oben' : 'Route and GPS position, north up');
  const draw = (tag: string, attrs: Record<string, number | string>) => {
    const node = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    svg.append(node);
    return node;
  };
  const trail = 'trail' in match ? match.trail : [];
  const ahead = match.kind === 'on' ? (match.cue.km - match.km) * 1000 : 0;
  const radius = Math.max(130, ahead <= 400 ? ahead + 50 : 0, match.distance * 1.25, ...trail.map(p => haversineKm(fix, p) * 1120));
  const scale = 68 / radius;
  const x = (p: LatLng) => Math.round(160 + (p.lon - fix.lon) * 111195 * Math.cos(fix.lat * Math.PI / 180) * scale);
  const y = (p: LatLng) => Math.round(86 - (p.lat - fix.lat) * 111195 * scale);
  const pair = (p: LatLng) => x(p) + ' ' + y(p);
  const line = (d: string, cls: string) => draw('path', { d, class: cls });
  const dot = (p: LatLng, r: number, cls: string) => draw('circle', { cx: x(p), cy: y(p), r, class: cls });
  const { points } = route;
  let first = match.segment, last = first + 1;
  const reach = 3 * radius / 1000;
  while (first && match.km - points[first]!.km < reach && !isSectionBreak(points[first - 1]!, points[first]!)) first--;
  while (last + 1 < points.length && points[last]!.km - match.km < reach && !isSectionBreak(points[last]!, points[last + 1]!)) last++;
  const path = (from: number, to: number) => points.slice(from, to + 1).map(pair).join('L');
  line('M' + path(first, match.segment) + 'L' + pair(match.target), 'gn-past');
  const forward = line('M' + pair(match.target) + 'L' + path(match.segment + 1, last), 'gn-ahead') as SVGPathElement;
  const length = forward.getTotalLength();
  for (let at = 32; at + 8 < length && at < 600; at += 84) {
    const tip = forward.getPointAtLength(at);
    const base = forward.getPointAtLength(at - 8);
    const angle = Math.atan2(tip.y - base.y, tip.x - base.x) * 180 / Math.PI;
    line('M-6 -6L0 0L-6 6', 'gn-tip').setAttribute('transform', 'translate(' + tip.x + ' ' + tip.y + ') rotate(' + angle + ')');
  }
  if (trail.length >= 2) {
    const group = draw('g', { 'data-trail': '' });
    group.append(line('M' + trail.map(pair).join('L'), 'gn-trail'), dot(trail[0]!, 4, 'gn-start'));
  }
  if ('trail' in match) dot(match.target, 5, 'gn-target');
  dot(fix, 7, 'gn-fix');
  draw('text', { x: 16, y: 20, 'text-anchor': 'middle' }).textContent = 'N';
  line('M16 27v18m-6-10 6-8 6 8', 'gn-scale');
  const metres = [25, 50, 100, 200, 500, 1000, 2000, 5000].find(m => m * scale >= 22) ?? 5000;
  line('M12 157v4h' + metres * scale + 'v-4', 'gn-scale');
  draw('text', { x: 11, y: 151 }).textContent = metres >= 1000 ? metres / 1000 + ' km' : metres + ' m';
  return svg;
}
