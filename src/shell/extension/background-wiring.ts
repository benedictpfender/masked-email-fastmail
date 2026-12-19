import { createChangeService } from '../../core/changes/service';
import { createConnectionService } from '../../core/connection/service';
import { createCreateService } from '../../core/create/service';
import { createIconService } from '../../core/icons/service';
import type { JmapClient } from '../../core/jmap/client';
import { createLock } from '../../core/lock';
import type { KeyValueStore } from '../../core/platform';
import { failureSync } from './failure-sync';
import type { Message } from './messages';
import type { rasteriseIcon } from './rasterise';

// The reply is `undefined` once the job has ended; the popup reads the outcome from storage.
const quiet = (job: Promise<unknown>): Promise<undefined> =>
  job.then(
    () => undefined,
    () => undefined,
  );

/**
 * Everything the background builds on a wake: the services, the lock, the failure hook, the
 * startup and the reply to each message. Do not log here: messages may carry the token.
 */
export function createBackground(deps: {
  store: KeyValueStore;
  client: JmapClient;
  now: () => number;
  rasterise: typeof rasteriseIcon;
}): { handle(message: Message): Promise<unknown> } {
  const { store, client, now, rasterise } = deps;
  // One lock for every read-modify-write of `aliases` and `changes` (R115).
  const lock = createLock();
  const service = createConnectionService({ store, client, now, lock });
  // A failed create or change runs the ordinary sync and then the reconcile (R80, R105). Both
  // hooks come from failureSync, so the reply to the popup is never held up by the sync (R95).
  const failureHook = failureSync(() => syncThenReconcile());
  const createService = createCreateService({ store, client, lock, onFailure: failureHook });
  const changes = createChangeService({ store, client, now, lock, onFailure: failureHook });
  // Icons share the lock with `aliases` and `changes` (R115); the rasterise runs outside it.
  const icons = createIconService({ store, lock, rasterise });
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

  function handle(message: Message): Promise<unknown> {
    switch (message.type) {
      case 'alias/create':
        return started
          .then(() => createService.create(message.options))
          .catch(() => ({ ok: false }) as const);
      case 'alias/change':
        return quiet(ready.then(() => changes.apply(message.request)));
      case 'changes/dismiss':
        return quiet(ready.then(() => changes.dismiss(message.ids)));
      // An icon needs no reconcile, so it waits only for startup.
      case 'icons/save':
        return quiet(started.then(() => icons.save(message.key, message.favIconUrl)));
      case 'connection/saveToken':
        return quiet(ready.then(() => service.saveToken(message.token)));
      case 'connection/clearToken':
        return quiet(ready.then(() => service.clearToken()));
      case 'connection/sync':
        return quiet(ready.then(() => syncThenReconcile()));
      default: {
        const unhandled: never = message;
        return unhandled;
      }
    }
  }

  return { handle };
}
