import { createRequire } from 'node:module';
import { defineConfig } from 'wxt';

const require = createRequire(import.meta.url);

// Firefox-only, Manifest V3, event-page background. Spec: docs/features.md, docs/design.md, docs/architecture.md.
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifestVersion: 3,
  browser: 'firefox',
  targetBrowsers: ['firefox'],
  vite: () => ({
    resolve: {
      alias: [
        // Bundle size: tldts's ES source bundles to a popup chunk of about 510 KB, its prebuilt minified build to about 371 KB (measured). Re-check this alias when upgrading tldts.
        { find: /^tldts$/, replacement: require.resolve('tldts/dist/index.esm.min.js') },
      ],
    },
  }),
  // Bundles are minified so the popup opens fast; `pnpm zip` also produces the
  // sources zip AMO reviewers need (docs/listing.md, Notes to reviewers).
  zip: {
    sourcesRoot: '.',
    includeSources: [
      'src/**',
      'public/**',
      'package.json',
      'pnpm-lock.yaml',
      'pnpm-workspace.yaml',
      'tsconfig.json',
      'wxt.config.ts',
      'README.md',
      'LICENSE',
    ],
  },
  manifest: {
    name: 'Masked Email for Fastmail',
    description: 'Create and manage Fastmail Masked Email aliases for the site you are on.',
    permissions: ['storage', 'activeTab'],
    // The session's apiUrl is regional (e.g. ams.api.fastmail.com); "*." also matches api.fastmail.com.
    host_permissions: ['https://*.api.fastmail.com/*'],
    icons: { 48: 'icon.svg', 96: 'icon.svg' },
    action: {
      default_title: 'Masked Email',
      default_icon: { 16: 'icon.svg', 32: 'icon.svg' },
    },
    browser_specific_settings: {
      gecko: {
        id: 'masked-email-fastmail@bljp',
        // 140 is the first Firefox with built-in data-collection consent.
        strict_min_version: '140.0',
        // The token and the visited site's domain are sent to Fastmail (see PRIVACY.md).
        data_collection_permissions: {
          required: ['authenticationInfo', 'browsingActivity'],
        },
      },
    },
  },
});
