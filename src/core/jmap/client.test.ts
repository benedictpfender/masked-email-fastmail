import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CORE_CAPABILITY,
  MASKED_EMAIL_CAPABILITY,
  SESSION_URL,
  createJmapClient,
  isFastmailApiHost,
  type FetchLike,
  type FetchResponse,
  type JmapSession,
} from './client';
import { JmapError } from './errors';

interface Call {
  url: string;
  init: Parameters<FetchLike>[1];
}

function reply(status: number, body: unknown): FetchResponse {
  return { status, ok: status >= 200 && status < 300, json: () => Promise.resolve(body) };
}

function fakeFetch(handler: (call: Call) => Promise<FetchResponse>): {
  fetch: FetchLike;
  calls: Call[];
} {
  const calls: Call[] = [];
  const fetch: FetchLike = (url, init) => {
    const call = { url, init };
    calls.push(call);
    return handler(call);
  };
  return { fetch, calls };
}

const API_URL = 'https://ams.api.fastmail.com/jmap/api/';

function sessionBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    apiUrl: API_URL,
    username: 'me@example.com',
    capabilities: { [MASKED_EMAIL_CAPABILITY]: {} },
    primaryAccounts: { [MASKED_EMAIL_CAPABILITY]: 'u123' },
    ...overrides,
  };
}

const session: JmapSession = { apiUrl: API_URL, accountId: 'u123', username: 'me@example.com' };

async function rejection(promise: Promise<unknown>): Promise<JmapError> {
  const err: unknown = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(err instanceof JmapError))
    throw new Error(`expected a JmapError rejection, got ${String(err)}`);
  return err;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('isFastmailApiHost', () => {
  it.each([
    ['https://api.fastmail.com/jmap/api/', true],
    ['https://ams.api.fastmail.com/jmap/api/', true],
    ['http://api.fastmail.com/', false],
    ['https://api.fastmail.com.evil.com/', false],
    ['https://evilapi.fastmail.com/', false],
    ['https://fastmail.com/', false],
    ['not a url', false],
  ])('%s -> %s', (url, expected) => {
    expect(isFastmailApiHost(url)).toBe(expected);
  });
});

describe('getSession', () => {
  it('sends an authorised GET to the session URL and returns the session', async () => {
    const { fetch, calls } = fakeFetch(() => Promise.resolve(reply(200, sessionBody())));
    const result = await createJmapClient({ fetch }).getSession('tok');
    expect(result).toEqual(session);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(SESSION_URL);
    expect(calls[0]?.init.method).toBe('GET');
    expect(calls[0]?.init.headers).toEqual({
      Authorization: 'Bearer tok',
      Accept: 'application/json',
    });
    expect(calls[0]?.init.body).toBeUndefined();
  });

  it('defaults username to an empty string when the server omits it', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve(reply(200, sessionBody({ username: undefined }))),
    );
    expect((await createJmapClient({ fetch }).getSession('tok')).username).toBe('');
  });

  it.each([401, 403])('maps HTTP %i to unauthorized', async (status) => {
    const { fetch } = fakeFetch(() => Promise.resolve(reply(status, {})));
    const err = await rejection(createJmapClient({ fetch }).getSession('tok'));
    expect(err.kind).toBe('unauthorized');
    expect(err.httpStatus).toBe(status);
  });

  it('maps HTTP 503 to server', async () => {
    const { fetch } = fakeFetch(() => Promise.resolve(reply(503, {})));
    const err = await rejection(createJmapClient({ fetch }).getSession('tok'));
    expect(err.kind).toBe('server');
    expect(err.httpStatus).toBe(503);
  });

  it('reports no-permission when the masked email capability is missing', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve(reply(200, sessionBody({ capabilities: {} }))),
    );
    const err = await rejection(createJmapClient({ fetch }).getSession('tok'));
    expect(err.kind).toBe('no-permission');
  });

  it('reports no-permission when primaryAccounts lacks the capability', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve(reply(200, sessionBody({ primaryAccounts: {} }))),
    );
    const err = await rejection(createJmapClient({ fetch }).getSession('tok'));
    expect(err.kind).toBe('no-permission');
  });

  it('refuses an apiUrl outside Fastmail', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve(reply(200, sessionBody({ apiUrl: 'https://evil.example/jmap/api/' }))),
    );
    const err = await rejection(createJmapClient({ fetch }).getSession('tok'));
    expect(err.kind).toBe('untrusted-host');
  });

  it('reports bad-response when json() rejects', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve({
        status: 200,
        ok: true,
        json: () => Promise.reject(new SyntaxError('bad')),
      }),
    );
    const err = await rejection(createJmapClient({ fetch }).getSession('tok'));
    expect(err.kind).toBe('bad-response');
  });

  it('reports bad-response when the body is null', async () => {
    const { fetch } = fakeFetch(() => Promise.resolve(reply(200, null)));
    const err = await rejection(createJmapClient({ fetch }).getSession('tok'));
    expect(err.kind).toBe('bad-response');
  });

  it('reports network when fetch rejects', async () => {
    const { fetch } = fakeFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    const err = await rejection(createJmapClient({ fetch }).getSession('tok'));
    expect(err.kind).toBe('network');
    expect(err.httpStatus).toBeNull();
  });

  it('reports timeout when the request outlives timeoutMs', async () => {
    vi.useFakeTimers();
    const { fetch } = fakeFetch(
      ({ init }) =>
        new Promise<FetchResponse>((_resolve, reject) => {
          init.signal.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    const pending = rejection(createJmapClient({ fetch, timeoutMs: 1000 }).getSession('tok'));
    await vi.advanceTimersByTimeAsync(1000);
    expect((await pending).kind).toBe('timeout');
  });

  it('never puts the token in an error', async () => {
    const { fetch } = fakeFetch(() => Promise.resolve(reply(401, {})));
    const err = await rejection(createJmapClient({ fetch }).getSession('secret-token-123'));
    expect(String(err)).not.toContain('secret-token-123');
    expect(err.message).toBe('JMAP unauthorized (HTTP 401)');
    expect(err.name).toBe('JmapError');
  });
});

describe('getMaskedEmails', () => {
  const full = {
    id: 'a1',
    email: 'a1@fastmail.com',
    state: 'enabled',
    forDomain: 'https://example.com',
    description: 'Shop',
    lastMessageAt: '2026-01-02T03:04:05Z',
    createdAt: '2025-01-01T00:00:00Z',
    createdBy: 'Masked Email',
    url: 'https://example.com/x',
  };

  function ok(list: unknown[]): FetchResponse {
    return reply(200, { methodResponses: [['MaskedEmail/get', { list }, '0']] });
  }

  it('posts the MaskedEmail/get request and normalises the list', async () => {
    const { fetch, calls } = fakeFetch(() =>
      Promise.resolve(
        ok([
          full,
          { id: 'a2', email: 'a2@fastmail.com', state: 'enabled' },
          { id: 'a3', email: 'a3@fastmail.com', state: 'pending', description: 7 },
          { id: 'a4', state: 'enabled' },
          { id: 'a5', email: 'a5@fastmail.com', state: 'bogus' },
          { email: 'a6@fastmail.com', state: 'enabled' },
        ]),
      ),
    );
    const result = await createJmapClient({ fetch }).getMaskedEmails(session, 'tok');

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(API_URL);
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.headers).toEqual({
      Authorization: 'Bearer tok',
      Accept: 'application/json',
      'Content-Type': 'application/json',
    });
    expect(calls[0]?.init.body).toBe(
      JSON.stringify({
        using: [CORE_CAPABILITY, MASKED_EMAIL_CAPABILITY],
        methodCalls: [['MaskedEmail/get', { accountId: 'u123', ids: null }, '0']],
      }),
    );

    const defaults = {
      forDomain: '',
      description: '',
      lastMessageAt: null,
      createdAt: '',
      createdBy: '',
      url: null,
    };
    expect(result).toEqual([
      full,
      { ...defaults, id: 'a2', email: 'a2@fastmail.com', state: 'enabled' },
      { ...defaults, id: 'a3', email: 'a3@fastmail.com', state: 'pending' },
    ]);
  });

  it('maps a forbidden method error to no-permission', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve(reply(200, { methodResponses: [['error', { type: 'forbidden' }, '0']] })),
    );
    const err = await rejection(createJmapClient({ fetch }).getMaskedEmails(session, 'tok'));
    expect(err.kind).toBe('no-permission');
  });

  it('maps any other method error to bad-response', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve(reply(200, { methodResponses: [['error', { type: 'serverFail' }, '0']] })),
    );
    const err = await rejection(createJmapClient({ fetch }).getMaskedEmails(session, 'tok'));
    expect(err.kind).toBe('bad-response');
  });

  it.each([
    ['no methodResponses', {}],
    ['empty methodResponses', { methodResponses: [] }],
    ['non-array response', { methodResponses: ['nope'] }],
    ['list not an array', { methodResponses: [['MaskedEmail/get', { list: 'x' }, '0']] }],
    ['unexpected method name', { methodResponses: [['Other/get', { list: [] }, '0']] }],
  ])('reports bad-response for %s', async (_label, body) => {
    const { fetch } = fakeFetch(() => Promise.resolve(reply(200, body)));
    const err = await rejection(createJmapClient({ fetch }).getMaskedEmails(session, 'tok'));
    expect(err.kind).toBe('bad-response');
  });

  it('maps HTTP 401 to unauthorized', async () => {
    const { fetch } = fakeFetch(() => Promise.resolve(reply(401, {})));
    const err = await rejection(createJmapClient({ fetch }).getMaskedEmails(session, 'tok'));
    expect(err.kind).toBe('unauthorized');
    expect(err.httpStatus).toBe(401);
  });

  it('refuses an untrusted apiUrl before making any request', async () => {
    const { fetch, calls } = fakeFetch(() => Promise.resolve(ok([])));
    const bad: JmapSession = { ...session, apiUrl: 'https://evil.example/jmap/api/' };
    const err = await rejection(createJmapClient({ fetch }).getMaskedEmails(bad, 'tok'));
    expect(err.kind).toBe('untrusted-host');
    expect(calls).toHaveLength(0);
  });
});

describe('createMaskedEmail', () => {
  const createdRaw = {
    id: 'm1',
    email: 'abc123@fastmail.com',
    createdAt: '2026-11-11T10:00:00Z',
    createdBy: 'API Token: Masked Mail',
    lastMessageAt: null,
    url: 'https://app.fastmail.com/masked/m1',
  };

  function created(raw: unknown = createdRaw): FetchResponse {
    return reply(200, { methodResponses: [['MaskedEmail/set', { created: { c1: raw } }, '0']] });
  }

  it('posts the MaskedEmail/set request with state enabled and the given args', async () => {
    const { fetch, calls } = fakeFetch(() => Promise.resolve(created()));
    await createJmapClient({ fetch }).createMaskedEmail(session, 'tok', {
      forDomain: 'https://example.com',
      description: 'Shop',
      emailPrefix: 'shop',
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(API_URL);
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.headers).toEqual({
      Authorization: 'Bearer tok',
      Accept: 'application/json',
      'Content-Type': 'application/json',
    });
    expect(calls[0]?.init.body).toBe(
      JSON.stringify({
        using: [CORE_CAPABILITY, MASKED_EMAIL_CAPABILITY],
        methodCalls: [
          [
            'MaskedEmail/set',
            {
              accountId: 'u123',
              create: {
                c1: {
                  forDomain: 'https://example.com',
                  description: 'Shop',
                  emailPrefix: 'shop',
                  state: 'enabled',
                },
              },
            },
            '0',
          ],
        ],
      }),
    );
  });

  it('sends state enabled even when the args smuggle in another state', async () => {
    const { fetch, calls } = fakeFetch(() => Promise.resolve(created()));
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- CreateArgs has no state key; this simulates a stray one
    const stray = { state: 'disabled', description: 'Shop' } as never;
    await createJmapClient({ fetch }).createMaskedEmail(session, 'tok', stray);
    const body = String(calls[0]?.init.body);
    expect(body).toContain('"c1":{"state":"enabled","description":"Shop"}');
    expect(body).not.toContain('disabled');
  });

  it('omits args keys that are absent and always sends state enabled', async () => {
    function bodyFor(create: Record<string, unknown>): string {
      return JSON.stringify({
        using: [CORE_CAPABILITY, MASKED_EMAIL_CAPABILITY],
        methodCalls: [['MaskedEmail/set', { accountId: 'u123', create: { c1: create } }, '0']],
      });
    }
    const empty = fakeFetch(() => Promise.resolve(created()));
    await createJmapClient({ fetch: empty.fetch }).createMaskedEmail(session, 'tok', {});
    expect(empty.calls[0]?.init.body).toBe(bodyFor({ state: 'enabled' }));

    const partial = fakeFetch(() => Promise.resolve(created()));
    await createJmapClient({ fetch: partial.fetch }).createMaskedEmail(session, 'tok', {
      description: 'Only this',
    });
    expect(partial.calls[0]?.init.body).toBe(
      bodyFor({ description: 'Only this', state: 'enabled' }),
    );
  });

  it('returns the created fields and not forDomain or description', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve(created({ ...createdRaw, forDomain: 'x', description: 'y' })),
    );
    const outcome = await createJmapClient({ fetch }).createMaskedEmail(session, 'tok', {
      forDomain: 'x',
    });
    expect(outcome).toStrictEqual({ kind: 'created', fields: createdRaw });
  });

  it('normalises missing or wrongly typed optional fields', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve(created({ id: 'm2', email: 'm2@fastmail.com', createdAt: 5, url: 7 })),
    );
    const outcome = await createJmapClient({ fetch }).createMaskedEmail(session, 'tok', {});
    expect(outcome).toEqual({
      kind: 'created',
      fields: {
        id: 'm2',
        email: 'm2@fastmail.com',
        createdAt: '',
        createdBy: '',
        lastMessageAt: null,
        url: null,
      },
    });
  });

  it('returns rejected when the server answers notCreated', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve(
        reply(200, {
          methodResponses: [
            ['MaskedEmail/set', { notCreated: { c1: { type: 'invalidProperties' } } }, '0'],
          ],
        }),
      ),
    );
    const outcome = await createJmapClient({ fetch }).createMaskedEmail(session, 'tok', {});
    expect(outcome).toEqual({ kind: 'rejected' });
  });

  it('maps a forbidden method error to no-permission', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve(reply(200, { methodResponses: [['error', { type: 'forbidden' }, '0']] })),
    );
    const err = await rejection(createJmapClient({ fetch }).createMaskedEmail(session, 'tok', {}));
    expect(err.kind).toBe('no-permission');
  });

  it('maps any other method error to bad-response', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve(reply(200, { methodResponses: [['error', { type: 'serverFail' }, '0']] })),
    );
    const err = await rejection(createJmapClient({ fetch }).createMaskedEmail(session, 'tok', {}));
    expect(err.kind).toBe('bad-response');
  });

  it.each([401, 403])('maps HTTP %i to unauthorized', async (status) => {
    const { fetch } = fakeFetch(() => Promise.resolve(reply(status, {})));
    const err = await rejection(createJmapClient({ fetch }).createMaskedEmail(session, 'tok', {}));
    expect(err.kind).toBe('unauthorized');
    expect(err.httpStatus).toBe(status);
  });

  it('maps HTTP 500 to server', async () => {
    const { fetch } = fakeFetch(() => Promise.resolve(reply(500, {})));
    const err = await rejection(createJmapClient({ fetch }).createMaskedEmail(session, 'tok', {}));
    expect(err.kind).toBe('server');
    expect(err.httpStatus).toBe(500);
  });

  it('reports network when fetch rejects', async () => {
    const { fetch } = fakeFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    const err = await rejection(createJmapClient({ fetch }).createMaskedEmail(session, 'tok', {}));
    expect(err.kind).toBe('network');
  });

  it('reports timeout when the request outlives timeoutMs', async () => {
    vi.useFakeTimers();
    const { fetch } = fakeFetch(
      ({ init }) =>
        new Promise<FetchResponse>((_resolve, reject) => {
          init.signal.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    const pending = rejection(
      createJmapClient({ fetch, timeoutMs: 1000 }).createMaskedEmail(session, 'tok', {}),
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect((await pending).kind).toBe('timeout');
  });

  it('reports bad-response when json() rejects', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve({
        status: 200,
        ok: true,
        json: () => Promise.reject(new SyntaxError('bad')),
      }),
    );
    const err = await rejection(createJmapClient({ fetch }).createMaskedEmail(session, 'tok', {}));
    expect(err.kind).toBe('bad-response');
  });

  it.each([
    ['no methodResponses', {}],
    ['empty methodResponses', { methodResponses: [] }],
    ['non-array response', { methodResponses: ['nope'] }],
    ['neither created nor notCreated', { methodResponses: [['MaskedEmail/set', {}, '0']] }],
    ['unexpected method name', { methodResponses: [['MaskedEmail/get', { list: [] }, '0']] }],
    [
      'created without an id',
      { methodResponses: [['MaskedEmail/set', { created: { c1: { email: 'a@b.c' } } }, '0']] },
    ],
    [
      'created without an email',
      { methodResponses: [['MaskedEmail/set', { created: { c1: { id: 'm1' } } }, '0']] },
    ],
    [
      'created c1 not an object',
      { methodResponses: [['MaskedEmail/set', { created: { c1: 'x' } }, '0']] },
    ],
    [
      'created for another key only',
      {
        methodResponses: [
          ['MaskedEmail/set', { created: { c2: { id: 'm1', email: 'a@b.c' } } }, '0'],
        ],
      },
    ],
  ])('reports bad-response for %s', async (_label, body) => {
    const { fetch } = fakeFetch(() => Promise.resolve(reply(200, body)));
    const err = await rejection(createJmapClient({ fetch }).createMaskedEmail(session, 'tok', {}));
    expect(err.kind).toBe('bad-response');
  });

  it('refuses an untrusted apiUrl before making any request', async () => {
    const { fetch, calls } = fakeFetch(() => Promise.resolve(created()));
    const bad: JmapSession = { ...session, apiUrl: 'https://evil.example/jmap/api/' };
    const err = await rejection(createJmapClient({ fetch }).createMaskedEmail(bad, 'tok', {}));
    expect(err.kind).toBe('untrusted-host');
    expect(calls).toHaveLength(0);
  });

  it('accepts a regional Fastmail host', async () => {
    const { fetch, calls } = fakeFetch(() => Promise.resolve(created()));
    const regional: JmapSession = { ...session, apiUrl: 'https://ams.api.fastmail.com/jmap/api/' };
    const outcome = await createJmapClient({ fetch }).createMaskedEmail(regional, 'tok', {});
    expect(outcome.kind).toBe('created');
    expect(calls[0]?.url).toBe('https://ams.api.fastmail.com/jmap/api/');
  });

  it('never puts the token in an error', async () => {
    const { fetch } = fakeFetch(() => Promise.resolve(reply(500, {})));
    const err = await rejection(
      createJmapClient({ fetch }).createMaskedEmail(session, 'secret-token-123', {}),
    );
    expect(String(err)).not.toContain('secret-token-123');
    expect(err.message).toBe('JMAP server (HTTP 500)');
  });
});

describe('updateMaskedEmail', () => {
  function bodyFor(patch: Record<string, unknown>): string {
    return JSON.stringify({
      using: [CORE_CAPABILITY, MASKED_EMAIL_CAPABILITY],
      methodCalls: [['MaskedEmail/set', { accountId: 'u123', update: { m1: patch } }, '0']],
    });
  }

  function setResponse(result: Record<string, unknown>): FetchResponse {
    return reply(200, { methodResponses: [['MaskedEmail/set', result, '0']] });
  }

  it('posts the exact MaskedEmail/set update body for a state patch', async () => {
    const { fetch, calls } = fakeFetch(() =>
      Promise.resolve(setResponse({ updated: { m1: null } })),
    );
    await createJmapClient({ fetch }).updateMaskedEmail(session, 'tok', 'm1', {
      state: 'disabled',
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(API_URL);
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.headers).toEqual({
      Authorization: 'Bearer tok',
      Accept: 'application/json',
      'Content-Type': 'application/json',
    });
    expect(calls[0]?.init.body).toBe(bodyFor({ state: 'disabled' }));
  });

  it('sends an empty description as an empty string', async () => {
    const { fetch, calls } = fakeFetch(() =>
      Promise.resolve(setResponse({ updated: { m1: null } })),
    );
    await createJmapClient({ fetch }).updateMaskedEmail(session, 'tok', 'm1', { description: '' });
    expect(calls[0]?.init.body).toBe(bodyFor({ description: '' }));
  });

  it.each([
    ['null', null],
    ['an object', { lastMessageAt: null }],
  ])('returns updated when updated holds the id (%s)', async (_label, value) => {
    const { fetch } = fakeFetch(() => Promise.resolve(setResponse({ updated: { m1: value } })));
    const outcome = await createJmapClient({ fetch }).updateMaskedEmail(session, 'tok', 'm1', {
      state: 'enabled',
    });
    expect(outcome).toBe('updated');
  });

  it.each([
    ['notFound', { type: 'notFound' }],
    ['invalidProperties', { type: 'invalidProperties' }],
  ])('returns rejected when notUpdated holds the id (%s)', async (_label, error) => {
    const { fetch } = fakeFetch(() => Promise.resolve(setResponse({ notUpdated: { m1: error } })));
    const outcome = await createJmapClient({ fetch }).updateMaskedEmail(session, 'tok', 'm1', {
      state: 'deleted',
    });
    expect(outcome).toBe('rejected');
  });

  it('maps a forbidden method error to no-permission', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve(reply(200, { methodResponses: [['error', { type: 'forbidden' }, '0']] })),
    );
    const err = await rejection(
      createJmapClient({ fetch }).updateMaskedEmail(session, 'tok', 'm1', { state: 'enabled' }),
    );
    expect(err.kind).toBe('no-permission');
  });

  it('maps any other method error to bad-response', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve(reply(200, { methodResponses: [['error', { type: 'serverFail' }, '0']] })),
    );
    const err = await rejection(
      createJmapClient({ fetch }).updateMaskedEmail(session, 'tok', 'm1', { state: 'enabled' }),
    );
    expect(err.kind).toBe('bad-response');
  });

  it.each([401, 403])('maps HTTP %i to unauthorized', async (status) => {
    const { fetch } = fakeFetch(() => Promise.resolve(reply(status, {})));
    const err = await rejection(
      createJmapClient({ fetch }).updateMaskedEmail(session, 'tok', 'm1', { state: 'enabled' }),
    );
    expect(err.kind).toBe('unauthorized');
    expect(err.httpStatus).toBe(status);
  });

  it('maps HTTP 500 to server', async () => {
    const { fetch } = fakeFetch(() => Promise.resolve(reply(500, {})));
    const err = await rejection(
      createJmapClient({ fetch }).updateMaskedEmail(session, 'tok', 'm1', { state: 'enabled' }),
    );
    expect(err.kind).toBe('server');
    expect(err.httpStatus).toBe(500);
  });

  it('reports network when fetch rejects', async () => {
    const { fetch } = fakeFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    const err = await rejection(
      createJmapClient({ fetch }).updateMaskedEmail(session, 'tok', 'm1', { state: 'enabled' }),
    );
    expect(err.kind).toBe('network');
  });

  it('reports timeout when the request outlives timeoutMs', async () => {
    vi.useFakeTimers();
    const { fetch } = fakeFetch(
      ({ init }) =>
        new Promise<FetchResponse>((_resolve, reject) => {
          init.signal.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    const pending = rejection(
      createJmapClient({ fetch, timeoutMs: 1000 }).updateMaskedEmail(session, 'tok', 'm1', {
        state: 'enabled',
      }),
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect((await pending).kind).toBe('timeout');
  });

  it.each([
    ['no methodResponses', {}],
    ['empty methodResponses', { methodResponses: [] }],
    ['neither updated nor notUpdated', { methodResponses: [['MaskedEmail/set', {}, '0']] }],
    [
      'updated for another id only',
      { methodResponses: [['MaskedEmail/set', { updated: { m2: null } }, '0']] },
    ],
    [
      'notUpdated for another id only',
      {
        methodResponses: [['MaskedEmail/set', { notUpdated: { m2: { type: 'notFound' } } }, '0']],
      },
    ],
    ['unexpected method name', { methodResponses: [['MaskedEmail/get', { list: [] }, '0']] }],
  ])('reports bad-response for %s', async (_label, body) => {
    const { fetch } = fakeFetch(() => Promise.resolve(reply(200, body)));
    const err = await rejection(
      createJmapClient({ fetch }).updateMaskedEmail(session, 'tok', 'm1', { state: 'enabled' }),
    );
    expect(err.kind).toBe('bad-response');
  });

  it.each(['constructor', 'toString', 'hasOwnProperty', '__proto__'])(
    'does not read the inherited key %s as updated or rejected',
    async (id) => {
      const { fetch } = fakeFetch(() =>
        Promise.resolve(
          reply(200, {
            methodResponses: [
              ['MaskedEmail/set', { updated: { m2: null }, notUpdated: { m3: {} } }, '0'],
            ],
          }),
        ),
      );
      const err = await rejection(
        createJmapClient({ fetch }).updateMaskedEmail(session, 'tok', id, { state: 'enabled' }),
      );
      expect(err.kind).toBe('bad-response');
    },
  );

  it('still reads an id that is its own key, even one named like an inherited key', async () => {
    const { fetch } = fakeFetch(() =>
      Promise.resolve(
        reply(
          200,
          JSON.parse(
            '{"methodResponses":[["MaskedEmail/set",{"updated":{"constructor":null}},"0"]]}',
          ),
        ),
      ),
    );
    const outcome = await createJmapClient({ fetch }).updateMaskedEmail(
      session,
      'tok',
      'constructor',
      { state: 'enabled' },
    );
    expect(outcome).toBe('updated');
  });

  it('refuses an untrusted apiUrl before making any request', async () => {
    const { fetch, calls } = fakeFetch(() =>
      Promise.resolve(setResponse({ updated: { m1: null } })),
    );
    const bad: JmapSession = { ...session, apiUrl: 'https://evil.example/jmap/api/' };
    const err = await rejection(
      createJmapClient({ fetch }).updateMaskedEmail(bad, 'tok', 'm1', { state: 'enabled' }),
    );
    expect(err.kind).toBe('untrusted-host');
    expect(calls).toHaveLength(0);
  });

  it.each<[string, FetchLike]>([
    ['HTTP 500', () => Promise.resolve(reply(500, {}))],
    ['HTTP 401', () => Promise.resolve(reply(401, {}))],
    ['a network failure', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['an empty body', () => Promise.resolve(reply(200, {}))],
    [
      'a forbidden method error',
      () =>
        Promise.resolve(reply(200, { methodResponses: [['error', { type: 'forbidden' }, '0']] })),
    ],
  ])('never puts the token in an error (%s)', async (_label, fetch) => {
    const err = await rejection(
      createJmapClient({ fetch }).updateMaskedEmail(session, 'secret-token-123', 'm1', {
        state: 'enabled',
      }),
    );
    expect(String(err)).not.toContain('secret-token-123');
    expect(err.message).not.toContain('secret-token-123');
  });
});
