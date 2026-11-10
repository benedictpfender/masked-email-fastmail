/** Popup-to-background messages. They may carry the token: never log them. */
export type ConnectionMessage =
  | { type: 'connection/saveToken'; token: string }
  | { type: 'connection/clearToken' }
  | { type: 'connection/sync' };

export function isConnectionMessage(value: unknown): value is ConnectionMessage {
  if (typeof value !== 'object' || value === null) return false;
  const message = value as { type?: unknown; token?: unknown };
  switch (message.type) {
    case 'connection/saveToken':
      return typeof message.token === 'string';
    case 'connection/clearToken':
    case 'connection/sync':
      return true;
    default:
      return false;
  }
}

/** Fire and forget: the popup may close mid-call, and the outcome is read from storage anyway. */
export async function sendConnectionMessage(message: ConnectionMessage): Promise<void> {
  try {
    await browser.runtime.sendMessage(message);
  } catch {
    // Swallowed on purpose.
  }
}
