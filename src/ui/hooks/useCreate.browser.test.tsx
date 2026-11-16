import { StrictMode } from 'react';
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
async function setup(props: Partial<HookProps> = {}, wrapper?: typeof StrictMode) {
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
    { initialProps, ...(wrapper ? { wrapper } : {}) },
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

describe('useCreate origin', () => {
  // Guarantee: decode races
  it('follows an origin that arrives late under StrictMode, and a press sends it', async () => {
    const hook = await setup({ origin: null }, StrictMode);
    await hook.rerender({ origin: ORIGIN, status: 'connected' });
    expect(hook.result.current.options).toEqual(initialOptions(ORIGIN));
    await startCreate(hook);
    expect(hook.createAlias).toHaveBeenCalledExactlyOnceWith(
      buildCreateArgs(initialOptions(ORIGIN)),
    );
  });

  // Guarantee: decode races
  it('keeps an edit through an origin change under StrictMode, and a press sends it', async () => {
    const hook = await setup({}, StrictMode);
    await hook.act(() => {
      hook.result.current.onTypeNote('Newsletter');
    });
    const edited = hook.result.current.options;
    await hook.rerender({ origin: OTHER_ORIGIN, status: 'connected' });
    expect(hook.result.current.options).toEqual(edited);
    await startCreate(hook);
    expect(hook.createAlias).toHaveBeenCalledExactlyOnceWith(buildCreateArgs(edited));
  });
});

describe('useCreate pressing Create when it is disabled', () => {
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
});

describe('useCreate failures', () => {
  it('treats a rejected request as a failure', async () => {
    const hook = await setup();
    await startCreate(hook);
    await hook.act(() => {
      hook.request.reject(new Error('network'));
    });
    expect(hook.result.current.phase).toBe('idle');
    expect(hook.result.current.error).toBe(true);
    expect(hook.onCreated).not.toHaveBeenCalled();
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
