# Masked Email for Fastmail (Firefox extension)

The spec is three documents: `docs/features.md` (what the add-on does), `docs/design.md` (how it looks; values live in `src/ui/styles/tokens.css`) and `docs/architecture.md` (how it is built, with the measured Fastmail API and event-page facts). Read the relevant one before changing behaviour. If reality contradicts the spec, report it and propose a change; do not silently deviate. Every decision (the owner's and Claude's rulings) is recorded in `docs/decisions.md`, an index of the current rules: one block per ID under a heading `#### ID · Kind · Step · Status`, then the current rule, except that a superseded block is the heading alone. Its header says how to add, amend, supersede and close a block, and it wins where a document or a plan disagrees. Add new rulings there, never only in chat or in a scratch ledger. An amending ruling also changes the amended block's status and restates its rule, in the same commit (O65); a ruling that changes behaviour, looks or internals updates the matching document section, whose `Rules:` line names its blocks, in the same commit (O78, R191). A ruling is at most three sentences of behaviour; implementation detail (names, paths, sizes, hashes) goes in the commit or the plan. A step plan stays under about 150 lines in `docs/plans/` and is deleted on merge; git history keeps it and the older archive (O58, O77). `README.md` is for people (install, build from source, development); `PRIVACY.md` and `docs/listing.md` are the AMO texts and must stay true when data handling changes.

## Stack

WXT 0.21 (Vite), TypeScript, React 19, Radix primitives (the funnel menu only), plain CSS with variables, Manifest V3 with an event-page background (`background.scripts`), Firefox only. No UI kit, no Tailwind, no data-fetching library. Tests run on Vitest.

## Architecture rules

- `src/core/`: JMAP client, types, sorting, relative time, validation, optimistic-update logic. Pure TypeScript with no `browser.*`, `chrome.*`, WXT or React imports. It reaches the host only through the interfaces in `src/core/platform.ts`. `src/core/purity.test.ts` enforces this.
- `src/ui/`: React components, CSS tokens (`src/ui/styles/tokens.css`) and bundled fonts. Use tokens, not magic numbers.
- `src/shell/extension/`: the adapters that implement `Platform` with `browser.*`. A PWA shell may follow later.
- `src/entrypoints/`: WXT entrypoints (popup, background). Keep them thin.
- Requests to Fastmail run only in the background event page, never in popup code. The popup sends messages, renders from `storage.local` and listens to `storage.onChanged`.
- The popup sends the background only these seven message types: `alias/change`, `alias/create`, `changes/dismiss`, `connection/clearToken`, `connection/saveToken`, `connection/sync`, `icons/save` (`src/shell/extension/messages.ts`).
- The background import graph must not reach `tldts`, `src/core/site.ts`, React, `@radix-ui` or anything under `src/ui`. `src/shell/background-imports.test.ts` enforces it.
- The background writes `token`, `aliases`, `changes`, `icons` and `unseenCreateId` under one state lock, which is never held across a network request; the connection, change, create and icon services share it. Startup, which runs before any request, takes no lock: on a schema change it clears `aliases` and `icons` without it. The `connection` status, the `schemaVersion` and a refetched `session` are also written outside it. The popup writes only `listSort` and `addressDomain` and removes `unseenCreateId`.
- The background is stateless. Write pending changes to storage before sending them, and reconcile them on wake.
- The API token lives only in the background script and in `storage.local`. Never use `storage.sync`, never echo the token back to the popup or into the DOM, and never put it in a log, an error string or a URL. The popup only learns whether a token exists.
- Permissions stay at `storage`, `activeTab` and `https://*.api.fastmail.com/*`. The session's `apiUrl` is regional (for example `ams.api.fastmail.com`). Before sending the token, check that the host is `api.fastmail.com` or ends in `.api.fastmail.com`. Any new permission needs a reason.
- Keep dependencies minimal, pin exact versions, and use only versions at least two weeks old. Commit `pnpm-lock.yaml`.

## Commands

pnpm 12 is required (pinned in `packageManager`). `pnpm-workspace.yaml` refuses package versions younger than 14 days and blocks dependency install scripts.

```sh
pnpm install          # install (runs `wxt prepare`)
pnpm dev              # WXT dev server; launches Firefox with hot reload
pnpm build            # production build to .output/firefox-mv3
pnpm start            # web-ext run on the built extension
pnpm check            # typecheck + lint + format check + tests; the git pre-commit hook (`.githooks/`, set up by `pnpm install`) runs it on every commit
pnpm lint             # oxlint, type-aware, warnings fail
pnpm format           # oxfmt (Prettier-compatible) writes in place
pnpm test             # Vitest (core unit tests, Node; what `pnpm check` runs)
pnpm test:ui          # Vitest browser mode in headless Playwright Firefox (UI tests); the git pre-push hook runs it
pnpm browsers:install # one-time download of Playwright's Firefox (about 294 MB, outside the pnpm age gate); run it before `test:ui` and before a push
pnpm lint:ext         # web-ext lint on the build (three warnings expected: two innerHTML from React DOM, one Android minimum version while v1 is desktop only, O74)
pnpm zip              # extension zip plus sources zip for AMO review (the sources zip holds only the allowlist in wxt.config.ts)
```

UI tests are `*.browser.test.tsx` beside the code. They cannot reproduce real pointer sequences, the real popup or the real Esc (R99); those stay with the real-popup Marionette e2e (`e2e/`) and the owner's hand checks. The e2e scripts (`e2e/*.py`, usage in each docstring) launch `/Applications/Firefox.app` unless `FIREFOX` names another binary, such as Playwright's (`~/Library/Caches/ms-playwright/firefox-*/firefox/Nightly.app/Contents/MacOS/firefox`). A dependency a UI test imports for the first time may need adding to `optimizeDeps.include` of the `ui` project in `vitest.config.ts`, otherwise the first `pnpm test:ui` can fail once with a Vite "dependency optimized ... reloading" notice.

Inline `oxlint-disable` comments need a reason after `--`.

A Claude Code Stop hook (`.claude/settings.json`) runs oxfmt and oxlint on the whole repo whenever Claude finishes a turn. Don't bypass the git pre-commit or pre-push hook with `--no-verify`.

Add unit tests for every core module. Work in small commits.
