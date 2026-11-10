import { defineConfig } from 'vitest/config';

// Plain Vitest, deliberately without the WXT plugin: core tests must pass with no
// extension globals present, which is part of keeping src/core portable.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
