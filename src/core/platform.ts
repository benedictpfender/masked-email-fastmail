import type { CreateResult } from './create/service';
import type { CreateArgs } from './types';

/**
 * The platform adapter: everything core and UI need from the host environment.
 *
 * Core code receives these interfaces and must never call `browser.*`, `chrome.*`
 * or import WXT. The extension shell implements them in src/shell/extension;
 * a future PWA shell would implement them with IndexedDB, navigator.clipboard
 * and direct calls into the core JMAP client.
 */

export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set(values: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
  /** Calls back with the changed keys' new values. Returns an unsubscribe function. */
  subscribe(listener: (changes: Record<string, unknown>) => void): () => void;
}

export interface Clipboard {
  writeText(text: string): Promise<void>;
}

export interface CurrentSite {
  /** The current page's origin and icon, or null when there is no site (about:, file:, new tab...). */
  get(): Promise<{ origin: string; favIconUrl: string | null } | null>;
}

/** Operations that must run where requests survive (the background, in the extension). */
export interface ConnectionCommands {
  saveToken(token: string): Promise<void>;
  clearToken(): Promise<void>;
  sync(): Promise<void>;
}

/** Create runs in the background (R81); the reply carries the alias only, never the token. */
export interface AliasCommands {
  create(args: CreateArgs): Promise<CreateResult>;
}

export interface Platform {
  /** Non-secret state only (cache, sort, failures). The token never passes through here in the UI. */
  storage: KeyValueStore;
  clipboard: Clipboard;
  currentSite: CurrentSite;
  commands: ConnectionCommands;
  aliases: AliasCommands;
}
