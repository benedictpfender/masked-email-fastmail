import { describe, expect, it, vi } from 'vitest';
import { failureSync } from './failure-sync';

describe('failureSync', () => {
  it('starts the sync and resolves while the sync is still pending', async () => {
    let finish: () => void = () => undefined;
    const sync = vi.fn<() => Promise<void>>(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    await failureSync(sync)();
    expect(sync).toHaveBeenCalledOnce();
    finish();
  });

  it('swallows a rejected sync', async () => {
    const unhandled = vi.fn<() => void>();
    process.on('unhandledRejection', unhandled);
    await failureSync(() => Promise.reject(new Error('boom')))();
    await new Promise((resolve) => setTimeout(resolve, 0));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
});
