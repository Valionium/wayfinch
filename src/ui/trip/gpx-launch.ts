import { go, incomingGpx } from '../nav.ts';

type LaunchQueue = {
  setConsumer: (consume: (params: { files?: readonly { getFile: () => Promise<File> }[] }) => void) => void;
};
export function followFileLaunches(): void {
  const queue = (window as Window & { launchQueue?: LaunchQueue }).launchQueue;
  let latest = 0;
  queue?.setConsumer(({ files }) => {
    const handle = files?.[0];
    if (!handle) return;
    const request = ++latest;
    void Promise.resolve().then(() => handle.getFile()).catch(() => 'unreadable' as const).then((file) => {
      if (request !== latest) return;
      go('trip');
      incomingGpx.value = file;
    });
  });
}
