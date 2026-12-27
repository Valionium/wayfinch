import { decodeLibrary, libraryKey, maxLength, mergeLibrary, type Library } from '../../core/gear/library.ts';

export type Snapshot = { library: Library; raw: string | null };
export type StorageHost = {
  writable: () => boolean;
  stamp: (key: string, value: Library, before: string | null) => void;
};

export function read(): Snapshot {
  const raw = localStorage.getItem(libraryKey);
  if (raw === null) return { raw, library: { version: 1, items: [] } };
  const library = raw.length <= maxLength && decodeLibrary(JSON.parse(raw));
  if (!library) throw Error('Unreadable gear library');
  return { raw, library };
}

export function write(host: StorageHost, previous: Snapshot, value: Library): Snapshot | 'space' | 'stale' {
  try {
    const library = decodeLibrary(value);
    if (!library) return 'space';
    const raw = JSON.stringify(library);
    if (!host.writable() || previous.raw !== localStorage.getItem(libraryKey)) return 'stale';
    localStorage.setItem(libraryKey, raw);
    host.stamp(libraryKey, library, previous.raw);
    return { library, raw };
  } catch { return 'space'; }
}

export function restore(host: StorageHost, incoming: Library) {
  try {
    const previous = read();
    const merged = mergeLibrary(previous.library, incoming, () => crypto.randomUUID());
    return !!merged && typeof write(host, previous, merged) !== 'string';
  } catch { return false; }
}
