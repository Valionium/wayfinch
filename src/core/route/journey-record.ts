import { storedWebsite, websiteLink } from '../places/contact.ts';
import { addDaysIso, goodDate } from '../answers/time.ts';
import type { JourneyDay } from './journey.ts';

/** The existing departureDate remains the first ride. The order fixes every other date. */
export type SavedJourney = { id: string; days?: readonly JourneyDay[]; starts?: Readonly<Record<string, string>> };
export const goodStartTime = (x: unknown): boolean => typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x) && x >= '04:00' && x <= '14:00';
type Stored = { journey?: SavedJourney; departureDate: string | null };
const key = (s: string) => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(s);
const mode = (s?: string) => s === undefined || ['train', 'bus', 'car', 'ferry', 'other'].includes(s);

export function validJourney(t: Stored, rides: number): boolean {
  const j = t.journey;
  if (j === undefined) return true;
  if (!j || !key(j.id)) return false;
  if (j.starts !== undefined && (!j.starts || typeof j.starts !== 'object' || Array.isArray(j.starts) ||
    Object.keys(j.starts).length > 31 || Object.entries(j.starts).some(([d, time]) => !goodDate(d) || !goodStartTime(time)))) return false;
  const days = j.days;
  if (days === undefined) return true;
  if (!Array.isArray(days) || !rides || days.length > 31) return false;
  const ids = new Set<string>();
  let count = 0;
  for (const d of days) {
    if (!d || !key(d.id) || ids.has(d.id) || typeof d.ride !== 'boolean' || !mode(d.arriveBy) || !mode(d.returnBy)) return false;
    ids.add(d.id);
    if (d.ride) count++;
    const n = d.night;
    if (n === undefined) continue;
    if (!n || typeof n !== 'object' || Array.isArray(n) || d === days.at(-1)
      || (n.kind !== undefined && !['camping', 'accommodation', 'private', 'in-transit'].includes(n.kind))
      || (n.by !== undefined && n.by !== 'auto' && n.by !== 'rider')
      || (n.status !== undefined && !['suggested', 'planned', 'booked'].includes(n.status))
      || (n.name !== undefined && (typeof n.name !== 'string' || n.name.length > 160))
      || (n.note !== undefined && (typeof n.note !== 'string' || n.note.length > 300))
      || (n.contact !== undefined && (!n.contact || typeof n.contact !== 'object' || Array.isArray(n.contact)
        || (n.contact.phone !== undefined && (typeof n.contact.phone !== 'string' || !/^\+\d{7,15}$/.test(n.contact.phone)))
        || (n.contact.website !== undefined && (typeof n.contact.website !== 'string' || !storedWebsite(n.contact.website)))))
      || (n.bookedFor !== undefined && !goodDate(n.bookedFor))
      || (n.placeId != null && (typeof n.placeId !== 'string' || !n.placeId.trim() || n.placeId.length > 256))) return false;
  }
  if (count !== rides) return false;
  const date = t.departureDate;
  const first = days.findIndex(d => d.ride);
  return date === null || (goodDate(date) && goodDate(addDaysIso(date, -first)) && goodDate(addDaysIso(date, days.length - first - 1)));
}

/** Copy only plan fields, including inside the day and night. Preserve an explicit null place. */
export function journeyFields({ journey }: Pick<Stored, 'journey'>): Pick<Stored, 'journey'> {
  if (!journey) return {};
  const out: SavedJourney = { id: journey.id };
  if (journey.starts) out.starts = { ...journey.starts };
  if (journey.days) out.days = journey.days.map(({ id, ride, arriveBy, returnBy, night }) => {
    const day: JourneyDay = { id, ride };
    if (arriveBy) day.arriveBy = arriveBy;
    if (returnBy) day.returnBy = returnBy;
    if (night) {
      const { kind, placeId, by, status } = night;
      day.night = {};
      if (kind) day.night.kind = kind;
      if (placeId !== undefined) day.night.placeId = placeId;
      if (by) day.night.by = by;
      if (status) day.night.status = status;
      if (night.contact) {
        const { phone, website } = night.contact;
        day.night.contact = {};
        if (phone) day.night.contact.phone = phone;
        if (website && websiteLink(website)) day.night.contact.website = website;
      }
      for (const k of ['name', 'note', 'bookedFor'] as const) {
        if (night[k]) day.night[k] = night[k];
      }
    }
    return day;
  });
  return { journey: out };
}
