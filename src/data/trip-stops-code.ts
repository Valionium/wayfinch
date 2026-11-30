type StopsModule = typeof import('./day-stops.ts');

let recovered: Promise<StopsModule> | undefined;
let attempts = 0;

/** WebKit can remember a failed module import. Retry the same build's URL with a fresh module identity. */
export const stopsCode = (): Promise<StopsModule> => recovered ?? import('./day-stops.ts').catch((error: unknown) => {
  if (typeof document === 'undefined' || !navigator.onLine) throw error;
  const src = document.querySelector<HTMLMetaElement>('meta[name=wf-trip-stops]')?.content;
  if (!src) throw error;
  return recovered ??= (import(/* @vite-ignore */ `${src}?retry=${++attempts}`) as Promise<StopsModule>).catch((failure: unknown) => {
    recovered = undefined;
    throw failure;
  });
});
