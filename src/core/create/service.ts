import { KEYS } from '../connection/state';
import type { CreatedFields, JmapClient, JmapSession } from '../jmap/client';
import { JmapError } from '../jmap/errors';
import type { Lock } from '../lock';
import type { KeyValueStore } from '../platform';
import type { CreateArgs, MaskedEmail } from '../types';

/** The reply to the popup: the alias only, never the token or the session. */
export type CreateResult = { ok: true; alias: MaskedEmail } | { ok: false };

export interface CreateService {
  /** Never throws and never logs. Every failure calls `onFailure` and returns `{ ok: false }`. */
  create(args: CreateArgs): Promise<CreateResult>;
}

/** The cached row for a new alias (R82): Fastmail echoes neither the state nor the arguments, so merge them in. */
export function mergeCreated(args: CreateArgs, fields: CreatedFields): MaskedEmail {
  return {
    id: fields.id,
    email: fields.email,
    state: 'enabled',
    forDomain: args.forDomain ?? '',
    description: args.description ?? '',
    lastMessageAt: fields.lastMessageAt,
    createdAt: fields.createdAt,
    createdBy: fields.createdBy,
    url: fields.url,
  };
}

const FAILED: CreateResult = { ok: false };

export function createCreateService(deps: {
  store: KeyValueStore;
  client: JmapClient;
  /** Guards the read-modify-write of `aliases` (R115). */
  lock: Lock;
  /** Runs after any failure (R80: the background syncs). A throw from it is swallowed. */
  onFailure?: () => Promise<void>;
}): CreateService {
  const { store, client, lock, onFailure } = deps;

  async function attempt(args: CreateArgs): Promise<CreateResult> {
    const token = await store.get<string>(KEYS.token);
    if (token === undefined || token === '') return FAILED;
    // The token can be cleared or replaced while the request runs; nothing may then be written.
    const isCurrent = async (): Promise<boolean> => (await store.get<string>(KEYS.token)) === token;

    let session = await store.get<JmapSession>(KEYS.session);
    if (session === undefined) {
      session = await client.getSession(token);
      if (!(await isCurrent())) return FAILED;
      await store.set({ [KEYS.session]: session });
    }

    let outcome;
    try {
      outcome = await client.createMaskedEmail(session, token, args);
    } catch (error) {
      // A stored session can be stale. A 401 means nothing was created, so one retry
      // with a fresh session cannot duplicate the alias.
      if (!(error instanceof JmapError) || error.kind !== 'unauthorized') throw error;
      const fresh = await client.getSession(token);
      if (!(await isCurrent())) return FAILED;
      await store.set({ [KEYS.session]: fresh });
      outcome = await client.createMaskedEmail(fresh, token, args);
    }
    if (outcome.kind !== 'created') return FAILED;

    // One flat locked section, with no request in it (R115). Clearing the token must leave
    // no alias data behind (handoff §18), so the token check is inside it.
    const alias = mergeCreated(args, outcome.fields);
    return lock.run(async (): Promise<CreateResult> => {
      if (!(await isCurrent())) return FAILED;
      const cached = await store.get<MaskedEmail[]>(KEYS.aliases);
      const existing = Array.isArray(cached) ? cached : [];
      const next = existing.some((item) => item.id === alias.id)
        ? existing.map((item) => (item.id === alias.id ? alias : item))
        : [...existing, alias];
      // One write, so a popup never sees the alias without the marker or the marker without the alias (R96).
      await store.set({ [KEYS.aliases]: next, [KEYS.unseenCreateId]: alias.id });
      return { ok: true, alias };
    });
  }

  async function create(args: CreateArgs): Promise<CreateResult> {
    let result: CreateResult;
    try {
      result = await attempt(args);
    } catch {
      result = FAILED;
    }
    if (!result.ok) {
      try {
        await onFailure?.();
      } catch {
        // onFailure is best effort; the caller already has its failure.
      }
    }
    return result;
  }

  return { create };
}
