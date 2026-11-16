import { describe, expect, it } from 'vitest';
import { KEYS } from '../connection/state';
import { FRESH_SESSION, SESSION, TOKEN, fakeClient } from '../testing/fixtures';
import { createMemoryStore } from '../testing/memoryStore';
import { JmapError } from './errors';
import { TOKEN_CHANGED, withSession } from './session';

/** What one run of `call` does: answers, or rejects with a 401 or a non-401 error. */
type Step = 'ok' | '401' | 'boom';

interface Row {
  name: string;
  stored: boolean;
  retryFetchedSession: boolean;
  /** One entry per `call` run, in order. */
  steps: Step[];
  /** The 1-based getSession call during which the stored token changes. */
  tokenChangesDuringFetch?: number;
  /** The call sequence: `getSession`, and `call:<accountId>` for each run of `call`. */
  calls: string[];
  /** The returned value, the JmapError kind or error text of a rejection, or `changed` for TOKEN_CHANGED. */
  outcome: 'value' | 'unauthorized' | 'Error: boom' | 'changed';
  /** The accountId stored under `session` afterwards. */
  storedAccount: string | undefined;
}

const ROWS: Row[] = [
  {
    name: 'stored session, call ok',
    stored: true,
    retryFetchedSession: false,
    steps: ['ok'],
    calls: ['call:u1'],
    outcome: 'value',
    storedAccount: 'u1',
  },
  {
    name: 'stored session, a 401 then ok: the fresh session is stored',
    stored: true,
    retryFetchedSession: false,
    steps: ['401', 'ok'],
    calls: ['call:u1', 'getSession', 'call:u2'],
    outcome: 'value',
    storedAccount: 'u2',
  },
  {
    name: 'stored session, a 401 twice: the error propagates',
    stored: true,
    retryFetchedSession: false,
    steps: ['401', '401'],
    calls: ['call:u1', 'getSession', 'call:u2'],
    outcome: 'unauthorized',
    storedAccount: 'u2',
  },
  {
    name: 'no session, fetch, call ok',
    stored: false,
    retryFetchedSession: false,
    steps: ['ok'],
    calls: ['getSession', 'call:u2'],
    outcome: 'value',
    storedAccount: 'u2',
  },
  {
    name: 'no session, then a 401, retryFetchedSession false: propagates and nothing is refetched',
    stored: false,
    retryFetchedSession: false,
    steps: ['401'],
    calls: ['getSession', 'call:u2'],
    outcome: 'unauthorized',
    storedAccount: 'u2',
  },
  {
    name: 'no session, then a 401, retryFetchedSession true: refetches once',
    stored: false,
    retryFetchedSession: true,
    steps: ['401', 'ok'],
    calls: ['getSession', 'call:u2', 'getSession', 'call:u2'],
    outcome: 'value',
    storedAccount: 'u2',
  },
  {
    name: 'the token changes during the first fetch: TOKEN_CHANGED, nothing stored',
    stored: false,
    retryFetchedSession: true,
    steps: [],
    tokenChangesDuringFetch: 1,
    calls: ['getSession'],
    outcome: 'changed',
    storedAccount: undefined,
  },
  {
    name: 'the token changes during the retry fetch: TOKEN_CHANGED, the stale session stays',
    stored: true,
    retryFetchedSession: false,
    steps: ['401'],
    tokenChangesDuringFetch: 1,
    calls: ['call:u1', 'getSession'],
    outcome: 'changed',
    storedAccount: 'u1',
  },
  {
    name: 'a non-401 error propagates without a fetch',
    stored: true,
    retryFetchedSession: true,
    steps: ['boom'],
    calls: ['call:u1'],
    outcome: 'Error: boom',
    storedAccount: 'u1',
  },
];

describe('withSession', () => {
  it.each(ROWS)('$name', async (row) => {
    const store = createMemoryStore({
      [KEYS.token]: TOKEN,
      ...(row.stored && { [KEYS.session]: SESSION }),
    });
    const calls: string[] = [];
    let fetches = 0;
    const client = fakeClient({
      getSession: async () => {
        calls.push('getSession');
        fetches += 1;
        if (fetches === row.tokenChangesDuringFetch) await store.set({ [KEYS.token]: 'other' });
        return FRESH_SESSION;
      },
    });
    const steps = [...row.steps];

    const run = withSession(
      { store, client },
      TOKEN,
      (session) => {
        calls.push(`call:${session.accountId}`);
        const step = steps.shift();
        if (step === '401') return Promise.reject(new JmapError('unauthorized', 401));
        if (step === 'boom') return Promise.reject(new Error('boom'));
        return Promise.resolve('value');
      },
      { retryFetchedSession: row.retryFetchedSession },
    );

    // Settle first, then compare one value, so the assertion is not conditional.
    const settled = await run.then(
      (value) => (value === TOKEN_CHANGED ? 'changed' : value),
      (error: unknown) => (error instanceof JmapError ? error.kind : String(error)),
    );
    expect(settled).toBe(row.outcome);

    expect(calls).toEqual(row.calls);
    const session = await store.get<typeof SESSION>(KEYS.session);
    expect(session?.accountId).toBe(row.storedAccount);
  });
});
