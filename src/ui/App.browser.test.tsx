import type { CSSProperties } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { ChangeRecords, ChangeRequest } from '../core/changes/types';
import { INITIAL_CONNECTION, KEYS } from '../core/connection/state';
import type { Platform } from '../core/platform';
import { createMemoryStore } from '../core/testing/memoryStore';
import type { MaskedEmail } from '../core/types';
import { App } from './App';
import { PlatformProvider } from './platform';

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

function makePlatform(
  aliases: readonly MaskedEmail[],
  records: ChangeRecords,
  origin: string | null,
) {
  const storage = createMemoryStore({
    [KEYS.connection]: { ...INITIAL_CONNECTION, status: 'connected', lastSyncedAt: Date.now() },
    [KEYS.aliases]: aliases,
    [KEYS.changes]: records,
  });
  const calls: Call[] = [];
  const markedAt: { ids: readonly string[]; at: number }[] = [];
  const dismiss = vi.fn<(ids: readonly string[]) => Promise<void>>(() => Promise.resolve());
  const markSeen = vi.fn<(ids: readonly string[]) => Promise<void>>((ids) => {
    markedAt.push({ ids, at: performance.now() });
    return Promise.resolve();
  });
  const platform: Platform = {
    storage,
    clipboard: { writeText: () => Promise.resolve() },
    currentSite: {
      get: () => Promise.resolve(origin === null ? null : { origin, favIconUrl: null }),
    },
    commands: {
      saveToken: () => Promise.resolve(),
      clearToken: () => Promise.resolve(),
      sync: () => Promise.resolve(),
    },
    aliases: { create: () => Promise.resolve({ ok: false }) },
    changes: {
      apply: (request) =>
        new Promise<void>((resolve) => {
          calls.push({ request, resolve });
        }),
      dismiss,
      markSeen,
    },
  };
  return { platform, storage, calls, markSeen, markedAt, dismiss };
}

type PopupStyle = CSSProperties & { '--t-failure-bar'?: string; '--t-row-fade'?: string };

async function renderApp(options: {
  aliases: readonly MaskedEmail[];
  records: ChangeRecords;
  /** The current tab's origin; the aliases of that site get their own group. */
  origin?: string;
  /** The popup's height in px; default 420. */
  height?: number;
  seenAfterMs?: number;
  barWindow?: string;
  fade?: string;
}) {
  const fake = makePlatform(options.aliases, options.records, options.origin ?? null);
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
  await expect.element(page.getByRole('combobox')).toBeVisible();
  return { ...screen, ...fake };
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
