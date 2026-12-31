// Types for tools/size-budget.mjs, for the tests that import it.
export function gzipBytes(bytes: Uint8Array): number;
export const BOUNDARY_BUDGET: number;
export function boundaryGzip(path: string): number;
export function measure(distDir: string): { firstJsGzip: number; lazyJsGzip: number; firstFiles: string[] };
type Group = 'first' | 'lazy' | 'planner' | 'vendor' | 'data' | 'media' | 'pages';
type Size = { bytes: number; gzip: number };
type Total = Size & { count: number };
export function sizeReport(distDir: string): {
  groups: Record<Group, Total>;
  offline: Total;
  headroom: { first: number; lazy: number; tripPrep: number; finder: number };
  features: { entry: string; scripts: string[]; gzip: number }[];
  worker: Size;
  files: (Size & { url: string; group: Group })[];
};
