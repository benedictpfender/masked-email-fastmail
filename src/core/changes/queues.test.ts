import { describe, expect, it } from 'vitest';
import { createAliasQueues } from './queues';

interface Gate {
  promise: Promise<void>;
  resolve: () => void;
  reject: (reason: unknown) => void;
}

function gate(): Gate {
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = async (turns = 10): Promise<void> => {
  if (turns > 0) {
    await Promise.resolve();
    await flush(turns - 1);
  }
};

/** Tracks a promise's settlement without awaiting it. */
function track(promise: Promise<unknown>): { done: boolean; rejected: boolean } {
  const status = { done: false, rejected: false };
  promise.then(
    () => {
      status.done = true;
      return undefined;
    },
    () => {
      status.done = true;
      status.rejected = true;
    },
  );
  return status;
}

function setup() {
  const started: { id: string; request: string; gate: Gate }[] = [];
  const merges: [string, string][] = [];
  const queues = createAliasQueues<string>({
    merge: (waiting, incoming) => {
      merges.push([waiting, incoming]);
      return `${waiting}+${incoming}`;
    },
    run: (id, request) => {
      const g = gate();
      started.push({ id, request, gate: g });
      return g.promise;
    },
  });
  return { queues, started, merges };
}

describe('createAliasQueues (R116)', () => {
  it('runs a first request at once', async () => {
    const { queues, started } = setup();
    const done = track(queues.submit('a', 'r1'));
    await flush();
    expect(started.map((s) => s.request)).toEqual(['r1']);
    started[0]!.gate.resolve();
    await flush();
    expect(done.done).toBe(true);
  });

  it('runs different aliases concurrently', async () => {
    const { queues, started } = setup();
    void queues.submit('a', 'ra');
    void queues.submit('b', 'rb');
    await flush();
    expect(started.map((s) => `${s.id}:${s.request}`)).toEqual(['a:ra', 'b:rb']);
  });

  it('runs one job at a time per alias, in order', async () => {
    const { queues, started } = setup();
    const first = track(queues.submit('a', 'r1'));
    const second = track(queues.submit('a', 'r2'));
    await flush();
    expect(started.map((s) => s.request)).toEqual(['r1']);
    expect(second.done).toBe(false);
    started[0]!.gate.resolve();
    await flush();
    expect(first.done).toBe(true);
    expect(started.map((s) => s.request)).toEqual(['r1', 'r2']);
    expect(second.done).toBe(false);
    started[1]!.gate.resolve();
    await flush();
    expect(second.done).toBe(true);
  });

  it('merges a third request into the waiting job, waiting request first', async () => {
    const { queues, started, merges } = setup();
    void queues.submit('a', 'r1');
    const second = track(queues.submit('a', 'r2'));
    const third = track(queues.submit('a', 'r3'));
    await flush();
    expect(merges).toEqual([['r2', 'r3']]);
    started[0]!.gate.resolve();
    await flush();
    expect(started.map((s) => s.request)).toEqual(['r1', 'r2+r3']);
    expect(second.done).toBe(false);
    expect(third.done).toBe(false);
    started[1]!.gate.resolve();
    await flush();
    expect(second.done).toBe(true);
    expect(third.done).toBe(true);
  });

  it('folds every later request into the waiting job in arrival order', async () => {
    const { queues, started, merges } = setup();
    void queues.submit('a', 'r1');
    void queues.submit('a', 'r2');
    void queues.submit('a', 'r3');
    void queues.submit('a', 'r4');
    await flush();
    expect(merges).toEqual([
      ['r2', 'r3'],
      ['r2+r3', 'r4'],
    ]);
    started[0]!.gate.resolve();
    await flush();
    expect(started.map((s) => s.request)).toEqual(['r1', 'r2+r3+r4']);
  });

  it('never merges into or cancels the running job', async () => {
    const { queues, started, merges } = setup();
    const first = track(queues.submit('a', 'r1'));
    await flush();
    void queues.submit('a', 'r2');
    await flush();
    expect(merges).toEqual([]);
    expect(started.map((s) => s.request)).toEqual(['r1']);
    expect(first.done).toBe(false);
    started[0]!.gate.resolve();
    await flush();
    expect(first.done).toBe(true);
    expect(started.map((s) => s.request)).toEqual(['r1', 'r2']);
  });

  it('lets a new request wait again after the waiting job has started', async () => {
    const { queues, started, merges } = setup();
    void queues.submit('a', 'r1');
    void queues.submit('a', 'r2');
    started[0]!.gate.resolve();
    await flush();
    expect(started.map((s) => s.request)).toEqual(['r1', 'r2']);
    const third = track(queues.submit('a', 'r3'));
    await flush();
    expect(merges).toEqual([]);
    expect(started.map((s) => s.request)).toEqual(['r1', 'r2']);
    started[1]!.gate.resolve();
    await flush();
    expect(started.map((s) => s.request)).toEqual(['r1', 'r2', 'r3']);
    expect(third.done).toBe(false);
    started[2]!.gate.resolve();
    await flush();
    expect(third.done).toBe(true);
  });

  it('does not reject when run rejects, and still runs the alias later jobs', async () => {
    const { queues, started } = setup();
    const first = track(queues.submit('a', 'r1'));
    const second = track(queues.submit('a', 'r2'));
    await flush();
    started[0]!.gate.reject(new Error('boom'));
    await flush();
    expect(first).toEqual({ done: true, rejected: false });
    expect(started.map((s) => s.request)).toEqual(['r1', 'r2']);
    started[1]!.gate.resolve();
    await flush();
    expect(second).toEqual({ done: true, rejected: false });
  });

  it('does not reject when run throws synchronously, and stays usable', async () => {
    const seen: string[] = [];
    const queues = createAliasQueues<string>({
      merge: (waiting, incoming) => waiting + incoming,
      run: (_id, request) => {
        seen.push(request);
        if (request === 'bad') throw new Error('sync boom');
        return Promise.resolve();
      },
    });
    await expect(queues.submit('a', 'bad')).resolves.toBeUndefined();
    await expect(queues.submit('a', 'good')).resolves.toBeUndefined();
    expect(seen).toEqual(['bad', 'good']);
  });

  it('keeps aliases independent when one is waiting and another is idle', async () => {
    const { queues, started } = setup();
    void queues.submit('a', 'a1');
    void queues.submit('a', 'a2');
    void queues.submit('b', 'b1');
    await flush();
    expect(started.map((s) => s.request)).toEqual(['a1', 'b1']);
    started[1]!.gate.resolve();
    await flush();
    expect(started.map((s) => s.request)).toEqual(['a1', 'b1']);
  });

  it('never lets a request arriving right after a job ends overlap the next job', async () => {
    const { queues, started, merges } = setup();
    const first = queues.submit('a', 'r1');
    void queues.submit('a', 'r2');
    void first.then(() => queues.submit('a', 'r3'));
    started[0]!.gate.resolve();
    await flush();
    // r2 is running, so r3 waits instead of running beside it.
    expect(started.map((s) => s.request)).toEqual(['r1', 'r2']);
    expect(merges).toEqual([]);
    started[1]!.gate.resolve();
    await flush();
    expect(started.map((s) => s.request)).toEqual(['r1', 'r2', 'r3']);
  });
});
