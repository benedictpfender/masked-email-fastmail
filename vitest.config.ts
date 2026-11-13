import { defineBrowserCommand, playwright } from '@vitest/browser-playwright';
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
        // Pre-bundled up front: a dependency that Vite finds only while the tests run triggers a
        // reload and fails that first run.
        optimizeDeps: {
          include: [
            'react',
            'react-dom',
            'react/jsx-dev-runtime',
            'react-dom/client',
            'vitest-browser-react',
            '@radix-ui/react-dropdown-menu',
            'tldts',
          ],
        },
        test: {
          name: 'ui',
          include: ['src/**/*.browser.test.tsx'],
          setupFiles: ['src/ui/testing/setup.ts'],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: 'firefox' }],
            commands: {
              // Lets a UI test check what the rows do under prefers-reduced-motion (O39).
              setReducedMotion: defineBrowserCommand<[reduce: boolean]>(async (ctx, reduce) => {
                await ctx.page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' });
              }),
            },
          },
        },
      },
    ],
  },
});
