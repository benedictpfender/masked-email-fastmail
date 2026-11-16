import { KEYS } from '../connection/state';
import type { KeyValueStore } from '../platform';
import type { JmapClient, JmapSession } from './client';
import { JmapError } from './errors';

/** Returned when the stored token changed while a session was being fetched; the caller writes nothing. */
export const TOKEN_CHANGED: unique symbol = Symbol('token-changed');

/**
 * Runs `call` with the stored session, or with a fetched one when none is stored. A 401 gets one
 * retry with a freshly fetched session, unless that session was fetched in this call and
 * `retryFetchedSession` is false. Every fetched session is stored only if `token` is still the
 * stored token; otherwise the result is TOKEN_CHANGED. Any other error propagates.
 * It takes no lock: the caller keeps its own token check and locked section (R115).
 */
export async function withSession<T>(
  deps: { store: KeyValueStore; client: JmapClient },
  token: string,
  call: (session: JmapSession) => Promise<T>,
  options: { retryFetchedSession: boolean },
): Promise<T | typeof TOKEN_CHANGED> {
  const { store, client } = deps;

  const fetchSession = async (): Promise<JmapSession | typeof TOKEN_CHANGED> => {
    const fresh = await client.getSession(token);
    if ((await store.get<string>(KEYS.token)) !== token) return TOKEN_CHANGED;
    await store.set({ [KEYS.session]: fresh });
    return fresh;
  };

  let session = await store.get<JmapSession>(KEYS.session);
  let fetched = false;
  if (session === undefined) {
    const fresh = await fetchSession();
    if (fresh === TOKEN_CHANGED) return TOKEN_CHANGED;
    session = fresh;
    fetched = true;
  }

  try {
    return await call(session);
  } catch (error) {
    // A stored session can be stale; a 401 gets one fresh session and one retry.
    if (!(error instanceof JmapError) || error.kind !== 'unauthorized') throw error;
    if (fetched && !options.retryFetchedSession) throw error;
    const fresh = await fetchSession();
    if (fresh === TOKEN_CHANGED) return TOKEN_CHANGED;
    return call(fresh);
  }
}
