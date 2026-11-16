import { createRequire } from 'node:module';
import { defineConfig } from 'wxt';

const require = createRequire(import.meta.url);

// Firefox-only, Manifest V3, event-page background. Spec: design/handoff.md.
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
  // Bundles are minified so the popup opens fast; `npm run zip` also produces the
  // sources zip AMO reviewers need (handoff §20 "Add-on review").
  zip: { sourcesRoot: '.', excludeSources: ['design/**', 'spikes/**', 'e2e/**'] },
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
        // PLACEHOLDER: the ID is permanent once published (storage and updates depend on it).
        id: 'masked-email@placeholder.invalid',
        // 140 is the first Firefox with built-in data-collection consent.
        strict_min_version: '140.0',
        // PROVISIONAL, see spikes/REPORT.md: the token and alias list leave the browser (to Fastmail).
        data_collection_permissions: {
          required: ['authenticationInfo', 'personallyIdentifyingInfo'],
        },
      },
      // Built-in data-collection consent needs Firefox for Android 142.
      gecko_android: { strict_min_version: '142.0' },
    },
  },
});
