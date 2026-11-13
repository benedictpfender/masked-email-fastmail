// The commands that vitest.config.ts registers for UI tests, typed for `import { commands } from 'vitest/browser'`.

/** Emulates prefers-reduced-motion: reduce (true) or no-preference (false) on the test page. */
export type SetReducedMotion = (reduce: boolean) => Promise<void>;

declare module 'vitest/browser' {
  interface BrowserCommands {
    setReducedMotion: SetReducedMotion;
  }
}
