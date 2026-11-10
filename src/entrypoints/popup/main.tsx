import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../ui/styles/fonts.css';
import '../../ui/styles/tokens.css';
import '../../ui/styles/base.css';
import { App } from '../../ui/App';
import { PlatformProvider } from '../../ui/platform';
import { extensionPlatform } from '../../shell/extension/platform';
import { createPreviewPlatform, inExtension, parsePreviewOptions } from '../../shell/preview/platform';

// The in-memory preview is chosen only when the WebExtension runtime is missing (a plain page).
const preview = inExtension() ? null : parsePreviewOptions(window.location.search);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PlatformProvider platform={preview === null ? extensionPlatform : createPreviewPlatform(preview.state)}>
      {preview?.view ? <App initialView={preview.view} /> : <App />}
    </PlatformProvider>
  </StrictMode>,
);
