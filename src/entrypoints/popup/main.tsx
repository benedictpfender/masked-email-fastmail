import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../ui/styles/fonts.css';
import '../../ui/styles/tokens.css';
import '../../ui/styles/base.css';
import { App } from '../../ui/App';
import { PlatformProvider } from '../../ui/platform';
import { extensionPlatform } from '../../shell/extension/platform';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PlatformProvider platform={extensionPlatform}>
      <App />
    </PlatformProvider>
  </StrictMode>,
);
