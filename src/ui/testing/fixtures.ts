import { vi } from 'vitest';
import type { Locator } from 'vitest/browser';
import type { ChangeRecords, ChangeRequest } from '../../core/changes/types';
import { INITIAL_CONNECTION, KEYS } from '../../core/connection/state';
import type { IconCommands, Platform } from '../../core/platform';
import { createMemoryStore } from '../../core/testing/memoryStore';
import type { MaskedEmail } from '../../core/types';

const DAY = 24 * 3_600_000;

/**
 * An enabled github alias, last used 30 days ago. Its address is `<id>@fastmail.com` and its id
 * is `a1` unless the overrides say otherwise.
 */
export function makeAlias(overrides: Partial<MaskedEmail> = {}): MaskedEmail {
  const id = overrides.id ?? 'a1';
  return {
    id,
    email: `${id}@fastmail.com`,
    state: 'enabled',
    forDomain: 'https://github.com',
    description: '',
    lastMessageAt: new Date(Date.now() - 30 * DAY).toISOString(),
    createdAt: '2026-01-02T09:00:00Z',
    createdBy: 'Masked Email',
    url: null,
    ...overrides,
  };
}

/** A call to `changes.apply` that stays pending until the test settles it. */
export interface Call {
  request: ChangeRequest;
  resolve: () => void;
  reject: () => void;
}

export interface PlatformOptions {
  aliases?: readonly MaskedEmail[];
  records?: ChangeRecords;
  /** The current tab's origin; `null` (the default) means no site. */
  origin?: string | null;
  /**
   * Makes `markSeen` and `dismiss` write the store the way the real background does (R121): a
   * seen flag on a failed record, and the record removed.
   */
  background?: boolean | undefined;
  /** The current tab's icon (a `data:` URL, or any other string the tab reports). */
  favIconUrl?: string | null;
  /** The stored `icons` record, as the background writes it; absent means none saved. */
  icons?: unknown;
  /**
   * Holds the read of the stored icons until this resolves; the other keys' reads are listed in
   * `settledReads` as they resolve.
   */
  iconsRead?: Promise<void> | undefined;
}

/** A platform whose `changes.apply` stays pending until the test settles the call. */
export function makePlatform(options: PlatformOptions = {}) {
  const {
    aliases = [],
    records = {},
    origin = null,
    background = false,
    favIconUrl = null,
  } = options;
  const memory = createMemoryStore({
    [KEYS.connection]: { ...INITIAL_CONNECTION, status: 'connected', lastSyncedAt: Date.now() },
    [KEYS.aliases]: aliases,
    [KEYS.changes]: records,
    ...(options.icons === undefined ? {} : { [KEYS.icons]: options.icons }),
  });
  const settledReads: string[] = [];
  const requestedReads: string[] = [];
  const storage: typeof memory = {
    ...memory,
    get: async <T>(key: string): Promise<T | undefined> => {
      requestedReads.push(key);
      if (key === KEYS.icons && options.iconsRead !== undefined) await options.iconsRead;
      const value = await memory.get<T>(key);
      if (key !== KEYS.icons) settledReads.push(key);
      return value;
    },
  };
  const saveIcon = vi.fn<IconCommands['save']>(() => Promise.resolve());
  const calls: Call[] = [];
  const markedAt: { ids: readonly string[]; at: number }[] = [];
  async function storedRecords(): Promise<ChangeRecords> {
    return (await storage.get<ChangeRecords>(KEYS.changes)) ?? {};
  }
  const apply = vi.fn<(request: ChangeRequest) => Promise<void>>(
    (request) =>
      new Promise<void>((resolve, reject) => {
        calls.push({ request, resolve, reject: () => reject(new Error('not delivered')) });
      }),
  );
  const dismiss = vi.fn<(ids: readonly string[]) => Promise<void>>(async (ids) => {
    if (!background) return;
    const next = { ...(await storedRecords()) };
    for (const id of ids) {
      if (next[id]?.status === 'failed') delete next[id];
    }
    await storage.set({ [KEYS.changes]: next });
  });
  const markSeen = vi.fn<(ids: readonly string[]) => Promise<void>>(async (ids) => {
    markedAt.push({ ids, at: performance.now() });
    if (!background) return;
    const next = { ...(await storedRecords()) };
    for (const id of ids) {
      const record = next[id];
      if (record?.status === 'failed') next[id] = { ...record, seen: true };
    }
    await storage.set({ [KEYS.changes]: next });
  });
  const platform: Platform = {
    storage,
    clipboard: { writeText: () => Promise.resolve() },
    currentSite: {
      get: () => Promise.resolve(origin === null ? null : { origin, favIconUrl }),
    },
    commands: {
      saveToken: () => Promise.resolve(),
      clearToken: () => Promise.resolve(),
      sync: () => Promise.resolve(),
    },
    aliases: {
      create: (args) =>
        Promise.resolve({
          ok: true,
          alias: makeAlias({ id: 'created.q1w2e', forDomain: args.forDomain ?? '' }),
        }),
    },
    changes: { apply, dismiss, markSeen },
    icons: { save: saveIcon },
  };
  return {
    platform,
    storage,
    calls,
    apply,
    markSeen,
    markedAt,
    dismiss,
    saveIcon,
    settledReads,
    requestedReads,
  };
}

/** The alias row in `container` that shows `address`. */
export function rowFor(container: HTMLElement, address: string): HTMLElement {
  const row = Array.from(container.querySelectorAll<HTMLElement>('li.alias-row')).find((li) =>
    li.textContent.includes(address),
  );
  if (row === undefined) throw new Error(`No row for ${address}`);
  return row;
}

/** The first element matching `selector` in `row`. */
export function inRow(row: HTMLElement, selector: string): HTMLElement {
  const element = row.querySelector<HTMLElement>(selector);
  if (element === null) throw new Error(`No ${selector} in the row`);
  return element;
}

/** Clicks through the DOM, so that no pointer sequence and no actionability check is involved. */
export function domClick(element: Element): void {
  if (!(element instanceof HTMLElement)) throw new Error('Not an HTML element');
  element.click();
}

/** The DOM element of a text field. */
export function inputElement(field: Locator): HTMLInputElement {
  const element = field.element();
  if (!(element instanceof HTMLInputElement)) throw new Error('The field is not an input');
  return element;
}

export const ignore = (): void => undefined;
