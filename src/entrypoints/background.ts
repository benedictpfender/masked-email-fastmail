import { createConnectionService } from '../core/connection/service';
import { createCreateService } from '../core/create/service';
import { createJmapClient } from '../core/jmap/client';
import {
  isConnectionMessage,
  isCreateMessage,
  type ConnectionMessage,
} from '../shell/extension/messages';
import { createExtensionStore } from '../shell/extension/storage';

// Event page (MV3, non-persistent). Treat as stateless: it is suspended when idle and
// loses memory, so everything that matters lives in storage (handoff §19).
// All listeners must be registered synchronously at the top level of main().
// Do not log in this file or in the messaging code: messages may carry the token.
export default defineBackground({
  type: 'module',
  main() {
    const store = createExtensionStore({ hideSecrets: false });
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
    const service = createConnectionService({ store, client, now: () => Date.now() });
    // A failed create runs the ordinary sync (R80).
    const createService = createCreateService({ store, client, onFailure: () => service.sync() });

    const ready = service
      .startup()
      .then(({ needsSync }) => (needsSync ? service.sync() : undefined));

    const dispatch = (message: ConnectionMessage): Promise<void> => {
      switch (message.type) {
        case 'connection/saveToken':
          return service.saveToken(message.token);
        case 'connection/clearToken':
          return service.clearToken();
        case 'connection/sync':
          return service.sync();
      }
    };

    // Returning a promise from onMessage is the WebExtension way to reply asynchronously.
    // oxlint-disable-next-line typescript/no-misused-promises
    browser.runtime.onMessage.addListener((message: unknown) => {
      if (isCreateMessage(message)) {
        return ready
          .then(() => createService.create(message.options))
          .catch(() => ({ ok: false }) as const);
      }
      if (!isConnectionMessage(message)) return undefined;
      return ready
        .then(() => dispatch(message))
        .then(
          () => undefined,
          () => undefined,
        );
    });
  },
});
