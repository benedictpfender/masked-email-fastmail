/**
 * The state lock (R115): a short in-memory mutex that guards every
 * read-modify-write of `token`, `aliases`, `changes`, `icons` and
 * `unseenCreateId`, and the `session` and `connection` writes made together
 * with them. Hold it only around storage reads and writes, never around a
 * network request.
 */
export interface Lock {
  /**
   * Runs `fn` after every earlier call has finished, one at a time in arrival
   * order. A rejection of `fn` reaches only its own caller.
   */
  run<T>(fn: () => Promise<T>): Promise<T>;
}

export function createLock(): Lock {
  // The end of the queue; it never rejects, so one failure cannot poison it.
  let tail: Promise<void> = Promise.resolve();
  return {
    run<T>(fn: () => Promise<T>): Promise<T> {
      const result = tail.then(fn);
      tail = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    },
  };
}
