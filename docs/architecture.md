# Architecture

How the add-on is built and what was measured while building it. The popup renders from `storage.local`; a background event page makes every request to Fastmail and writes the state the popup reads.

## Layers

- `src/core/`: the JMAP client, types, sorting, search, relative time, validation, the change, create, connection and icon services, the optimistic-update logic and the state lock. Pure TypeScript. It reaches the host only through the interfaces in `src/core/platform.ts`.
- `src/ui/`: React 19 components, hooks, CSS tokens (`src/ui/styles/tokens.css`) and bundled fonts. Radix is used for the funnel menu only. The optimistic state is a plain reducer in core, not `useOptimistic`: the truth arrives through storage changes, not through the action's promise, and the hook would flash the old value between the reply and the stored record. The Create bar's state is a pure state machine in core (`create/machine.ts`) with node tests and no effects; the popup hook runs the effects and keeps the state in a ref that every event updates at once, so two presses in one tick start one request. The hook feeds a new tab origin to the machine during render, which is safe only while nothing can discard a render (the popup has no Suspense, transitions or error boundaries).
- `src/shell/extension/`: the adapters that implement `Platform` with `browser.*`, the message check (`messages.ts`), the storage adapter, the icon rasteriser and `background-wiring.ts`.
- `src/entrypoints/`: the WXT entrypoints, kept thin. `background.ts` builds the client and registers the one message listener. `popup/main.tsx` mounts the app on the extension `Platform`.

`Platform` has seven parts: `storage` (a key-value store with `get`, `set`, `remove` and `subscribe`), `clipboard`, `currentSite` (the active tab's origin and icon, or null), and four command sets that run in the background: `commands` (token and sync), `aliases` (create), `changes` (apply and dismiss) and `icons` (save). A PWA shell would implement the same interface.

`src/core/purity.test.ts` (no extension, WXT or React in core) and `src/shell/background-imports.test.ts` (the background's static imports never reach `tldts`, `src/core/site.ts`, React, Radix or `src/ui`) enforce the layering. The lint config also bans React, WXT and extension-API imports in core at edit time; the purity test is the backstop.

`tldts` (registrable domains) is loaded by the popup only.

## Event page

The background is an MV3 event page (`background.scripts`). It is stateless: it is suspended when idle and loses all memory, so the token, the cache, the change records and the failure records live in `storage.local` and are reloaded on every wake. Nothing in it logs, because messages can carry the token.

`defineBackground` registers one `runtime.onMessage` listener synchronously. The listener drops anything `readMessage` rejects and otherwise returns `background.handle(message)`; returning a promise is how the reply is sent. The fetch given to the JMAP client forwards only method, headers, body and signal.

`createBackground` (`background-wiring.ts`) builds the services around one lock and runs this on every wake:

1. `startup` (no lock, no request): migrates the schema, creates the `connection` record if missing, and repairs state a killed page left. It returns whether a sync should follow.
2. `ready`: sync if startup asked for it or any change record is `pending`, then reconcile change records as a dead page's (`deadPage: true`). Neither step throws; a failure must not shut later messages out.

`alias/create` and `icons/save` wait for startup only, so Create is available at once and may overlap the startup sync (the sync's merge keeps the new alias). The other five messages wait for `ready`, because a record written before the dead-page reconcile would be failed as a dead page's. A failed create or change starts the ordinary sync and then the reconcile without the reply waiting for it.

Startup rules: a stored schema version other than `SCHEMA_VERSION` (1) removes `session`, `aliases`, `connection` and `icons`, keeps the token, change records and sort preference, writes the version and asks for a sync when a token exists. A `checking` status or a `syncingSince` marker found at startup belongs to a dead page and is repaired (a `checking` status becomes a sync error with a token, or Not set up without one, and asks for a sync; a leftover `syncingSince` is cleared and asks for a sync). With a token but no stored `connection`, startup records a sync error and asks for no sync of its own. Nothing resends a pending change on its own: reconcile removes a record whose patch the cache holds and marks the rest `failed`, which the user retries.

Nothing runs while the popup is closed (no alarms). While it shows a sync error it retries every 30 s, and opening it starts a sync when the list is older than 60 s, was never synced, or any change is `pending` (a background that stopped mid-request wakes and settles it), unless nothing is set up or a sync is already running.

## Popup messages

The popup sends the background exactly seven types (`src/shell/extension/messages.ts`): `alias/change`, `alias/create`, `changes/dismiss`, `connection/clearToken`, `connection/saveToken`, `connection/sync` and `icons/save`. The popup never makes a request to Fastmail.

`readMessage` checks the type and that each field the handler reads has the right primitive type; the contents are otherwise trusted from core and the UI. Only this extension's pages can send messages, so the background does not check the note's 200-character limit, which the note fields keep. Two checks are strict. A create's `forDomain`, when present, is exactly `https://` plus a host whose labels all have a legal shape (an underscore or a trailing dot fails; a single-label host passes). `icons/save` has exactly `type`, `key` and `favIconUrl`, because its data comes from a web page: the key is at most 253 characters of lower-case host labels, and the icon is a `data:` URL of at most 262,144 characters with an image MIME type (PNG, JPEG, GIF, WebP, BMP, ICO or SVG, matched case-insensitively, parameters allowed). An IPv6 key never matches, so it gets no icon. Anything else is dropped before any decode.

Replies: `alias/create` answers `{ ok: true, alias }` or `{ ok: false }`, never the token or the session; the popup counts anything else as a failure. The other six answer `undefined` when the job has ended, and the popup reads the outcome from storage. `send` never throws, because the popup may close mid-call.

## Storage

All state is in `storage.local`. Never `storage.sync`, never `storage.session`.

- `schemaVersion`: the stored shape's version.
- `token`: the API token, the only secret.
- `session`: `{ apiUrl, accountId, username }` from Fastmail's session resource.
- `connection`: `{ status, account, lastSyncedAt, syncingSince, errorDetail }`. Status is `not-set-up`, `checking`, `connected`, `sync-error`, `invalid-token` or `no-permission`.
- `aliases`: the confirmed Masked Email rows. Row actions never write unconfirmed values here.
- `changes`: one record per alias with a change in flight or failed: `{ kind, patch, status: pending | failed, at }`.
- `icons`: `{ account, sites }`, a map from site key to a PNG `data:` URL. There are no timestamps and no eviction: a site whose aliases are all gone keeps its icon until the icons are wiped.
- `unseenCreateId`: the id of an alias created while no popup waited for it. Only a successful create writes it, in the same write as the alias. It has no expiry: it goes when a popup pins that alias or the token is cleared, and one naming an alias that is not cached waits until the alias arrives. A second create finished while one is unseen replaces it, so only the newest is pinned.
- `listSort` and `addressDomain`: the popup's preferences. They survive clearing the token. The filter, search, expanded row and collapsed groups are not stored and reset on every open.

The background writes `token`, `aliases`, `changes`, `icons` and `unseenCreateId` under one state lock. The popup writes only `listSort` and `addressDomain` and removes `unseenCreateId` once it has pinned that alias. The `connection` status, `schemaVersion` and a refetched `session` are written outside the lock, and startup clears the cache without it.

The lock (`src/core/lock.ts`) is an in-memory FIFO mutex: each call runs after every earlier one, a rejection reaches only its own caller, and it is held only around storage reads and writes, never around a request or a rasterise. The connection, change, create and icon services share one instance. Saving or clearing a token takes it only around the writes of the outcome, so a settle in flight finishes first and a later one finds the token changed and writes nothing. The sync, create and change services re-check inside the lock that the token is still the one they sent with; the icon service checks that the connection names an account, and `saveToken` replaces the token and checks nothing.

The popup's store (`createExtensionStore({ hideSecrets: true })`) throws on a get or set of `token` and drops it from `onChanged`; only the background passes `hideSecrets: false`. The popup's reads are `storage.local` reads and `storage.onChanged` listeners.

Clearing the token removes the token, session, aliases, change records and `unseenCreateId`, and resets `connection`; saved icons stay, so the extension's storage still names those sites after a clear. A token Fastmail rejects or that cannot be checked also keeps them. An accepted token or a written sync result first removes icons that are malformed or belong to another account, unless the stored connection already names the session's account (then it reads nothing more, because icons are written only for the connected account). A malformed value under the connected account therefore stays until the account changes, while the icon service replaces it at the next save. A schema change removes them with the cache.

## Connection service

`src/core/connection/service.ts` owns the token check, the sync and the stored `connection`. No method throws: a failure is recorded in `connection` with a fixed plain-language detail that is built from the error kind and HTTP status only, so neither the token nor a URL reaches storage.

Every request has its own 12 s abort (`REQUEST_TIMEOUT_MS`), so a token check's two sequential requests fit Firefox's 30 s idle window for the event page. The JMAP client (`src/core/jmap/client.ts`) posts one method call per request with capabilities `urn:ietf:params:jmap:core` and `https://www.fastmail.com/dev/maskedemail`, and checks that the answer is for the method called. Error kinds map to a status: HTTP 401 or 403 is `invalid-token`; a missing Masked Email capability or account, or a method error of `forbidden`, `accountNotFound`, `accountNotSupportedByMethod` or `unknownMethod`, is `no-permission`; a network failure, timeout, other HTTP status, unparseable answer or untrusted API host is `sync-error`.

- **Session.** Fetched from `https://api.fastmail.com/jmap/session` and cached. For sync, create and change alike, a 401 on a cached session refetches it once and retries (a 401 changed nothing, so a retried create cannot duplicate); a sync does not retry a session it has just fetched, while create and change do (a 401 or 403 on a session fetched in the same call is refetched and retried once). A token that changes during a fetch writes nothing.
- **Token check** (`saveToken`): the token is trimmed (empty is ignored), `connection` goes to `checking`, then a session and a full list are fetched. On success the token, session, whole list and `connected` state are written in one locked section, and the change records go. The list replaces the whole cache with no merge, because a new token may be another account. A token Fastmail rejects (unauthorised or no permission) is discarded with its session and change records; the cached list stays. A token that cannot be checked (unreachable, slow, odd answer) is stored, and a later sync can use it; the session is dropped, because a session belongs to the token that fetched it and may be the previous account's.
- **Sync:** does nothing without a token (a stale `connected`, `checking` or `sync-error` resets to `not-set-up`; a rejected-token state stays), while a check runs, or while another sync runs (`syncingSince` younger than 2 x 12 s). It reads the cache before the fetch and, in one locked section after it, writes the fetched list merged with the cache (`mergeSyncResult`): an alias that entered the cache after the sync began is kept, and a row that changed while the fetch ran keeps its cached value. The list is one `MaskedEmail/get` with `ids: null`, so an answer slower than 12 s is a timeout and a sync error.
- A session whose API address fails the host check is dropped, so the next sync fetches a fresh one (only the sync does this). Pending-state aliases are fetched and cached; the list hides them.

## Change service

`src/core/changes/service.ts` runs row actions (`enable`, `disable`, `delete`, `restore`, `undo`, `note`). A request is `{ id, kind, patch }` with `patch` holding `state` (`enabled`, `disabled` or `deleted`) and/or `description`. Setting a state is idempotent, so a repeat does no harm.

- **Record before send.** Under the lock the service writes the alias's `changes` record as `pending`, holding the alias's newest desired state (the running, waiting and new patches merged), and only then sends. The cache holds confirmed rows only.
- **One running, one waiting.** Each alias has at most one request in flight and one waiting behind it. A newer change merges into the waiting one (the newer value wins per field, the kind is the newer one's; Delete then Undo before the delete was sent sends only the Undo) and is answered when the merged change ends. A change in flight is never cancelled. Different aliases, syncs and creates run concurrently.
- **Settle.** When a request ends, one locked write records the outcome. Success caches the confirmed row if the alias is still cached. A failure with nothing waiting marks the record `failed`. A waiting change becomes the next record and is sent with the token stored at that moment, and is dropped with its record when no token is stored or the alias left the cache. With the token changed, nothing of the old outcome is written.
- **Merge of a failed change.** If the running change fails while another waits and the token is unchanged, the failed change is merged into the waiting one (the waiting values win where both set a field) and the merge is sent; if that fails too, the record is `failed` with both. The merge keeps the failed change's kind while any of its fields survive.
- **After a failure** the background starts the ordinary sync and then the reconcile, without the reply waiting.
- **Reconcile** (`reconcile.ts`, pure, run under the lock after every sync the background runs and at startup): a record whose alias is not cached goes; a `failed` record whose patch the cached row already holds goes; at startup only, a `pending` record whose patch the cache holds goes and every other `pending` record becomes `failed`. One rule covers a timed-out change that did land, a page that died, and a change made in Fastmail's web app.
- **Dismiss** removes `failed` records only; a `pending` record is never removed by it. The popup dismisses a failure as soon as it shows it, without waiting for an answer, so a later open does not show it again. Retry sends the failure's recorded kind and patch as a new change.

The popup shows each alias with its own click overlay (the merged patch of its latest clicks, cleared when the reply to the newest arrives, so a click that cannot be delivered leaves no change shown), else the `pending` record's patch, else the cached row.

## Create service

`src/core/create/service.ts` runs in the background and is decided by Fastmail's answer alone. It sends `MaskedEmail/set` with `state: "enabled"` and only the fields the user set: `forDomain` (always `https://<host>`, never the tab's scheme or port), `description` and `emailPrefix`. The prefix (64 characters) and note (200) limits and the one prefix pattern live in one core module (`create/limits.ts`) that imports nothing; the background checks neither. A `created` answer is success; a `notCreated` answer, an error status or a method error is a failure. After a timeout or network error it never retries and does no refetch or matching, so a create that reached Fastmail can leave a duplicate. Every failure starts the ordinary sync, which refreshes the list and, on a rejected token, sets the token-error state that greys Create; a create the message check refuses sends no request and starts no sync.

Fastmail echoes neither the state nor `forDomain` and `description`, so the cached row is the response merged with the arguments sent; the next sync replaces it with Fastmail's own row. One write stores the new row and `unseenCreateId` together, so a popup never sees one without the other; a failure, or a token cleared or replaced during the request, writes nothing. The reply carries the alias only. The popup that sent the create copies the address (the clipboard needs its user gesture, and a background write would need a new permission; whether a create slower than Firefox's user-activation window still copies is unverified); the next popup pins an alias named by the marker, which has no expiry.

## Icon service

The popup sends the tab's site key and its `favIconUrl`; the background re-encodes and stores the icon. The popup computes the key because `tldts` is popup-only; doing the canvas work in the popup would put it on the popup thread and race the token's clearing without the lock. It sends once its first view has rendered, once per open, only for a site the user has a non-pending alias on, and never for a site that already has a usable icon (first seen wins, so a favicon that changes between visits is not saved again; the cost is that a variant captured first stays until the icons are wiped). The check runs again whenever the tab, the cached list or the saved icons change until one save has been sent, so a first open whose alias arrives with the first sync still saves. After a create in the open popup it sends when nothing was sent yet and the new alias's site key is the tab's. The key sent is always the tab's, never the create's edited domain. A `favIconUrl` that is not a `data:` URL is ignored: nothing is fetched, shown or stored.

`src/shell/extension/rasterise.ts` runs in the event page. It decodes the source as an `Image` only (never as markup, so an SVG runs no script and loads nothing), with a 2 s decode timeout. It draws the icon contained and centred on a square canvas (an SVG at 64 px, a raster at its larger side capped at 64 px) and reads back a PNG. It refuses, before loading it, any source that fails the icon rule, whatever its callers checked. It gives nothing for a decode failure, a timeout, a raster with no usable size, a fully transparent result, or a PNG `data:` URL over 16,384 characters. The icon service rasterises outside the lock, then under it writes nothing without a connected account, replaces a malformed or other-account value by the one site, and keeps an existing usable icon (it still rasterises before that check, so a save for a site with an icon would cost one decode, but the popup does not send one). The popup keeps a saved entry only when its key has the site-key shape and its value is a PNG `data:` URL of at most 16,384 characters, works this out again only when the stored value changes, and the row and header share one tile, which tries again when a different icon arrives after one failed to decode.

## Security

- **Token.** It lives only in the background and in `storage.local`. The popup learns only whether one exists. It is never in `storage.sync`, a log, an error string, a URL or the DOM, and the popup never gets it back. It is sent only in an `Authorization: Bearer` header over HTTPS.
- **Host check.** `isFastmailApiHost` accepts an `https:` URL whose host is `api.fastmail.com` or ends in `.api.fastmail.com`. It runs on the session's `apiUrl` when the session is read and again before every POST, so a poisoned cached session cannot send the token elsewhere. The session's `apiUrl` is regional (for example `ams.api.fastmail.com`).
- **Redirects.** The fetch passes only method, headers, body and signal, so the default redirect handling stays, which strips `Authorization` on a cross-origin redirect.
- **Permissions.** `storage`, `activeTab` and `https://*.api.fastmail.com/*`. The data-collection declaration lists exactly what leaves the browser: the token (authentication information) and, on a create, the site's domain (browsing activity). Personally identifying information is not declared, because the extension never sends the user's contact details; the account address only comes back from Fastmail.

## Fastmail API

Measured on 2026-11-10 against the owner's account, from Fastmail's spec (https://www.fastmail.com/dev/; the `/dev/maskedemail` path 404s; the help article "Masked Email" is on fastmail.help) and a live run with a Masked Email token.

- **Session.** `GET https://api.fastmail.com/jmap/session` answers `apiUrl`, `capabilities`, `primaryAccounts` and `username`. The account id is `primaryAccounts["https://www.fastmail.com/dev/maskedemail"]`. A token without that capability is `no-permission`.
- **`apiUrl` is regional** (`ams.api.fastmail.com`), not `api.fastmail.com`. CORS on the regional host matches the main one: preflight reflects any `Origin`, allows `Authorization` and `Content-Type`, and adds `Access-Control-Allow-Origin` on the 401. This is observed, not documented, and it would let a web page call Fastmail without a proxy.
- **Properties used:** `id`, `email`, `state`, `forDomain`, `description`, `emailPrefix`, `createdAt`, `lastMessageAt`, `createdBy`, `url`. States are `pending`, `enabled`, `disabled`, `deleted`.
- **Create** defaults to `pending` when `state` is omitted, and Fastmail deletes pending aliases after 24 h, so the extension always sends `enabled`. The response returns `id`, `email`, `createdAt`, `createdBy`, `lastMessageAt`, `url`, and `state` only when it was not sent. `forDomain` and `description` are not echoed.
- **Transitions.** `deleted` to `enabled` is accepted (Undo and Restore rely on it; the spec is silent). `enabled` to `pending` is rejected (`invalidProperties`). Disabled mail goes to Trash and deleted mail bounces (spec and help centre). Undo after a delete restores the state the alias had before (enabled or disabled); Restore from the Deleted filter sets `enabled`.
- **`forDomain`** is stored exactly as sent: a bare host and an origin both survive. The spec asks for an origin (`https://www.example.com`, no path), so the extension writes `https://<host>` and reads both forms. Fastmail's own interface cannot set it, so aliases made there have no site.
- **`emailPrefix`** must be at most 64 characters of `a-z`, `0-9` and `_`. Upper case is rejected (`invalidProperties`) and not lower-cased by the server, so the prefix field lower-cases the input as the user types. A prefixed address looks like `<prefix>.<5 lower-case letters>@…` (one sample); with no prefix, `word.word1234`.
- **Address domain** cannot be chosen per alias: it follows the account's Masked Email domain setting (admin-only in multi-user accounts). The extension's Domain setting is display-only: it only fills the Create button's address preview.
- **`createdBy`** is `API Token: <token name>`.
- Enable, disable, delete and clearing a note through `update` have not been run against the live account; only `deleted` to `enabled` and the rejection of `enabled` to `pending` were.

## Event page under suspension

Measured on 2026-11-10 in Firefox 159.0.1 on macOS, with a local server that records whether the client hung up and no DevTools attached (an attached toolbox disables suspension). The Firefox source (`ext-backgroundPage.js`) agrees.

- The idle timeout is `extensions.background.idle.timeout`, default 30,000 ms, clamped to 100 ms to 5 min. The timer resets on extension events and on every extension API call from the page.
- **A request outlives the popup.** A 3 s request whose sender closed at once completed, its response was handled and its pending record cleared.
- **An in-flight `fetch` does not keep the page alive.** A 45 s request with no other activity was killed 30.0 s after the last API call; the server saw the client abort. A pending `onMessage` reply does not help. The promise never settles, so no failure record is written. A request made while the page calls `runtime.getPlatformInfo()` every 10 s completed, but that heartbeat is undocumented behaviour and is not used.
- **On the next wake** the pending record written before the request was still in `storage.local`. That is why a record is written before every send, every request has an abort shorter than the window (12 s), and the wake reconciles pending records (Event page).
- Termination is deferred only for native-messaging ports, pending parent-event listener promises (once), active `webRequest` stream filters and a few internal `waitUntil` users.
- A sync of a very large account must finish inside one request timeout; it is not split.

## Tab icon under activeTab

Measured on 2026-11-10 in Firefox 159.0.1 with a test extension holding `activeTab` only (no host permission), fired through Firefox's own action path, on local pages and on github.com and en.wikipedia.org.

- `tab.favIconUrl` was a `data:` URL in every case, GitHub's cross-origin SVG and Wikipedia's ICO included: Firefox reports its cached tab icon, not the page's `<link href>`.
- The grant reaches the background: `tabs.query` there returned `url` and `favIconUrl` after the click.
- From the background, with no host permission, `fetch(dataUrl)` and a canvas draw followed by `toDataURL()` both worked for every page. An in-page fetch through `scripting` failed cross-origin and is not needed.
- An `https:` `favIconUrl` was never produced, so it was not tested. MDN says Firefox's `activeTab` grants no host permission, so a background fetch of one would depend on that host's CORS headers. The extension ignores anything that is not `data:`.
- That Firefox gives a `data:` URL is observed, not documented. If a later Firefox gives `https:` URLs every tile stays a letter, with no error. `privacy.resistFingerprinting` may randomise canvas readback; not verified.

The popup reads the current site with `tabs.query({ active: true, currentWindow: true })`, only for `http:` and `https:` tabs and with a 500 ms limit; otherwise the page has no site.

## Measurements

Figures from 2026-11 (open time, latency; measured in the e2e's headless Firefox) and from the 2026-12-19 build (sizes). They have not been repeated since.

- **Popup open time, 500 aliases.** The target is open-to-first-paint under 100 ms in the real popup, and a miss is reported, not fixed (the check is an e2e run only on request, and it fails above the target). With no icons the popup opened at a median of 113 to 115 ms (twelve interleaved pairs against the previous build: mean difference +2.3 ms, inside the run-to-run spread). With 300 saved icons that 400 rows draw it was about 19 ms slower (median 147 ms against 127 ms). Every run was over the target; the cause is not profiled. Lazy image loading gave no gain and was left out. Every row is rendered, with no virtualisation; virtualising is the fallback if users with thousands of aliases report a slow popup.
- **Build sizes** (2026-12-19, `pnpm build`): popup chunk 505.9 kB, `storage` chunk 9.1 kB, `background.js` 12.3 kB. The background loads only `background.js` and the `storage` chunk; it must not pull in `tldts`, which is most of the popup chunk (`src/shell/background-imports.test.ts` guards this). The bundler alias in `wxt.config.ts` points `tldts` at its prebuilt minified build (about 371 kB against about 510 kB from source).
- **Click latency.** With 500 aliases and real clicks, a click reached the stored pending record in the popup's `storage.onChanged` in a median 7 ms with the background awake (p90 12 ms, two outliers near 63 ms) and a median 18 ms with it suspended (maximum 25 ms). Without a popup overlay a second click on one switch arrives before the record, reads the old state and asks for the same change again, so a fast double click leaves the switch flipped. The overlay stays for that reason.

## Build and tooling

- Linting and formatting use the Oxc tools: oxlint (type-aware) and oxfmt, not Biome and not ESLint with Prettier. The full Vite+ toolchain is deferred because WXT owns the Vite and Vitest loop.
- The package manager is pnpm 12, pinned, with a 14-day minimum release age and dependency install scripts blocked. Not npm or Bun.
- The build uses `tldts`'s prebuilt minified build, not its ES module source, which bundles much larger. Types and tests use the package as published. Re-check the choice on a `tldts` upgrade.
- The extension ID is `masked-email-fastmail@bljp`, permanent from the first AMO upload. It is the name-at-string form Mozilla recommends, with the brand last so it does not read as Fastmail's own and with no domain or name of the owner's in it.
- Version 1 is for desktop Firefox only, so the manifest declares no Firefox for Android support: the popup has never run there and whether it gets the current site on Android is unverified.
- The sources zip for AMO review holds only an allowlist of the files a reviewer needs to rebuild the add-on, so untracked or local files can never ship.

## Tests

Each behaviour is tested once, at the cheapest layer that can see it, and no test waits on a real timer. A test stays only if it checks something the user notices or a named guarantee, no other layer checks it, a likely change could break it, and it is cheap and not timing-sensitive.

- **Core unit tests** (Node, `src/**/*.test.ts`): sorting, search, relative time, validation, the services with in-memory stores (`src/core/testing/`), reconcile, the merge, the wiring (`background-wiring.test.ts`: startup order, message gating, the failure hook), the popup store's token hiding (`storage.test.ts`) and the two layering tests.
- **UI browser tests** (`*.browser.test.tsx`, Vitest browser mode in headless Playwright Firefox): keyboard behaviour, focus, accessible wiring, layout stability and what the user sees; never CSS classes, computed styles or pixels. Timed behaviour (the row fade, the failure bar) is covered with shortened timing tokens; no test waits on a real timer. The harness runs the real Gecko engine (Playwright's patched Firefox), chosen over happy-dom and Storybook. It is its own command, which the pre-push hook runs; the full check and the pre-commit hook stay Node-only and start no browser. Playwright's Firefox is installed only by an explicit script, never by the package install. No test is named or commented as if it guards the funnel trigger's pointer sequence, because the harness's click sends no mouse press; if a later Playwright sends one, probe again before relaxing this.
- **Real-popup e2e** (`e2e/`, Python over Marionette: list, create, actions, and `shots.py` for screenshots): installs the built extension in a fresh profile, connects it the real way (a token typed into Settings) and drives the real toolbar popup against a fake Fastmail. Set `FIREFOX` to Playwright's build, never the installed Firefox. Each run writes fake alias addresses to the system clipboard. The scripts share one helper module and wait for a condition wherever one can be polled; fixed waits stay only for an absence, the real Undo window, a failure or created alias the background writes while the popup is closed, and short pauses around keystrokes and opening a page. Timing measurements run only on request. The actions script covers real pointer clicks, the update bodies of the switch, Delete, Undo and Restore that the fake receives, a change made with the popup closed before the reply, a failure with Retry, a burst of clicks on one alias, and a failure made with the popup closed (the bar shows on the next open, Show and Retry work, and × closes it for good). The dead-page wake and a sync overlapping a change are node tests only, and the note edit's request body is asserted by the client and change-service tests. No e2e run contacts Fastmail. The list script's 14-alias open saves an icon, which the timing group removes before it seeds 500 aliases, so the 500-alias open time is measured with no icons.
- **The owner's hand checks** cover a real Esc, a real token and live Fastmail.

What the layers cannot reach: UI tests cannot reproduce real pointer sequences, the real popup or the real Esc. The e2e has no timed checks (the row fade, the 9 s failure bar), reports a real Esc as a skip, and does not cover keyboard use of the list inside the real popup, the Address sort, collapsing Other aliases or the "Couldn't copy" path. Live row actions are hand-checked only. The extension page opened as a tab shares the popup's code and storage, so keyboard checks run there.

### How the e2e drives the real popup

Measured on 2026-11-11 in Firefox 159.0.1; the scripts depend on Firefox internals.

1. Prefs: `network.dns.localDomains` maps names (`github.com`, `login.github.com`, `api.fastmail.com`) to 127.0.0.1. `network.stricttransportsecurity.preloadlist` and `dom.security.https_first` are false, or Firefox upgrades github.com to https and fails with `nssFailure2`. A tab on a local HTTP server then gives `tabs.query` that origin.
2. Seed `storage.local` from an extension page tab through `window.browser.storage.local.set`, then trigger the action from chrome context with `browserActionFor(ext).triggerAction(window)`, the path a toolbar click takes. The popup opens in `#customizationui-widget-panel`; its `<browser>` is the one whose `currentURI` ends in `popup.html` and whose parent is a `<panel>`.
3. The `<browser>` is remote, so chrome code cannot reach its document. A frame script loaded with `messageManager.loadFrameScript` evaluates code in a `Components.utils.Sandbox(content, { sandboxPrototype: content, wantXrays: false })`, because `eval` and `new Function` are blocked by the page's CSP; `WebDriver:ExecuteAsyncScript` in chrome context awaits the reply.
4. Typing uses an `nsITextInputProcessor` made in chrome context (`beginInputTransactionForTests`, `keydown`/`keyup`) after `Services.focus.setFocus(browser)`. `sendKeyEvent` is gone in 159, native key events are dropped when headless, and `WebDriver:PerformActions` does not reach the popup's page. Mouse input is Marionette pointer actions in chrome context.
5. Screenshots: `WebDriver:TakeScreenshot` captures the tab behind the panel; use `browser.drawSnapshot(...)` into a canvas and `toDataURL`.
6. In headless runs a real Esc never reached the popup's page: the panel closed first and the page recorded no keydown. So `preventDefault` in the page did not keep the popup open there, and the Esc rules are checked only with a dispatched event. Whether a headed Firefox behaves the same is unconfirmed.
7. The headless viewport is 500 px wide even when 380 is requested; the popup body stays 380 px, at the left.

### How the e2e reaches a fake Fastmail

1. `openssl` makes a throwaway CA and a leaf certificate for `api.fastmail.com`. A Python `ssl` server on a random local port serves `GET /jmap/session` and `POST /jmap/api/`.
2. `network.dns.localDomains` includes `api.fastmail.com` and `network.socket.forcePort` is `443=<port>`, so `https://api.fastmail.com/` reaches the fake with no privileged port.
3. The CA is trusted from chrome context with `nsIX509CertDB.addCertFromBase64(der, "C,,")`, in the script's own profile only.
4. The fake's session names `apiUrl: https://api.fastmail.com/jmap/api/`, so the shipped host check passes untouched and the extension has no test hook. The fake logs every request body and switches its answer per check (created, `notCreated`, HTTP 500, a hang, a delay, a 401).
