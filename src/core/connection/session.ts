import type { JmapClient, JmapSession } from '../jmap/client';
import { JmapError } from '../jmap/errors';
import type { KeyValueStore } from '../platform';
import { KEYS } from './state';

/** Returned when the token changed during a session fetch; the caller writes nothing. */
export const TOKEN_CHANGED: unique symbol = Symbol('token-changed');

/** Runs `call` with the stored or a fetched session; a 401 gets one retry with a fresh one. Never locks.
 * A session fetched here is not refetched after a 401 unless `retryFetchedSession` (a fresh session was just rejected). */
export async function withSession<T>(
  { store, client }: { store: KeyValueStore; client: JmapClient },
  token: string,
  call: (session: JmapSession) => Promise<T>,
  { retryFetchedSession }: { retryFetchedSession: boolean },
): Promise<T | typeof TOKEN_CHANGED> {
  const fetchSession = async (): Promise<JmapSession | typeof TOKEN_CHANGED> => {
    const fresh = await client.getSession(token);
    if ((await store.get<string>(KEYS.token)) !== token) return TOKEN_CHANGED;
    await store.set({ [KEYS.session]: fresh });
    return fresh;
  };
  const stored = await store.get<JmapSession>(KEYS.session);
  const fetched = stored === undefined;
  const session = fetched ? await fetchSession() : stored;
  if (session === TOKEN_CHANGED) return TOKEN_CHANGED;
  try {
    return await call(session);
  } catch (error) {
    if (!(error instanceof JmapError) || error.kind !== 'unauthorized') throw error;
    if (fetched && !retryFetchedSession) throw error;
    const fresh = await fetchSession();
    return fresh === TOKEN_CHANGED ? TOKEN_CHANGED : call(fresh);
  }
}
