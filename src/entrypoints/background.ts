import { createChangeService } from '../core/changes/service';
import { createConnectionService } from '../core/connection/service';
import { createCreateService } from '../core/create/service';
import { createIconService } from '../core/icons/service';
import { createJmapClient } from '../core/jmap/client';
import { createLock } from '../core/lock';
import {
  isChangeMessage,
  isConnectionMessage,
  isCreateMessage,
  isDismissMessage,
  isIconMessage,
  isSeenMessage,
  type ConnectionMessage,
} from '../shell/extension/messages';
import { failureSync } from '../shell/extension/failure-sync';
import { rasteriseIcon } from '../shell/extension/rasterise';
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
    // A failed create or change runs the ordinary sync and then the reconcile (R80, R105). Both
    // hooks come from failureSync, so the reply to the popup is never held up by the sync (R95).
    const failureHook = failureSync(() => syncThenReconcile());
    const createService = createCreateService({ store, client, lock, onFailure: failureHook });
    const changes = createChangeService({
      store,
      client,
      now: () => Date.now(),
      lock,
      onFailure: failureHook,
    });
    // Icons share the lock with `aliases` and `changes` (R115); the rasterise runs outside it.
    const icons = createIconService({ store, lock, rasterise: rasteriseIcon });
    // `changes` is initialised before any message or hook can call this.
    const syncThenReconcile = async (): Promise<void> => {
      await service.sync();
      await changes.reconcile({ deadPage: false });
    };

    // Create waits only for startup (O26: available at once). Change, dismiss and the connection
    // messages wait for `ready`: a record written before the dead-page reconcile would be failed
    // as a dead page's (O33). A `pending` record left by a dead page needs a sync before it is
    // reconciled, so it asks for one like a schema change does.
    const started = service.startup();
    const ready = (async (): Promise<void> => {
      const { needsSync } = await started;
      try {
        if (needsSync || (await changes.hasPending())) await service.sync();
        await changes.reconcile({ deadPage: true });
      } catch {
        // Neither throws; a failure here must not shut every later message out.
      }
    })();

    const dispatch = (message: ConnectionMessage): Promise<void> => {
      switch (message.type) {
        case 'connection/saveToken':
          return service.saveToken(message.token);
        case 'connection/clearToken':
          return service.clearToken();
        case 'connection/sync':
          return syncThenReconcile();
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
      // The reply is `undefined` once the job has ended; the popup reads the outcome from storage.
      if (isChangeMessage(message)) {
        return ready
          .then(() => changes.apply(message.request))
          .then(
            () => undefined,
            () => undefined,
          );
      }
      if (isDismissMessage(message)) {
        return ready
          .then(() => changes.dismiss(message.ids))
          .then(
            () => undefined,
            () => undefined,
          );
      }
      if (isSeenMessage(message)) {
        return ready
          .then(() => changes.markSeen(message.ids))
          .then(
            () => undefined,
            () => undefined,
          );
      }
      // An icon needs no reconcile, so it waits only for startup.
      if (isIconMessage(message)) {
        return started
          .then(() => icons.save(message.key, message.favIconUrl))
          .then(
            () => undefined,
            () => undefined,
          );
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
