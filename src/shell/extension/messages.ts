import { isLegalHost } from '../../core/create/host';
import { isIconSource, isSiteKeyShape } from '../../core/icons/validate';
import type { ChangeRequest } from '../../core/changes/types';
import type { CreateResult } from '../../core/create/service';
import type { CreateArgs } from '../../core/types';

/** Popup-to-background messages. They may carry the token: never log them. */
export type ConnectionMessage =
  | { type: 'connection/saveToken'; token: string }
  | { type: 'connection/clearToken' }
  | { type: 'connection/sync' };

/** Create request (R81). Carries the site and note: never log it. */
export interface CreateMessage {
  type: 'alias/create';
  options: CreateArgs;
}

/** Row action (R105). Carries a note: never log it. */
export interface ChangeMessage {
  type: 'alias/change';
  request: ChangeRequest;
}

/** Removal of failure records (R105). */
export interface DismissMessage {
  type: 'changes/dismiss';
  ids: string[];
}

/** Mark that failure records were shown. */
export interface SeenMessage {
  type: 'changes/seen';
  ids: string[];
}

/** Request to save a site's icon (R135). The source is untrusted: never log it. */
export interface IconMessage {
  type: 'icons/save';
  key: string;
  favIconUrl: string;
}

export type Message =
  | ConnectionMessage
  | CreateMessage
  | ChangeMessage
  | DismissMessage
  | SeenMessage
  | IconMessage;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Exactly `https://<hostname>` with a legal host (O62): the one create field checked here. */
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

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/**
 * True when the type is known and the fields its handler reads have the right primitive types
 * (R172). Only this extension's pages can send these, so contents are trusted from core and the UI.
 * Two exceptions: a create keeps its domain check (O62), and the icon message keeps its strict
 * check because its data comes from a web page (R136).
 */
function isMessage(value: unknown): value is Message {
  if (!isObject(value)) return false;
  switch (value['type']) {
    case 'connection/saveToken':
      return typeof value['token'] === 'string';
    case 'connection/clearToken':
    case 'connection/sync':
      return true;
    case 'alias/create':
      return (
        isObject(value['options']) &&
        (value['options']['forDomain'] === undefined ||
          isCreateDomain(value['options']['forDomain']))
      );
    case 'alias/change': {
      const request = value['request'];
      return (
        isObject(request) &&
        typeof request['id'] === 'string' &&
        typeof request['kind'] === 'string' &&
        isObject(request['patch'])
      );
    }
    case 'changes/dismiss':
    case 'changes/seen':
      return isStringList(value['ids']);
    case 'icons/save':
      // Exactly `type`, `key` and `favIconUrl`, nothing else (R136).
      return (
        Object.keys(value).length === 3 &&
        isSiteKeyShape(value['key']) &&
        isIconSource(value['favIconUrl'])
      );
    default:
      return false;
  }
}

/** The message, or null when it is not one the background handles (R172). */
export const readMessage = (value: unknown): Message | null => (isMessage(value) ? value : null);

/** Never throws: the popup may close mid-call, and the outcome is read from storage anyway. */
export async function send(message: Message): Promise<unknown> {
  try {
    return await browser.runtime.sendMessage(message);
  } catch {
    return undefined;
  }
}

const FAILED: CreateResult = { ok: false };

const isAliasReply = (reply: unknown): reply is Extract<CreateResult, { ok: true }> =>
  isObject(reply) && reply['ok'] === true && isObject(reply['alias']);

/** Unlike the other messages the reply is the point (R81): an alias, or a failure for anything else. */
export async function sendCreateMessage(options: CreateArgs): Promise<CreateResult> {
  const reply = await send({ type: 'alias/create', options });
  return isAliasReply(reply) ? reply : FAILED;
}
