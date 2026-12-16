declare module '*.css';
declare module '*.css?inline' {
  const css: string;
  export default css;
}
declare module '*.svg?inline' {
  const url: string;
  export default url;
}

declare module '*.json?url' {
  const url: string;
  export default url;
}

/** Vite's import.meta.glob returns each file's built address. */
interface ImportMeta {
  glob(pattern: string, options: { query: '?url'; import: 'default'; eager: true }): Record<string, string>;
}

/** Set by tools/build.mjs: true only in a --test-hooks build for the browser tests (plan Decision 8). */
declare const __WF_TEST_HOOKS__: boolean;
