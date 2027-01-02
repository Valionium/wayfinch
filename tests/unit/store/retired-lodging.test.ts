import { beforeEach, expect, test } from 'vitest';
import { classifyObject } from '../../../src/core/places/classify.ts';
import { readWebsite, websiteLink } from '../../../src/core/places/contact.ts';
import { validJourney } from '../../../src/core/route/journey-record.ts';
import { decodeTile } from '../../../src/core/places/pack-format.ts';
import { previewPlaces } from '../../../src/data/packs/download.ts';
import { buildOf, PackServer } from '../data/pack-server.ts';
import { openDb } from '../../../src/store/db.ts';
import { readInputs } from '../../../src/store/inputs.ts';
import { readTileData } from '../../../src/store/prepared.ts';
import { saveTrip } from '../../../src/store/trip.ts';
import { at, testTrip } from '../../fixtures/build.ts';
import { ctx, obj, opts } from '../core/places/helpers.ts';
import { freshStore } from './helpers.ts';

const id = 'w111600409';
const website = 'http://www.abbeyguest.uk/';
const tags = { tourism: 'guest_house', name: 'Abbey Guest House' };
const lodging = (placeId: string, extra = {}) => classifyObject(obj({ ...tags, ...extra }, { id: placeId }), ctx(), opts());

beforeEach(freshStore);

test('[PIPE-FMT-01] [FINCH-PLAN] old tiles round-trip faithfully, but a route preview excludes the retired lodging', async () => {
  const other = lodging('n2')!;
  const build = buildOf({ places: [{ ...other, id }, other], roofs: [], rescuePoints: [] }, '20261231-38', ['lodging']);
  const content = decodeTile(new TextDecoder().decode([...build.files.values()][0]), { manifest: build.manifest });
  expect(content.places.map(p => p.id)).toEqual(['n2', id]);
  const route = { points: [other, { ...other, lat: other.lat + .01 }] };
  expect((await previewPlaces(route, new PackServer(build).fetch, () => true)).map(p => p.id)).toEqual(['n2']);
});

test('[CA-WEB] retire a reassigned domain, including aliases, without invalidating old bookings', () => {
  for (const url of [website, 'ABBEYGUEST.uk', 'https://a.b.abbeyguest.uk.:8080/book', 'https://%61bbeyguest.uk/']) {
    expect(websiteLink(url)).toBeNull();
    expect(readWebsite({ 'contact:website': url })).toBeNull();
  }
  expect(websiteLink('https://otherabbeyguest.uk')).toBe('https://otherabbeyguest.uk');
  const night = { placeId: id, contact: { website }, note: 'Booking reference' };
  expect(validJourney({ departureDate: null, journey: { id: 'trip', days: [
    { id: 'one', ride: true, night }, { id: 'two', ride: true },
  ] } }, 2)).toBe(true);
});

test('[PIPE-KIND-01] remove the reported lodging and explicit closures, not namesakes or weekly closures', () => {
  expect(lodging(id)).toBeNull();
  for (const extra of [{ demolished: 'yes' }, { closed: 'yes' }, { opening_hours: ' 24/7 off ' }, { opening_hours: 'closed' }])
    expect(lodging('n1', extra)).toBeNull();
  expect(lodging('n1', { opening_hours: 'Mo off; Tu-Su 09:00-17:00' })?.name).toBe(tags.name);
});

test('[AH-CALL] previously stored places disappear offline and cannot return on rematching', async () => {
  await saveTrip(testTrip());
  const db = await openDb();
  const other = lodging('n2')!;
  await db.put('places', other);
  await db.put('places', { ...other, id, contact: { phones: [], website } });
  const inputs = await readInputs(at('2026-10-17 10:00'), 'readonly');
  expect(inputs?.places.map(p => p.id)).toEqual(['n2']);
  expect((await readTileData()).places.map(p => p.id)).toEqual(['n2']);
});
