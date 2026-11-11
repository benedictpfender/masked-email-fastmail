import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Plain Vitest, deliberately without the WXT plugin: core tests must pass with no
// extension globals present, which is part of keeping src/core portable.
// `core` runs in Node (pnpm test, pnpm check). `ui` runs in Playwright's headless Firefox
// (pnpm test:ui, pre-push hook).
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'core',
          include: ['src/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'ui',
          include: ['src/**/*.browser.test.tsx'],
          setupFiles: ['src/ui/testing/setup.ts'],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: 'firefox' }],
          },
        },
      },
    ],
  },
});
