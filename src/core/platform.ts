import type { ChangeRequest } from './changes/types';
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

/**
 * Row actions run in the background (O32, R105). Each call resolves when the background has
 * ended the job (or the message could not be delivered); the outcome is read from storage.
 */
export interface ChangeCommands {
  apply(request: ChangeRequest): Promise<void>;
  /** Removes the `failed` records of these aliases. */
  dismiss(ids: readonly string[]): Promise<void>;
  /** Marks the `failed` records of these aliases as seen, so the failure bar counts them as shown. */
  markSeen(ids: readonly string[]): Promise<void>;
}

/**
 * Saving a site's icon runs in the background (R135): it re-encodes the tab's `data:` icon as a
 * small PNG and stores it. Fire and forget; the popup reads the result from storage.
 */
export interface IconCommands {
  save(key: string, favIconUrl: string): Promise<void>;
}

export interface Platform {
  /** Non-secret state only (cache, sort, failures). The token never passes through here in the UI. */
  storage: KeyValueStore;
  clipboard: Clipboard;
  currentSite: CurrentSite;
  commands: ConnectionCommands;
  aliases: AliasCommands;
  changes: ChangeCommands;
  icons: IconCommands;
}
