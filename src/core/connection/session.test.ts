import { describe, expect, it } from 'vitest';
import { FRESH_SESSION, SESSION, TOKEN, fakeClient } from '../testing/fixtures';
import { createMemoryStore } from '../testing/memoryStore';
import { JmapError } from '../jmap/errors';
import { TOKEN_CHANGED, withSession } from './session';
import { KEYS } from './state';

type Step = 'ok' | '401' | 'boom';
// [name, stored session, retryFetchedSession, steps of `call`, fetch that changes the token or rejects, calls, outcome, stored accountId]
type Row = [string, boolean, boolean, Step[], 'token' | 'reject' | '', string[], string, string?];
const U1 = 'call:u1';
const U2 = 'call:u2';
const GET = 'getSession';

const ROWS: Row[] = [
  ['stored, ok', true, false, ['ok'], '', [U1], 'value', 'u1'],
  [
    'stored, 401 then ok stores the fresh session',
    true,
    false,
    ['401', 'ok'],
    '',
    [U1, GET, U2],
    'value',
    'u2',
  ],
  ['stored, 401 twice', true, false, ['401', '401'], '', [U1, GET, U2], 'unauthorized', 'u2'],
  ['none, fetch, ok', false, false, ['ok'], '', [GET, U2], 'value', 'u2'],
  ['none, 401, no retry: no refetch', false, false, ['401'], '', [GET, U2], 'unauthorized', 'u2'],
  [
    'none, 401, retry: refetches once',
    false,
    true,
    ['401', 'ok'],
    '',
    [GET, U2, GET, U2],
    'value',
    'u2',
  ],
  ['token changes in the first fetch', false, true, [], 'token', [GET], 'changed'],
  ['token changes in the retry fetch', true, false, ['401'], 'token', [U1, GET], 'changed', 'u1'],
  ['non-401 error', true, true, ['boom'], '', [U1], 'Error: boom', 'u1'],
  ['getSession rejects', false, true, [], 'reject', [GET], 'Error: down'],
];

describe('withSession', () => {
  it.each(ROWS)(
    '%s',
    async (_name, stored, retryFetchedSession, steps, fetch, calls, outcome, account) => {
      const store = createMemoryStore({
        [KEYS.token]: TOKEN,
        ...(stored && { [KEYS.session]: SESSION }),
      });
      const log: string[] = [];
      const client = fakeClient({
        getSession: async () => {
          log.push(GET);
          if (fetch === 'reject') throw new Error('down');
          if (fetch === 'token') await store.set({ [KEYS.token]: 'other' });
          return FRESH_SESSION;
        },
      });
      const run = withSession(
        { store, client },
        TOKEN,
        (session) => {
          log.push(`call:${session.accountId}`);
          const step = steps.shift();
          if (step === '401') return Promise.reject(new JmapError('unauthorized', 401));
          return step === 'boom' ? Promise.reject(new Error('boom')) : Promise.resolve('value');
        },
        { retryFetchedSession },
      );
      const settled = await run.then(
        (value) => (value === TOKEN_CHANGED ? 'changed' : value),
        (error: unknown) => (error instanceof JmapError ? error.kind : String(error)),
      );
      expect([settled, log]).toEqual([outcome, calls]);
      expect((await store.get<typeof SESSION>(KEYS.session))?.accountId).toBe(account);
    },
  );
});
