import { KEYS } from '../connection/state';
import type { JmapClient, JmapSession } from '../jmap/client';
import { JmapError } from '../jmap/errors';
import type { Lock } from '../lock';
import type { KeyValueStore } from '../platform';
import type { MaskedEmail } from '../types';
import { applyPatch } from './display';
import { createAliasQueues } from './queues';
import { reconcileRecords } from './reconcile';
import type { ChangePatch, ChangeRecords, ChangeRequest } from './types';

export interface ChangeService {
  /**
   * Runs one row action in the background (O32, O37). Resolves when the job that carries
   * the request has ended; never rejects, never logs.
   */
  apply(request: ChangeRequest): Promise<void>;
  /** Removes the `failed` records of these aliases; a `pending` record is never removed. */
  dismiss(ids: readonly string[]): Promise<void>;
  /** Marks the `failed` records of these aliases as seen; a `pending` record is never marked. */
  markSeen(ids: readonly string[]): Promise<void>;
  /** Settles the records against the cache (R106). `deadPage` is true only at background start. */
  reconcile(options: { deadPage: boolean }): Promise<void>;
  /** Whether any record is `pending`. */
  hasPending(): Promise<boolean>;
}

/** Newer values replace older ones per field; the kind is the newer request's (R116). */
function mergeRequests(waiting: ChangeRequest, incoming: ChangeRequest): ChangeRequest {
  const patch: ChangePatch = { ...waiting.patch };
  if (incoming.patch.state !== undefined) patch.state = incoming.patch.state;
  if (incoming.patch.description !== undefined) patch.description = incoming.patch.description;
  return { id: incoming.id, kind: incoming.kind, patch };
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

  /** Locked: writes the `pending` record. Returns the token the job runs with, or null when it must not run. */
  function begin(request: ChangeRequest): Promise<string | null> {
    return lock.run(async () => {
      const token = await store.get<string>(KEYS.token);
      if (token === undefined || token === '') return null;
      const aliases = await store.get<MaskedEmail[]>(KEYS.aliases);
      if (!Array.isArray(aliases) || !aliases.some((item) => item.id === request.id)) return null;
      const records = await readRecords();
      await store.set({
        [KEYS.changes]: {
          ...records,
          [request.id]: {
            kind: request.kind,
            patch: request.patch,
            status: 'pending',
            at: now(),
          },
        },
      });
      return token;
    });
  }

  /** Unlocked: the request. True only when Fastmail applied the patch. */
  async function send(token: string, request: ChangeRequest): Promise<boolean> {
    // The token can be cleared or replaced while the request runs; nothing may then be written.
    const isCurrent = async (): Promise<boolean> => (await store.get<string>(KEYS.token)) === token;
    try {
      let session = await store.get<JmapSession>(KEYS.session);
      if (session === undefined) {
        session = await client.getSession(token);
        if (!(await isCurrent())) return false;
        await store.set({ [KEYS.session]: session });
      }
      let outcome;
      try {
        outcome = await client.updateMaskedEmail(session, token, request.id, request.patch);
      } catch (error) {
        // A stored session can be stale. A 401 means nothing was changed, so one retry
        // with a fresh session cannot apply the change twice.
        if (!(error instanceof JmapError) || error.kind !== 'unauthorized') throw error;
        const fresh = await client.getSession(token);
        if (!(await isCurrent())) return false;
        await store.set({ [KEYS.session]: fresh });
        outcome = await client.updateMaskedEmail(fresh, token, request.id, request.patch);
      }
      return outcome === 'updated';
    } catch {
      return false;
    }
  }

  /**
   * Locked: one `store.set` for the outcome (R103). Returns false when the token changed and
   * nothing was written.
   */
  function settle(token: string, request: ChangeRequest, updated: boolean): Promise<boolean> {
    return lock.run(async () => {
      if ((await store.get<string>(KEYS.token)) !== token) return false;
      const records = await readRecords();
      if (updated) {
        const { [request.id]: _done, ...rest } = records;
        const aliases = await store.get<MaskedEmail[]>(KEYS.aliases);
        const cached = Array.isArray(aliases) ? aliases : [];
        const present = cached.some((item) => item.id === request.id);
        await store.set({
          ...(present && {
            [KEYS.aliases]: cached.map((item) =>
              item.id === request.id ? applyPatch(item, request.patch) : item,
            ),
          }),
          [KEYS.changes]: rest,
        });
      } else {
        await store.set({
          [KEYS.changes]: {
            ...records,
            [request.id]: {
              kind: request.kind,
              patch: request.patch,
              status: 'failed',
              at: now(),
            },
          },
        });
      }
      return true;
    });
  }

  async function job(request: ChangeRequest): Promise<void> {
    try {
      const token = await begin(request);
      if (token === null) return;
      const updated = await send(token, request);
      const written = await settle(token, request, updated);
      if (!updated && written) {
        // A throw from onFailure is best effort and ends in the catch below; the record already shows the failure.
        await onFailure?.();
      }
    } catch {
      // The service never throws; a storage failure leaves the row as the cache has it.
    }
  }

  const queues = createAliasQueues<ChangeRequest>({
    merge: mergeRequests,
    run: (_id, request) => job(request),
  });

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

  async function markSeen(ids: readonly string[]): Promise<void> {
    try {
      await lock.run(async () => {
        const records = await readRecords();
        const next: ChangeRecords = {};
        let changed = false;
        for (const [id, record] of Object.entries(records)) {
          if (record.status === 'failed' && record.seen !== true && ids.includes(id)) {
            next[id] = { ...record, seen: true };
            changed = true;
          } else {
            next[id] = record;
          }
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
    apply: (request) => queues.submit(request.id, request),
    dismiss,
    markSeen,
    reconcile,
    hasPending,
  };
}
