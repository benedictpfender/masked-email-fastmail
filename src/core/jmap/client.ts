import type { MaskedEmail, MaskedEmailState } from '../types';
import { JmapError } from './errors';

export const SESSION_URL = 'https://api.fastmail.com/jmap/session';
export const MASKED_EMAIL_CAPABILITY = 'https://www.fastmail.com/dev/maskedemail';
export const CORE_CAPABILITY = 'urn:ietf:params:jmap:core';
export const REQUEST_TIMEOUT_MS = 12_000;

export interface FetchResponse {
  status: number;
  ok: boolean;
  json(): Promise<unknown>;
}

export type FetchLike = (
  url: string,
  init: {
    method: 'GET' | 'POST';
    headers: Record<string, string>;
    body?: string;
    signal: AbortSignal;
  },
) => Promise<FetchResponse>;

export interface JmapSession {
  apiUrl: string;
  accountId: string;
  username: string;
}

export interface JmapClient {
  getSession(token: string): Promise<JmapSession>;
  getMaskedEmails(session: JmapSession, token: string): Promise<MaskedEmail[]>;
}

// Record keyed by the union, so adding a state to MaskedEmailState fails typecheck until it is listed here.
const STATE_KEYS: Record<MaskedEmailState, true> = {
  pending: true,
  enabled: true,
  disabled: true,
  deleted: true,
};
const STATES: ReadonlySet<string> = new Set(Object.keys(STATE_KEYS));

function isMaskedEmailState(value: unknown): value is MaskedEmailState {
  return typeof value === 'string' && STATES.has(value);
}
const NO_PERMISSION_METHOD_ERRORS: ReadonlySet<string> = new Set([
  'forbidden',
  'accountNotFound',
  'accountNotSupportedByMethod',
  'unknownMethod',
]);

/** True only for an https URL on api.fastmail.com or one of its subdomains. */
export function isFastmailApiHost(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return (
    parsed.protocol === 'https:' &&
    (parsed.hostname === 'api.fastmail.com' || parsed.hostname.endsWith('.api.fastmail.com'))
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown, fallback: string): string;
function str(value: unknown, fallback: null): string | null;
function str(value: unknown, fallback: string | null): string | null {
  return typeof value === 'string' ? value : fallback;
}

function normaliseMaskedEmail(raw: unknown): MaskedEmail | null {
  if (!isRecord(raw)) return null;
  const { id, email, state } = raw;
  if (typeof id !== 'string' || typeof email !== 'string') return null;
  if (!isMaskedEmailState(state)) return null;
  return {
    id,
    email,
    state,
    forDomain: str(raw.forDomain, ''),
    description: str(raw.description, ''),
    lastMessageAt: str(raw.lastMessageAt, null),
    createdAt: str(raw.createdAt, ''),
    createdBy: str(raw.createdBy, ''),
    url: str(raw.url, null),
  };
}

export function createJmapClient(deps: { fetch: FetchLike; timeoutMs?: number }): JmapClient {
  const timeoutMs = deps.timeoutMs ?? REQUEST_TIMEOUT_MS;

  /** One request with its own timeout. Returns the parsed JSON body or throws a JmapError. */
  async function request(
    url: string,
    token: string,
    method: 'GET' | 'POST',
    body?: string,
  ): Promise<unknown> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
    if (method === 'POST') headers['Content-Type'] = 'application/json';
    const init: Parameters<FetchLike>[1] = { method, headers, signal: controller.signal };
    if (body !== undefined) init.body = body;

    try {
      let response: FetchResponse;
      try {
        response = await deps.fetch(url, init);
      } catch {
        throw new JmapError(timedOut ? 'timeout' : 'network');
      }
      if (response.status === 401 || response.status === 403)
        throw new JmapError('unauthorized', response.status);
      if (!response.ok) throw new JmapError('server', response.status);
      try {
        return await response.json();
      } catch {
        // The timer may fire while the body is still streaming.
        throw new JmapError(timedOut ? 'timeout' : 'bad-response');
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async getSession(token) {
      const body = await request(SESSION_URL, token, 'GET');
      if (!isRecord(body)) throw new JmapError('bad-response');
      const { apiUrl, capabilities, primaryAccounts, username } = body;
      if (typeof apiUrl !== 'string' || !isRecord(capabilities) || !isRecord(primaryAccounts)) {
        throw new JmapError('bad-response');
      }
      const accountId = primaryAccounts[MASKED_EMAIL_CAPABILITY];
      if (
        !(MASKED_EMAIL_CAPABILITY in capabilities) ||
        typeof accountId !== 'string' ||
        accountId === ''
      ) {
        throw new JmapError('no-permission');
      }
      if (!isFastmailApiHost(apiUrl)) throw new JmapError('untrusted-host');
      return { apiUrl, accountId, username: str(username, '') };
    },

    async getMaskedEmails(session, token) {
      if (!isFastmailApiHost(session.apiUrl)) throw new JmapError('untrusted-host');
      const payload = JSON.stringify({
        using: [CORE_CAPABILITY, MASKED_EMAIL_CAPABILITY],
        methodCalls: [['MaskedEmail/get', { accountId: session.accountId, ids: null }, '0']],
      });
      const body = await request(session.apiUrl, token, 'POST', payload);
      if (!isRecord(body) || !Array.isArray(body.methodResponses))
        throw new JmapError('bad-response');
      const first: unknown = body.methodResponses[0];
      if (!Array.isArray(first)) throw new JmapError('bad-response');
      const [name, args] = first as unknown[];
      if (name === 'error') {
        const type = isRecord(args) ? args.type : undefined;
        throw new JmapError(
          typeof type === 'string' && NO_PERMISSION_METHOD_ERRORS.has(type)
            ? 'no-permission'
            : 'bad-response',
        );
      }
      if (name === 'MaskedEmail/get' && isRecord(args) && Array.isArray(args.list)) {
        return args.list.flatMap((raw: unknown) => normaliseMaskedEmail(raw) ?? []);
      }
      throw new JmapError('bad-response');
    },
  };
}
