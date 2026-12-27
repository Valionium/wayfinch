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

/** Set by tools/build.mjs: true only in a --test-hooks build for the browser tests (plan Decision 8). */
declare const __WF_TEST_HOOKS__: boolean;

/** Address of the optional trip editors' precached text, supplied by tools/trip-words.ts. */
declare const __WF_PLANNING_FILE__: { url: string; size: number };
