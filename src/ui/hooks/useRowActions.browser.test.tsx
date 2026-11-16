import { StrictMode, useRef, type CSSProperties, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render, renderHook } from 'vitest-browser-react';
import type { ChangeRecords, ChangeRequest } from '../../core/changes/types';
import { createMemoryStore } from '../../core/testing/memoryStore';
import type { Platform } from '../../core/platform';
import type { MaskedEmail } from '../../core/types';
import { AliasList } from '../components/AliasList';
import { PlatformProvider } from '../platform';
import { useListView } from './useListView';
import { useRowActions } from './useRowActions';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function makeAlias(overrides: Partial<MaskedEmail> = {}): MaskedEmail {
  return {
    id: 'a1',
    email: 'a1.github@fastmail.com',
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

const NO_RECORDS: ChangeRecords = {};

interface Call {
  request: ChangeRequest;
  resolve: () => void;
  reject: () => void;
}

/** A platform whose `changes.apply` stays pending until the test settles the call. */
function makePlatform() {
  const calls: Call[] = [];
  const apply = vi.fn<(request: ChangeRequest) => Promise<void>>(
    (request) =>
      new Promise<void>((resolve, reject) => {
        calls.push({ request, resolve, reject: () => reject(new Error('not delivered')) });
      }),
  );
  const dismiss = vi.fn<(ids: readonly string[]) => Promise<void>>(() => Promise.resolve());
  const platform: Platform = {
    storage: createMemoryStore(),
    clipboard: { writeText: () => Promise.resolve() },
    currentSite: { get: () => Promise.resolve(null) },
    commands: {
      saveToken: () => Promise.resolve(),
      clearToken: () => Promise.resolve(),
      sync: () => Promise.resolve(),
    },
    aliases: { create: () => Promise.resolve({ ok: false }) },
    changes: { apply, dismiss, markSeen: () => Promise.resolve() },
    icons: { save: () => Promise.resolve() },
  };
  return { platform, calls, apply, dismiss };
}

function wrapperFor(platform: Platform) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <PlatformProvider platform={platform}>{children}</PlatformProvider>;
  };
}

interface HookProps {
  aliases: readonly MaskedEmail[];
  records: ChangeRecords;
  recordsLoaded?: boolean;
}

async function setup(
  aliases: readonly MaskedEmail[] = [makeAlias()],
  records: ChangeRecords = NO_RECORDS,
  recordsLoaded = true,
) {
  const fake = makePlatform();
  const initialProps: HookProps = { aliases, records, recordsLoaded };
  const hook = await renderHook(
    (props?: HookProps) =>
      useRowActions({
        aliases: props?.aliases ?? [],
        records: props?.records ?? NO_RECORDS,
        recordsLoaded: props?.recordsLoaded ?? true,
      }),
    { initialProps, wrapper: wrapperFor(fake.platform) },
  );
  return { ...hook, ...fake };
}
type Setup = Awaited<ReturnType<typeof setup>>;

function aliasOf(hook: Setup, id = 'a1'): MaskedEmail {
  const alias = hook.result.current.aliases.find((candidate) => candidate.id === id);
  if (alias === undefined) throw new Error(`No alias ${id}`);
  return alias;
}

function callAt(hook: Setup, index: number): Call {
  const call = hook.calls[index];
  if (call === undefined) throw new Error(`No call ${index}`);
  return call;
}

/** Settles a call and lets the reply be dispatched. */
async function reply(hook: Setup, index: number, outcome: 'resolve' | 'reject' = 'resolve') {
  await hook.act(async () => {
    callAt(hook, index)[outcome]();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('useRowActions overlay', () => {
  it('shows the change at once and sends the request without its token', async () => {
    const hook = await setup();

    await hook.act(() => {
      hook.result.current.actions.onSwitch(aliasOf(hook));
    });

    expect(aliasOf(hook).state).toBe('disabled');
    expect(hook.apply).toHaveBeenCalledExactlyOnceWith({
      id: 'a1',
      kind: 'disable',
      patch: { state: 'disabled' },
    });
  });

  it('drops the overlay when the background replies', async () => {
    const hook = await setup();
    await hook.act(() => {
      hook.result.current.actions.onSwitch(aliasOf(hook));
    });

    await reply(hook, 0);

    expect(aliasOf(hook).state).toBe('enabled');
  });

  it('drops the overlay when the message cannot be delivered', async () => {
    const hook = await setup();
    await hook.act(() => {
      hook.result.current.actions.onSwitch(aliasOf(hook));
    });

    await reply(hook, 0, 'reject');

    expect(aliasOf(hook).state).toBe('enabled');
  });

  it('keeps a newer overlay when the reply to an older click arrives', async () => {
    const hook = await setup();
    await hook.act(() => {
      hook.result.current.actions.onSaveNote(aliasOf(hook), 'one');
    });
    await hook.act(() => {
      hook.result.current.actions.onSaveNote(aliasOf(hook), 'two');
    });

    await reply(hook, 0);

    expect(aliasOf(hook).description).toBe('two');
    await reply(hook, 1);
    expect(aliasOf(hook).description).toBe('');
  });

  it('sends two clicks in one tick from the same state, so each sees the other', async () => {
    const hook = await setup([makeAlias(), makeAlias({ id: 'a2', email: 'a2@fastmail.com' })]);

    await hook.act(() => {
      hook.result.current.actions.onSwitch(aliasOf(hook, 'a1'));
      hook.result.current.actions.onSwitch(aliasOf(hook, 'a2'));
    });

    expect(hook.apply).toHaveBeenCalledTimes(2);
    expect(aliasOf(hook, 'a1').state).toBe('disabled');
    expect(aliasOf(hook, 'a2').state).toBe('disabled');
  });
});

describe('useRowActions records', () => {
  it('keeps a row changed by a pending record after the overlay is gone', async () => {
    const hook = await setup();
    await hook.act(() => {
      hook.result.current.actions.onSwitch(aliasOf(hook));
    });
    await hook.rerender({
      aliases: [makeAlias()],
      records: {
        a1: { kind: 'disable', patch: { state: 'disabled' }, status: 'pending', at: 1 },
      },
    });

    await reply(hook, 0);

    expect(aliasOf(hook).state).toBe('disabled');
  });

  it('shows a failed record as a strip and does not change the row', async () => {
    const hook = await setup([makeAlias()], {
      a1: { kind: 'delete', patch: { state: 'deleted' }, status: 'failed', at: 1 },
    });

    expect(aliasOf(hook).state).toBe('enabled');
    expect(hook.result.current.rowState('a1').failure).toBe('Couldn’t delete');
    expect(hook.result.current.rowState('a1').undo).toBe(false);
    expect(hook.result.current.rowState('other').failure).toBeNull();
  });

  it('retries by sending the recorded kind and patch', async () => {
    const hook = await setup([makeAlias()], {
      a1: { kind: 'note', patch: { description: 'Receipts' }, status: 'failed', at: 1 },
    });

    await hook.act(() => {
      hook.result.current.actions.onRetry('a1');
    });

    expect(hook.apply).toHaveBeenCalledExactlyOnceWith({
      id: 'a1',
      kind: 'note',
      patch: { description: 'Receipts' },
    });
    // The retry is in flight, so the strip gives way to it.
    expect(aliasOf(hook).description).toBe('Receipts');
    expect(hook.result.current.rowState('a1').failure).toBeNull();
  });

  it('hides a dismissed strip at once and removes its record', async () => {
    const hook = await setup([makeAlias()], {
      a1: { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 1 },
    });

    await hook.act(() => {
      hook.result.current.actions.onDismissFailure('a1');
    });

    expect(hook.result.current.rowState('a1').failure).toBeNull();
    expect(hook.dismiss).toHaveBeenCalledExactlyOnceWith(['a1']);
  });

  it('dismisses the strip when the row is used', async () => {
    const hook = await setup([makeAlias()], {
      a1: { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 1 },
    });

    await hook.act(() => {
      hook.result.current.actions.onUse('a1');
    });

    expect(hook.result.current.rowState('a1').failure).toBeNull();
    expect(hook.dismiss).toHaveBeenCalledExactlyOnceWith(['a1']);
  });

  it('sends one dismiss with the failed ids when the view changes', async () => {
    const hook = await setup([makeAlias()], {
      a1: { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 1 },
      a2: { kind: 'delete', patch: { state: 'deleted' }, status: 'pending', at: 1 },
      a3: { kind: 'note', patch: { description: 'x' }, status: 'failed', at: 1 },
    });

    await hook.act(() => {
      hook.result.current.onViewChange();
    });

    expect(hook.dismiss).toHaveBeenCalledExactlyOnceWith(['a1', 'a3']);
  });

  it('does nothing on a view change when nothing is held, open or failed', async () => {
    const hook = await setup();
    const before = hook.result.current.held;

    await hook.act(() => {
      hook.result.current.onViewChange();
    });

    expect(hook.dismiss).not.toHaveBeenCalled();
    expect(hook.result.current.held).toBe(before);
  });
});

describe('useRowActions on open (R121)', () => {
  const SEEN: ChangeRecords = {
    a1: { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 1, seen: true },
    a2: { kind: 'delete', patch: { state: 'deleted' }, status: 'failed', at: 1 },
  };

  it('hides and dismisses the seen failures when the records first load, using those records', async () => {
    const hook = await setup([makeAlias()], NO_RECORDS, false);
    // Loading is one commit: the records and the flag arrive together.
    await hook.rerender({ aliases: [makeAlias()], records: SEEN, recordsLoaded: true });

    expect(hook.dismiss).toHaveBeenCalledExactlyOnceWith(['a1']);
    expect(hook.result.current.rowState('a1').failure).toBeNull();
    expect(hook.result.current.rowState('a2').failure).toBe('Couldn’t delete');
  });

  it('does nothing while the records are not loaded, then once when they are', async () => {
    const hook = await setup([makeAlias()], SEEN, false);
    expect(hook.dismiss).not.toHaveBeenCalled();
    expect(hook.result.current.rowState('a1').failure).toBe('Couldn’t disable');

    await hook.rerender({ aliases: [makeAlias()], records: SEEN, recordsLoaded: true });
    expect(hook.dismiss).toHaveBeenCalledExactlyOnceWith(['a1']);

    // A failure that becomes seen later in this open stays until the next open.
    await hook.rerender({
      aliases: [makeAlias()],
      records: {
        ...SEEN,
        a2: { kind: 'delete', patch: { state: 'deleted' }, status: 'failed', at: 1, seen: true },
      },
      recordsLoaded: true,
    });
    expect(hook.dismiss).toHaveBeenCalledTimes(1);
    expect(hook.result.current.rowState('a2').failure).toBe('Couldn’t delete');
  });

  it('dismisses once under StrictMode', async () => {
    const fake = makePlatform();
    await renderHook(
      () => useRowActions({ aliases: [makeAlias()], records: SEEN, recordsLoaded: true }),
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <StrictMode>
            <PlatformProvider platform={fake.platform}>{children}</PlatformProvider>
          </StrictMode>
        ),
      },
    );

    expect(fake.dismiss).toHaveBeenCalledExactlyOnceWith(['a1']);
  });
});

describe('useRowActions showRow', () => {
  it('holds and outlines only the row, and a view change clears the outline when nothing else is to release', async () => {
    const hook = await setup([makeAlias(), makeAlias({ id: 'a2', email: 'a2@fastmail.com' })]);

    await hook.act(() => {
      hook.result.current.showRow('a1');
    });
    expect(hook.result.current.rowState('a1').outlined).toBe(true);
    expect(hook.result.current.rowState('a2').outlined).toBe(false);
    expect(hook.result.current.held.has('a1')).toBe(true);

    // The held row is released (it faded away) while the outline stays: only the outline is left.
    await hook.act(() => {
      hook.result.current.actions.onFadeEnd('a1');
    });
    expect(hook.result.current.held.has('a1')).toBe(false);
    expect(hook.result.current.rowState('a1').outlined).toBe(true);

    await hook.act(() => {
      hook.result.current.onViewChange();
    });

    expect(hook.result.current.rowState('a1').outlined).toBe(false);
    expect(hook.dismiss).not.toHaveBeenCalled();
  });
});

describe('useRowActions hasFailures', () => {
  it('is true only while some record is failed', async () => {
    const hook = await setup([makeAlias()], {
      a1: { kind: 'disable', patch: { state: 'disabled' }, status: 'pending', at: 1 },
    });
    expect(hook.result.current.hasFailures).toBe(false);

    await hook.rerender({
      aliases: [makeAlias()],
      records: { a1: { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 1 } },
    });

    expect(hook.result.current.hasFailures).toBe(true);
  });
});

describe('useRowActions repeated Show', () => {
  it('gives the outlined row a new row state for every Show, and no other row', async () => {
    const hook = await setup([makeAlias(), makeAlias({ id: 'a2', email: 'a2@fastmail.com' })]);

    await hook.act(() => {
      hook.result.current.showRow('a1');
    });
    const first = hook.result.current.rowState('a1');
    const other = hook.result.current.rowState('a2');
    await hook.act(() => {
      hook.result.current.showRow('a1');
    });

    const second = hook.result.current.rowState('a1');
    expect(second).not.toBe(first);
    expect(second.showSeq).toBe(first.showSeq + 1);
    expect(second.outlined).toBe(true);
    expect(hook.result.current.rowState('a2')).toBe(other);
  });
});

describe('useRowActions delete and Undo', () => {
  it('shows the Undo bar for a quiet delete, holds the row and sends delete', async () => {
    const hook = await setup();

    await hook.act(() => {
      hook.result.current.actions.onDelete(aliasOf(hook));
    });

    expect(aliasOf(hook).state).toBe('deleted');
    expect(hook.result.current.rowState('a1')).toEqual({
      undo: true,
      confirming: false,
      failure: null,
      outlined: false,
      showSeq: 0,
    });
    expect(hook.result.current.held.has('a1')).toBe(true);
    expect(hook.apply).toHaveBeenCalledExactlyOnceWith({
      id: 'a1',
      kind: 'delete',
      patch: { state: 'deleted' },
    });
  });

  it('sends undo with the state the row had, and the bar goes at once', async () => {
    const hook = await setup([makeAlias({ state: 'disabled' })]);
    await hook.act(() => {
      hook.result.current.actions.onDelete(aliasOf(hook));
    });

    await hook.act(() => {
      hook.result.current.actions.onUndo('a1');
    });

    expect(hook.apply).toHaveBeenLastCalledWith({
      id: 'a1',
      kind: 'undo',
      patch: { state: 'disabled' },
    });
    expect(aliasOf(hook).state).toBe('disabled');
    expect(hook.result.current.rowState('a1').undo).toBe(false);
  });

  it('releases the row when the bar expires', async () => {
    const hook = await setup();
    await hook.act(() => {
      hook.result.current.actions.onDelete(aliasOf(hook));
    });

    await hook.act(() => {
      hook.result.current.actions.onUndoExpired('a1');
    });

    expect(hook.result.current.rowState('a1').undo).toBe(false);
    expect(hook.result.current.held.has('a1')).toBe(false);
    expect(aliasOf(hook).state).toBe('deleted');
  });

  it('shows no bar when the delete failed and the row is back to normal', async () => {
    const hook = await setup();
    await hook.act(() => {
      hook.result.current.actions.onDelete(aliasOf(hook));
    });
    await hook.rerender({
      aliases: [makeAlias()],
      records: { a1: { kind: 'delete', patch: { state: 'deleted' }, status: 'failed', at: 1 } },
    });

    await reply(hook, 0);

    expect(aliasOf(hook).state).toBe('enabled');
    expect(hook.result.current.rowState('a1').undo).toBe(false);
    expect(hook.result.current.rowState('a1').failure).toBe('Couldn’t delete');
  });

  it('shows the bar again when a failed delete is retried, because the reducer still holds the state to restore', async () => {
    const hook = await setup();
    await hook.act(() => {
      hook.result.current.actions.onDelete(aliasOf(hook));
    });
    const failed: ChangeRecords = {
      a1: { kind: 'delete', patch: { state: 'deleted' }, status: 'failed', at: 1 },
    };
    await hook.rerender({ aliases: [makeAlias()], records: failed });
    await reply(hook, 0);

    await hook.act(() => {
      hook.result.current.actions.onRetry('a1');
    });

    expect(aliasOf(hook).state).toBe('deleted');
    expect(hook.result.current.rowState('a1').undo).toBe(true);
    expect(hook.result.current.rowState('a1').failure).toBeNull();
    // Undo restores the state from before the first delete.
    await hook.act(() => {
      hook.result.current.actions.onUndo('a1');
    });
    expect(hook.apply).toHaveBeenLastCalledWith({
      id: 'a1',
      kind: 'undo',
      patch: { state: 'enabled' },
    });
  });

  it('restores a deleted row', async () => {
    const hook = await setup([makeAlias({ state: 'deleted' })]);

    await hook.act(() => {
      hook.result.current.actions.onRestore(aliasOf(hook));
    });

    expect(aliasOf(hook).state).toBe('enabled');
    expect(hook.apply).toHaveBeenCalledExactlyOnceWith({
      id: 'a1',
      kind: 'restore',
      patch: { state: 'enabled' },
    });
  });
});

describe('useRowActions confirm', () => {
  const recent = () => makeAlias({ lastMessageAt: new Date(Date.now() - HOUR).toISOString() });

  it('asks first for an alias with recent mail, sending nothing', async () => {
    const hook = await setup([recent()]);

    await hook.act(() => {
      hook.result.current.actions.onDelete(aliasOf(hook));
    });

    expect(hook.result.current.rowState('a1').confirming).toBe(true);
    expect(hook.result.current.rowState('a1').undo).toBe(false);
    expect(hook.apply).not.toHaveBeenCalled();
  });

  it('deletes anyway after the question, and cancel closes it', async () => {
    const hook = await setup([recent()]);
    await hook.act(() => {
      hook.result.current.actions.onDelete(aliasOf(hook));
    });
    await hook.act(() => {
      hook.result.current.actions.onCancelDelete();
    });
    expect(hook.result.current.rowState('a1').confirming).toBe(false);

    await hook.act(() => {
      hook.result.current.actions.onDelete(aliasOf(hook));
    });
    await hook.act(() => {
      hook.result.current.actions.onDeleteAnyway(aliasOf(hook));
    });

    expect(hook.result.current.rowState('a1')).toEqual({
      undo: true,
      confirming: false,
      failure: null,
      outlined: false,
      showSeq: 0,
    });
    expect(hook.apply).toHaveBeenCalledExactlyOnceWith({
      id: 'a1',
      kind: 'delete',
      patch: { state: 'deleted' },
    });
  });

  it('closes the question when the same row is switched, so Delete anyway cannot act on a stale state', async () => {
    const hook = await setup([recent()]);
    await hook.act(() => {
      hook.result.current.actions.onDelete(aliasOf(hook));
    });

    await hook.act(() => {
      hook.result.current.actions.onSwitch(aliasOf(hook));
    });

    expect(hook.result.current.rowState('a1').confirming).toBe(false);
    expect(aliasOf(hook).state).toBe('disabled');
    expect(hook.apply).toHaveBeenCalledExactlyOnceWith({
      id: 'a1',
      kind: 'disable',
      patch: { state: 'disabled' },
    });
  });

  it('closes the question when the row is used or its note is edited', async () => {
    const hook = await setup([recent()]);
    await hook.act(() => {
      hook.result.current.actions.onDelete(aliasOf(hook));
    });

    await hook.act(() => {
      hook.result.current.actions.onUse('a1');
    });

    expect(hook.result.current.rowState('a1').confirming).toBe(false);
  });

  it('closes the question when another row is used, so one row stays open', async () => {
    const hook = await setup([recent(), makeAlias({ id: 'a2', email: 'a2@fastmail.com' })]);
    await hook.act(() => {
      hook.result.current.actions.onDelete(aliasOf(hook, 'a1'));
    });

    await hook.act(() => {
      hook.result.current.actions.onUse('a2');
    });

    expect(hook.result.current.rowState('a1').confirming).toBe(false);
  });

  it('keeps the question when an Undo bar expires on another row', async () => {
    const hook = await setup([recent(), makeAlias({ id: 'a2', email: 'a2@fastmail.com' })]);
    await hook.act(() => {
      hook.result.current.actions.onDelete(aliasOf(hook, 'a2'));
    });
    await hook.act(() => {
      hook.result.current.actions.onDelete(aliasOf(hook, 'a1'));
    });

    await hook.act(() => {
      hook.result.current.actions.onUndoExpired('a2');
    });

    expect(hook.result.current.rowState('a1').confirming).toBe(true);
  });
});

describe('useRowActions held rows', () => {
  it('holds each row the user acted on until the view changes', async () => {
    const hook = await setup();
    await hook.act(() => {
      hook.result.current.actions.onSwitch(aliasOf(hook));
    });
    expect(hook.result.current.held.has('a1')).toBe(true);

    await hook.act(() => {
      hook.result.current.onViewChange();
    });

    expect(hook.result.current.held.has('a1')).toBe(false);
  });
});

describe('useRowActions identity', () => {
  it('keeps one actions object and one row state per row while its content is unchanged', async () => {
    const hook = await setup([makeAlias(), makeAlias({ id: 'a2', email: 'a2@fastmail.com' })], {
      a1: { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 1 },
    });
    const actions = hook.result.current.actions;
    const failing = hook.result.current.rowState('a1');
    const idle = hook.result.current.rowState('a2');

    await hook.act(() => {
      hook.result.current.actions.onSwitch(aliasOf(hook, 'a2'));
    });
    await hook.rerender({
      aliases: [makeAlias(), makeAlias({ id: 'a2', email: 'a2@fastmail.com' })],
      records: { a1: { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 2 } },
    });

    expect(hook.result.current.actions).toBe(actions);
    expect(hook.result.current.rowState('a1')).toBe(failing);
    expect(hook.result.current.rowState('a2')).toBe(idle);
  });

  it('returns the cached aliases when no change applies', async () => {
    const aliases = [makeAlias()];
    const hook = await setup(aliases);

    expect(hook.result.current.aliases).toBe(aliases);
  });

  it('runs under StrictMode and sends each request once', async () => {
    const fake = makePlatform();
    const hook = await renderHook(
      () => useRowActions({ aliases: [makeAlias()], records: NO_RECORDS, recordsLoaded: true }),
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <StrictMode>
            <PlatformProvider platform={fake.platform}>{children}</PlatformProvider>
          </StrictMode>
        ),
      },
    );

    await hook.act(() => {
      hook.result.current.actions.onSwitch(makeAlias());
    });

    expect(fake.apply).toHaveBeenCalledTimes(1);
  });
});

describe('useListView showAll', () => {
  it('shows everything without a view change, and releases Just created', async () => {
    const fake = makePlatform();
    const onViewChange = vi.fn<() => void>();
    const hook = await renderHook(
      () => useListView([makeAlias()], 'a1', { heldIds: new Set(), onViewChange }),
      { wrapper: wrapperFor(fake.platform) },
    );
    await vi.waitFor(() => {
      expect(hook.result.current.ready).toBe(true);
    });
    await hook.act(() => {
      hook.result.current.setFilter('deleted');
      hook.result.current.setQuery('git');
      hook.result.current.toggleCollapse('site');
      hook.result.current.toggleCollapse('other');
      hook.result.current.toggleExpand('a1');
    });
    onViewChange.mockClear();
    expect(hook.result.current.justCreatedId).toBeNull();

    await hook.act(() => {
      hook.result.current.showCreated(makeAlias());
      hook.result.current.showAll();
    });

    expect(hook.result.current.filter).toBe('all');
    expect(hook.result.current.query).toBe('');
    expect(hook.result.current.collapsed).toEqual({ site: false, other: false });
    expect(hook.result.current.expandedId).toBeNull();
    expect(hook.result.current.justCreatedId).toBeNull();
    expect(onViewChange).not.toHaveBeenCalled();
  });
});

describe('useListView onViewChange', () => {
  it('is called exactly when the view releases held rows', async () => {
    const fake = makePlatform();
    const onViewChange = vi.fn<() => void>();
    const hook = await renderHook(
      () => useListView([makeAlias()], null, { heldIds: new Set(), onViewChange }),
      { wrapper: wrapperFor(fake.platform) },
    );
    await vi.waitFor(() => {
      expect(hook.result.current.ready).toBe(true);
    });

    await hook.act(() => {
      hook.result.current.setFilter('all');
      hook.result.current.setQuery('');
    });
    expect(onViewChange).not.toHaveBeenCalled();

    await hook.act(() => {
      hook.result.current.setFilter('active');
    });
    expect(onViewChange).toHaveBeenCalledTimes(1);
    await hook.act(() => {
      hook.result.current.setFilter('active');
    });
    expect(onViewChange).toHaveBeenCalledTimes(1);

    await hook.act(() => {
      hook.result.current.setQuery('git');
    });
    expect(onViewChange).toHaveBeenCalledTimes(2);

    await hook.act(() => {
      hook.result.current.chooseSortKey('address');
    });
    expect(onViewChange).toHaveBeenCalledTimes(3);

    await hook.act(() => {
      hook.result.current.reverse();
    });
    expect(onViewChange).toHaveBeenCalledTimes(4);
  });
});

const NOW = new Date();
const NO_ICONS: ReadonlyMap<string, string> = new Map();

function fadeStyle(fade: string): CSSProperties {
  const style: CSSProperties & { '--t-row-fade': string } = { '--t-row-fade': fade };
  return style;
}

/** The popup's list wired the way App does it, with a plain search input and filter buttons. */
function Popup({
  aliases,
  records,
  fade,
}: {
  aliases: readonly MaskedEmail[];
  records: ChangeRecords;
  /** Overrides the 2.4 s `--t-row-fade` token. */
  fade?: string | undefined;
}) {
  const rows = useRowActions({ aliases, records, recordsLoaded: true });
  const list = useListView(rows.aliases, null, {
    heldIds: rows.held,
    onViewChange: rows.onViewChange,
  });
  const searchRef = useRef<HTMLInputElement>(null);
  return (
    <div style={{ width: 380, ...(fade === undefined ? {} : fadeStyle(fade)) }}>
      <input aria-label="Search" ref={searchRef} />
      <output aria-label="Active count">{list.view.counts.active}</output>
      <button
        type="button"
        onClick={() => {
          list.setFilter('active');
        }}
      >
        Active filter
      </button>
      <button
        type="button"
        onClick={() => {
          list.setFilter('disabled');
        }}
      >
        Disabled filter
      </button>
      <button
        type="button"
        onClick={() => {
          list.setFilter('deleted');
        }}
      >
        Deleted filter
      </button>
      <AliasList
        view={list.view}
        sort={list.sort}
        icons={NO_ICONS}
        now={NOW}
        query=""
        expandedId={list.expandedId}
        onToggleExpand={list.toggleExpand}
        collapsed={list.collapsed}
        onToggleCollapse={list.toggleCollapse}
        justCreatedId={null}
        copyFeedback={null}
        onCopy={() => undefined}
        onToggleSortMenu={() => undefined}
        sortChipRef={list.chipRef}
        rowState={rows.rowState}
        actions={rows.actions}
        searchRef={searchRef}
      />
    </div>
  );
}

async function renderPopup(
  aliases: readonly MaskedEmail[],
  records: ChangeRecords = NO_RECORDS,
  fade?: string,
) {
  const fake = makePlatform();
  const screen = await render(<Popup aliases={aliases} records={records} fade={fade} />, {
    wrapper: wrapperFor(fake.platform),
  });
  await expect.element(page.getByLabelText('Search')).toBeVisible();
  return { ...screen, ...fake };
}

function rowFor(address: string): HTMLElement {
  const row = Array.from(document.querySelectorAll<HTMLElement>('li.alias-row')).find((li) =>
    li.textContent.includes(address),
  );
  if (row === undefined) throw new Error(`No row for ${address}`);
  return row;
}

function inRow(address: string, selector: string): HTMLElement {
  const element = rowFor(address).querySelector<HTMLElement>(selector);
  if (element === null) throw new Error(`No ${selector} in the row of ${address}`);
  return element;
}

function expandRow(address: string): Promise<void> {
  return userEvent.click(inRow(address, '.alias-row__chevron'));
}

const FIRST = 'a1.github@fastmail.com';
const SECOND = 'b2.github@fastmail.com';
const two = () => [
  makeAlias({
    id: 'a1',
    email: FIRST,
    lastMessageAt: new Date(Date.now() - 40 * DAY).toISOString(),
  }),
  makeAlias({
    id: 'b2',
    email: SECOND,
    lastMessageAt: new Date(Date.now() - 50 * DAY).toISOString(),
  }),
];

/** Lets the bar's undo window end, as the browser does when the line's animation finishes. */
function expire(address: string): void {
  inRow(address, '.undo-bar__line').dispatchEvent(
    new AnimationEvent('animationend', { bubbles: true }),
  );
}

describe('focus after a row action (R109)', () => {
  it('goes to the Undo button after a quiet Delete', async () => {
    await renderPopup(two());
    await expandRow(FIRST);

    await userEvent.click(inRow(FIRST, '.alias-row__action--danger'));

    expect(document.activeElement).toBe(inRow(FIRST, '.undo-bar__button'));
  });

  it('goes to the Undo button after Delete anyway, and Cancel returns to Delete', async () => {
    const recent = makeAlias({ lastMessageAt: new Date(Date.now() - HOUR).toISOString() });
    await renderPopup([recent]);
    await expandRow(recent.email);

    await userEvent.click(page.getByRole('button', { name: 'Delete alias' }));
    await expect.element(page.getByRole('button', { name: 'Delete anyway' })).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Cancel' }));

    expect(document.activeElement).toBe(
      page.getByRole('button', { name: 'Delete alias' }).element(),
    );

    await userEvent.click(page.getByRole('button', { name: 'Delete alias' }));
    await userEvent.click(page.getByRole('button', { name: 'Delete anyway' }));

    expect(document.activeElement).toBe(inRow(recent.email, '.undo-bar__button'));
  });

  it('goes to the row’s copy target after Undo', async () => {
    await renderPopup(two());
    await expandRow(FIRST);
    await userEvent.click(inRow(FIRST, '.alias-row__action--danger'));

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));

    expect(document.activeElement).toBe(inRow(FIRST, '.alias-row__copy'));
    expect(inRow(FIRST, '.alias-row__copy').getAttribute('aria-label')).toBe(`Copy ${FIRST}`);
  });

  it('goes to the row’s copy target after Restore', async () => {
    const deleted = makeAlias({ state: 'deleted' });
    await renderPopup([deleted]);
    await userEvent.click(page.getByRole('button', { name: 'Deleted filter' }));
    await expandRow(deleted.email);

    await userEvent.click(page.getByRole('button', { name: 'Restore' }));

    expect(document.activeElement).toBe(inRow(deleted.email, '.alias-row__copy'));
  });

  it('goes to the next row’s copy target when the bar expires with focus inside it', async () => {
    await renderPopup(two());
    await expandRow(FIRST);
    await userEvent.click(inRow(FIRST, '.alias-row__action--danger'));
    expect(document.activeElement).toBe(inRow(FIRST, '.undo-bar__button'));

    expire(FIRST);

    await expect.poll(() => document.activeElement).toBe(inRow(SECOND, '.alias-row__copy'));
    expect(rowFor(SECOND)).toBeDefined();
  });

  it('goes to the previous row’s copy target when there is no next row', async () => {
    await renderPopup(two());
    await expandRow(SECOND);
    await userEvent.click(inRow(SECOND, '.alias-row__action--danger'));

    expire(SECOND);

    await expect.poll(() => document.activeElement).toBe(inRow(FIRST, '.alias-row__copy'));
  });

  it('goes to the search field when the expired row was the only one', async () => {
    const only = makeAlias();
    await renderPopup([only]);
    await expandRow(only.email);
    await userEvent.click(inRow(only.email, '.alias-row__action--danger'));

    expire(only.email);

    await expect.poll(() => document.activeElement).toBe(page.getByLabelText('Search').element());
  });

  it('leaves focus alone when the bar expires with focus elsewhere', async () => {
    await renderPopup(two());
    await expandRow(FIRST);
    await userEvent.click(inRow(FIRST, '.alias-row__action--danger'));
    const search = page.getByLabelText('Search').element();
    search.focus();

    expire(FIRST);

    await expect.poll(() => rowFor(SECOND).isConnected).toBe(true);
    expect(document.activeElement).toBe(search);
  });
});

describe('focus after a failed delete (R127)', () => {
  const failedDelete: ChangeRecords = {
    a1: { kind: 'delete', patch: { state: 'deleted' }, status: 'failed', at: 1 },
  };

  async function failDelete(focusSearch: boolean) {
    const alias = makeAlias({ lastMessageAt: new Date(Date.now() - 40 * DAY).toISOString() });
    const screen = await renderPopup([alias]);
    await expandRow(FIRST);
    await userEvent.click(inRow(FIRST, '.alias-row__action--danger'));
    expect(document.activeElement).toBe(inRow(FIRST, '.undo-bar__button'));
    if (focusSearch) page.getByLabelText('Search').element().focus();
    await screen.rerender(<Popup aliases={[alias]} records={failedDelete} />);
    screen.calls[0]?.reject();
    await expect.poll(() => rowFor(FIRST).dataset.undo).toBeUndefined();
    await expect.element(page.getByText('Couldn’t delete')).toBeVisible();
  }

  it('a delete that fails while focus is on Undo moves focus to the row’s copy target', async () => {
    await failDelete(false);

    await expect.poll(() => document.activeElement).toBe(inRow(FIRST, '.alias-row__copy'));
  });

  it('the same failure while focus is in the search field leaves it there', async () => {
    await failDelete(true);

    expect(document.activeElement).toBe(page.getByLabelText('Search').element());
  });
});

describe('rows in the list', () => {
  it('opens the row for the question, and an Undo bar is the whole row', async () => {
    const recent = makeAlias({ lastMessageAt: new Date(Date.now() - HOUR).toISOString() });
    await renderPopup([recent, makeAlias({ id: 'b2', email: SECOND })]);
    await expandRow(recent.email);
    await userEvent.click(page.getByRole('button', { name: 'Delete alias' }));

    expect(inRow(recent.email, '.alias-row__chevron').getAttribute('aria-expanded')).toBe('true');
    await expect.element(page.getByRole('button', { name: 'Delete anyway' })).toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Delete anyway' }));

    expect(rowFor(recent.email).dataset.undo).toBe('true');
    expect(rowFor(recent.email).querySelector('.alias-row__head')).toBeNull();
  });

  it('closes the question and collapses nothing else when its row is used', async () => {
    const recent = makeAlias({ lastMessageAt: new Date(Date.now() - HOUR).toISOString() });
    await renderPopup([recent]);
    await expandRow(recent.email);
    await userEvent.click(page.getByRole('button', { name: 'Delete alias' }));
    await expect.element(page.getByRole('button', { name: 'Delete anyway' })).toBeVisible();

    await userEvent.click(inRow(recent.email, '.alias-row__switch'));

    await expect.element(page.getByRole('button', { name: 'Delete alias' })).toBeVisible();
    expect(page.getByRole('button', { name: 'Delete anyway' }).elements()).toHaveLength(0);
  });

  it('keeps a held row under a filter it no longer matches until the filter changes', async () => {
    await renderPopup(two());
    await userEvent.click(page.getByRole('button', { name: 'Active filter' }));
    await expandRow(FIRST);

    await userEvent.click(inRow(FIRST, '.alias-row__switch'));

    expect(inRow(FIRST, '.alias-row__switch').getAttribute('aria-checked')).toBe('false');
    await userEvent.click(page.getByRole('button', { name: 'Disabled filter' }));
    await userEvent.click(page.getByRole('button', { name: 'Active filter' }));
    expect(
      Array.from(document.querySelectorAll('li.alias-row')).some((li) =>
        li.textContent.includes(FIRST),
      ),
    ).toBe(false);
    expect(rowFor(SECOND)).toBeDefined();
  });

  it('shows a failed record as the strip on its row', async () => {
    await renderPopup(two(), {
      a1: { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 1 },
    });

    await expect.element(page.getByRole('alert')).toBeVisible();
    expect(page.getByRole('alert').element().textContent).toContain('Couldn’t disable');
  });
});

function isListed(address: string): boolean {
  return Array.from(document.querySelectorAll('li.alias-row')).some((li) =>
    li.textContent.includes(address),
  );
}

function fadeOf(address: string): CSSAnimation | undefined {
  return rowFor(address)
    .getAnimations()
    .find(
      (animation): animation is CSSAnimation =>
        animation instanceof CSSAnimation && animation.animationName === 'row-fade',
    );
}

/** Disables FIRST under the Active filter, which leaves it held and no longer matching. */
async function disableFirstUnderActive(fade: string, aliases = two()) {
  const popup = await renderPopup(aliases, NO_RECORDS, fade);
  await userEvent.click(page.getByRole('button', { name: 'Active filter' }));
  await userEvent.click(inRow(FIRST, '.alias-row__switch'));
  return popup;
}

describe('the row fade (R125)', () => {
  it('disabling a row under the Active filter keeps it, then removes it after the fade, and the counts update at once', async () => {
    await disableFirstUnderActive('80ms');

    expect(rowFor(FIRST).dataset.leaving).toBe('true');
    expect(page.getByLabelText('Active count').element().textContent).toBe('1');

    await expect.poll(() => isListed(FIRST)).toBe(false);
    expect(isListed(SECOND)).toBe(true);
    expect(page.getByLabelText('Active count').element().textContent).toBe('1');
  });

  it('a mousemove over the leaving row restarts its animation (currentTime goes back below 40 ms)', async () => {
    await disableFirstUnderActive('3s');
    const fade = fadeOf(FIRST);
    if (fade === undefined) throw new Error('The row does not fade');
    await expect.poll(() => Number(fade.currentTime)).toBeGreaterThan(150);

    inRow(FIRST, '.site-tile').dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));

    expect(Number(fade.currentTime)).toBeLessThan(40);
    expect(isListed(FIRST)).toBe(true);
  });

  it('a mousemove over a row that is not leaving starts nothing', async () => {
    await disableFirstUnderActive('3s');

    inRow(SECOND, '.site-tile').dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));

    expect(rowFor(SECOND).dataset.leaving).toBe('false');
    expect(rowFor(SECOND).getAnimations()).toEqual([]);
  });

  it('a failed change cancels the fade and shows the strip', async () => {
    const { rerender, calls } = await disableFirstUnderActive('3s');
    expect(rowFor(FIRST).dataset.leaving).toBe('true');

    calls[0]?.resolve();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await rerender(
      <Popup
        aliases={two()}
        records={{ a1: { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 1 } }}
        fade="3s"
      />,
    );

    await expect.element(page.getByRole('alert')).toBeVisible();
    expect(rowFor(FIRST).dataset.leaving).toBe('false');
    expect(fadeOf(FIRST)).toBeUndefined();
    expect(isListed(FIRST)).toBe(true);
  });

  it('a row with an Undo bar does not fade', async () => {
    await renderPopup(two(), NO_RECORDS, '80ms');
    await userEvent.click(page.getByRole('button', { name: 'Active filter' }));
    await expandRow(FIRST);
    await userEvent.click(inRow(FIRST, '.alias-row__action--danger'));

    expect(rowFor(FIRST).dataset.undo).toBe('true');
    expect(rowFor(FIRST).dataset.leaving).toBeUndefined();
    expect(fadeOf(FIRST)).toBeUndefined();
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(isListed(FIRST)).toBe(true);
  });

  it('a row with an open confirm does not fade', async () => {
    const recent = makeAlias({
      id: 'c3',
      email: 'c3.github@fastmail.com',
      lastMessageAt: new Date(Date.now() - HOUR).toISOString(),
    });
    await renderPopup([recent, makeAlias({ id: 'b2', email: SECOND })], NO_RECORDS, '3s');
    await userEvent.click(page.getByRole('button', { name: 'Active filter' }));
    await userEvent.click(inRow(recent.email, '.alias-row__switch'));
    expect(rowFor(recent.email).dataset.leaving).toBe('true');
    await expandRow(recent.email);

    await userEvent.click(page.getByRole('button', { name: 'Delete alias' }));

    await expect.element(page.getByRole('button', { name: 'Delete anyway' })).toBeVisible();
    expect(rowFor(recent.email).dataset.leaving).toBe('false');
    expect(fadeOf(recent.email)).toBeUndefined();
  });

  it('focus inside a fading row moves to the next row’s copy target when it is removed', async () => {
    await disableFirstUnderActive('80ms');
    inRow(FIRST, '.alias-row__switch').focus();

    await expect.poll(() => isListed(FIRST)).toBe(false);

    expect(document.activeElement).toBe(inRow(SECOND, '.alias-row__copy'));
  });
});
