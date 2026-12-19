import type { CSSProperties } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { ChangeRecords } from '../core/changes/types';
import { INITIAL_CONNECTION, KEYS } from '../core/connection/state';
import type { MaskedEmail } from '../core/types';
import { App } from './App';
import { PlatformProvider } from './platform';
import { inRow, makeAlias, makePlatform, rowOf } from './testing/fixtures';
import { makePng } from './testing/makePng';

const FIRST = 'github.x7p2q';
const SECOND = 'github.k3m9z';

function failed(kind: 'disable' | 'restore', at: number) {
  const state = kind === 'restore' ? 'enabled' : 'disabled';
  return { kind, patch: { state }, status: 'failed', at } as const;
}

type PopupStyle = CSSProperties & { '--t-failure-bar'?: string; '--t-row-fade'?: string };

type AppOptions = {
  aliases: readonly MaskedEmail[];
  records: ChangeRecords;
  /** The current tab's origin; the aliases of that site get their own group. */
  origin?: string;
  /** The popup's height in px; default 420. */
  height?: number;
  barWindow?: string;
  fade?: string;
  /** The mocks write the store like the background (see makePlatform in testing/fixtures). */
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
    makePlatform({
      aliases: options.aliases,
      records: options.records,
      origin: options.origin ?? null,
      background: options.background,
      favIconUrl: options.favIconUrl ?? null,
      icons: options.icons,
      iconsRead: options.iconsRead,
    });
  const style: PopupStyle = { width: 440, height: options.height ?? 420 };
  if (options.barWindow !== undefined) style['--t-failure-bar'] = options.barWindow;
  if (options.fade !== undefined) style['--t-row-fade'] = options.fade;
  const screen = await render(
    <PlatformProvider platform={fake.platform}>
      <div style={style}>
        <App />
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function collapseAll() {
  return userEvent.click(page.getByRole('button', { name: /^All aliases/ }));
}

/** Two github rows, as Deleted ones, so no strip is rendered for them under the All filter. */
function twoDeleted() {
  return [
    makeAlias({ id: 'github.x7p2q', state: 'deleted' }),
    makeAlias({ id: 'github.k3m9z', state: 'deleted' }),
  ];
}

describe('the failure bar in the popup (R123, O60)', () => {
  it('a failed record for a row under a collapsed group gives the bar', async () => {
    await renderApp({
      aliases: [makeAlias({ id: 'github.x7p2q' }), makeAlias({ id: 'github.k3m9z' })],
      records: { 'github.x7p2q': failed('disable', 1) },
    });
    await vi.waitFor(() => {
      expect(stripOf('github.x7p2q')).not.toBeNull();
    });
    expect(barElement()).toBeNull();

    await collapseAll();

    await expect.poll(barText).toContain(`Couldn’t disable ${FIRST}`);
  });

  it('a failure for a row in the view shows its strip, no bar, and is dismissed at once', async () => {
    const { dismiss } = await renderApp({
      aliases: [makeAlias({ id: 'github.x7p2q' }), makeAlias({ id: 'github.k3m9z' })],
      records: { 'github.x7p2q': failed('disable', 1) },
    });

    await vi.waitFor(() => {
      expect(stripOf('github.x7p2q')).not.toBeNull();
    });
    expect(dismiss).toHaveBeenCalledExactlyOnceWith(['github.x7p2q']);
    expect(barElement()).toBeNull();
  });

  it('closing the bar with × hides it until the set of failures changes', async () => {
    const { storage } = await renderApp({
      aliases: twoDeleted(),
      records: { 'github.x7p2q': failed('restore', 1) },
    });
    await expect.poll(barText).toContain(`Couldn’t restore ${FIRST}`);

    await userEvent.click(page.getByRole('button', { name: 'Dismiss message' }));
    expect(barElement()).toBeNull();

    // The background wrote a second failure.
    await storage.set({ [KEYS.changes]: { 'github.k3m9z': failed('restore', 5) } });

    // The closed failure does not return to the bar: the new bar reads for the newcomer alone.
    await expect.poll(barText).toContain(`Couldn’t restore ${SECOND}`);
    expect(barText()).not.toContain('2 changes');
  });

  it('× on the failure bar by keyboard moves focus to the Settings gear (R188)', async () => {
    await renderApp({
      aliases: twoDeleted(),
      records: { 'github.x7p2q': failed('restore', 1) },
    });
    await expect.poll(barText).toContain(`Couldn’t restore ${FIRST}`);

    const dismiss = page.getByRole('button', { name: 'Dismiss message' }).element();
    dismiss.focus();
    expect(document.activeElement).toBe(dismiss);
    await userEvent.keyboard('{Enter}');

    expect(barElement()).toBeNull();
    expect(document.activeElement).toBe(page.getByRole('button', { name: 'Settings' }).element());
  });

  it('a view change removes the strips but keeps the failures the bar shows', async () => {
    await renderApp({
      aliases: [
        makeAlias({ id: 'github.x7p2q', state: 'deleted' }),
        makeAlias({ id: 'github.k3m9z' }),
      ],
      records: {
        'github.x7p2q': failed('restore', 1),
        'github.k3m9z': failed('disable', 2),
      },
    });
    await expect.poll(barText).toContain(`Couldn’t restore ${FIRST}`);
    expect(stripOf('github.k3m9z')).not.toBeNull();

    await userEvent.click(page.getByRole('button', { name: 'Filter and sort' }));
    await userEvent.click(page.getByRole('menuitemradio', { name: /^Active/ }));

    await expect.poll(() => stripOf('github.k3m9z')).toBeNull();
    expect(rowOf('github.k3m9z')).toBeDefined();
    expect(barText()).toContain(`Couldn’t restore ${FIRST}`);
  });

  it('no bar and nothing dismissed in Settings; after Back the bar shows and the record is dismissed', async () => {
    const { storage, dismiss } = await renderApp({ aliases: twoDeleted(), records: {} });
    await userEvent.click(page.getByRole('button', { name: 'Settings' }));
    await expect.element(page.getByRole('button', { name: 'Back to aliases' })).toBeVisible();

    // The account is a witness that Settings has read this write.
    await storage.set({
      [KEYS.changes]: { 'github.x7p2q': failed('restore', 1) },
      [KEYS.connection]: {
        ...INITIAL_CONNECTION,
        status: 'connected',
        lastSyncedAt: Date.now(),
        account: 'witness@fastmail.com',
      },
    });
    await expect.element(page.getByText('witness@fastmail.com')).toBeVisible();
    expect(barElement()).toBeNull();
    expect(dismiss).not.toHaveBeenCalled();

    await userEvent.click(page.getByRole('button', { name: 'Back to aliases' }));

    await expect.poll(barText).toContain(`Couldn’t restore ${FIRST}`);
    expect(dismiss).toHaveBeenCalledExactlyOnceWith(['github.x7p2q']);
  });

  it('a failure recorded while the popup was closed shows on open, is dismissed, and a second open shows nothing', async () => {
    const twoRows = () => [makeAlias({ id: 'github.x7p2q' }), makeAlias({ id: 'github.k3m9z' })];
    const first = await renderApp({
      aliases: twoRows(),
      records: { 'github.x7p2q': failed('disable', 1) },
      background: true,
    });
    await vi.waitFor(() => {
      expect(stripOf('github.x7p2q')).not.toBeNull();
    });
    expect(first.dismiss).toHaveBeenCalledExactlyOnceWith(['github.x7p2q']);
    await vi.waitFor(() => {
      expect(first.storage.dump()[KEYS.changes]).toEqual({});
    });
    // The copy outlives its stored record for as long as this popup is open.
    expect(stripOf('github.x7p2q')).not.toBeNull();
    await first.unmount();

    await renderApp({ aliases: twoRows(), records: {}, reuse: first });

    expect(document.querySelectorAll('li.alias-row')).toHaveLength(2);
    expect(stripOf('github.x7p2q')).toBeNull();
    expect(barElement()).toBeNull();
    expect(first.dismiss).toHaveBeenCalledTimes(1);
  });
});

describe('a held row that still fails (Task 5 review)', () => {
  it('keeps its strip and does not fade while the record is failed, although it does not match the filter', async () => {
    const { storage, calls } = await renderApp({
      aliases: [makeAlias({ id: 'github.x7p2q' }), makeAlias({ id: 'github.k3m9z' })],
      records: {},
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
async function showSetup(options: { records?: ChangeRecords } = {}) {
  const view = await renderApp({
    aliases: [
      makeAlias({ id: 'github.x7p2q', state: 'deleted' }),
      makeAlias({ id: 'github.k3m9z', state: 'deleted' }),
      makeAlias({ id: 'example.y1', forDomain: 'https://example.org' }),
    ],
    records: options.records ?? { 'github.x7p2q': failed('restore', 1) },
    origin: 'https://github.com',
    height: 800,
  });
  await expect.poll(barText).toContain('Couldn’t restore');
  for (const toggle of groupToggles()) toggle.click();
  await userEvent.click(page.getByRole('button', { name: 'Filter and sort' }));
  await userEvent.click(page.getByRole('menuitemradio', { name: /^Deleted/ }));
  // The row is now rendered under a collapsed group: wait for the bar to list it again, so the
  // search below keeps it (R177).
  await vi.waitFor(() => {
    expect(stripOf('github.x7p2q')).not.toBeNull();
  });
  await expect.poll(barText).toContain('Couldn’t restore');
  // The search finds no Deleted alias, so the failed row is not rendered and the bar still lists it.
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

  it('the row Show reveals does not fade although it does not match All', async () => {
    await renderApp({
      aliases: twoDeleted(),
      records: { 'github.x7p2q': failed('restore', 1) },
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
});

describe('saved site icons in the popup (O46, O47, O52, R140 to R142)', () => {
  const GITHUB = 'github.x7p2q';
  const GITHUB_OFF = 'github.k3m9z';
  const OTHER = 'example.q1w2e';
  const aliases = [
    makeAlias({ id: GITHUB }),
    makeAlias({ id: GITHUB_OFF, state: 'disabled' }),
    makeAlias({ id: OTHER, forDomain: 'https://example.org' }),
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

  // Guarantee: first-paint gate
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

  // Guarantee: first-paint gate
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

    const arrived = makeAlias({ id: 'newsite.a1b2c', forDomain: 'https://newsite.org' });
    await storage.set({ [KEYS.aliases]: [...aliases, arrived] });
    await expect.poll(() => saveIcon.mock.calls).toEqual([['newsite.org', favIconUrl]]);

    await storage.set({
      [KEYS.aliases]: [
        ...aliases,
        arrived,
        makeAlias({ id: 'newsite.d3e4f', forDomain: 'https://newsite.org' }),
      ],
    });
    await settle();
    expect(saveIcon).toHaveBeenCalledTimes(1);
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

describe('the sync on open', () => {
  it('opening on a fresh list with a pending change record asks for a sync (R187)', async () => {
    const fake = makePlatform({
      aliases: [makeAlias({ id: FIRST })],
      records: {
        [FIRST]: { kind: 'disable', patch: { state: 'disabled' }, status: 'pending', at: 1 },
      },
    });
    const sync = vi.spyOn(fake.platform.commands, 'sync');

    await renderApp({ aliases: [], records: {}, reuse: fake });

    await expect.poll(() => sync.mock.calls.length).toBe(1);
  });
});

describe('the Settings footer (O69)', () => {
  it('has a sync button that syncs', async () => {
    const { platform } = await renderApp({ aliases: [makeAlias()], records: {} });
    const sync = vi.spyOn(platform.commands, 'sync');
    await userEvent.click(page.getByRole('button', { name: 'Settings' }));
    await expect.element(page.getByRole('button', { name: 'Back to aliases' })).toBeVisible();

    const button = document.querySelector<HTMLButtonElement>('.settings__footer .sync-button');
    if (!button) throw new Error('No sync button in the Settings footer');
    expect(button.getAttribute('aria-disabled')).toBeNull();
    await userEvent.click(button);

    expect(sync).toHaveBeenCalledTimes(1);
  });
});
