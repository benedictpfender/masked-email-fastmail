import { isLegalHost } from '../../core/create/host';
import type { CreateResult } from '../../core/create/service';
import { MAX_NOTE, MAX_PREFIX } from '../../core/create/wording';
import type { CreateArgs, MaskedEmail } from '../../core/types';

/** Popup-to-background messages. They may carry the token: never log them. */
export type ConnectionMessage =
  | { type: 'connection/saveToken'; token: string }
  | { type: 'connection/clearToken' }
  | { type: 'connection/sync' };

export function isConnectionMessage(value: unknown): value is ConnectionMessage {
  if (typeof value !== 'object' || value === null) return false;
  const message = value as { type?: unknown; token?: unknown };
  switch (message.type) {
    case 'connection/saveToken':
      return typeof message.token === 'string';
    case 'connection/clearToken':
    case 'connection/sync':
      return true;
    default:
      return false;
  }
}

/** Fire and forget: the popup may close mid-call, and the outcome is read from storage anyway. */
export async function sendConnectionMessage(message: ConnectionMessage): Promise<void> {
  try {
    await browser.runtime.sendMessage(message);
  } catch {
    // Swallowed on purpose.
  }
}

/** Popup-to-background create request (R81). Carries the site and note: never log it. */
export interface CreateMessage {
  type: 'alias/create';
  options: CreateArgs;
}

const PREFIX = new RegExp(`^[a-z0-9_]{1,${MAX_PREFIX}}$`);
const CREATE_KEYS: ReadonlySet<string> = new Set(['forDomain', 'description', 'emailPrefix']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Exactly `https://<hostname>`: no path, query, hash, port or credentials, and a legal host. */
function isCreateDomain(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return value === `https://${url.hostname}` && isLegalHost(url.hostname);
}

/** Strict: the background sends this on to Fastmail, so anything unexpected is dropped. */
export function isCreateMessage(value: unknown): value is CreateMessage {
  if (!isPlainObject(value) || value['type'] !== 'alias/create') return false;
  const options = value['options'];
  if (!isPlainObject(options)) return false;
  if (!Object.keys(options).every((key) => CREATE_KEYS.has(key))) return false;
  const { emailPrefix, description, forDomain } = options;
  if (emailPrefix !== undefined && !(typeof emailPrefix === 'string' && PREFIX.test(emailPrefix))) {
    return false;
  }
  if (
    description !== undefined &&
    !(typeof description === 'string' && description.length >= 1 && description.length <= MAX_NOTE)
  ) {
    return false;
  }
  return forDomain === undefined || isCreateDomain(forDomain);
}

const isString = (value: unknown): value is string => typeof value === 'string';
const isStringOrNull = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';

/** Rebuilds the alias from validated fields only, so nothing extra in the reply passes through. */
function parseAlias(value: unknown): MaskedEmail | null {
  if (!isPlainObject(value)) return null;
  const { id, email, state, forDomain, description, lastMessageAt, createdAt, createdBy, url } =
    value;
  if (
    !isString(id) ||
    !isString(email) ||
    !isString(forDomain) ||
    !isString(description) ||
    !isString(createdAt) ||
    !isString(createdBy) ||
    !isStringOrNull(lastMessageAt) ||
    !isStringOrNull(url)
  ) {
    return null;
  }
  if (state !== 'pending' && state !== 'enabled' && state !== 'disabled' && state !== 'deleted') {
    return null;
  }
  return { id, email, state, forDomain, description, lastMessageAt, createdAt, createdBy, url };
}

const FAILED: CreateResult = { ok: false };

/** Unlike the connection messages the reply is the point (R81), but only a well-formed one counts. */
export async function sendCreateMessage(options: CreateArgs): Promise<CreateResult> {
  let reply: unknown;
  try {
    const message: CreateMessage = { type: 'alias/create', options };
    reply = await browser.runtime.sendMessage(message);
  } catch {
    return FAILED;
  }
  if (typeof reply !== 'object' || reply === null) return FAILED;
  const { ok, alias } = reply as { ok?: unknown; alias?: unknown };
  if (ok === false) return { ok: false };
  if (ok !== true) return FAILED;
  const parsed = parseAlias(alias);
  return parsed === null ? FAILED : { ok: true, alias: parsed };
}
