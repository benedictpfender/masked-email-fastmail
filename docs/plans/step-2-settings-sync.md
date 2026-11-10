# Plan: Step 2 — Settings, JMAP client, cached list, sync and footer states

> **Status: implemented and merged (6cce3a9).** Kept as written for history. Rulings R8, R10, R12 and R16 in `docs/decisions.md` supersede parts of this plan.

Spec: `design/handoff.md` (§3, §5.5, §9, §16, §18, §19, §20 "Error mapping"), plus the owner decisions in `spikes/REPORT.md` §4. The handoff wins over the prototypes. Repo rules: `CLAUDE.md`.

Goal: a user pastes a Fastmail API token in Settings. The background checks it, fetches the session and all Masked Email aliases, and caches them in `storage.local`. The popup paints that cache straight away and shows the sync state in the footer (OK, syncing, sync error, token error) and in Settings (Account, Token, Status, Address domain). The list stays a flat list for now; groups, sort, filter and search come in step 3.

## Global Constraints

- **Layers.** `src/core/**` is pure TypeScript: no `browser.*`, `chrome.*`, WXT, React or DOM APIs. `src/core/purity.test.ts` enforces this. Core receives `fetch`, `now()` and a `KeyValueStore` as arguments. `src/ui/**` is React and CSS and calls the host only through the `Platform` interface (`src/core/platform.ts`), obtained from React context. `src/shell/extension/**` and `src/entrypoints/**` are the only places that may call `browser.*`.
- **Token.** Only the background reads the `token` storage key. The popup storage adapter must refuse to read it and must strip it from change notifications. The popup sends a pasted token to the background once and then clears its own copy. Never put the token in a log, in an `Error` message, in a URL or in rendered output. `Error` messages and stored `errorDetail` strings must never contain the token or any URL.
- **Requests.** Only the background makes network requests. Every request has a 12 000 ms timeout (`REQUEST_TIMEOUT_MS = 12_000`), so a session fetch plus a `MaskedEmail/get` (24 s worst case) fits inside Firefox's 30 s event-page idle window.
- **Fastmail API.** Session URL `https://api.fastmail.com/jmap/session`. Capability `https://www.fastmail.com/dev/maskedemail`. Every request sends `Authorization: Bearer <token>`. Send the token only to an `https:` URL whose hostname is `api.fastmail.com` or ends with `.api.fastmail.com`. The API URL in the session is regional, for example `https://ams.api.fastmail.com/jmap/api/`.
- **Aliases in `pending` state are hidden** from every list and count (owner decision).
- **Copy.** Use the exact strings given in each task, including typographic apostrophes (’), the ellipsis (…) and the middle dot (·). Never show raw error codes in the main popup. Settings' Status tooltip is the only place an HTTP status may appear, as "(HTTP 503)".
- **Styling.** Plain CSS that uses only the variables in `src/ui/styles/tokens.css`; add a token there if a value is missing. Every interactive element gets a visible focus ring (the global `:focus-visible` rule already does this). Respect `prefers-reduced-motion`.
- **Dependencies.** No new dependencies.
- **Tests.** Every new core module gets Vitest unit tests, colocated as `*.test.ts`. Run `npm test`, `npm run typecheck` and `npm run build`; all three must pass before each commit. UI and shell code have no unit tests in this step; the build plus typecheck are their gate.
- **Commits.** Make small commits on branch `step-2-settings-sync`. End every commit message with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` after a blank line.

### Task 1: JMAP client (core)

Files: create `src/core/jmap/errors.ts`, `src/core/jmap/client.ts`, `src/core/jmap/client.test.ts`.

`errors.ts`:

```ts
export type JmapErrorKind =
  | 'unauthorized'   // HTTP 401 or 403
  | 'no-permission'  // capability or account missing, or a forbidden method error
  | 'network'        // fetch rejected (offline, DNS, TLS, CORS)
  | 'timeout'        // our own abort after REQUEST_TIMEOUT_MS
  | 'server'         // any other non-2xx status
  | 'bad-response'   // unparseable JSON or unexpected shape
  | 'untrusted-host';// apiUrl is not a Fastmail API host

export class JmapError extends Error {
  constructor(readonly kind: JmapErrorKind, readonly httpStatus: number | null = null);
  // message: `JMAP ${kind}` plus ` (HTTP ${httpStatus})` when a status is known; name = 'JmapError'.
  // The message must never include the token, a URL or a response body.
}
```

`client.ts` exports:

```ts
export const SESSION_URL = 'https://api.fastmail.com/jmap/session';
export const MASKED_EMAIL_CAPABILITY = 'https://www.fastmail.com/dev/maskedemail';
export const CORE_CAPABILITY = 'urn:ietf:params:jmap:core';
export const REQUEST_TIMEOUT_MS = 12_000;

export interface FetchResponse { status: number; ok: boolean; json(): Promise<unknown>; }
export type FetchLike = (url: string, init: { method: 'GET' | 'POST'; headers: Record<string, string>; body?: string; signal: AbortSignal }) => Promise<FetchResponse>;

export interface JmapSession { apiUrl: string; accountId: string; username: string; }

export function isFastmailApiHost(url: string): boolean;
export interface JmapClient {
  getSession(token: string): Promise<JmapSession>;
  getMaskedEmails(session: JmapSession, token: string): Promise<MaskedEmail[]>;
}
export function createJmapClient(deps: { fetch: FetchLike; timeoutMs?: number }): JmapClient;
```

Behaviour:

- `isFastmailApiHost(url)`: true only if `url` parses, the protocol is `https:`, and the hostname is exactly `api.fastmail.com` or ends with `.api.fastmail.com`. False for `http:`, `api.fastmail.com.evil.com`, `evilapi.fastmail.com` and unparseable input.
- Every request sets headers `Authorization: Bearer <token>` and `Accept: application/json`; POSTs add `Content-Type: application/json`. Each request gets its own `AbortController`. A timer aborts it after `timeoutMs` (default `REQUEST_TIMEOUT_MS`) and the timer is always cleared in `finally`. If the fetch rejects after our timer fired, throw `JmapError('timeout')`. Any other rejection becomes `JmapError('network')`.
- Status mapping for both calls: 401 or 403 → `unauthorized` (with the status); any other non-`ok` → `server` (with the status). A `json()` that rejects → `bad-response`.
- `getSession`: GET `SESSION_URL`. The body must be an object with `apiUrl` (string), `capabilities` (object) and `primaryAccounts` (object), otherwise `bad-response`. If `capabilities` lacks `MASKED_EMAIL_CAPABILITY`, or `primaryAccounts[MASKED_EMAIL_CAPABILITY]` is not a non-empty string → `no-permission`. If `!isFastmailApiHost(apiUrl)` → `untrusted-host`. Return `{ apiUrl, accountId: primaryAccounts[CAP], username: typeof username === 'string' ? username : '' }`.
- `getMaskedEmails`: if `!isFastmailApiHost(session.apiUrl)` → `untrusted-host`, checked **before** any fetch. POST to `session.apiUrl` with body `{"using":[CORE_CAPABILITY, MASKED_EMAIL_CAPABILITY],"methodCalls":[["MaskedEmail/get",{"accountId":<id>,"ids":null},"0"]]}`. Read `methodResponses[0]`, which must be an array `[name, args, tag]`, else `bad-response`. If `name === 'error'`: `args.type` of `forbidden`, `accountNotFound`, `accountNotSupportedByMethod` or `unknownMethod` → `no-permission`; any other type → `bad-response`. If `name === 'MaskedEmail/get'` and `args.list` is an array, normalise each entry and drop entries without a string `id`, a string `email` and a `state` in `pending|enabled|disabled|deleted`. Defaults: `forDomain ''`, `description ''`, `lastMessageAt null`, `createdAt ''`, `createdBy ''`, `url null`. Non-string values for the string fields become those defaults. Anything else → `bad-response`. **Return pending aliases too**; hiding them is a presentation concern.

Tests (use a fake `FetchLike` that records calls; never real network):

1. `isFastmailApiHost` truth table: `https://api.fastmail.com/jmap/api/` ✓, `https://ams.api.fastmail.com/jmap/api/` ✓, `http://api.fastmail.com/` ✗, `https://api.fastmail.com.evil.com/` ✗, `https://evilapi.fastmail.com/` ✗, `https://fastmail.com/` ✗, `not a url` ✗.
2. `getSession` success: sends a GET to `SESSION_URL` with the bearer header; returns `{ apiUrl, accountId, username }`.
3. `getSession` 401 → `JmapError` kind `unauthorized`, `httpStatus` 401; 403 the same with 403.
4. `getSession` 503 → `server` with 503.
5. `getSession` when the capability is missing → `no-permission`; when `primaryAccounts` lacks the capability → `no-permission`.
6. `getSession` with `apiUrl` `https://evil.example/jmap/api/` → `untrusted-host`.
7. `getSession` where `json()` rejects → `bad-response`; where the body is `null` → `bad-response`.
8. fetch rejects with `TypeError` → `network`.
9. Timeout: a fake fetch that never resolves but rejects when its signal aborts, with `vi.useFakeTimers()` and `timeoutMs: 1000`; advancing 1000 ms → `timeout`.
10. `getMaskedEmails` posts the exact body above to `session.apiUrl` and returns normalised aliases. Include one entry missing `description` (defaults to `''`), one with `state: 'pending'` (kept), and one with no `email` (dropped).
11. `getMaskedEmails` method error `forbidden` → `no-permission`; `serverFail` → `bad-response`.
12. `getMaskedEmails` with an untrusted `session.apiUrl` throws `untrusted-host` and makes **no** fetch call.
13. No error message contains the token: run case 3 with token `secret-token-123` and assert `String(err)` does not include it.

### Task 2: Connection state and service (core)

Files: create `src/core/connection/state.ts`, `src/core/connection/errors.ts`, `src/core/connection/service.ts`, `src/core/connection/service.test.ts`, `src/core/connection/errors.test.ts`, `src/core/testing/memoryStore.ts`. Uses Task 1's `JmapClient`, `JmapError`, `JmapSession` and `REQUEST_TIMEOUT_MS`.

`state.ts`:

```ts
export const SCHEMA_VERSION = 1;
export const KEYS = {
  schemaVersion: 'schemaVersion',
  token: 'token',
  session: 'session',
  connection: 'connection',
  aliases: 'aliases',
  addressDomain: 'addressDomain',
} as const;
export const SECRET_KEYS: readonly string[] = [KEYS.token];
export const DEFAULT_ADDRESS_DOMAIN = 'fastmail.com';

export type ConnectionStatus = 'not-set-up' | 'checking' | 'connected' | 'sync-error' | 'invalid-token' | 'no-permission';
export interface ConnectionState {
  status: ConnectionStatus;
  account: string | null;       // session.username once a token has been accepted
  lastSyncedAt: number | null;  // epoch ms of the last successful MaskedEmail/get
  syncingSince: number | null;  // epoch ms when the running sync started; null when idle
  errorDetail: string | null;   // plain-language detail for tooltips, from statusForError
}
export const INITIAL_CONNECTION: ConnectionState = { status: 'not-set-up', account: null, lastSyncedAt: null, syncingSince: null, errorDetail: null };

/** A sync is "running" only if it started less than 2 × REQUEST_TIMEOUT_MS ago (a killed event page leaves syncingSince behind). */
export function isSyncing(connection: ConnectionState, now: number): boolean;
```

`errors.ts`: `statusForError(error: unknown): { status: ConnectionStatus; errorDetail: string }`. Use these exact strings:

| Input                                   | status          | errorDetail                                          |
| --------------------------------------- | --------------- | ---------------------------------------------------- |
| `JmapError('unauthorized', s)`          | `invalid-token` | `Fastmail returned HTTP ${s}`                        |
| `JmapError('no-permission')`            | `no-permission` | `This token can’t manage Masked Email`               |
| `JmapError('network')`                  | `sync-error`    | `Couldn’t reach Fastmail`                            |
| `JmapError('timeout')`                  | `sync-error`    | `Fastmail didn’t respond in time`                    |
| `JmapError('server', s)`                | `sync-error`    | `Fastmail didn’t respond (HTTP ${s})`                |
| `JmapError('bad-response')`             | `sync-error`    | `Fastmail sent an unexpected response`               |
| `JmapError('untrusted-host')`           | `sync-error`    | `Fastmail sent an unexpected API address`            |
| anything else                           | `sync-error`    | `Something went wrong while syncing`                 |

`memoryStore.ts`: `createMemoryStore(initial?: Record<string, unknown>): KeyValueStore & { dump(): Record<string, unknown> }`, an in-memory implementation of `KeyValueStore` (from `src/core/platform.ts`). `subscribe` listeners receive the changed keys with their new values (`undefined` for removed keys). Store `structuredClone`d values so tests can't mutate state by reference.

`service.ts`:

```ts
export interface ConnectionService {
  /** Run on every background start: migrate the schema and repair state left by a killed event page. Returns whether a sync should follow. */
  startup(): Promise<{ needsSync: boolean }>;
  saveToken(token: string): Promise<void>;
  clearToken(): Promise<void>;
  sync(): Promise<void>;
}
export function createConnectionService(deps: { store: KeyValueStore; client: JmapClient; now: () => number }): ConnectionService;
```

None of these methods may throw: every failure is recorded in `connection`. Read `connection` with `INITIAL_CONNECTION` as the fallback.

- `startup()`:
  - If `schemaVersion !== SCHEMA_VERSION`: remove `session`, `aliases` and `connection` (never `token`, never `addressDomain`), then set `schemaVersion`.
  - Then repair. If the status is `checking` (a token check was interrupted): status `not-set-up` when no token is stored, otherwise `sync-error` with errorDetail `Couldn’t reach Fastmail`. If `syncingSince` is set and `!isSyncing(...)`: set it to `null`. If no `connection` is stored: write `INITIAL_CONNECTION`, or, when a token exists, `{ ...INITIAL_CONNECTION, status: 'sync-error', errorDetail: 'Couldn’t reach Fastmail' }`.
  - Return `{ needsSync: true }` when a token exists and the schema was migrated or a `checking` state was repaired; otherwise `{ needsSync: false }`.
- `saveToken(raw)`: `token = raw.trim()`; if it is empty, return. Write `connection` with status `checking` and `errorDetail: null`. Call `client.getSession(token)`, then `client.getMaskedEmails(session, token)`.
  - On success, write in one `store.set`: `token`, `session`, `aliases` and `connection = { status: 'connected', account: session.username, lastSyncedAt: now(), syncingSince: null, errorDetail: null }`.
  - On failure, map the error with `statusForError`.
    - If the result is `invalid-token` or `no-permission`: remove `token` and `session`, keep `aliases`, and write `connection = { ...INITIAL_CONNECTION, status, errorDetail, lastSyncedAt: <previous lastSyncedAt> }`.
    - If it is `sync-error`: the token cannot be verified, so store it anyway so that a retry can use it. Write `token` and `connection = { ...previous, status: 'sync-error', errorDetail, syncingSince: null, account: null }`.
- `clearToken()`: remove `token`, `session` and `aliases`, and write `connection = INITIAL_CONNECTION`. `addressDomain` is kept.
- `sync()`:
  - If no token is stored: write `INITIAL_CONNECTION` (keeping nothing) and return. If `isSyncing(connection, now())`: return without doing anything.
  - Write `syncingSince: now()`. Use the stored `session`, or fetch one with `getSession` and store it. Call `getMaskedEmails`.
  - If it throws `unauthorized` **while using a stored session**: fetch a fresh session once, store it, and retry `getMaskedEmails` once (the handoff says to refetch the session on a 401).
  - On success: write `aliases`, and `connection = { status: 'connected', account: session.username, lastSyncedAt: now(), syncingSince: null, errorDetail: null }`.
  - On failure: write `connection = { ...previous, status, errorDetail, syncingSince: null }`. Keep `token`, `session` and `aliases`, so the footer's retry and the Settings Retry work.

Tests (memory store plus a fake `JmapClient` built from `vi.fn()`; `now` is a counter or fixed number):

1. `statusForError`: one test per row of the table.
2. `isSyncing`: null → false; started 1 ms ago → true; started `2 * REQUEST_TIMEOUT_MS` ago → false.
3. `saveToken` success writes token, session, aliases and a connected connection with `account` and `lastSyncedAt`.
4. `saveToken` with whitespace around the token stores the trimmed token; an all-whitespace token makes no client calls.
5. `saveToken` passes through `checking`: subscribe to the store and assert that the first `connection` write has status `checking`.
6. `saveToken` 401: no `token` and no `session` stored, status `invalid-token`, errorDetail `Fastmail returned HTTP 401`, and pre-existing `aliases` still present.
7. `saveToken` no-permission: same as case 6 with `no-permission`.
8. `saveToken` network error: token **is** stored, status `sync-error`, `account` null.
9. `clearToken` removes token, session and aliases, keeps `addressDomain`, and leaves connection equal to `INITIAL_CONNECTION`.
10. `sync` with no token makes no client calls and writes `INITIAL_CONNECTION`.
11. `sync` while `isSyncing` is true makes no client calls.
12. `sync` with a stored session calls `getMaskedEmails` only and updates aliases and `lastSyncedAt`.
13. `sync` with a stored session that gets `unauthorized` refetches the session once and succeeds on the retry; if the retry also fails with `unauthorized`, status is `invalid-token`, the token is still stored and `syncingSince` is null.
14. `sync` network failure: status `sync-error`, aliases unchanged, `lastSyncedAt` unchanged.
15. `startup` with an old `schemaVersion` (for example 0): removes session, aliases and connection, keeps token and addressDomain, returns `needsSync: true` when a token exists.
16. `startup` repairs a stuck `checking` with no token to `not-set-up`, and a stale `syncingSince` to null.
17. No method throws when the client throws a plain `Error('boom')`; that maps to `sync-error` with `Something went wrong while syncing`.

### Task 3: Presentation helpers (core)

Files: create `src/core/connection/presentation.ts` and `src/core/connection/presentation.test.ts`. Uses `ConnectionState`, `isSyncing` and `DEFAULT_ADDRESS_DOMAIN` from Task 2, and `relativeLong` from `src/core/relativeTime.ts`.

```ts
export type FooterKind = 'ok' | 'syncing' | 'sync-error' | 'token-error' | 'not-set-up' | 'checking';
export interface FooterStatus { kind: FooterKind; text: string; tooltip: string; }
export function footerStatus(connection: ConnectionState, now: number): FooterStatus;

export type StatusTone = 'ok' | 'busy' | 'idle' | 'amber' | 'red';
export interface SettingsStatus { label: string; tone: StatusTone; tooltip: string | null; canRetry: boolean; }
export function settingsStatus(connection: ConnectionState): SettingsStatus;

/** The sync line in the Settings page footer. */
export function settingsFooterText(connection: ConnectionState, now: number): string;

/** True when Settings should show the open token field (no usable token is saved). */
export function tokenFieldOpen(connection: ConnectionState): boolean;

export function normaliseAddressDomain(input: string): string | null;

export function visibleAliases(aliases: readonly MaskedEmail[]): MaskedEmail[];
```

`ago(t)` means `relativeLong(new Date(t), new Date(now))` with its first character lower-cased, giving "just now", "12 min ago", "yesterday" or "12 Mar 2025".

`footerStatus`, checked in this priority order:

1. `isSyncing(connection, now)` → `{ kind: 'syncing', text: 'Syncing…', tooltip: 'Refresh from Fastmail' }`
2. status `invalid-token` or `no-permission` → `{ kind: 'token-error', text: 'Token error', tooltip: 'Fastmail rejected the token or it can’t manage Masked Email. Click to open settings and see which.' }`
3. status `checking` → `{ kind: 'checking', text: 'Checking token…', tooltip: 'Checking the token with Fastmail' }`
4. status `not-set-up` → `{ kind: 'not-set-up', text: 'Not synced yet', tooltip: 'Add a Fastmail token in settings' }`
5. status `sync-error` → text `Sync error · last synced ${ago(lastSyncedAt)}`, or `Sync error · not synced yet` when `lastSyncedAt` is null. Tooltip `Couldn’t reach Fastmail. Showing the saved list from ${ago(lastSyncedAt)}. It retries by itself; click to retry now.`, or `Couldn’t reach Fastmail. It retries by itself; click to retry now.` when never synced.
6. `connected` → `{ kind: 'ok', text: `Synced ${ago(lastSyncedAt)}` , tooltip: 'Refresh from Fastmail' }` (`Synced` alone if `lastSyncedAt` is null).

`settingsStatus`:

| status          | label                         | tone    | tooltip         | canRetry |
| --------------- | ----------------------------- | ------- | --------------- | -------- |
| `connected`     | `Connected`                   | `ok`    | null            | false    |
| `checking`      | `Checking token…`             | `busy`  | null            | false    |
| `not-set-up`    | `Not set up`                  | `idle`  | null            | false    |
| `sync-error`    | `Couldn’t sync`               | `amber` | `errorDetail`   | true     |
| `invalid-token` | `Invalid token`               | `red`   | `errorDetail`   | false    |
| `no-permission` | `No Masked Email permissions` | `red`   | `errorDetail`   | false    |

`settingsFooterText`: `not-set-up` or `checking` with `lastSyncedAt === null` → `Not synced yet`. Otherwise `connected` → `Synced ${ago}`. Any other status with a `lastSyncedAt` → `Last synced ${ago}`. With no `lastSyncedAt` → `Not synced yet`.

`tokenFieldOpen`: true for `not-set-up`, `invalid-token` and `no-permission`; false otherwise.

`normaliseAddressDomain`: trim and lower-case the input. An empty result → `DEFAULT_ADDRESS_DOMAIN`. Accept it if it matches `/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/`; otherwise return `null`.

`visibleAliases`: drop `state === 'pending'`, then sort by `createdAt` descending (string compare of ISO timestamps; empty strings last). Return a new array.

Tests: every `footerStatus` branch, including priority (syncing wins over token error; token error wins over sync-error), with a fixed `now` and `lastSyncedAt = now - 60_000` giving `Synced 1 min ago`; every `settingsStatus` row; `settingsFooterText` for connected, sync-error and not-set-up; `tokenFieldOpen` for all six statuses; `normaliseAddressDomain` (`'  Example.COM '` → `'example.com'`, `''` → `'fastmail.com'`, `'my.custom-domain.co.uk'` accepted, `'not a domain'` → null, `'https://x.com'` → null); `visibleAliases` drops pending, orders newest first and does not mutate its input.

### Task 4: Shell: commands, storage adapters, background wiring

Files: modify `src/core/platform.ts`, `src/shell/extension/platform.ts` and `src/entrypoints/background.ts`; create `src/shell/extension/messages.ts` and `src/shell/extension/storage.ts`. Uses Tasks 1 and 2.

1. In `src/core/platform.ts` add:
   ```ts
   /** Operations that must run where requests survive (the background, in the extension). */
   export interface ConnectionCommands {
     saveToken(token: string): Promise<void>;
     clearToken(): Promise<void>;
     sync(): Promise<void>;
   }
   ```
   and add `commands: ConnectionCommands` to `Platform`.
2. `messages.ts`: a discriminated union `ConnectionMessage = { type: 'connection/saveToken'; token: string } | { type: 'connection/clearToken' } | { type: 'connection/sync' }`, a type guard `isConnectionMessage(value: unknown): value is ConnectionMessage` (checks the shape, including that `token` is a string), and `sendConnectionMessage(message): Promise<void>`, which calls `browser.runtime.sendMessage` and swallows rejections. The popup may close mid-call, and the outcome is read from storage anyway.
3. `storage.ts`: `createExtensionStore(options: { hideSecrets: boolean }): KeyValueStore`, backed by `browser.storage.local`. With `hideSecrets: true`, `get` of any key in `SECRET_KEYS` rejects with `Error('secret keys are background-only')`, `set` rejects if any key is secret, and `subscribe` deletes secret keys from the changes object before calling listeners. If nothing is left, it doesn't call the listener at all. Move the existing storage adapter out of `platform.ts` into this file.
4. `platform.ts` (shell): `extensionPlatform` uses `createExtensionStore({ hideSecrets: true })`, and `commands` sends the three messages via `sendConnectionMessage`. Keep `clipboard` and `currentSite` as they are.
5. `background.ts`, inside `defineBackground({ type: 'module', main() { … } })`:
   - Build the service with `createExtensionStore({ hideSecrets: false })`, `createJmapClient({ fetch: (url, init) => fetch(url, init) })` and `now: () => Date.now()`.
   - Call `service.startup()` once at the top level of `main()`, keep the promise as `ready`, and chain `if (needsSync) return service.sync()`.
   - **Register synchronously, at the top level of `main()`,** a `browser.runtime.onMessage` listener. It ignores anything that fails `isConnectionMessage` (returns `undefined`). For a connection message it returns `ready.then(() => <dispatch to saveToken | clearToken | sync>).then(() => undefined, () => undefined)`.
   - Remove the old empty `onInstalled` listener. Don't log messages: they may carry the token.
6. Verification: `npm run typecheck`, `npm test`, `npm run build`, then `npx web-ext lint --source-dir .output/firefox-mv3` with 0 errors. In the built `.output/firefox-mv3/manifest.json`, check that permissions are still only `storage` and `activeTab` and the host permission is `https://*.api.fastmail.com/*`.

### Task 5: Popup: data flow, footer states, cached list

Files: create `src/ui/platform.tsx`, `src/ui/hooks/useStored.ts`, `src/ui/hooks/useNow.ts`; modify `src/ui/App.tsx`, `src/ui/App.css`, `src/ui/components/Footer.tsx`, `src/ui/components/Footer.css` and `src/entrypoints/popup/main.tsx`. Uses Tasks 2–4.

1. `platform.tsx`: `PlatformContext`, `PlatformProvider({ platform, children })` and `usePlatform(): Platform`, which throws if the provider is missing. `main.tsx` wraps `<App />` in `<PlatformProvider platform={extensionPlatform}>`.
2. `useStored<T>(key: string, fallback: T): { value: T; loaded: boolean }` reads the key once on mount and then follows `platform.storage.subscribe`. A removed key (change value `undefined`) goes back to `fallback`. Unsubscribe on unmount.
3. `useNow(intervalMs = 30_000): number` returns `Date.now()` and re-renders on that interval.
4. `App.tsx`:
   - Read `connection` (fallback `INITIAL_CONNECTION`) and `aliases` (fallback `[]`).
   - Hold `view: 'list' | 'settings'` in state. Once `connection` has `loaded` for the first time, set `view` to `'settings'` if the status is `not-set-up` (first run opens Settings; owner-approved option from handoff §20), otherwise `'list'`. Render nothing until it has loaded, so the list never flashes.
   - **Sync on open:** once, after the first load, call `platform.commands.sync()` if the status is not `not-set-up`, `!isSyncing`, and `lastSyncedAt` is null or more than 60 000 ms old.
   - **Auto-retry:** while the popup is open and the status is `sync-error`, call `commands.sync()` every 30 000 ms (a `setInterval` cleared when the status changes or on unmount).
   - The list view renders `visibleAliases(aliases)` as `<AliasRow>`s, still static with no handlers. With none, show `<p class="popup__empty">No aliases yet</p>` in muted text. Remove the `SAMPLE` stub.
   - Pass the Settings view a placeholder `<section>` with a "Back to aliases" button for now; Task 6 replaces it.
5. `Footer.tsx`: props `{ status: FooterStatus; onSync(): void; onOpenSettings(): void; justSynced: boolean }`. The sync button and the gear stay on the left and right respectively.
   - `ok`: grey icon, muted text, `role="status"`. When `justSynced` is true, the icon uses `--success-text` and the text reads `Synced just now`.
   - `syncing`: the icon spins (0.9 s linear infinite; no spin under reduced motion), text `Syncing…`, button disabled.
   - `sync-error`: icon `--warning-icon`, text `--warning-text` at weight 500, the text element has `role="alert"`, and clicking retries (`onSync`).
   - `token-error`: the row background is `--danger-surface` and the top border `--danger-border`. A red icon-only button (aria-label `Retry sync`) calls `onSync`. A red text button `Token error` opens Settings (`onOpenSettings`), and the gear also stays.
   - `not-set-up` and `checking`: grey icon, muted text; clicking the text opens Settings.
   - Every footer button's `title` is `status.tooltip`.
   - `App` computes `justSynced`: true for 2 500 ms after a sync that the user started from the footer finishes with status `connected`, detected as the transition from syncing to `connected`.
6. Verify with `npm run typecheck`, `npm test` and `npm run build`.

### Task 6: Settings page

Files: create `src/ui/components/Settings.tsx` and `src/ui/components/Settings.css`; modify `src/ui/App.tsx` to render it for `view === 'settings'`. Uses Tasks 3–5.

Layout: page background `--surface-grey-2`, filling the 380×600 popup.

1. A header row, 44 px high, with a back-arrow icon button (aria-label `Back to aliases`) and the title `Settings` (13 px, weight 600).
2. One white card (`--surface`, 1 px `--border`, radius `--radius-row`, gutter `--gutter`) with four rows separated by 1 px `--border`. Each row has a 92 px label column (12 px, `--muted`) and a value column.
   - **Account:** `connection.account`, or `Not verified` in `--muted` when null.
   - **Token:**
     - If `!tokenFieldOpen(connection)` and nobody is typing: show a row of 12 `•` characters (aria-label `Token saved`), followed by an × icon button (aria-label `Clear token`). The × calls `commands.clearToken()` straight away, with no confirmation and no undo.
     - Otherwise show the open field: a 34 px input, radius `--radius-field-small`, border `--border-strong`, or a 1.5 px `--danger` border when `settingsStatus(...).tone === 'red'`. Attributes: `type="password"` (`text` while revealed), `autocomplete="off"`, `spellcheck={false}`, `aria-label="API token"`. Placeholder: `Paste a new token` when the status is `invalid-token` or `no-permission`, otherwise `Paste API token`.
     - Inside the field on the right: a show/hide icon button (aria-label `Show token` / `Hide token`) and, while the draft is non-empty, an × (aria-label `Clear typed token`) that clears the draft.
     - **Submit** on paste (`onPaste`: read `event.clipboardData.getData('text')`, trim it, prevent the default insert, and submit it if non-empty), on Enter, and on blur when `draft.trim().length >= 16`. Submitting calls `commands.saveToken(value)` and immediately sets the draft back to `''`, so the popup keeps no copy. Esc clears the draft.
     - While the status is `checking`, the input is disabled.
   - **Status:** an 8 px dot plus the label from `settingsStatus`, coloured by tone: ok = `--success-text` with a `--success-switch` dot; amber = `--warning-text` with a `--warning-dot` dot; red = `--danger` text and dot; idle and busy = `--muted` with a `--faint` dot. Put `role="status"` on the label and `title={tooltip}` when a tooltip exists. When `canRetry`, add a quiet amber text button `Retry` that calls `commands.sync()`.
   - **Address domain:** read `addressDomain` (fallback `DEFAULT_ADDRESS_DOMAIN`) with `useStored`. Show it as a dashed-underline text button (aria-label `Edit address domain`, monospace, underline colour `--faint`). Clicking swaps in a 34 px input (aria-label `Address domain`) with all its text selected. Enter or blur saves through `normaliseAddressDomain`: a non-null result is written with `platform.storage.set({ addressDomain })`, and a null result reverts silently to the previous value. Esc cancels. Either way the field goes back to text.
3. Below the card, a `How to set up` heading (12 px, weight 600, `--ink-2`) and an ordered list (12 px, `--ink-2`, line height 1.5). Links open in a new tab with `target="_blank" rel="noreferrer"` and use the `--accent` colour.
   1. `Open ` + link `Fastmail › Privacy & Security` → `https://app.fastmail.com/settings/security/tokens`
   2. `Create an API token with Masked Email access only.`
   3. `Copy it, then paste it into Token above.`
   4. `Optional: to use your own domain, choose it in ` + link `Fastmail › Users & Sharing › Team settings` → `https://app.fastmail.com/settings/team/settings` + `, then enter it as Address domain above.`
4. A settings footer at the bottom: the same 36 px footer height and top border, showing only `settingsFooterText(connection, now)` in `--muted` with the sync icon. No gear and no click action.
5. The back button sets `view` to `'list'`. Esc pressed anywhere in Settings, with no field focused, also goes back.
6. Verify with `npm run typecheck`, `npm test` and `npm run build`. Then serve `.output/firefox-mv3` and take headless screenshots, as the `CLAUDE.md` workflow describes: `python3 -I -m http.server 8765 --bind 127.0.0.1 --directory .output/firefox-mv3`, then `/Applications/Firefox.app/Contents/MacOS/firefox --headless --no-remote --profile <tmp-profile> --window-size=380,600 --screenshot <png> http://127.0.0.1:8765/popup.html`. Without the extension APIs, `browser` is undefined in a plain page. So screenshots need a dev-only fallback: when `globalThis.browser` is undefined, `main.tsx` uses an in-memory platform seeded from `?state=` query presets (`not-set-up`, `connected`, `sync-error`, `invalid-token`). Put it in `src/shell/preview/platform.ts`, use `createMemoryStore` from core, and make sure it can never ship as the real path: it is only chosen when `browser` is missing. Attach the four screenshots' paths to the report.
