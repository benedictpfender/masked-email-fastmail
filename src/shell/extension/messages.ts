import { isLegalHost } from '../../core/create/host';
import { isIconSource, isSiteKeyShape } from '../../core/icons/validate';
import type { CreateResult } from '../../core/create/service';
import { MAX_NOTE, PREFIX_PATTERN } from '../../core/create/limits';
import type { ChangeKind, ChangeRequest } from '../../core/changes/types';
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
  if (
    emailPrefix !== undefined &&
    !(typeof emailPrefix === 'string' && PREFIX_PATTERN.test(emailPrefix))
  ) {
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

/** Popup-to-background row action (R105). Carries a note: never log it. */
export interface ChangeMessage {
  type: 'alias/change';
  request: ChangeRequest;
}

/** Popup-to-background removal of failure records (R105). */
export interface DismissMessage {
  type: 'changes/dismiss';
  ids: string[];
}

/** Popup-to-background mark that failure records were shown. */
export interface SeenMessage {
  type: 'changes/seen';
  ids: string[];
}

const CHANGE_KINDS: ReadonlySet<string> = new Set<ChangeKind>([
  'enable',
  'disable',
  'delete',
  'restore',
  'undo',
  'note',
]);

/** The one-key `{ state }` patches each kind may carry; `note` carries `{ description }`. */
const STATES_BY_KIND: Readonly<Record<string, readonly string[]>> = {
  enable: ['enabled'],
  restore: ['enabled'],
  disable: ['disabled'],
  delete: ['deleted'],
  undo: ['enabled', 'disabled'],
};

const hasOnlyKeys = (value: Record<string, unknown>, keys: readonly string[]): boolean => {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => own.includes(key));
};

function fitsKind(kind: string, patch: Record<string, unknown>): boolean {
  if (kind === 'note') {
    const { description } = patch;
    return (
      hasOnlyKeys(patch, ['description']) &&
      typeof description === 'string' &&
      description.length <= MAX_NOTE
    );
  }
  const states = STATES_BY_KIND[kind];
  const { state } = patch;
  return (
    states !== undefined &&
    hasOnlyKeys(patch, ['state']) &&
    typeof state === 'string' &&
    states.includes(state)
  );
}

/** Strict (R105): the background sends this on to Fastmail, so anything unexpected is dropped. */
export function isChangeMessage(value: unknown): value is ChangeMessage {
  if (!isPlainObject(value) || !hasOnlyKeys(value, ['type', 'request'])) return false;
  if (value['type'] !== 'alias/change') return false;
  const request = value['request'];
  if (!isPlainObject(request) || !hasOnlyKeys(request, ['id', 'kind', 'patch'])) return false;
  const { id, kind, patch } = request;
  return (
    typeof id === 'string' &&
    id !== '' &&
    typeof kind === 'string' &&
    CHANGE_KINDS.has(kind) &&
    isPlainObject(patch) &&
    fitsKind(kind, patch)
  );
}

export function isDismissMessage(value: unknown): value is DismissMessage {
  if (!isPlainObject(value) || !hasOnlyKeys(value, ['type', 'ids'])) return false;
  const ids = value['ids'];
  return (
    value['type'] === 'changes/dismiss' &&
    Array.isArray(ids) &&
    ids.every((id) => typeof id === 'string' && id !== '')
  );
}

export function isSeenMessage(value: unknown): value is SeenMessage {
  if (!isPlainObject(value) || !hasOnlyKeys(value, ['type', 'ids'])) return false;
  const ids = value['ids'];
  return (
    value['type'] === 'changes/seen' &&
    Array.isArray(ids) &&
    ids.every((id) => typeof id === 'string' && id !== '')
  );
}

/** The reply (sent once the job has ended) carries nothing; the outcome is read from storage. */
export async function sendChangeMessage(request: ChangeRequest): Promise<void> {
  try {
    const message: ChangeMessage = { type: 'alias/change', request };
    await browser.runtime.sendMessage(message);
  } catch {
    // Swallowed on purpose.
  }
}

export async function sendDismissMessage(ids: readonly string[]): Promise<void> {
  try {
    const message: DismissMessage = { type: 'changes/dismiss', ids: [...ids] };
    await browser.runtime.sendMessage(message);
  } catch {
    // Swallowed on purpose.
  }
}

export async function sendSeenMessage(ids: readonly string[]): Promise<void> {
  try {
    const message: SeenMessage = { type: 'changes/seen', ids: [...ids] };
    await browser.runtime.sendMessage(message);
  } catch {
    // Swallowed on purpose.
  }
}

/** Popup-to-background request to save a site's icon (R135). The source is untrusted: never log it. */
export interface IconMessage {
  type: 'icons/save';
  key: string;
  favIconUrl: string;
}

/** Strict: the background decodes the source, so anything but a site key and a `data:` image is dropped. */
export function isIconMessage(value: unknown): value is IconMessage {
  if (!isPlainObject(value) || !hasOnlyKeys(value, ['type', 'key', 'favIconUrl'])) return false;
  return (
    value['type'] === 'icons/save' &&
    isSiteKeyShape(value['key']) &&
    isIconSource(value['favIconUrl'])
  );
}

export async function sendIconMessage(key: string, favIconUrl: string): Promise<void> {
  try {
    const message: IconMessage = { type: 'icons/save', key, favIconUrl };
    await browser.runtime.sendMessage(message);
  } catch {
    // Swallowed on purpose.
  }
}
