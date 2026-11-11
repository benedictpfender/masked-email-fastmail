import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from 'vitest-browser-react';
import type { ConnectionStatus } from '../../core/connection/state';
import { buildCreateArgs, initialOptions } from '../../core/create/options';
import type { CreateResult } from '../../core/create/service';
import { REASON_DOMAIN } from '../../core/create/wording';
import type { CreateArgs, MaskedEmail } from '../../core/types';
import { useCreate } from './useCreate';

const ORIGIN = 'https://shop.example.com';
const OTHER_ORIGIN = 'https://news.example.org';
const ADDRESS_DOMAIN = 'fastmail.com';
const DONE_MS = 1_500;

const ALIAS: MaskedEmail = {
  id: 'masked-1',
  email: 'shop.1a2b@fastmail.com',
  state: 'enabled',
  forDomain: ORIGIN,
  description: '',
  lastMessageAt: null,
  createdAt: '2026-11-11T09:00:00Z',
  createdBy: 'Masked Email',
  url: null,
};
const CREATED_OK: CreateResult = { ok: true, alias: ALIAS };
const CREATED_FAILED: CreateResult = { ok: false };

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface HookProps {
  origin: string | null;
  status: ConnectionStatus;
}

/** A hook under test whose `createAlias` and `onCreated` stay pending until the test settles them. */
async function setup(props: Partial<HookProps> = {}) {
  const request = deferred<CreateResult>();
  const copy = deferred<boolean>();
  const createAlias = vi.fn<(args: CreateArgs) => Promise<CreateResult>>(() => request.promise);
  const onCreated = vi.fn<(alias: MaskedEmail) => Promise<boolean>>(() => copy.promise);
  const initialProps: HookProps = { origin: ORIGIN, status: 'connected', ...props };
  const hook = await renderHook(
    (current?: HookProps) =>
      useCreate({
        origin: current?.origin ?? null,
        status: current?.status ?? 'connected',
        addressDomain: ADDRESS_DOMAIN,
        createAlias,
        onCreated,
      }),
    { initialProps },
  );
  return { ...hook, request, copy, createAlias, onCreated };
}
type Setup = Awaited<ReturnType<typeof setup>>;

/** Presses Create and lets the request go out. */
async function startCreate(hook: Setup): Promise<void> {
  await hook.act(() => {
    hook.result.current.onCreate();
  });
}

/** Presses Create and settles the request successfully, leaving `onCreated` pending. */
async function startAndFinishRequest(hook: Setup): Promise<void> {
  await startCreate(hook);
  await hook.act(() => {
    hook.request.resolve(CREATED_OK);
  });
}

/** Presses Create and settles both the request and the copy, so the "done" timer is running. */
async function createAndCopy(hook: Setup, copied: boolean): Promise<void> {
  await startAndFinishRequest(hook);
  await hook.act(() => {
    hook.copy.resolve(copied);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useCreate initial state and origin', () => {
  it('starts idle with the panel closed and the options for the origin', async () => {
    const { result } = await setup();
    expect(result.current.phase).toBe('idle');
    expect(result.current.open).toBe(false);
    expect(result.current.editing).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.options).toEqual(initialOptions(ORIGIN));
  });

  it('moves untouched options to a new origin', async () => {
    const { result, rerender } = await setup();
    await rerender({ origin: OTHER_ORIGIN, status: 'connected' });
    expect(result.current.options).toEqual(initialOptions(OTHER_ORIGIN));
  });

  it('keeps edited options when the origin changes', async () => {
    const { result, rerender, act } = await setup();
    await act(() => {
      result.current.onTypeNote('Newsletter');
    });
    await rerender({ origin: OTHER_ORIGIN, status: 'connected' });
    expect(result.current.options).toEqual({ ...initialOptions(ORIGIN), note: 'Newsletter' });
  });
});

describe('useCreate pressing Create when it is disabled', () => {
  it('sends nothing and flags no domain when the connection forbids creating', async () => {
    const hook = await setup({ status: 'not-set-up' });
    await startCreate(hook);
    expect(hook.createAlias).not.toHaveBeenCalled();
    expect(hook.result.current.phase).toBe('idle');
    expect(hook.result.current.domainFlagged).toBe(false);
  });

  it('sends nothing and flags the domain when the domain is invalid', async () => {
    const hook = await setup();
    await hook.act(() => {
      hook.result.current.onTypeDomain('nodot');
    });
    expect(hook.result.current.view.disabledReason).toBe(REASON_DOMAIN);
    await startCreate(hook);
    expect(hook.createAlias).not.toHaveBeenCalled();
    expect(hook.result.current.phase).toBe('idle');
    expect(hook.result.current.domainFlagged).toBe(true);
  });
});

describe('useCreate creating an alias', () => {
  it('goes idle, creating, copied once the address reached the clipboard', async () => {
    const hook = await setup();
    expect(hook.result.current.phase).toBe('idle');
    await startCreate(hook);
    expect(hook.result.current.phase).toBe('creating');
    await hook.act(() => {
      hook.request.resolve(CREATED_OK);
    });
    expect(hook.onCreated).toHaveBeenCalledExactlyOnceWith(ALIAS);
    expect(hook.result.current.phase).toBe('creating');
    await hook.act(() => {
      hook.copy.resolve(true);
    });
    expect(hook.result.current.phase).toBe('copied');
  });

  it('ends in created when the address did not reach the clipboard', async () => {
    const hook = await setup();
    await createAndCopy(hook, false);
    expect(hook.result.current.phase).toBe('created');
  });

  it('ends in created when copying throws', async () => {
    const hook = await setup();
    await startAndFinishRequest(hook);
    await hook.act(() => {
      hook.copy.reject(new Error('clipboard'));
    });
    expect(hook.result.current.phase).toBe('created');
  });

  it('sends the arguments built from the options, once', async () => {
    const hook = await setup();
    await hook.act(() => {
      hook.result.current.onTypePrefix('Work Mail');
      hook.result.current.onTypeNote('Newsletter');
    });
    const expected = buildCreateArgs(hook.result.current.options);
    await startCreate(hook);
    expect(hook.createAlias).toHaveBeenCalledExactlyOnceWith(expected);
    expect(expected).toEqual({
      forDomain: ORIGIN,
      description: 'Newsletter',
      emailPrefix: 'workmail',
    });
  });

  it('resets the options, closes the panel and stops editing after success', async () => {
    const hook = await setup();
    await hook.act(() => {
      hook.result.current.onToggleOpen();
      hook.result.current.onEditing('note');
      hook.result.current.onTypeNote('Newsletter');
    });
    expect(hook.result.current.open).toBe(true);
    expect(hook.result.current.editing).toBe('note');
    await createAndCopy(hook, true);
    expect(hook.result.current.options).toEqual(initialOptions(ORIGIN));
    expect(hook.result.current.open).toBe(false);
    expect(hook.result.current.editing).toBeNull();
  });

  it('clears the trimmed and flagged notices after success', async () => {
    const hook = await setup();
    await hook.act(() => {
      hook.result.current.onTypeDomain('https://shop.example.com/cart');
    });
    await hook.act(() => {
      hook.result.current.onCommitDomain();
    });
    expect(hook.result.current.trimmed).toBe(true);
    expect(hook.result.current.domainFlagged).toBe(true);
    await createAndCopy(hook, true);
    expect(hook.result.current.trimmed).toBe(false);
    expect(hook.result.current.domainFlagged).toBe(false);
  });

  it('follows the origin again after a success', async () => {
    const hook = await setup();
    await hook.act(() => {
      hook.result.current.onTypeNote('Newsletter');
    });
    await createAndCopy(hook, true);
    await hook.rerender({ origin: OTHER_ORIGIN, status: 'connected' });
    expect(hook.result.current.options).toEqual(initialOptions(OTHER_ORIGIN));
  });

  it('returns to idle 1500 ms after copied', async () => {
    const hook = await setup();
    await createAndCopy(hook, true);
    await hook.act(async () => {
      await vi.advanceTimersByTimeAsync(DONE_MS - 1);
    });
    expect(hook.result.current.phase).toBe('copied');
    await hook.act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(hook.result.current.phase).toBe('idle');
  });

  it('returns to idle 1500 ms after created', async () => {
    const hook = await setup();
    await createAndCopy(hook, false);
    await hook.act(async () => {
      await vi.advanceTimersByTimeAsync(DONE_MS - 1);
    });
    expect(hook.result.current.phase).toBe('created');
    await hook.act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(hook.result.current.phase).toBe('idle');
  });

  it('ignores a second press in the same tick', async () => {
    const hook = await setup();
    await hook.act(() => {
      hook.result.current.onCreate();
      hook.result.current.onCreate();
    });
    expect(hook.createAlias).toHaveBeenCalledTimes(1);
  });

  it('ignores a press while the button shows copied', async () => {
    const hook = await setup();
    await createAndCopy(hook, true);
    await startCreate(hook);
    expect(hook.createAlias).toHaveBeenCalledTimes(1);
  });
});

describe('useCreate failures', () => {
  it('returns to idle with error 1 when the request fails', async () => {
    const hook = await setup();
    await startCreate(hook);
    await hook.act(() => {
      hook.request.resolve(CREATED_FAILED);
    });
    expect(hook.result.current.phase).toBe('idle');
    expect(hook.result.current.error).toEqual({ seq: 1 });
    expect(hook.onCreated).not.toHaveBeenCalled();
  });

  it('counts a second failure as error 2', async () => {
    const hook = await setup();
    hook.createAlias.mockResolvedValue(CREATED_FAILED);
    await startCreate(hook);
    await startCreate(hook);
    expect(hook.createAlias).toHaveBeenCalledTimes(2);
    expect(hook.result.current.error).toEqual({ seq: 2 });
  });

  it('clears the error when onErrorEnd runs', async () => {
    const hook = await setup();
    hook.createAlias.mockResolvedValue(CREATED_FAILED);
    await startCreate(hook);
    await hook.act(() => {
      hook.result.current.onErrorEnd();
    });
    expect(hook.result.current.error).toBeNull();
  });

  it('clears the error when a new create starts', async () => {
    const hook = await setup();
    hook.createAlias.mockResolvedValueOnce(CREATED_FAILED);
    await startCreate(hook);
    expect(hook.result.current.error).toEqual({ seq: 1 });
    await startCreate(hook);
    expect(hook.result.current.error).toBeNull();
  });

  it('treats a rejected request as a failure', async () => {
    const hook = await setup();
    await startCreate(hook);
    await hook.act(() => {
      hook.request.reject(new Error('network'));
    });
    expect(hook.result.current.phase).toBe('idle');
    expect(hook.result.current.error).toEqual({ seq: 1 });
    expect(hook.onCreated).not.toHaveBeenCalled();
  });

  it('keeps the options after a failure', async () => {
    const hook = await setup();
    await hook.act(() => {
      hook.result.current.onTypeNote('Newsletter');
    });
    const before = hook.result.current.options;
    await startCreate(hook);
    await hook.act(() => {
      hook.request.resolve(CREATED_FAILED);
    });
    expect(hook.result.current.options).toEqual(before);
  });
});

describe('useCreate while creating', () => {
  const blocked: [string, (model: Setup['result']['current']) => void][] = [
    ['onTypePrefix', (model) => model.onTypePrefix('other')],
    ['onTypeNote', (model) => model.onTypeNote('other')],
    ['onTypeDomain', (model) => model.onTypeDomain('other.example.com')],
    ['onCommitDomain', (model) => model.onCommitDomain()],
    ['onClearDomain', (model) => model.onClearDomain()],
    ['onToggleOpen', (model) => model.onToggleOpen()],
    ['onEditing with a field', (model) => model.onEditing('note')],
  ];

  /** A panel that is open, a prefix being edited and a domain that a commit would change. */
  async function startWhileEditing() {
    const hook = await setup();
    await hook.act(() => {
      hook.result.current.onToggleOpen();
      hook.result.current.onEditing('prefix');
      hook.result.current.onTypeDomain('https://a.example.com/x');
    });
    await startCreate(hook);
    expect(hook.result.current.phase).toBe('creating');
    return hook;
  }

  function snapshot(model: Setup['result']['current']) {
    const { options, open, editing, trimmed, domainFlagged } = model;
    return { options, open, editing, trimmed, domainFlagged };
  }

  it.each(blocked)('%s changes nothing', async (_name, press) => {
    const hook = await startWhileEditing();
    const before = snapshot(hook.result.current);
    await hook.act(() => {
      press(hook.result.current);
    });
    expect(snapshot(hook.result.current)).toEqual(before);
  });

  it('still lets onEditing(null) end an edit', async () => {
    const hook = await startWhileEditing();
    expect(hook.result.current.editing).toBe('prefix');
    await hook.act(() => {
      hook.result.current.onEditing(null);
    });
    expect(hook.result.current.editing).toBeNull();
  });
});

describe('useCreate unmounting', () => {
  it('never calls onCreated when unmounted while the request is pending', async () => {
    const hook = await setup();
    await startCreate(hook);
    await hook.unmount();
    hook.request.resolve(CREATED_OK);
    await vi.advanceTimersByTimeAsync(0);
    expect(hook.onCreated).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts no timer when unmounted while the copy is pending', async () => {
    const hook = await setup();
    await startAndFinishRequest(hook);
    await hook.unmount();
    hook.copy.resolve(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the done timer', async () => {
    const hook = await setup();
    await createAndCopy(hook, true);
    expect(vi.getTimerCount()).toBe(1);
    await hook.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('useCreate domain line', () => {
  it('sets trimmed and flagged when a commit trims a non-empty domain', async () => {
    const { result, act } = await setup();
    await act(() => {
      result.current.onTypeDomain('https://shop.example.com/cart');
    });
    await act(() => {
      result.current.onCommitDomain();
    });
    expect(result.current.options.domain).toBe('shop.example.com');
    expect(result.current.trimmed).toBe(true);
    expect(result.current.domainFlagged).toBe(true);
  });

  it('does not flag an empty domain on commit', async () => {
    const { result, act } = await setup();
    await act(() => {
      result.current.onTypeDomain('');
    });
    await act(() => {
      result.current.onCommitDomain();
    });
    expect(result.current.options.domain).toBe('');
    expect(result.current.trimmed).toBe(false);
    expect(result.current.domainFlagged).toBe(false);
  });

  it('flags a non-empty domain that needs no trimming without marking it trimmed', async () => {
    const { result, act } = await setup();
    await act(() => {
      result.current.onTypeDomain('shop.example.com');
    });
    await act(() => {
      result.current.onCommitDomain();
    });
    expect(result.current.options.domain).toBe('shop.example.com');
    expect(result.current.trimmed).toBe(false);
    expect(result.current.domainFlagged).toBe(true);
  });

  it('clears trimmed when the domain is typed again', async () => {
    const { result, act } = await setup();
    await act(() => {
      result.current.onTypeDomain('https://shop.example.com/cart');
    });
    await act(() => {
      result.current.onCommitDomain();
    });
    expect(result.current.trimmed).toBe(true);
    await act(() => {
      result.current.onTypeDomain('shop.example.co');
    });
    expect(result.current.trimmed).toBe(false);
  });

  it('clears the domain, trimmed and flagged together', async () => {
    const { result, act } = await setup();
    await act(() => {
      result.current.onTypeDomain('https://shop.example.com/cart');
    });
    await act(() => {
      result.current.onCommitDomain();
    });
    expect(result.current.options.domain).toBe('shop.example.com');
    expect(result.current.trimmed).toBe(true);
    expect(result.current.domainFlagged).toBe(true);
    await act(() => {
      result.current.onClearDomain();
    });
    expect(result.current.options.domain).toBe('');
    expect(result.current.trimmed).toBe(false);
    expect(result.current.domainFlagged).toBe(false);
  });
});

describe('useCreate panel', () => {
  it('closes the panel and stops editing when toggled while open', async () => {
    const { result, act } = await setup();
    await act(() => {
      result.current.onToggleOpen();
      result.current.onEditing('note');
    });
    expect(result.current.open).toBe(true);
    await act(() => {
      result.current.onToggleOpen();
    });
    expect(result.current.open).toBe(false);
    expect(result.current.editing).toBeNull();
  });

  it('opens the panel when toggled while closed', async () => {
    const { result, act } = await setup();
    await act(() => {
      result.current.onToggleOpen();
    });
    expect(result.current.open).toBe(true);
  });

  it('does not toggle when the chevron is disabled', async () => {
    const { result, act } = await setup({ status: 'not-set-up' });
    expect(result.current.view.chevronDisabled).toBe(true);
    await act(() => {
      result.current.onToggleOpen();
    });
    expect(result.current.open).toBe(false);
  });
});
