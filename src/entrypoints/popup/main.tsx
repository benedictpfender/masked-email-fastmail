import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../ui/styles/fonts.css';
import '../../ui/styles/tokens.css';
import '../../ui/styles/base.css';
import { App } from '../../ui/App';
import { PlatformProvider } from '../../ui/platform';
import { extensionPlatform } from '../../shell/extension/platform';
import type { Platform } from '../../core/platform';

/** True when running as an installed extension (the WebExtension runtime exists). */
function inExtension(): boolean {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- feature detection: every level is optional and checked
  const host = globalThis as { browser?: { runtime?: { id?: unknown } } };
  return typeof host.browser?.runtime?.id === 'string';
}

async function start(): Promise<void> {
  let platform: Platform = extensionPlatform;
  let initialView: 'list' | 'settings' | null = null;
  let initialJustCreatedId: string | null = null;
  if (!inExtension()) {
    // Plain page (screenshots, design review): the sample-data platform lives in its own chunk,
    // which the installed extension never loads.
    const preview = await import('../../shell/preview/platform');
    const options = preview.parsePreviewOptions(window.location.search);
    platform = preview.createPreviewPlatform(options);
    initialView = options.view;
    initialJustCreatedId = options.justCreated;
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <PlatformProvider platform={platform}>
        <App
          {...(initialView ? { initialView } : {})}
          {...(initialJustCreatedId ? { initialJustCreatedId } : {})}
        />
      </PlatformProvider>
    </StrictMode>,
  );
}

void start();
