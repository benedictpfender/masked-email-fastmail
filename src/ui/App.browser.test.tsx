import type { CSSProperties } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { ChangeRecords, ChangeRequest } from '../core/changes/types';
import { INITIAL_CONNECTION, KEYS } from '../core/connection/state';
import type { IconCommands, Platform } from '../core/platform';
import { createMemoryStore } from '../core/testing/memoryStore';
import type { MaskedEmail } from '../core/types';
import { App } from './App';
import { PlatformProvider } from './platform';
import { makePng } from './testing/makePng';

const DAY = 24 * 3_600_000;

function makeAlias(id: string, overrides: Partial<MaskedEmail> = {}): MaskedEmail {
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

const FIRST = 'github.x7p2q';
const SECOND = 'github.k3m9z';

function failed(kind: 'disable' | 'restore', at: number) {
  const state = kind === 'restore' ? 'enabled' : 'disabled';
  return { kind, patch: { state }, status: 'failed', at } as const;
}

interface Call {
  request: ChangeRequest;
  resolve: () => void;
}

/**
 * `background` makes `markSeen` and `dismiss` write the store the way the real background does
 * (R121): a seen flag on a failed record, and the record removed.
 */
function makePlatform(
  aliases: readonly MaskedEmail[],
  records: ChangeRecords,
  origin: string | null,
  background = false,
  tab: { favIconUrl?: string | null; icons?: unknown; iconsRead?: Promise<void> } = {},
) {
  const memory = createMemoryStore({
    [KEYS.connection]: { ...INITIAL_CONNECTION, status: 'connected', lastSyncedAt: Date.now() },
    [KEYS.aliases]: aliases,
    [KEYS.changes]: records,
    ...(tab.icons === undefined ? {} : { [KEYS.icons]: tab.icons }),
  });
  // With `iconsRead`, the read of the icons key resolves only after that promise does, and the
  // other keys' reads are listed in `settledReads` as they resolve.
  const settledReads: string[] = [];
  const requestedReads: string[] = [];
  const storage: typeof memory = {
    ...memory,
    get: async <T,>(key: string): Promise<T | undefined> => {
      requestedReads.push(key);
      if (key === KEYS.icons && tab.iconsRead !== undefined) await tab.iconsRead;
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
      get: () =>
        Promise.resolve(origin === null ? null : { origin, favIconUrl: tab.favIconUrl ?? null }),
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
          alias: makeAlias('created.q1w2e', { forDomain: args.forDomain ?? '' }),
        }),
    },
    changes: {
      apply: (request) =>
        new Promise<void>((resolve) => {
          calls.push({ request, resolve });
        }),
      dismiss,
      markSeen,
    },
    icons: { save: saveIcon },
  };
  return {
    platform,
    storage,
    calls,
    markSeen,
    markedAt,
    dismiss,
    saveIcon,
    settledReads,
    requestedReads,
  };
}

type PopupStyle = CSSProperties & { '--t-failure-bar'?: string; '--t-row-fade'?: string };

type AppOptions = {
  aliases: readonly MaskedEmail[];
  records: ChangeRecords;
  /** The current tab's origin; the aliases of that site get their own group. */
  origin?: string;
  /** The popup's height in px; default 420. */
  height?: number;
  seenAfterMs?: number;
  barWindow?: string;
  fade?: string;
  /** The mocks write the store like the background (see makePlatform). */
  background?: boolean;
  /** The current tab's icon (a `data:` URL, or any other string the tab reports). */
  favIconUrl?: string;
  /** The stored `icons` record, as the background writes it; absent means none saved. */
  icons?: unknown;
  /**
   * Holds the read of the stored icons until this resolves. The popup is not up before then, so
   * use mountApp, wait for `settledReads` and release the read.
   */
  iconsRead?: Promise<void>;
  /** Open again on the platform and store of an earlier open instead of making new ones. */
  reuse?: ReturnType<typeof makePlatform>;
};

/** Mounts the popup without waiting for it to appear. */
async function mountApp(options: AppOptions) {
  const fake =
    options.reuse ??
    makePlatform(options.aliases, options.records, options.origin ?? null, options.background, {
      favIconUrl: options.favIconUrl ?? null,
      icons: options.icons,
      ...(options.iconsRead === undefined ? {} : { iconsRead: options.iconsRead }),
    });
  const style: PopupStyle = { width: 380, height: options.height ?? 420 };
  if (options.barWindow !== undefined) style['--t-failure-bar'] = options.barWindow;
  if (options.fade !== undefined) style['--t-row-fade'] = options.fade;
  const screen = await render(
    <PlatformProvider platform={fake.platform}>
      <div style={style}>
        <App seenAfterMs={options.seenAfterMs} />
      </div>
    </PlatformProvider>,
  );
  return { ...screen, ...fake };
}

async function renderApp(options: AppOptions) {
  const mounted = await mountApp(options);
  await expect.element(page.getByRole('combobox')).toBeVisible();
  return mounted;
}

function barElement(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.failure-bar');
}

function barText(): string {
  return barElement()?.textContent ?? '';
}

function stripOf(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-alias-id="${id}"] .failure-strip`);
}

function rowOf(id: string): HTMLElement {
  const row = document.querySelector<HTMLElement>(`li.alias-row[data-alias-id="${id}"]`);
  if (row === null) throw new Error(`No row ${id}`);
  return row;
}

function inRow(id: string, selector: string): HTMLElement {
  const element = rowOf(id).querySelector<HTMLElement>(selector);
  if (element === null) throw new Error(`No ${selector} in row ${id}`);
  return element;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function collapseAll() {
  return userEvent.click(page.getByRole('button', { name: /^All aliases/ }));
}

/** Two github rows, as Deleted ones, so no strip is rendered for them under the All filter. */
function twoDeleted() {
  return [
    makeAlias('github.x7p2q', { state: 'deleted' }),
    makeAlias('github.k3m9z', { state: 'deleted' }),
  ];
}

describe('the failure bar in the popup (R121 to R123)', () => {
  it('a failed record for a row under a collapsed group gives the bar', async () => {
    await renderApp({
      aliases: [makeAlias('github.x7p2q'), makeAlias('github.k3m9z')],
      records: { 'github.x7p2q': failed('disable', 1) },
      seenAfterMs: 60_000,
    });
    await vi.waitFor(() => {
      expect(stripOf('github.x7p2q')).not.toBeNull();
    });
    expect(barElement()).toBeNull();

    await collapseAll();

    await expect.poll(barText).toContain(`Couldn’t disable ${FIRST}`);
  });

  it('a failed record for a row on screen gives no bar and is marked seen only after seenAfterMs', async () => {
    const started = performance.now();
    const { markSeen, markedAt } = await renderApp({
      aliases: [makeAlias('github.x7p2q'), makeAlias('github.k3m9z')],
      records: { 'github.x7p2q': failed('disable', 1) },
      seenAfterMs: 600,
    });
    await vi.waitFor(() => {
      expect(stripOf('github.x7p2q')).not.toBeNull();
    });
    expect(markSeen).not.toHaveBeenCalled();
    expect(barElement()).toBeNull();

    await vi.waitFor(() => {
      expect(markSeen).toHaveBeenCalledExactlyOnceWith(['github.x7p2q']);
    });

    expect((markedAt[0]?.at ?? 0) - started).toBeGreaterThanOrEqual(600);
    expect(barElement()).toBeNull();
  });

  it('a strip that leaves the screen before seenAfterMs is not marked seen', async () => {
    const { markSeen } = await renderApp({
      aliases: [makeAlias('github.x7p2q'), makeAlias('github.k3m9z')],
      records: { 'github.x7p2q': failed('disable', 1) },
      seenAfterMs: 1_500,
    });
    await vi.waitFor(() => {
      expect(stripOf('github.x7p2q')).not.toBeNull();
    });

    await collapseAll();
    await expect.poll(barText).toContain(FIRST);
    // Longer than the dwell, which started before the strip left.
    await sleep(1_600);

    expect(markSeen).not.toHaveBeenCalled();
  });

  it('a failed record for a row scrolled out of the list gives a bar and no dwell timer until it is scrolled into view', async () => {
    const aliases = Array.from({ length: 40 }, (_, index) =>
      makeAlias(`github.a${String(index).padStart(2, '0')}`),
    );
    const { markSeen, markedAt, storage } = await renderApp({
      aliases,
      records: {},
      seenAfterMs: 300,
    });
    await vi.waitFor(() => {
      expect(document.querySelectorAll('li.alias-row').length).toBe(40);
    });
    const rows = Array.from(document.querySelectorAll<HTMLElement>('li.alias-row'));
    const lastId = rows.at(-1)?.dataset.aliasId;
    if (lastId === undefined) throw new Error('No rows');
    const list = document.querySelector<HTMLElement>('.alias-list');
    if (list === null) throw new Error('No list');
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight * 2);

    await storage.set({ [KEYS.changes]: { [lastId]: failed('disable', 1) } });

    await expect.poll(barText).toContain('Couldn’t disable');
    await sleep(500);
    expect(markSeen).not.toHaveBeenCalled();

    const scrolled = performance.now();
    list.scrollTo({ top: list.scrollHeight });

    await vi.waitFor(() => {
      expect(markSeen).toHaveBeenCalledExactlyOnceWith([lastId]);
    });
    expect(markedAt).toHaveLength(1);
    await expect.poll(barElement).toBeNull();
    expect((markedAt[0]?.at ?? 0) - scrolled).toBeGreaterThanOrEqual(300);
  });

  it('a failed Restore for a Deleted row under All gives the bar', async () => {
    await renderApp({
      aliases: [makeAlias('github.x7p2q', { state: 'deleted' }), makeAlias('github.k3m9z')],
      records: { 'github.x7p2q': failed('restore', 1) },
    });

    await expect.poll(barText).toContain(`Couldn’t restore ${FIRST}`);
    expect(stripOf('github.x7p2q')).toBeNull();
  });

  it('two off-screen failures read "2 changes didn’t save"', async () => {
    await renderApp({
      aliases: twoDeleted(),
      records: {
        'github.x7p2q': failed('restore', 1),
        'github.k3m9z': failed('restore', 2),
      },
    });

    await expect.poll(barText).toContain('2 changes didn’t save');
  });

  it('closing the bar with × marks its ids seen and hides it', async () => {
    const { markSeen } = await renderApp({
      aliases: twoDeleted(),
      records: {
        'github.x7p2q': failed('restore', 1),
        'github.k3m9z': failed('restore', 2),
      },
    });
    await expect.poll(barText).toContain('2 changes didn’t save');

    await userEvent.click(page.getByRole('button', { name: 'Dismiss message' }));

    expect(markSeen).toHaveBeenCalledExactlyOnceWith(['github.x7p2q', 'github.k3m9z']);
    expect(barElement()).toBeNull();
  });

  it('the bar ending (token 80 ms) marks its ids seen', async () => {
    const { markSeen } = await renderApp({
      aliases: twoDeleted(),
      records: { 'github.x7p2q': failed('restore', 1) },
      barWindow: '80ms',
    });

    await vi.waitFor(() => {
      expect(markSeen).toHaveBeenCalledExactlyOnceWith(['github.x7p2q']);
    });
    expect(barElement()).toBeNull();
  });

  it('a changed set of failures shows the bar again with the new text', async () => {
    const { storage } = await renderApp({
      aliases: twoDeleted(),
      records: { 'github.x7p2q': failed('restore', 1) },
    });
    await expect.poll(barText).toContain(`Couldn’t restore ${FIRST}`);
    await userEvent.click(page.getByRole('button', { name: 'Dismiss message' }));
    expect(barElement()).toBeNull();

    // The background marked the first failure seen and wrote a second one.
    await storage.set({
      [KEYS.changes]: {
        'github.x7p2q': { ...failed('restore', 1), seen: true },
        'github.k3m9z': failed('restore', 5),
      },
    });

    await expect.poll(barText).toContain(`Couldn’t restore ${SECOND}`);
  });

  it('a view change dismisses the failures on screen but keeps the ones the bar owes (R128)', async () => {
    const { dismiss } = await renderApp({
      aliases: [makeAlias('github.x7p2q', { state: 'deleted' }), makeAlias('github.k3m9z')],
      records: {
        'github.x7p2q': failed('restore', 1),
        'github.k3m9z': failed('disable', 2),
      },
      seenAfterMs: 60_000,
    });
    await expect.poll(barText).toContain(`Couldn’t restore ${FIRST}`);

    await userEvent.click(page.getByRole('button', { name: 'Filter and sort' }));
    await userEvent.click(page.getByRole('menuitemradio', { name: /^Active/ }));

    await vi.waitFor(() => {
      expect(dismiss).toHaveBeenCalledExactlyOnceWith(['github.k3m9z']);
    });
    expect(barText()).toContain(`Couldn’t restore ${FIRST}`);
  });

  it('a strip appearing elsewhere leaves the bar and the on-screen dwell timer alone', async () => {
    const SEEN_AFTER = 1_500;
    const elsewhere = (id: string) => makeAlias(id, { forDomain: 'https://example.org' });
    const { storage, markSeen, markedAt } = await renderApp({
      aliases: [
        makeAlias('github.x7p2q'),
        elsewhere('example.y1'),
        elsewhere('example.z2'),
        elsewhere('example.w3'),
      ],
      records: {
        'github.x7p2q': failed('disable', 1),
        'example.y1': failed('disable', 2),
      },
      origin: 'https://github.com',
      height: 800,
      seenAfterMs: SEEN_AFTER,
    });
    await vi.waitFor(() => {
      expect(stripOf('example.y1')).not.toBeNull();
    });
    // The site group is collapsed: its failure is off screen and owed to the bar.
    await userEvent.click(page.getByRole('button', { name: /^github\.com/ }));
    await expect.poll(barText).toContain(`Couldn’t disable ${FIRST}`);
    const bar = barElement();
    await sleep(400);

    // Another strip appears in the other group: the set of strips changes.
    const added = performance.now();
    await storage.set({
      [KEYS.changes]: {
        'github.x7p2q': failed('disable', 1),
        'example.y1': failed('disable', 2),
        'example.z2': failed('disable', 3),
      },
    });

    await vi.waitFor(
      () => {
        expect(markSeen).toHaveBeenCalledWith(['example.z2']);
      },
      { timeout: 5_000 },
    );
    // A timer that restarted for the added strip would end a full dwell after `added`.
    const first = markedAt.find((entry) => entry.ids.includes('example.y1'));
    expect(first).toBeDefined();
    expect((first?.at ?? Infinity) - added).toBeLessThan(SEEN_AFTER - 200);
    expect(barElement()).toBe(bar);
    expect(bar?.isConnected).toBe(true);
    expect(markedAt.some((entry) => entry.ids.includes('github.x7p2q'))).toBe(false);
  });

  it('no bar in Settings, and the bar is there after Back', async () => {
    await renderApp({
      aliases: twoDeleted(),
      records: { 'github.x7p2q': failed('restore', 1) },
    });
    await expect.poll(barText).toContain(FIRST);

    await userEvent.click(page.getByRole('button', { name: 'Settings' }));
    await expect.element(page.getByRole('button', { name: 'Back to aliases' })).toBeVisible();
    expect(barElement()).toBeNull();

    await userEvent.click(page.getByRole('button', { name: 'Back to aliases' }));

    await expect.poll(barText).toContain(`Couldn’t restore ${FIRST}`);
  });
});

/** True once a failure strip has been added to the document; observe before rendering. */
function watchForStrip() {
  let seen = false;
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches('.failure-strip') || node.querySelector('.failure-strip') !== null) {
          seen = true;
        }
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return {
    get appeared() {
      return seen;
    },
    stop: () => {
      observer.disconnect();
    },
  };
}

describe('opening the popup (R121, O41)', () => {
  const twoRows = () => [makeAlias('github.x7p2q'), makeAlias('github.k3m9z')];

  it('a failed and seen record hides its strip at once and dismisses it', async () => {
    const watch = watchForStrip();
    try {
      const { dismiss } = await renderApp({
        aliases: twoRows(),
        records: { 'github.x7p2q': { ...failed('disable', 1), seen: true } },
        seenAfterMs: 60_000,
      });
      await vi.waitFor(() => {
        expect(dismiss).toHaveBeenCalledExactlyOnceWith(['github.x7p2q']);
      });

      expect(document.querySelectorAll('li.alias-row')).toHaveLength(2);
      // Never in the DOM, not even at the first render of the list.
      expect(watch.appeared).toBe(false);
      expect(barElement()).toBeNull();
    } finally {
      watch.stop();
    }
  });

  it('a failed and unseen record shows its strip and does not dismiss it', async () => {
    const { dismiss } = await renderApp({
      aliases: twoRows(),
      records: { 'github.x7p2q': failed('disable', 1) },
      seenAfterMs: 60_000,
    });

    await vi.waitFor(() => {
      expect(stripOf('github.x7p2q')).not.toBeNull();
    });
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('a record that is unseen and off screen gives the bar on open with a fresh timer', async () => {
    const started = performance.now();
    const { dismiss, markSeen, markedAt } = await renderApp({
      aliases: [makeAlias('github.x7p2q', { state: 'deleted' }), makeAlias('github.k3m9z')],
      records: {
        'github.x7p2q': failed('restore', 1),
        'github.k3m9z': { ...failed('disable', 2), seen: true },
      },
      barWindow: '400ms',
      seenAfterMs: 60_000,
    });

    await expect.poll(barText).toContain(`Couldn’t restore ${FIRST}`);
    expect(dismiss).toHaveBeenCalledExactlyOnceWith(['github.k3m9z']);
    expect(markSeen).not.toHaveBeenCalled();

    // The bar counts as seen when its own window ends, measured from this open.
    await vi.waitFor(() => {
      expect(markSeen).toHaveBeenCalledExactlyOnceWith(['github.x7p2q']);
    });
    expect((markedAt[0]?.at ?? 0) - started).toBeGreaterThanOrEqual(400);
  });

  // A view change keeps the failure the bar owes and dismisses the one that was on screen: the
  // test 'a view change dismisses the failures on screen but keeps the ones the bar owes (R128)'.

  it('a second open after the first open’s dwell timer fired shows no strip and no bar', async () => {
    const first = await renderApp({
      aliases: twoRows(),
      records: { 'github.x7p2q': failed('disable', 1) },
      seenAfterMs: 50,
      background: true,
    });
    await vi.waitFor(() => {
      expect(first.markSeen).toHaveBeenCalledExactlyOnceWith(['github.x7p2q']);
    });
    await vi.waitFor(() => {
      expect(first.storage.dump()[KEYS.changes]).toMatchObject({
        'github.x7p2q': { seen: true },
      });
    });
    await first.unmount();

    const watch = watchForStrip();
    try {
      const second = await renderApp({
        aliases: twoRows(),
        records: {},
        seenAfterMs: 50,
        reuse: first,
      });
      await vi.waitFor(() => {
        expect(second.dismiss).toHaveBeenCalledExactlyOnceWith(['github.x7p2q']);
      });
      await vi.waitFor(() => {
        expect(second.storage.dump()[KEYS.changes]).toEqual({});
      });

      expect(watch.appeared).toBe(false);
      expect(stripOf('github.x7p2q')).toBeNull();
      expect(barElement()).toBeNull();
    } finally {
      watch.stop();
    }
  });

  it('a second open after the popup was closed before the dwell timer fired shows the strip again', async () => {
    const first = await renderApp({
      aliases: twoRows(),
      records: { 'github.x7p2q': failed('disable', 1) },
      seenAfterMs: 60_000,
      background: true,
    });
    await vi.waitFor(() => {
      expect(stripOf('github.x7p2q')).not.toBeNull();
    });
    await first.unmount();

    const second = await renderApp({
      aliases: twoRows(),
      records: {},
      seenAfterMs: 60_000,
      reuse: first,
    });

    await vi.waitFor(() => {
      expect(stripOf('github.x7p2q')).not.toBeNull();
    });
    expect(second.dismiss).not.toHaveBeenCalled();
    expect(second.markSeen).not.toHaveBeenCalled();
  });
});

describe('a held row that still fails (Task 5 review)', () => {
  it('keeps its strip and does not fade while the record is failed, although it does not match the filter', async () => {
    const { storage, calls } = await renderApp({
      aliases: [makeAlias('github.x7p2q'), makeAlias('github.k3m9z')],
      records: {},
      seenAfterMs: 60_000,
      fade: '80ms',
    });
    await userEvent.click(page.getByRole('button', { name: 'Filter and sort' }));
    await userEvent.click(page.getByRole('menuitemradio', { name: /^Active/ }));
    await userEvent.click(inRow('github.x7p2q', '.alias-row__switch'));
    expect(rowOf('github.x7p2q').dataset.leaving).toBe('true');

    // The request is answered and the background recorded the failure.
    calls[0]?.resolve();
    await storage.set({ [KEYS.changes]: { 'github.x7p2q': failed('disable', 1) } });

    await vi.waitFor(() => {
      expect(stripOf('github.x7p2q')).not.toBeNull();
    });
    expect(rowOf('github.x7p2q').dataset.leaving).toBe('false');
    await sleep(300);
    expect(rowOf('github.x7p2q').querySelector('.failure-strip')).not.toBeNull();
  });
});

function groupToggles(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('.alias-list .section-header__toggle'));
}

function queryText(): string {
  return page.getByRole('combobox').element().getAttribute('value') ?? '';
}

function showButton() {
  return page.getByRole('button', { name: /Show$/ });
}

/**
 * A Deleted github row whose Restore failed, in the site group, plus an enabled one elsewhere. Both
 * groups were collapsed, then the Deleted filter and a search that finds nothing were set, so the
 * failure is off screen all along.
 */
async function showSetup(options: { records?: ChangeRecords; seenAfterMs?: number } = {}) {
  const view = await renderApp({
    aliases: [
      makeAlias('github.x7p2q', { state: 'deleted' }),
      makeAlias('github.k3m9z', { state: 'deleted' }),
      makeAlias('example.y1', { forDomain: 'https://example.org' }),
    ],
    records: options.records ?? { 'github.x7p2q': failed('restore', 1) },
    origin: 'https://github.com',
    height: 800,
    seenAfterMs: options.seenAfterMs ?? 60_000,
  });
  await expect.poll(barText).toContain('Couldn’t restore');
  for (const toggle of groupToggles()) toggle.click();
  await userEvent.click(page.getByRole('button', { name: 'Filter and sort' }));
  await userEvent.click(page.getByRole('menuitemradio', { name: /^Deleted/ }));
  // The row is now rendered under a collapsed group: wait for the bar to owe it again, so the
  // search below keeps it (R128).
  await vi.waitFor(() => {
    expect(stripOf('github.x7p2q')).not.toBeNull();
  });
  await expect.poll(barText).toContain('Couldn’t restore');
  // The search finds no Deleted alias, so the failed row is not rendered and the bar still owes it.
  await userEvent.fill(page.getByRole('combobox'), 'example');
  await expect.poll(() => document.querySelector('.alias-list__rows')).toBeNull();
  await expect.poll(barText).toContain('Couldn’t restore');
  return view;
}

describe('Show on the failure bar (R124)', () => {
  it('Show clears the filter and the search, opens both groups and outlines the row with its strip', async () => {
    await showSetup();
    await expect.poll(barText).toContain(`Couldn’t restore ${FIRST}`);
    expect(queryText()).toBe('example');
    expect(page.getByRole('combobox').element().getAttribute('aria-label')).not.toBe(
      'Search aliases',
    );

    await userEvent.click(showButton());

    await expect.poll(() => rowOf('github.x7p2q').dataset.outlined).toBe('true');
    expect(stripOf('github.x7p2q')).not.toBeNull();
    expect(queryText()).toBe('');
    expect(page.getByRole('combobox').element().getAttribute('aria-label')).toBe('Search aliases');
    expect(groupToggles().length).toBeGreaterThan(1);
    expect(groupToggles().every((toggle) => toggle.ariaExpanded === 'true')).toBe(true);
    // The other deleted row does not match All, so it is not shown.
    expect(document.querySelector('[data-alias-id="github.k3m9z"]')).toBeNull();
    expect(document.querySelector('[data-alias-id="example.y1"]')).not.toBeNull();
    await expect.poll(barElement).toBeNull();
  });

  it('Show leaves every failed record in storage', async () => {
    const { dismiss, markSeen } = await showSetup();
    await expect.poll(barText).toContain(FIRST);

    await userEvent.click(showButton());
    await expect.poll(() => rowOf('github.x7p2q').dataset.outlined).toBe('true');
    await sleep(100);

    expect(dismiss).not.toHaveBeenCalled();
    expect(stripOf('github.x7p2q')).not.toBeNull();
    // The strip is on screen and its dwell has not run: nothing is marked seen yet.
    expect(markSeen).not.toHaveBeenCalled();
  });

  it('Show scrolls the row into view and focuses its Retry', async () => {
    const aliases = [
      ...Array.from({ length: 30 }, (_, index) =>
        makeAlias(`github.a${String(index).padStart(2, '0')}`),
      ),
      makeAlias('github.zz', { state: 'deleted' }),
    ];
    await renderApp({
      aliases,
      records: { 'github.zz': failed('restore', 1) },
      seenAfterMs: 60_000,
    });
    await expect.poll(barText).toContain('Couldn’t restore github.zz');
    const list = document.querySelector<HTMLElement>('.alias-list');
    if (list === null) throw new Error('No list');

    await userEvent.click(showButton());

    await expect.poll(() => document.activeElement?.className).toContain('failure-strip__retry');
    expect(document.activeElement?.closest('li')?.dataset.aliasId).toBe('github.zz');
    expect(list.scrollTop).toBeGreaterThan(0);
    const strip = stripOf('github.zz')?.getBoundingClientRect();
    const box = list.getBoundingClientRect();
    expect(strip?.top).toBeGreaterThanOrEqual(box.top - 1);
    expect(strip?.bottom).toBeLessThanOrEqual(box.bottom + 1);
  });

  it('a second Show for the same row scrolls and focuses again', async () => {
    const aliases = [
      ...Array.from({ length: 30 }, (_, index) =>
        makeAlias(`github.a${String(index).padStart(2, '0')}`),
      ),
      makeAlias('github.zz', { state: 'deleted' }),
    ];
    await renderApp({
      aliases,
      records: { 'github.zz': failed('restore', 1) },
      seenAfterMs: 60_000,
    });
    await expect.poll(barText).toContain('Couldn’t restore github.zz');
    const list = document.querySelector<HTMLElement>('.alias-list');
    if (list === null) throw new Error('No list');
    await userEvent.click(showButton());
    await expect.poll(() => document.activeElement?.className).toContain('failure-strip__retry');
    await expect.poll(() => list.scrollTop).toBeGreaterThan(0);
    // The strip is on screen now, so nothing is owed any more.
    await expect.poll(barElement).toBeNull();

    // The strip leaves the screen before its dwell ends, so the bar owes it again.
    list.scrollTo({ top: 0 });
    await expect.poll(barText).toContain('Couldn’t restore github.zz');
    expect(list.scrollTop).toBe(0);
    await userEvent.click(showButton());

    await expect.poll(() => document.activeElement?.className).toContain('failure-strip__retry');
    await expect.poll(() => list.scrollTop).toBeGreaterThan(0);
    expect(rowOf('github.zz').dataset.outlined).toBe('true');
  });

  it('the row Show reveals does not fade although it does not match All', async () => {
    await renderApp({
      aliases: twoDeleted(),
      records: { 'github.x7p2q': failed('restore', 1) },
      seenAfterMs: 60_000,
      fade: '60ms',
    });
    await expect.poll(barText).toContain(`Couldn’t restore ${FIRST}`);

    await userEvent.click(showButton());

    await expect.poll(() => rowOf('github.x7p2q').dataset.outlined).toBe('true');
    expect(rowOf('github.x7p2q').dataset.leaving).toBe('false');
    // Many times the fade has passed: a fading row would have been released by now.
    await sleep(600);
    expect(rowOf('github.x7p2q').dataset.leaving).toBe('false');
    expect(stripOf('github.x7p2q')).not.toBeNull();
  });

  it('with two failures Show reveals the oldest and the bar then reads for the other one with a fresh timer', async () => {
    await renderApp({
      aliases: twoDeleted(),
      records: {
        'github.k3m9z': failed('restore', 1),
        'github.x7p2q': failed('restore', 2),
      },
      seenAfterMs: 60_000,
      barWindow: '3s',
    });
    await expect.poll(barText).toContain('2 changes didn’t save');
    const before = barElement();
    await sleep(500);

    await userEvent.click(showButton());

    await expect.poll(() => rowOf('github.k3m9z').dataset.outlined).toBe('true');
    await expect.poll(barText).toContain(`Couldn’t restore ${FIRST}`);
    const after = barElement();
    expect(after).not.toBe(before);
    // A restarted timer is under the time the old bar had already run.
    const times = (after?.getAnimations() ?? []).map((animation) => Number(animation.currentTime));
    expect(times.length).toBeGreaterThan(0);
    expect(Math.max(...times)).toBeLessThan(500);
    expect(document.querySelector('[data-alias-id="github.x7p2q"]')).toBeNull();
  });

  it('using the row removes the outline', async () => {
    await showSetup();
    await userEvent.click(showButton());
    await expect.poll(() => rowOf('github.x7p2q').dataset.outlined).toBe('true');

    await userEvent.click(inRow('github.x7p2q', '.alias-row__chevron'));

    await expect.poll(() => rowOf('github.x7p2q').dataset.outlined).toBe('false');
  });

  it('dismissing its strip removes the outline', async () => {
    await showSetup();
    await userEvent.click(showButton());
    await expect.poll(() => rowOf('github.x7p2q').dataset.outlined).toBe('true');

    await userEvent.click(inRow('github.x7p2q', '.failure-strip__dismiss'));

    await expect.poll(() => document.querySelector('li[data-outlined="true"]')).toBeNull();
  });

  it('a view change removes the outline', async () => {
    await showSetup();
    await userEvent.click(showButton());
    await expect.poll(() => rowOf('github.x7p2q').dataset.outlined).toBe('true');

    await userEvent.click(page.getByRole('button', { name: 'Filter and sort' }));
    await userEvent.click(page.getByRole('menuitemradio', { name: /^Active/ }));

    await expect.poll(() => document.querySelector('li[data-outlined="true"]')).toBeNull();
  });
});

describe('saved site icons in the popup (O46, O47, O52, R140 to R142)', () => {
  const GITHUB = 'github.x7p2q';
  const GITHUB_OFF = 'github.k3m9z';
  const OTHER = 'example.q1w2e';
  const aliases = [
    makeAlias(GITHUB),
    makeAlias(GITHUB_OFF, { state: 'disabled' }),
    makeAlias(OTHER, { forDomain: 'https://example.org' }),
  ];
  const TAB = 'https://login.github.com';

  function stored(sites: Record<string, string>) {
    return { account: 'acct', sites };
  }

  function tileImage(row: string) {
    return rowOf(row).querySelector('.site-tile img');
  }

  function headerImage() {
    return document.querySelector('.section-header .site-tile img');
  }

  /**
   * A point after the open-time effects have had their chance: a user edit is only handled after
   * React has flushed the effects of the render before it. No timer is involved.
   */
  async function settle() {
    const search = page.getByRole('combobox');
    await userEvent.fill(search, 'zz');
    await expect.element(search).toHaveValue('zz');
  }

  it('a saved icon shows in the github.com rows and the site header, and example.org keeps its letter', async () => {
    const icon = makePng(16, 'rgb(200, 30, 30)');
    await renderApp({
      aliases,
      records: {},
      origin: TAB,
      icons: stored({ 'github.com': icon }),
    });

    await expect.poll(() => tileImage(GITHUB)?.getAttribute('src')).toBe(icon);
    expect(headerImage()?.getAttribute('src')).toBe(icon);
    expect(tileImage(OTHER)).toBeNull();
    expect(rowOf(OTHER).querySelector('.site-tile')?.textContent).toBe('E');
  });

  it('the first paint already has the icon', async () => {
    const icon = makePng(16, 'rgb(30, 30, 200)');
    const release = Promise.withResolvers<void>();
    const violations: string[] = [];
    const observer = new MutationObserver(() => {
      for (const id of [GITHUB, GITHUB_OFF]) {
        const row = document.querySelector(`li.alias-row[data-alias-id="${id}"]`);
        if (row !== null && row.querySelector('.site-tile img') === null) violations.push(id);
      }
      const header = document.querySelector('.section-header .site-tile');
      if (header !== null && header.querySelector('img') === null) violations.push('header');
    });
    observer.observe(document.body, { childList: true, subtree: true });
    try {
      // Every other read has resolved before the icons read does, so only the icons gate holds the paint.
      const { settledReads } = await mountApp({
        aliases,
        records: {},
        origin: TAB,
        icons: stored({ 'github.com': icon }),
        iconsRead: release.promise,
      });
      await expect
        .poll(() =>
          [
            KEYS.connection,
            KEYS.aliases,
            KEYS.changes,
            KEYS.addressDomain,
            KEYS.listSort,
            KEYS.unseenCreateId,
          ].every((k) => settledReads.includes(k)),
        )
        .toBe(true);
      release.resolve();
      await expect.poll(() => tileImage(GITHUB)?.getAttribute('src')).toBe(icon);
    } finally {
      release.resolve();
      observer.disconnect();
    }

    expect(violations).toEqual([]);
  });

  it('the stored icons are the first read the popup asks for', async () => {
    const { requestedReads } = await renderApp({ aliases, records: {}, origin: TAB });

    expect(requestedReads[0]).toBe(KEYS.icons);
  });

  it('a disabled github.com row shows the icon greyed', async () => {
    const icon = makePng(16, 'rgb(30, 160, 30)');
    await renderApp({
      aliases,
      records: {},
      origin: TAB,
      icons: stored({ 'github.com': icon }),
    });

    await expect.poll(() => tileImage(GITHUB_OFF)?.getAttribute('src')).toBe(icon);
    expect(rowOf(GITHUB_OFF).querySelector('.site-tile')?.getAttribute('data-muted')).toBe('true');
    expect(rowOf(GITHUB).querySelector('.site-tile')?.getAttribute('data-muted')).toBe('false');
  });

  it('opening on a site with an alias sends icons.save once with github.com and the favIconUrl', async () => {
    const favIconUrl = makePng(16, 'rgb(1, 2, 3)');
    const { saveIcon } = await renderApp({ aliases, records: {}, origin: TAB, favIconUrl });

    await expect.poll(() => saveIcon.mock.calls).toEqual([['github.com', favIconUrl]]);
    await settle();
    expect(saveIcon).toHaveBeenCalledTimes(1);
  });

  it('opening on a site whose icon is already stored sends nothing (O53)', async () => {
    const favIconUrl = makePng(16, 'rgb(1, 2, 3)');
    const { saveIcon } = await renderApp({
      aliases,
      records: {},
      origin: TAB,
      favIconUrl,
      icons: stored({ 'github.com': makePng(16, 'rgb(200, 30, 30)') }),
    });
    await expect.poll(() => tileImage(GITHUB)).not.toBeNull();
    await settle();

    expect(saveIcon).not.toHaveBeenCalled();
  });

  it('a create on a site whose icon is already stored sends nothing (O53)', async () => {
    const favIconUrl = makePng(16, 'rgb(9, 9, 9)');
    const { saveIcon } = await renderApp({
      aliases: [],
      records: {},
      origin: 'https://newsite.org',
      favIconUrl,
      icons: stored({ 'newsite.org': makePng(16, 'rgb(200, 30, 30)') }),
    });

    await userEvent.click(page.getByRole('button', { name: /^Create / }));

    await expect.element(page.getByRole('button', { name: /^(Copied|Created)/ })).toBeVisible();
    await settle();
    expect(saveIcon).not.toHaveBeenCalled();
  });

  it('a create on the same site after an open-time send sends nothing more', async () => {
    const favIconUrl = makePng(16, 'rgb(1, 2, 3)');
    const { saveIcon } = await renderApp({ aliases, records: {}, origin: TAB, favIconUrl });
    await expect.poll(() => saveIcon.mock.calls).toEqual([['github.com', favIconUrl]]);

    await userEvent.click(page.getByRole('button', { name: /^Create / }));

    await expect.element(page.getByRole('button', { name: /^(Copied|Created)/ })).toBeVisible();
    await settle();
    expect(saveIcon).toHaveBeenCalledTimes(1);
  });

  it('an alias for the site arriving after open sends icons.save once', async () => {
    const favIconUrl = makePng(16, 'rgb(1, 2, 3)');
    const { saveIcon, storage } = await renderApp({
      aliases,
      records: {},
      origin: 'https://newsite.org',
      favIconUrl,
    });
    await settle();
    expect(saveIcon).not.toHaveBeenCalled();

    const arrived = makeAlias('newsite.a1b2c', { forDomain: 'https://newsite.org' });
    await storage.set({ [KEYS.aliases]: [...aliases, arrived] });
    await expect.poll(() => saveIcon.mock.calls).toEqual([['newsite.org', favIconUrl]]);

    await storage.set({
      [KEYS.aliases]: [
        ...aliases,
        arrived,
        makeAlias('newsite.d3e4f', { forDomain: 'https://newsite.org' }),
      ],
    });
    await settle();
    expect(saveIcon).toHaveBeenCalledTimes(1);
  });

  it('opening on a site with no alias sends nothing', async () => {
    const favIconUrl = makePng(16, 'rgb(1, 2, 3)');
    const { saveIcon } = await renderApp({
      aliases,
      records: {},
      origin: 'https://newsite.org',
      favIconUrl,
    });
    await settle();

    expect(saveIcon).not.toHaveBeenCalled();
  });

  it('opening with an https favIconUrl sends nothing', async () => {
    const { saveIcon } = await renderApp({
      aliases,
      records: {},
      origin: TAB,
      favIconUrl: 'https://github.com/favicon.ico',
    });
    await settle();

    expect(saveIcon).not.toHaveBeenCalled();
  });

  it('a create on a new site sends icons.save once for that site', async () => {
    const favIconUrl = makePng(16, 'rgb(9, 9, 9)');
    const { saveIcon } = await renderApp({
      aliases,
      records: {},
      origin: 'https://newsite.org',
      favIconUrl,
    });
    await settle();
    expect(saveIcon).not.toHaveBeenCalled();

    await userEvent.click(page.getByRole('button', { name: /^Create / }));

    await expect.poll(() => saveIcon.mock.calls).toEqual([['newsite.org', favIconUrl]]);
    await expect.element(page.getByRole('button', { name: /^(Copied|Created)/ })).toBeVisible();
    await settle();
    expect(saveIcon).toHaveBeenCalledTimes(1);
  });

  it('a create whose domain was edited to another site sends nothing', async () => {
    const favIconUrl = makePng(16, 'rgb(9, 9, 9)');
    const { saveIcon } = await renderApp({
      aliases: [],
      records: {},
      origin: 'https://newsite.org',
      favIconUrl,
    });
    await userEvent.click(page.getByRole('button', { name: 'Alias options' }));
    await userEvent.click(page.getByRole('button', { name: /^Edit linked domain/ }));
    await userEvent.fill(page.getByRole('textbox', { name: 'Linked domain' }), 'example.org');
    await userEvent.keyboard('{Enter}');

    await userEvent.click(page.getByRole('button', { name: /^Create / }));

    await expect.element(page.getByRole('button', { name: /^(Copied|Created)/ })).toBeVisible();
    await settle();
    expect(saveIcon).not.toHaveBeenCalled();
  });

  it('an icons write arriving while open swaps the letter for the icon', async () => {
    const icon = makePng(16, 'rgb(120, 40, 160)');
    const { storage } = await renderApp({ aliases, records: {}, origin: TAB });
    expect(tileImage(GITHUB)).toBeNull();

    await storage.set({ [KEYS.icons]: stored({ 'github.com': icon }) });

    await expect.poll(() => tileImage(GITHUB)?.getAttribute('src')).toBe(icon);
    expect(headerImage()?.getAttribute('src')).toBe(icon);
  });

  it('with no icons stored, no row renders an img', async () => {
    await renderApp({ aliases, records: {}, origin: TAB });

    expect(document.querySelectorAll('li.alias-row').length).toBe(3);
    expect(document.querySelectorAll('li.alias-row img')).toHaveLength(0);
    expect(headerImage()).toBeNull();
  });
});
