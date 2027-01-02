// Confirmed closures in published packs. Match OSM identities, never names.
// Keep until old offline copies are no longer supported. Recheck if the
// building is repurposed. The host exclusion is independent (contact.ts).
export const retired = (id?: string | null) => id === 'w111600409'; // Abbey Guest House, Abingdon
export const currentPlace = (place: { id: string }) => !retired(place?.id);
