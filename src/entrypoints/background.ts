import { createJmapClient } from '../core/jmap/client';
import { createBackground } from '../shell/extension/background-wiring';
import { readMessage } from '../shell/extension/messages';
import { rasteriseIcon } from '../shell/extension/rasterise';
import { createExtensionStore } from '../shell/extension/storage';

// Event page (MV3, non-persistent). Treat as stateless: it is suspended when idle and
// loses memory, so everything that matters lives in storage (docs/architecture.md, Event page).
// All listeners must be registered synchronously at the top level of main().
// Do not log in this file or in the messaging code: messages may carry the token.
export default defineBackground({
  type: 'module',
  main() {
    // Only these options are passed on, so the default redirect handling (which strips
    // Authorization on a cross-origin redirect) stays in force.
    const client = createJmapClient({
      fetch: (url, init) =>
        fetch(url, {
          method: init.method,
          headers: init.headers,
          ...(init.body !== undefined ? { body: init.body } : {}),
          signal: init.signal,
        }),
    });
    const background = createBackground({
      store: createExtensionStore({ hideSecrets: false }),
      client,
      now: () => Date.now(),
      rasterise: rasteriseIcon,
    });

    // Returning a promise from onMessage is the WebExtension way to reply asynchronously.
    // oxlint-disable-next-line typescript/no-misused-promises
    browser.runtime.onMessage.addListener((raw: unknown) => {
      const message = readMessage(raw);
      if (message === null) return undefined;
      return background.handle(message);
    });
  },
});
