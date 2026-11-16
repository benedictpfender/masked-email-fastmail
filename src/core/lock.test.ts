import { describe, expect, it } from 'vitest';
import { createLock } from './lock';
import { deferred } from './testing/fixtures';

/** Lets every already-settled promise continuation run. */
const flush = async (turns = 10): Promise<void> => {
  if (turns > 0) {
    await Promise.resolve();
    await flush(turns - 1);
  }
};

describe('createLock (R115)', () => {
  // Guarantee: lock ordering
  it('returns the value of fn', async () => {
    const lock = createLock();
    await expect(lock.run(async () => 42)).resolves.toBe(42);
  });

  // Guarantee: lock ordering
  it('runs calls one at a time in arrival order', async () => {
    const lock = createLock();
    const log: string[] = [];
    const gates = [deferred(), deferred(), deferred()];
    const calls = gates.map((g, i) =>
      lock.run(async () => {
        log.push(`start ${i}`);
        await g.promise;
        log.push(`end ${i}`);
      }),
    );
    await flush();
    expect(log).toEqual(['start 0']);
    gates[0]!.resolve();
    await flush();
    expect(log).toEqual(['start 0', 'end 0', 'start 1']);
    gates[1]!.resolve();
    await flush();
    gates[2]!.resolve();
    await Promise.all(calls);
    expect(log).toEqual(['start 0', 'end 0', 'start 1', 'end 1', 'start 2', 'end 2']);
  });

  // Guarantee: lock ordering
  it('rejects only the failing caller and still runs the next call', async () => {
    const lock = createLock();
    const first = deferred();
    const failing = lock.run(async () => {
      await first.promise;
      throw new Error('boom');
    });
    const next = lock.run(async () => 'ok');
    first.resolve();
    await expect(failing).rejects.toThrow('boom');
    await expect(next).resolves.toBe('ok');
  });

  // Guarantee: lock ordering
  it('also survives a synchronous throw in fn', async () => {
    const lock = createLock();
    const failing = lock.run(() => {
      throw new Error('sync boom');
    });
    const next = lock.run(async () => 'ok');
    await expect(failing).rejects.toThrow('sync boom');
    await expect(next).resolves.toBe('ok');
  });

  // Guarantee: lock ordering
  it('makes a call started inside a running call wait for it, without deadlock', async () => {
    const lock = createLock();
    const log: string[] = [];
    let inner: Promise<void> | undefined;
    const outer = lock.run(async () => {
      inner = lock.run(async () => {
        log.push('inner');
      });
      await flush();
      log.push('outer done');
    });
    await outer;
    await inner;
    expect(log).toEqual(['outer done', 'inner']);
  });

  // Guarantee: lock ordering
  it('is free again once every call has finished', async () => {
    const lock = createLock();
    await lock.run(async () => 1);
    await expect(lock.run(async () => 2)).resolves.toBe(2);
  });
});
