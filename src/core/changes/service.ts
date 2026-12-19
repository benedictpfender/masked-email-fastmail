import { KEYS } from '../connection/state';
import type { JmapClient } from '../jmap/client';
import { TOKEN_CHANGED, withSession } from '../connection/session';
import type { Lock } from '../lock';
import type { KeyValueStore } from '../platform';
import type { MaskedEmail } from '../types';
import { applyPatch } from './display';
import { reconcileRecords } from './reconcile';
import type { ChangePatch, ChangeRecord, ChangeRecords, ChangeRequest } from './types';

export interface ChangeService {
  /**
   * Runs one row action in the background (O32, O37). Resolves when the job that carries
   * the request has ended; never rejects, never logs.
   */
  apply(request: ChangeRequest): Promise<void>;
  /** Removes the `failed` records of these aliases; a `pending` record is never removed. */
  dismiss(ids: readonly string[]): Promise<void>;
  /** Settles the records against the cache (R106). `deadPage` is true only at background start. */
  reconcile(options: { deadPage: boolean }): Promise<void>;
  /** Whether any record is `pending`. */
  hasPending(): Promise<boolean>;
}

/** Newer values replace older ones per field; the kind is the newer request's (R116). */
function mergeRequests(older: ChangeRequest, incoming: ChangeRequest): ChangeRequest {
  const patch: ChangePatch = { ...older.patch };
  if (incoming.patch.state !== undefined) patch.state = incoming.patch.state;
  if (incoming.patch.description !== undefined) patch.description = incoming.patch.description;
  return { id: incoming.id, kind: incoming.kind, patch };
}

/** The failed request merged into the waiting one; it keeps its kind while a field of it survives (R186). */
function mergeFailed(failed: ChangeRequest, waiting: ChangeRequest): ChangeRequest {
  const merged = mergeRequests(failed, waiting);
  const survives =
    (failed.patch.state !== undefined && waiting.patch.state === undefined) ||
    (failed.patch.description !== undefined && waiting.patch.description === undefined);
  return survives ? { ...merged, kind: failed.kind } : merged;
}

export function createChangeService(deps: {
  store: KeyValueStore;
  client: JmapClient;
  now: () => number;
  /** Guards the read-modify-write of `aliases` and `changes` (R115). */
  lock: Lock;
  /** Runs after a failed change is recorded (R105: the background syncs). A throw from it is swallowed. */
  onFailure?: () => Promise<void>;
}): ChangeService {
  const { store, client, now, lock, onFailure } = deps;

  async function readRecords(): Promise<ChangeRecords> {
    const stored = await store.get<ChangeRecords>(KEYS.changes);
    return stored !== undefined && typeof stored === 'object' ? stored : {};
  }

  /** A request waiting behind its alias's running one; `finish` resolves its callers. */
  interface Waiting {
    request: ChangeRequest;
    done: Promise<void>;
    finish: () => void;
  }

  /**
   * Each alias with a job in flight (R116): one running request, the token it is sent with,
   * and at most one waiting request. Read and changed only while holding the lock, so it
   * always agrees with the stored record.
   */
  const jobs = new Map<
    string,
    { token: string; running: ChangeRequest; waiting: Waiting | null }
  >();

  const recordOf = (request: ChangeRequest, status: 'pending' | 'failed') => ({
    kind: request.kind,
    patch: request.patch,
    status,
    at: now(),
  });

  async function apply(request: ChangeRequest): Promise<void> {
    let token: string | null = null;
    let wait: Promise<void> | null = null;
    try {
      await lock.run(async () => {
        const stored = await store.get<string>(KEYS.token);
        if (stored === undefined || stored === '') return;
        const aliases = await store.get<MaskedEmail[]>(KEYS.aliases);
        if (!Array.isArray(aliases) || !aliases.some((item) => item.id === request.id)) return;
        const entry = jobs.get(request.id);
        // The record is the alias's desired state: the running, waiting and new patches (R176).
        // A running request sent with an earlier token belongs to the old account, so it is left out.
        const desired = [
          entry?.token === stored ? entry.running : undefined,
          entry?.waiting?.request,
          request,
        ]
          .filter((item) => item !== undefined)
          .reduce(mergeRequests);
        const records = await readRecords();
        await store.set({
          [KEYS.changes]: { ...records, [request.id]: recordOf(desired, 'pending') },
        });
        if (!entry) {
          jobs.set(request.id, { token: stored, running: request, waiting: null });
          token = stored;
        } else if (entry.waiting) {
          entry.waiting.request = mergeRequests(entry.waiting.request, request);
          wait = entry.waiting.done;
        } else {
          let finish!: () => void;
          const done = new Promise<void>((resolve) => {
            finish = resolve;
          });
          entry.waiting = { request, done, finish };
          wait = done;
        }
      });
    } catch {
      // The service never throws; a storage failure leaves the row as the cache has it.
      return;
    }
    if (wait !== null) return wait;
    if (token !== null) await run(token, request);
  }

  /** Unlocked: the request. True only when Fastmail applied the patch. */
  async function send(token: string, request: ChangeRequest): Promise<boolean> {
    try {
      const outcome = await withSession(
        { store, client },
        token,
        (session) => client.updateMaskedEmail(session, token, request.id, request.patch),
        // A 401 changed nothing, so retrying cannot apply the change twice.
        { retryFetchedSession: true },
      );
      if (outcome === TOKEN_CHANGED) return false;
      return outcome === 'updated';
    } catch {
      return false;
    }
  }

  /** The alias's waiting request and the token it is sent with next. */
  interface Next {
    waiting: Waiting;
    token: string;
  }

  /**
   * Locked: one `store.set` for the outcome (R103, R176). A waiting request becomes the record
   * and the next to run, with the token stored now; otherwise the alias's jobs end and any
   * waiting caller is released. With the token changed it writes nothing unless a waiting
   * request continues or the alias still has a record.
   */
  function settle(
    token: string,
    request: ChangeRequest,
    updated: boolean,
  ): Promise<{ failed: boolean; next: Next | null }> {
    return lock.run(async () => {
      const entry = jobs.get(request.id);
      const waiting = entry?.waiting ?? null;
      let next: Next | null = null;
      try {
        const current = await store.get<string>(KEYS.token);
        // With the token changed, the running request's outcome belongs to the old account.
        const same = current === token;
        if (!same && !waiting) return { failed: false, next };
        const stored = await readRecords();
        const { [request.id]: _settled, ...others } = stored;
        const aliases = await store.get<MaskedEmail[]>(KEYS.aliases);
        const cached = Array.isArray(aliases) ? aliases : [];
        const present = cached.some((item) => item.id === request.id);
        // The outcomes: the request landed in this account's cache; the alias's waiting request
        // continues; the request failed with nothing waiting.
        const landed = same && updated && present;
        const continues = waiting !== null && present && current !== undefined && current !== '';
        const failedAlone = same && !updated && !waiting;
        // With the token changed and the record gone, there is nothing to write (R115).
        if (!continues && !same && !(request.id in stored)) return { failed: false, next };
        // A failed change is sent again inside the waiting one (O71, R186); with the token
        // changed, it belonged to the old account and the waiting change goes alone.
        const carried =
          continues && same && !updated ? mergeFailed(request, waiting.request) : null;
        const resumed = continues
          ? { waiting: { ...waiting, request: carried ?? waiting.request }, token: current }
          : null;
        const continuing = resumed?.waiting.request ?? null;
        let record: ChangeRecord | null = null;
        if (continuing) record = recordOf(continuing, 'pending');
        else if (failedAlone) record = recordOf(request, 'failed');
        const changes = record ? { ...others, [request.id]: record } : others;
        const rows = cached.map((item) =>
          item.id === request.id ? applyPatch(item, request.patch) : item,
        );
        await store.set(
          landed ? { [KEYS.aliases]: rows, [KEYS.changes]: changes } : { [KEYS.changes]: changes },
        );
        if (resumed) next = resumed;
        return { failed: same && !updated, next };
      } finally {
        // Still under the lock, also when storage failed: the jobs move on together with the record.
        if (entry && next) {
          entry.token = next.token;
          entry.running = next.waiting.request;
          entry.waiting = null;
        } else {
          jobs.delete(request.id);
          waiting?.finish();
        }
      }
    });
  }

  /** Sends one request and settles it, then starts the alias's waiting request, if any. */
  async function run(token: string, request: ChangeRequest): Promise<void> {
    const updated = await send(token, request);
    let outcome: { failed: boolean; next: Next | null };
    try {
      outcome = await settle(token, request, updated);
    } catch {
      return;
    }
    if (outcome.failed) {
      try {
        await onFailure?.();
      } catch {
        // Best effort; the record already shows the failure, or the waiting change.
      }
    }
    const { next } = outcome;
    if (next) void run(next.token, next.waiting.request).then(next.waiting.finish);
  }

  async function dismiss(ids: readonly string[]): Promise<void> {
    try {
      await lock.run(async () => {
        const records = await readRecords();
        const next: ChangeRecords = {};
        let changed = false;
        for (const [id, record] of Object.entries(records)) {
          if (record.status === 'failed' && ids.includes(id)) changed = true;
          else next[id] = record;
        }
        if (changed) await store.set({ [KEYS.changes]: next });
      });
    } catch {
      // Best effort.
    }
  }

  async function reconcile(options: { deadPage: boolean }): Promise<void> {
    try {
      await lock.run(async () => {
        const aliases = await store.get<MaskedEmail[]>(KEYS.aliases);
        if (!Array.isArray(aliases)) return;
        const records = await readRecords();
        const next = reconcileRecords(records, aliases, options);
        if (next !== records) await store.set({ [KEYS.changes]: next });
      });
    } catch {
      // Best effort; the next sync reconciles again.
    }
  }

  async function hasPending(): Promise<boolean> {
    try {
      return Object.values(await readRecords()).some((record) => record.status === 'pending');
    } catch {
      return false;
    }
  }

  return {
    apply,
    dismiss,
    reconcile,
    hasPending,
  };
}
