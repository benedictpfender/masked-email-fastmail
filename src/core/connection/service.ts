import type { JmapClient, JmapSession } from '../jmap/client';
import { parseSiteIcons } from '../icons/validate';
import { JmapError } from '../jmap/errors';
import type { Lock } from '../lock';
import type { KeyValueStore } from '../platform';
import type { MaskedEmail } from '../types';
import { statusForError } from './errors';
import { mergeSyncResult } from './merge';
import { INITIAL_CONNECTION, KEYS, SCHEMA_VERSION, isSyncing, type ConnectionState } from './state';

export interface ConnectionService {
  /** Run on every background start: migrate the schema and repair state left by a killed event page. Returns whether a sync should follow. */
  startup(): Promise<{ needsSync: boolean }>;
  saveToken(token: string): Promise<void>;
  clearToken(): Promise<void>;
  sync(): Promise<void>;
}

const UNREACHABLE = 'Couldn’t reach Fastmail';

/** Runs `body`, returning `fallback` instead of throwing: service methods never throw. */
async function guarded<T>(fallback: T, body: () => Promise<T>): Promise<T> {
  try {
    return await body();
  } catch {
    return fallback;
  }
}

/**
 * Owns the token check, the sync and the stored connection state.
 * No method throws: every failure is recorded in `connection`. Error details come from
 * statusForError, so neither the token nor a URL can reach storage through an error.
 */
export function createConnectionService(deps: {
  store: KeyValueStore;
  client: JmapClient;
  now: () => number;
  /** Guards the final read and write of `aliases` against the change and create services, and the store writes of `saveToken` and `clearToken` (R115). */
  lock: Lock;
}): ConnectionService {
  const { store, client, now, lock } = deps;

  async function readConnection(): Promise<ConnectionState> {
    return (await store.get<ConnectionState>(KEYS.connection)) ?? INITIAL_CONNECTION;
  }

  /**
   * True when `icons` is stored and does not belong to `account` (R139). A malformed value counts
   * as another account's. Icons are only written for the connected account, so when the stored
   * connection is already that account the icons value is not read at all. Call it under the lock.
   */
  async function iconsAreStale(account: string): Promise<boolean> {
    if ((await readConnection()).account === account) return false;
    const stored = await store.get<unknown>(KEYS.icons);
    return stored !== undefined && parseSiteIcons(stored)?.account !== account;
  }

  async function failWith(previous: ConnectionState, error: unknown): Promise<void> {
    await store.set({
      [KEYS.connection]: {
        ...previous,
        ...statusForError(error),
        syncingSince: null,
      } satisfies ConnectionState,
    });
  }

  async function startup(): Promise<{ needsSync: boolean }> {
    let needsSync = false;
    const hasToken = (await store.get<string>(KEYS.token)) !== undefined;

    const schemaVersion = await store.get<number>(KEYS.schemaVersion);
    if (schemaVersion !== SCHEMA_VERSION) {
      await store.remove([KEYS.session, KEYS.aliases, KEYS.connection, KEYS.icons]);
      await store.set({ [KEYS.schemaVersion]: SCHEMA_VERSION });
      needsSync = hasToken;
    }

    const stored = await store.get<ConnectionState>(KEYS.connection);
    if (stored === undefined) {
      const initial: ConnectionState = hasToken
        ? { ...INITIAL_CONNECTION, status: 'sync-error', errorDetail: UNREACHABLE }
        : INITIAL_CONNECTION;
      await store.set({ [KEYS.connection]: initial });
      return { needsSync };
    }

    let repaired = stored;
    if (repaired.status === 'checking') {
      repaired = hasToken
        ? { ...repaired, status: 'sync-error', errorDetail: UNREACHABLE }
        : { ...repaired, status: 'not-set-up', errorDetail: null };
      needsSync = needsSync || hasToken;
    }
    if (repaired.syncingSince !== null) {
      // startup runs once per page lifetime, before this instance has synced, so any
      // syncingSince belongs to a dead page, however recent.
      repaired = { ...repaired, syncingSince: null };
      needsSync = needsSync || hasToken;
    }
    if (repaired !== stored) await store.set({ [KEYS.connection]: repaired });
    return { needsSync };
  }

  async function saveToken(raw: string): Promise<void> {
    const token = raw.trim();
    if (token === '') return;

    const previous = await readConnection();
    await store.set({
      [KEYS.connection]: {
        ...previous,
        status: 'checking',
        errorDetail: null,
      } satisfies ConnectionState,
    });
    try {
      const session = await client.getSession(token);
      const aliases = await client.getMaskedEmails(session, token);
      // A new account has no use for the old one's notes of changes (R103) or saved icons
      // (R139). The store writes are locked, so a settle of the old account cannot land
      // between them (R115).
      await lock.run(async () => {
        await store.remove(
          (await iconsAreStale(session.username)) ? [KEYS.changes, KEYS.icons] : [KEYS.changes],
        );
        await store.set({
          [KEYS.token]: token,
          [KEYS.session]: session,
          [KEYS.aliases]: aliases,
          [KEYS.connection]: {
            status: 'connected',
            account: session.username,
            lastSyncedAt: now(),
            syncingSince: null,
            errorDetail: null,
          } satisfies ConnectionState,
        });
      });
    } catch (error) {
      const { status, errorDetail } = statusForError(error);
      if (status === 'invalid-token' || status === 'no-permission') {
        // The token is wrong: drop it and its session, but keep the cached aliases. The
        // change records go too: a `pending` one would show a patched row until the next start.
        await lock.run(async () => {
          await store.remove([KEYS.token, KEYS.session, KEYS.changes]);
          await store.set({
            [KEYS.connection]: {
              ...INITIAL_CONNECTION,
              status,
              errorDetail,
              lastSyncedAt: previous.lastSyncedAt,
            } satisfies ConnectionState,
          });
        });
      } else {
        // The token could not be verified. Keep it so a retry can use it, but drop the
        // session: it may belong to the previous token's account.
        await lock.run(async () => {
          await store.remove([KEYS.session]);
          await store.set({
            [KEYS.token]: token,
            [KEYS.connection]: {
              ...previous,
              status,
              errorDetail,
              syncingSince: null,
              account: null,
            } satisfies ConnectionState,
          });
        });
      }
    }
  }

  async function clearToken(): Promise<void> {
    // Locked, so a settle in flight cannot write the old account's rows or records back (R115).
    await lock.run(async () => {
      await store.remove([
        KEYS.token,
        KEYS.session,
        KEYS.aliases,
        KEYS.unseenCreateId,
        KEYS.changes,
      ]);
      await store.set({ [KEYS.connection]: INITIAL_CONNECTION });
    });
  }

  async function sync(): Promise<void> {
    const token = await store.get<string>(KEYS.token);
    const previous = await readConnection();
    if (token === undefined || token === '') {
      // Keep a rejected-token state (and its detail) visible; only reset states that
      // describe a token which no longer exists.
      if (
        previous.status === 'connected' ||
        previous.status === 'checking' ||
        previous.status === 'sync-error'
      ) {
        await store.set({ [KEYS.connection]: INITIAL_CONNECTION });
      }
      return;
    }
    // A token check is in flight (saveToken); writing here would overwrite `checking`.
    if (previous.status === 'checking') return;
    if (isSyncing(previous, now())) return;

    // Aliases cached before this sync's fetch began; see mergeSyncResult.
    const cachedAtStart = (await store.get<MaskedEmail[]>(KEYS.aliases)) ?? [];
    await store.set({
      [KEYS.connection]: { ...previous, syncingSince: now() } satisfies ConnectionState,
    });

    // The token can be cleared or replaced while requests are in flight. Results that
    // arrive after that belong to the old token and must not be written.
    const isCurrent = async (): Promise<boolean> => (await store.get<string>(KEYS.token)) === token;
    const fetchSession = async (): Promise<JmapSession | null> => {
      const fresh = await client.getSession(token);
      if (!(await isCurrent())) return null;
      await store.set({ [KEYS.session]: fresh });
      return fresh;
    };

    try {
      let session = await store.get<JmapSession>(KEYS.session);
      let aliases: MaskedEmail[];
      if (session === undefined) {
        const fresh = await fetchSession();
        if (fresh === null) return;
        session = fresh;
        aliases = await client.getMaskedEmails(session, token);
      } else {
        try {
          aliases = await client.getMaskedEmails(session, token);
        } catch (error) {
          // A stored session can be stale; a 401 gets one fresh session and one retry.
          if (!(error instanceof JmapError) || error.kind !== 'unauthorized') throw error;
          const fresh = await fetchSession();
          if (fresh === null) return;
          session = fresh;
          aliases = await client.getMaskedEmails(session, token);
        }
      }
      // One flat locked section, with no request in it (R115). The token check is inside it,
      // so a clearToken or saveToken that landed first makes this write nothing.
      await lock.run(async () => {
        if (!(await isCurrent())) return;
        if (await iconsAreStale(session.username)) await store.remove([KEYS.icons]);
        // A create or a settled change may have cached a row while the fetch ran (R79, O37).
        const cachedNow = (await store.get<MaskedEmail[]>(KEYS.aliases)) ?? [];
        await store.set({
          [KEYS.aliases]: mergeSyncResult(aliases, cachedAtStart, cachedNow),
          [KEYS.connection]: {
            status: 'connected',
            account: session.username,
            lastSyncedAt: now(),
            syncingSince: null,
            errorDetail: null,
          } satisfies ConnectionState,
        });
      });
    } catch (error) {
      if (!(await isCurrent())) return;
      await failWith(previous, error);
    }
  }

  /** Runs a method body so that nothing escapes; a store failure leaves the state as it was. */
  return {
    startup: () => guarded({ needsSync: false }, startup),
    saveToken: (token) => guarded(undefined, () => saveToken(token)),
    clearToken: () => guarded(undefined, clearToken),
    sync: () => guarded(undefined, sync),
  };
}
