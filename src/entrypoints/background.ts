import { createConnectionService } from '../core/connection/service';
import { createCreateService } from '../core/create/service';
import { createJmapClient } from '../core/jmap/client';
import { createLock } from '../core/lock';
import {
  isConnectionMessage,
  isCreateMessage,
  type ConnectionMessage,
} from '../shell/extension/messages';
import { failureSync } from '../shell/extension/failure-sync';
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
    // One lock for every read-modify-write of `aliases` and `changes` (R115).
    const lock = createLock();
    const service = createConnectionService({ store, client, now: () => Date.now(), lock });
    // A failed create runs the ordinary sync (R80), after the reply and not awaited by it (R95).
    const createService = createCreateService({
      store,
      client,
      lock,
      onFailure: failureSync(() => service.sync()),
    });

    // Create waits only for startup (O26: available at once); the connection messages also
    // wait for the follow-up sync.
    const started = service.startup();
    const ready = started.then(({ needsSync }) => (needsSync ? service.sync() : undefined));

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
        return started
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
