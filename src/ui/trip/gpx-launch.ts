import { go, incomingGpx } from '../nav.ts';

type LaunchQueue = {
  setConsumer: (consume: (params: { files?: readonly { getFile: () => Promise<File> }[] }) => void) => void;
};
export function followFileLaunches(): void {
  const queue = (window as Window & { launchQueue?: LaunchQueue }).launchQueue;
  queue?.setConsumer(({ files }) => {
    const handle = files?.[0];
    if (!handle) return;
    // Let the same request as a picker or drop own the wait. Resolving a slow
    // handle later must never navigate back or start a fresh import.
    go('trip');
    incomingGpx.value = Promise.resolve().then(() => handle.getFile()).catch(() => 'unreadable' as const);
  });
}
