// The same pinned, precached Leaflet as the bag planner. Load it only for an open map.
import type { LatLng } from '../../core/geo/haversine.ts';
import { atKm, mapSection, markerGroups, nearestKm, trackParts, type MapStop, type Town, type ascentBands } from '../../core/route/trip-map.ts';
import type { Route } from '../../core/types.ts';
import type { Roads } from '../../core/route/street-map.ts';

type XY = [number, number];
type Bounds = object;
type Options = Record<string, unknown>;
type Layer = {
  addTo(map: View): Layer; remove(): void; on(event: string, handler: () => void): Layer;
  setLatLng(at: XY): Layer; bringToFront(): Layer; bringToBack(): Layer; getBounds(): Bounds;
};
type View = {
  remove(): void; invalidateSize(): void; zoomIn(): void; zoomOut(): void; getZoom(): number;
  fitBounds(bounds: Bounds, options: Options): void; panInside(at: XY, options: Options): void;
  on(event: 'click', handler: (e: { latlng: { lat: number; lng: number } }) => void): void;
  on(event: 'moveend', handler: () => void): void;
  latLngToContainerPoint(point: XY): { x: number; y: number };
};
type Leaflet = {
  map(el: HTMLElement, options: Options): View;
  polyline(line: XY[][], options: Options): Layer;
  latLngBounds(points: XY[]): Bounds;
  canvas(options: Options): unknown;
  circleMarker(at: XY, options: Options): Layer;
  marker(at: XY, options: Options): Layer;
  divIcon(options: Options): unknown;
  tileLayer(url: string, options: Options): Layer;
  control: { scale(options: Options): { addTo(map: View): void } };
};

let loading: Promise<Leaflet> | undefined;
function loadLeaflet() {
  if (loading) return loading;
  const base = '/vendor/leaflet-1.9.4/leaflet.';
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = base + 'css';
  css.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';
  const js = document.createElement('script');
  js.src = base + 'js';
  js.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';
  const append = (el: HTMLElement) => new Promise<void>((resolve, reject) => {
    el.onload = () => resolve();
    el.onerror = reject;
    document.head.append(el);
  });
  loading = Promise.all([append(css), append(js)]).then(() => {
    const api = (window as Window & { L?: Leaflet }).L;
    if (!api) throw Error('Leaflet');
    return api;
  }).catch((error: unknown) => {
    loading = undefined;
    css.remove();
    js.remove();
    throw error;
  });
  return loading;
}

const xy = (p: LatLng): XY => [p.lat, p.lon];
const colours = { gpx: '#7549ab', water: '#0968cc', food: '#b04a12', night: '#384353', alternative: '#bd4c19' };
const fit = { paddingTopLeft: [28, 36], paddingBottomRight: [62, 36], maxZoom: 16, animate: false };

export const gradeColour = (grade: number) => grade >= 9 ? '#a33667' : grade >= 6 ? '#c35212' : '#987310';

export async function makeView(el: HTMLElement, route: Route, choose: (km: number, stop?: MapStop) => void,
  groupName: (n: number) => string, grouped: (active: boolean) => void, climbs: ReturnType<typeof ascentBands>) {
  const L = await loadLeaflet();
  if (!el.isConnected) return;
  const map = L.map(el, {
    zoomControl: false, attributionControl: false, scrollWheelZoom: false, renderer: L.canvas({ tolerance: 5 }),
    minZoom: 1, maxZoom: 19, zoomSnap: 0.25, doubleClickZoom: false,
  });
  const track = trackParts(route).map((part) => part.map(xy));
  const line = (points: XY[][], color: string, weight: number) =>
    L.polyline(points, { color, weight, interactive: false, smoothFactor: 0.5 }).addTo(map);
  const outline = line(track, '#ffffff', 8);
  line(track, '#11685f', 5);
  for (const c of climbs) line(trackParts(c).map(p => p.map(xy)), gradeColour(c.grade), 5);
  const reset = () => map.fitBounds(outline.getBounds(), fit);
  reset();
  L.control.scale({ imperial: false, maxWidth: 76 }).addTo(map);
  map.on('click', ({ latlng: { lat, lng } }) => choose(nearestKm(route, { lat, lon: lng })));
  const resize = new ResizeObserver(() => map.invalidateSize());
  resize.observe(el);
  const start = xy(route.points[0]!);
  const end = xy(route.points.at(-1)!);
  for (const [at, label] of [[start, 'A'], [end, 'B']] as const) {
    L.marker(at, {
      icon: L.divIcon({ className: 'wf-pin wf-pin-' + label, html: label, iconSize: [24, 24], iconAnchor: [label === 'A' ? 24 : 0, 24] }),
      keyboard: false, interactive: false,
    }).addTo(map);
  }
  const dot = (at: XY, fillColor: string, radius: number, interactive = false) => L.circleMarker(at, {
    radius, color: '#fff', weight: 2, fillColor, fillOpacity: 1, interactive, bubblingMouseEvents: false,
  }).addTo(map);
  const cursor = dot(start, '#e14d12', 8);
  let markers: Layer[] = [];
  let band: Layer | undefined;
  let focus: Layer | undefined;
  let streets: Layer | undefined;
  let background: Layer[] = [];
  let names: Layer[] = [];
  let towns: Town[] = [];
  let visible: MapStop[] = [];
  let badges: { x: number; y: number }[] = [];

  function drawStops() {
    markers.forEach((m) => m.remove());
    badges = [];
    const points = visible.map((s) => map.latLngToContainerPoint(xy(s)));
    const groups = visible.length > 12 && map.getZoom() < 17
      ? markerGroups(points, el.clientWidth, el.clientHeight) : visible.map((_, i) => [i]);
    markers = groups.map((group) => {
      const index = group[Math.floor(group.length / 2)]!;
      const s = visible[index]!;
      if (group.length === 1) return dot(xy(s), colours[s.kind], 6, true).on('click', () => choose(s.km, s));
      const { x, y } = points[index]!;
      const offset = x > el.clientWidth - 100 ? -24 : 24;
      badges.push({ x: x + offset, y });
      const count = document.createElement('span');
      count.textContent = String(group.length);
      const icon = L.divIcon({ className: 'wf-cluster', html: count, iconSize: [44, 44], iconAnchor: [22 - offset, 22] });
      return L.marker(xy(s), { icon, title: groupName(group.length), bubblingMouseEvents: false }).addTo(map)
        .on('click', () => map.fitBounds(L.latLngBounds(group.map((i) => xy(visible[i]!))), { ...fit, maxZoom: 17 }));
    });
    grouped(badges.length > 0);
    cursor.bringToFront();
  }

  // Give the offline line a few landmarks. Keep names clear of one another,
  // the controls and both ends. Never pass GPX or place names as HTML.
  function landmarks() {
    names.forEach((m) => m.remove());
    names = [];
    if (streets) return;
    const width = el.clientWidth;
    const height = el.clientHeight;
    const anchors = [start, end].map((p) => map.latLngToContainerPoint(p));
    const path: { x: number; y: number }[] = [];
    for (let i = 0; i < route.points.length; i += Math.ceil(route.points.length / 200)) {
      path.push(map.latLngToContainerPoint(xy(route.points[i]!)));
    }
    const used: { x: number; y: number; w: number }[] = [];
    const add = (place: Town | MapStop, town: boolean) => {
      if (!place.name || names.length >= 6) return;
      const { x, y } = map.latLngToContainerPoint(xy(place));
      const w = Math.min(115, 10 + place.name.length * 7);
      if (x < w / 2 + 5 || x > width - w / 2 - 5) return;
      for (const dy of [-30, 30, -46, 46]) {
        const cy = y + dy;
        if (cy < 16 || cy > height - 38 || (cy < 166 && x + w / 2 > width - 58)
          || (cy < 66 && x - w / 2 < 43) || anchors.some((p) => Math.abs(x - p.x) < w / 2 + 24 && Math.abs(cy - p.y + 12) < 25)
          || path.some((p) => Math.abs(x - p.x) < w / 2 + 4 && Math.abs(cy - p.y) < 16)
          || badges.some((p) => Math.abs(x - p.x) < w / 2 + 16 && Math.abs(cy - p.y) < 26)
          || used.some((p) => Math.abs(x - p.x) < (w + p.w) / 2 + 8 && Math.abs(cy - p.y) < 32)) continue;
        const text = document.createElement('span');
        text.textContent = place.name;
        const icon = L.divIcon({ className: town ? 'wf-label wf-town' : 'wf-label', html: text, iconSize: [w, 20], iconAnchor: [w / 2, 10 - dy] });
        names.push(L.marker(xy(place), { icon, interactive: false, keyboard: false, zIndexOffset: -500 }).addTo(map));
        used.push({ x, y: cy, w });
        break;
      }
    };
    for (const t of towns) add(t, true);
    for (const s of visible) if (s.kind === 'gpx' || s.kind === 'night') add(s, false);
  }
  map.on('moveend', () => { drawStops(); landmarks(); });
  return {
    reset, zoom: (direction: number) => direction > 0 ? map.zoomIn() : map.zoomOut(),
    marks(stops: MapStop[], savedTowns: Town[], gap?: { from: number; to: number }) {
      band?.remove();
      if (gap) {
        band = line([mapSection(route, gap.from, gap.to).points.map(xy)], '#d9480e', 6);
        if (gap.to - gap.from >= route.lengthKm * 0.7) reset();
        else map.fitBounds(band.getBounds(), fit);
      }
      visible = stops;
      towns = savedTowns;
      drawStops();
      landmarks();
    },
    locate(km: number, stop?: MapStop) {
      focus?.remove();
      const p = xy(atKm(route, km));
      if (stop) {
        // Keep the actual location and the point on the route in the frame.
        // The space between them is not a known, rideable detour.
        map.fitBounds(L.latLngBounds([p, xy(stop)]), { ...fit, maxZoom: 15 });
        focus = dot(xy(stop), colours[stop.kind], 11);
      }
      cursor.setLatLng(p).bringToFront();
      map.panInside(p, { padding: [28, 28], animate: false });
    },
    roads(data?: Roads) {
      background.forEach(layer => layer.remove());
      background = data ? data.map((lines, i) => line(lines,
        ['#519ccb', '#9d8755', '#898e87', '#c48245'][i]!, [2, 1, 1.6, 3][i]!)).reverse()
        .map(layer => layer.bringToBack()) : [];
      el.classList.toggle('wf-saved-roads', !!data);
    },
    streets(show: boolean, fail: () => void) {
      streets?.remove();
      streets = undefined;
      if (!show) { landmarks(); return; }
      const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, updateWhenIdle: true, keepBuffer: 0, referrerPolicy: 'strict-origin-when-cross-origin',
      });
      streets = tiles;
      landmarks();
      tiles.on('tileerror', () => { if (streets === tiles) fail(); }).addTo(map);
    },
    dispose() { resize.disconnect(); streets = undefined; map.remove(); },
  };
}

export type RouteView = NonNullable<Awaited<ReturnType<typeof makeView>>>;
