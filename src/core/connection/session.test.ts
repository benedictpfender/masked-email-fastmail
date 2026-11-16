import { describe, expect, it } from 'vitest';
import { FRESH_SESSION, TOKEN, fakeClient } from '../testing/fixtures';
import { createMemoryStore } from '../testing/memoryStore';
import { JmapError } from '../jmap/errors';
import { TOKEN_CHANGED, withSession } from './session';
import { KEYS } from './state';

describe('withSession', () => {
  it('with no stored session and retryFetchedSession, a 401 refetches the session once', async () => {
    const store = createMemoryStore({ [KEYS.token]: TOKEN });
    const client = fakeClient();
    let attempts = 0;
    const result = await withSession(
      { store, client },
      TOKEN,
      (session) => {
        attempts += 1;
        return attempts === 1
          ? Promise.reject(new JmapError('unauthorized', 401))
          : Promise.resolve(session.accountId);
      },
      { retryFetchedSession: true },
    );
    expect(result).toBe('u2');
    expect(attempts).toBe(2);
    expect(client.getSession).toHaveBeenCalledTimes(2);
  });

  it('writes nothing when the token changes during the first fetch', async () => {
    const store = createMemoryStore({ [KEYS.token]: TOKEN });
    const client = fakeClient({
      getSession: async () => {
        await store.set({ [KEYS.token]: 'other' });
        return FRESH_SESSION;
      },
    });
    const result = await withSession(
      { store, client },
      TOKEN,
      () => Promise.reject(new Error('not called')),
      { retryFetchedSession: true },
    );
    expect(result).toBe(TOKEN_CHANGED);
    expect(await store.get(KEYS.session)).toBeUndefined();
  });
});
