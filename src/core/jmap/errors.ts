export type JmapErrorKind =
  | 'unauthorized' // HTTP 401 or 403
  | 'no-permission' // capability or account missing, or a forbidden method error
  | 'network' // fetch rejected (offline, DNS, TLS, CORS)
  | 'timeout' // our own abort after REQUEST_TIMEOUT_MS
  | 'server' // any other non-2xx status
  | 'bad-response' // unparseable JSON or unexpected shape
  | 'untrusted-host'; // apiUrl is not a Fastmail API host

/**
 * The message holds only the kind and an HTTP status. It must never include the token,
 * a URL or a response body, so it is safe to store and log.
 */
export class JmapError extends Error {
  readonly kind: JmapErrorKind;
  readonly httpStatus: number | null;

  constructor(kind: JmapErrorKind, httpStatus: number | null = null) {
    super(httpStatus === null ? `JMAP ${kind}` : `JMAP ${kind} (HTTP ${httpStatus})`);
    this.name = 'JmapError';
    this.kind = kind;
    this.httpStatus = httpStatus;
  }
}
