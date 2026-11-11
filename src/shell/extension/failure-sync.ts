/**
 * Builds the create service's `onFailure` (R80, R95): it starts the ordinary sync but does not
 * wait for it, so the reply to the popup is never held up by it (O26: Create is available at
 * once). `sync` never rejects (the connection service guards it), but a rejection is swallowed
 * anyway so it can never become an unhandled one.
 */
export function failureSync(sync: () => Promise<void>): () => Promise<void> {
  return () => {
    sync().catch(() => undefined);
    return Promise.resolve();
  };
}
