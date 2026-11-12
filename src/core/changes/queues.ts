/**
 * Per-alias job queues (R116). An alias has at most one running job and one
 * waiting job. A request that arrives while a job waits is merged into it and
 * shares its completion; a running job is never merged into or cancelled.
 * Different aliases are independent.
 */
export interface AliasQueuesOptions<R> {
  /** Combines the waiting request with a newer one (waiting first). */
  merge(waiting: R, incoming: R): R;
  /** Sends one job. A rejection is swallowed by the queue. */
  run(id: string, request: R): Promise<void>;
}

export interface AliasQueues<R> {
  /** Resolves when the job that carries the request has ended; never rejects. */
  submit(id: string, request: R): Promise<void>;
}

interface WaitingJob<R> {
  request: R;
  done: Promise<void>;
  start(): void;
}

interface AliasQueue<R> {
  running: boolean;
  waiting: WaitingJob<R> | null;
}

export function createAliasQueues<R>(options: AliasQueuesOptions<R>): AliasQueues<R> {
  const queues = new Map<string, AliasQueue<R>>();

  async function execute(id: string, queue: AliasQueue<R>, request: R): Promise<void> {
    queue.running = true;
    try {
      await options.run(id, request);
    } catch {
      // A failed job must not stop the alias's later jobs.
    }
    queue.running = false;
    const next = queue.waiting;
    queue.waiting = null;
    if (next) next.start();
    else queues.delete(id);
  }

  return {
    submit(id, request) {
      let queue = queues.get(id);
      if (!queue) {
        queue = { running: false, waiting: null };
        queues.set(id, queue);
      }
      if (!queue.running) return execute(id, queue, request);
      if (queue.waiting) {
        queue.waiting.request = options.merge(queue.waiting.request, request);
        return queue.waiting.done;
      }
      const owner = queue;
      let finish!: () => void;
      const done = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const job: WaitingJob<R> = {
        request,
        done,
        // Starts synchronously, so the alias is never seen idle in between.
        start: () => void execute(id, owner, job.request).then(finish),
      };
      queue.waiting = job;
      return job.done;
    },
  };
}
