import { afterEach, describe, expect, it, vi } from 'vitest';
import { SESSION, TOKEN, alias } from '../testing/fixtures';
import {
  CORE_CAPABILITY,
  MASKED_EMAIL_CAPABILITY,
  SESSION_URL,
  createJmapClient,
  isFastmailApiHost,
  type FetchLike,
  type FetchResponse,
  type JmapClient,
  type JmapSession,
} from './client';
import { JmapError, type JmapErrorKind } from './errors';

interface Call {
  url: string;
  init: Parameters<FetchLike>[1];
}

type Respond = (call: Call) => Promise<FetchResponse>;

const TIMEOUT_MS = 1000;
const EVIL_SESSION: JmapSession = { ...SESSION, apiUrl: 'https://evil.example/jmap/api/' };

function reply(status: number, body: unknown): FetchResponse {
  return { status, ok: status >= 200 && status < 300, json: () => Promise.resolve(body) };
}

const respondWith =
  (status: number, body: unknown): Respond =>
  () =>
    Promise.resolve(reply(status, body));

function setup(respond: Respond): { client: JmapClient; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: FetchLike = (url, init) => {
    const call = { url, init };
    calls.push(call);
    return respond(call);
  };
  return { client: createJmapClient({ fetch, timeoutMs: TIMEOUT_MS }), calls };
}

/** The request body the client sent, parsed. */
function sentBody(call: Call | undefined): unknown {
  const parsed: unknown = JSON.parse(String(call?.init.body));
  return parsed;
}

function envelope(method: string, args: unknown): unknown {
  return {
    using: [CORE_CAPABILITY, MASKED_EMAIL_CAPABILITY],
    methodCalls: [[method, args, '0']],
  };
}

/** What a rejection shows; `leaksToken` is true when the error mentions TOKEN anywhere. */
async function failure(promise: Promise<unknown>) {
  const err: unknown = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(err instanceof JmapError))
    throw new Error(`expected a JmapError rejection, got ${String(err)}`);
  return {
    kind: err.kind,
    httpStatus: err.httpStatus,
    message: err.message,
    leaksToken: String(err).includes(TOKEN) || err.message.includes(TOKEN),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

// Guarantee: host check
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

interface ErrorCase {
  label: string;
  respond: Respond;
  kind: JmapErrorKind;
  status: number | null;
  /** Only the kind and status, never the token, a URL or a body. */
  message: string;
}

const errorCase = (
  label: string,
  respond: Respond,
  kind: JmapErrorKind,
  status: number | null = null,
): ErrorCase => ({
  label,
  respond,
  kind,
  status,
  message: status === null ? `JMAP ${kind}` : `JMAP ${kind} (HTTP ${status})`,
});

const methodError =
  (type: string): Respond =>
  () =>
    Promise.resolve(reply(200, { methodResponses: [['error', { type }, '0']] }));

const HTTP_401 = errorCase('HTTP 401', respondWith(401, {}), 'unauthorized', 401);
const HTTP_403 = errorCase('HTTP 403', respondWith(403, {}), 'unauthorized', 403);
const HTTP_500 = errorCase('HTTP 500', respondWith(500, {}), 'server', 500);
const NETWORK = errorCase(
  'fetch rejects',
  () => Promise.reject(new TypeError('Failed to fetch')),
  'network',
);
const TIMEOUT = errorCase(
  'the request outlives timeoutMs',
  ({ init }) =>
    new Promise<FetchResponse>((_resolve, reject) => {
      init.signal.addEventListener('abort', () =>
        reject(new DOMException('aborted', 'AbortError')),
      );
    }),
  'timeout',
);
const BAD_JSON = errorCase(
  'json() rejects',
  () =>
    Promise.resolve({
      status: 200,
      ok: true,
      json: () => Promise.reject(new SyntaxError('bad')),
    }),
  'bad-response',
);
const FORBIDDEN = errorCase('a forbidden method error', methodError('forbidden'), 'no-permission');
const OTHER_METHOD_ERROR = errorCase(
  'any other method error',
  methodError('serverFail'),
  'bad-response',
);

interface Method {
  name: string;
  /** Whether the call takes the session whose apiUrl it must check. */
  takesSession: boolean;
  call: (client: JmapClient, session: JmapSession) => Promise<unknown>;
  /** The transport and method errors this method is tested against. */
  cases: ErrorCase[];
}

const methods: Method[] = [
  {
    name: 'getSession',
    takesSession: false,
    call: (client) => client.getSession(TOKEN),
    cases: [HTTP_401, HTTP_403, HTTP_500, NETWORK, TIMEOUT, BAD_JSON],
  },
  {
    name: 'getMaskedEmails',
    takesSession: true,
    call: (client, session) => client.getMaskedEmails(session, TOKEN),
    cases: [HTTP_401, FORBIDDEN, OTHER_METHOD_ERROR],
  },
  {
    name: 'createMaskedEmail',
    takesSession: true,
    call: (client, session) => client.createMaskedEmail(session, TOKEN, {}),
    cases: [
      HTTP_401,
      HTTP_403,
      HTTP_500,
      NETWORK,
      TIMEOUT,
      BAD_JSON,
      FORBIDDEN,
      OTHER_METHOD_ERROR,
    ],
  },
  {
    name: 'updateMaskedEmail',
    takesSession: true,
    call: (client, session) => client.updateMaskedEmail(session, TOKEN, 'm1', { state: 'enabled' }),
    cases: [HTTP_401, HTTP_403, HTTP_500, NETWORK, TIMEOUT, FORBIDDEN, OTHER_METHOD_ERROR],
  },
];

describe.each(methods)('$name transport errors', ({ call, cases }) => {
  // Guarantee: token never leaks
  it.each(cases)('maps $label to $kind', async ({ respond, kind, status, message }) => {
    vi.useFakeTimers();
    const { client } = setup(respond);
    const pending = failure(call(client, SESSION));
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
    expect(await pending).toEqual({ kind, httpStatus: status, message, leaksToken: false });
  });
});

describe.each(methods.filter((method) => method.takesSession))('$name', ({ call }) => {
  // Guarantee: host check
  // Guarantee: token never leaks
  it('refuses an untrusted apiUrl before making any request', async () => {
    const { client, calls } = setup(respondWith(200, {}));
    expect(await failure(call(client, EVIL_SESSION))).toMatchObject({
      kind: 'untrusted-host',
      leaksToken: false,
    });
    expect(calls).toHaveLength(0);
  });
});

describe('getSession', () => {
  function sessionBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      apiUrl: SESSION.apiUrl,
      username: SESSION.username,
      capabilities: { [MASKED_EMAIL_CAPABILITY]: {} },
      primaryAccounts: { [MASKED_EMAIL_CAPABILITY]: SESSION.accountId },
      ...overrides,
    };
  }

  // Guarantee: token never leaks
  it('sends an authorised GET to the session URL and returns the session', async () => {
    const { client, calls } = setup(respondWith(200, sessionBody()));
    expect(await client.getSession(TOKEN)).toEqual(SESSION);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(SESSION_URL);
    expect(calls[0]?.init.method).toBe('GET');
    expect(calls[0]?.init.headers).toEqual({
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/json',
    });
    expect(calls[0]?.init.body).toBeUndefined();
  });

  it('defaults username to an empty string when the server omits it', async () => {
    const { client } = setup(respondWith(200, sessionBody({ username: undefined })));
    expect((await client.getSession(TOKEN)).username).toBe('');
  });

  // Guarantee: token never leaks
  it.each<[string, unknown, JmapErrorKind]>([
    ['the masked email capability is missing', sessionBody({ capabilities: {} }), 'no-permission'],
    ['primaryAccounts lacks the capability', sessionBody({ primaryAccounts: {} }), 'no-permission'],
    // Guarantee: host check
    [
      'the apiUrl is outside Fastmail',
      sessionBody({ apiUrl: EVIL_SESSION.apiUrl }),
      'untrusted-host',
    ],
    ['the body is null', null, 'bad-response'],
  ])('rejects a 200 session where %s', async (_label, body, kind) => {
    const { client } = setup(respondWith(200, body));
    expect(await failure(client.getSession(TOKEN))).toMatchObject({ kind, leaksToken: false });
  });
});

describe('getMaskedEmails', () => {
  const full = alias('a1', {
    forDomain: 'https://example.com',
    description: 'Shop',
    lastMessageAt: '2026-01-02T03:04:05Z',
    createdBy: 'Masked Email',
    url: 'https://example.com/x',
  });
  const unset = { createdAt: '', createdBy: '' };

  function ok(list: unknown[]): Respond {
    return respondWith(200, { methodResponses: [['MaskedEmail/get', { list }, '0']] });
  }

  it('posts the MaskedEmail/get request and normalises the list', async () => {
    const { client, calls } = setup(
      ok([
        full,
        { id: 'a2', email: 'a2@fastmail.com', state: 'enabled' },
        { id: 'a3', email: 'a3@fastmail.com', state: 'pending', description: 7 },
        { id: 'a4', state: 'enabled' },
        { id: 'a5', email: 'a5@fastmail.com', state: 'bogus' },
        { email: 'a6@fastmail.com', state: 'enabled' },
      ]),
    );
    const result = await client.getMaskedEmails(SESSION, TOKEN);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(SESSION.apiUrl);
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.headers).toEqual({
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    });
    expect(sentBody(calls[0])).toEqual(
      envelope('MaskedEmail/get', { accountId: SESSION.accountId, ids: null }),
    );
    expect(result).toEqual([full, alias('a2', unset), alias('a3', { ...unset, state: 'pending' })]);
  });

  // Guarantee: token never leaks
  it.each([
    ['no methodResponses', {}],
    ['empty methodResponses', { methodResponses: [] }],
    ['non-array response', { methodResponses: ['nope'] }],
    ['list not an array', { methodResponses: [['MaskedEmail/get', { list: 'x' }, '0']] }],
    ['unexpected method name', { methodResponses: [['Other/get', { list: [] }, '0']] }],
  ])('reports bad-response for %s', async (_label, body) => {
    const { client } = setup(respondWith(200, body));
    expect(await failure(client.getMaskedEmails(SESSION, TOKEN))).toMatchObject({
      kind: 'bad-response',
      leaksToken: false,
    });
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

  function created(raw: unknown = createdRaw): Respond {
    return respondWith(200, {
      methodResponses: [['MaskedEmail/set', { created: { c1: raw } }, '0']],
    });
  }

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- CreateArgs has no state key; this simulates a stray one
  const stray = { state: 'disabled', description: 'Shop' } as never;

  it.each<[string, Parameters<JmapClient['createMaskedEmail']>[2], Record<string, unknown>]>([
    [
      'the given args',
      { forDomain: 'https://example.com', description: 'Shop', emailPrefix: 'shop' },
      {
        forDomain: 'https://example.com',
        description: 'Shop',
        emailPrefix: 'shop',
        state: 'enabled',
      },
    ],
    ['args that smuggle in another state', stray, { description: 'Shop', state: 'enabled' }],
    ['no args', {}, { state: 'enabled' }],
    [
      'only a description',
      { description: 'Only this' },
      { description: 'Only this', state: 'enabled' },
    ],
  ])(
    'posts the MaskedEmail/set request with state enabled and %s',
    async (_label, args, create) => {
      const { client, calls } = setup(created());
      await client.createMaskedEmail(SESSION, TOKEN, args);
      expect(calls).toHaveLength(1);
      expect(calls[0]?.url).toBe(SESSION.apiUrl);
      expect(calls[0]?.init.method).toBe('POST');
      expect(sentBody(calls[0])).toEqual(
        envelope('MaskedEmail/set', { accountId: SESSION.accountId, create: { c1: create } }),
      );
    },
  );

  it('returns the created fields and not forDomain or description', async () => {
    const { client } = setup(created({ ...createdRaw, forDomain: 'x', description: 'y' }));
    const outcome = await client.createMaskedEmail(SESSION, TOKEN, { forDomain: 'x' });
    expect(outcome).toStrictEqual({ kind: 'created', fields: createdRaw });
  });

  it('normalises missing or wrongly typed optional fields', async () => {
    const { client } = setup(created({ id: 'm2', email: 'm2@fastmail.com', createdAt: 5, url: 7 }));
    const outcome = await client.createMaskedEmail(SESSION, TOKEN, {});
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
    const { client } = setup(
      respondWith(200, {
        methodResponses: [
          ['MaskedEmail/set', { notCreated: { c1: { type: 'invalidProperties' } } }, '0'],
        ],
      }),
    );
    expect(await client.createMaskedEmail(SESSION, TOKEN, {})).toEqual({ kind: 'rejected' });
  });

  // Guarantee: token never leaks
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
    const { client } = setup(respondWith(200, body));
    expect(await failure(client.createMaskedEmail(SESSION, TOKEN, {}))).toMatchObject({
      kind: 'bad-response',
      leaksToken: false,
    });
  });
});

describe('updateMaskedEmail', () => {
  function setResponse(result: Record<string, unknown>): Respond {
    return respondWith(200, { methodResponses: [['MaskedEmail/set', result, '0']] });
  }

  const update = (client: JmapClient, id = 'm1') =>
    client.updateMaskedEmail(SESSION, TOKEN, id, { state: 'enabled' });

  it.each<[string, Parameters<JmapClient['updateMaskedEmail']>[3]]>([
    ['a state patch', { state: 'disabled' }],
    ['an empty description as an empty string', { description: '' }],
  ])('posts the exact MaskedEmail/set update body for %s', async (_label, patch) => {
    const { client, calls } = setup(setResponse({ updated: { m1: null } }));
    await client.updateMaskedEmail(SESSION, TOKEN, 'm1', patch);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(SESSION.apiUrl);
    expect(calls[0]?.init.method).toBe('POST');
    expect(sentBody(calls[0])).toEqual(
      envelope('MaskedEmail/set', { accountId: SESSION.accountId, update: { m1: patch } }),
    );
  });

  it.each<[string, Record<string, unknown>, 'updated' | 'rejected']>([
    ['updated holds the id as null', { updated: { m1: null } }, 'updated'],
    ['updated holds the id as an object', { updated: { m1: { lastMessageAt: null } } }, 'updated'],
    [
      'notUpdated holds the id as notFound',
      { notUpdated: { m1: { type: 'notFound' } } },
      'rejected',
    ],
    [
      'notUpdated holds the id as invalidProperties',
      { notUpdated: { m1: { type: 'invalidProperties' } } },
      'rejected',
    ],
  ])('returns the outcome when %s', async (_label, result, expected) => {
    const { client } = setup(setResponse(result));
    expect(await update(client)).toBe(expected);
  });

  // Guarantee: token never leaks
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
    const { client } = setup(respondWith(200, body));
    expect(await failure(update(client))).toMatchObject({
      kind: 'bad-response',
      leaksToken: false,
    });
  });

  // Guarantee: token never leaks
  it.each(['constructor', 'toString', 'hasOwnProperty', '__proto__'])(
    'does not read the inherited key %s as updated or rejected',
    async (id) => {
      const { client } = setup(setResponse({ updated: { m2: null }, notUpdated: { m3: {} } }));
      expect(await failure(update(client, id))).toMatchObject({
        kind: 'bad-response',
        leaksToken: false,
      });
    },
  );

  it('still reads an id that is its own key, even one named like an inherited key', async () => {
    const { client } = setup(
      respondWith(
        200,
        JSON.parse(
          '{"methodResponses":[["MaskedEmail/set",{"updated":{"constructor":null}},"0"]]}',
        ),
      ),
    );
    expect(await update(client, 'constructor')).toBe('updated');
  });
});
