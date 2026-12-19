# Ship v1 fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the code and packaging items that block the first AMO submission: the lost change (O71), the open-time sync with a pending change (F10), the failure bar's keyboard behaviour (O76, F7), the sync error wording (F12) and the manifest, licence and sources zip (O72–O75, F18).

**Architecture:** Behaviour lives in `src/core/` with unit tests; the popup wiring is in `src/ui/` with browser tests; packaging is `wxt.config.ts`, `package.json`, `LICENSE`, `.gitignore` and `CLAUDE.md`. Each task records Claude's ruling as an R block in `docs/decisions.md` (section "Ship review"), per the file's header.

**Tech Stack:** WXT 0.21, TypeScript, React 19, Vitest (core in Node, UI in browser mode).

**Spec:** `docs/decisions.md` O71–O79 (the owner's rulings, 2026-12-19); `docs/plans/review-2026-12-02.md` findings F1, F5, F7, F10, F12, F18; `design/handoff.md` §7, §9.

## Global Constraints

- CLAUDE.md's architecture rules hold: core has no `browser.*`, WXT or React; the token never reaches the popup, a log, an error string or a URL.
- No new dependencies. Copy is exact as written here, with typographic apostrophes (’).
- New tests never wait on real timers (O44); a fade is tested by setting `animation.currentTime`, as the existing mousemove test does.
- Each task adds its R block (at most three sentences, no names or paths, O58) at the end of the "Ship review" section; an amended block gets status `Amended by <ID>` and its rule restated in the same commit (O65).
- `pnpm check` runs on every commit; UI tasks also pass `pnpm test:ui`. Never `--no-verify`. Commit messages carry no attribution or co-author lines.

## Review Focus

1. O71 when the merge fails as well: one failed record holding the merged patch, Retry resends both (Task 1).
2. O71 when the waiting change sets the field the failed one set (disable fails, enable waits): only the waiting value is sent, and the kind is the waiting change's (Task 1).
3. O71 when the token changed while the failed change ran: no merge; the waiting change goes alone (Task 1).
4. F10 when a sync is already running: opening on a fresh list with a pending record still sends no second sync (Task 2).
5. O76 after the bar is gone: a key press after unmount throws nothing and restarts nothing (Task 3).

---

### Task 1: Send a failed change again with the waiting one (O71, R186)

**Files:** Modify `src/core/changes/service.ts` (`settle`, around lines 167–184); Test `src/core/changes/service.test.ts`; `docs/decisions.md`.

**Interfaces:** Consumes the existing `mergeRequests(older, incoming)`. Produces no new export.

- [ ] **Step 1: Rewrite the test at `service.test.ts:447`** as "after the running request fails with one waiting, the merge is sent and the record holds it, pending (O71)": disable `a` rejected while note `n` waits → record `{ a: { kind: 'disable', patch: { state: 'disabled', description: 'n' }, status: 'pending', at: NOW } }`; sent patches `[{ state: 'disabled' }, { state: 'disabled', description: 'n' }]`; `onFailure` called once; after the second resolves `'updated'` the records are `{}`.
- [ ] **Step 2: Add three tests** in the same `describe`:
  - "a failed merge leaves one failed record with the merged patch": both rejected → `{ a: { kind: 'disable', patch: { state: 'disabled', description: 'n' }, status: 'failed', at: NOW } }`, `onFailure` called twice.
  - "the waiting change wins a field both set, and its kind": disable rejected while enable waits → second sent patch `{ state: 'enabled' }`; the pending record's kind is `'enable'`.
  - "with the token changed during the failed request, the waiting change is sent alone": store a different token before rejecting the first → second sent patch `{ description: 'n' }`.
- [ ] **Step 3: Run** `pnpm vitest run --project core src/core/changes/service.test.ts`. Expected: the four tests FAIL.
- [ ] **Step 4: Implement in `settle`:** when `continues && same && !updated`, the continuing request is `mergeRequests(request, waiting.request)` with `kind` = the failed request's kind if any key of the failed patch is absent from the waiting patch, else the waiting request's kind. Use it for both the pending record and `next` (so `entry.running` is the merge). Leave every other branch as it is.
- [ ] **Step 5: Run** `pnpm test`. Expected: PASS (1,093 core tests).
- [ ] **Step 6: Add R186** "A failed change merged into the waiting one (O71) keeps its own kind while any of its fields survive the merge, so a failed merge's strip names the change that failed first; when the waiting change replaces every field it set, the merge takes the waiting change's kind."
- [ ] **Step 7: Commit** "Send a failed change again with the change waiting behind it (O71, R186)".

### Task 2: Sync on open while a change is pending (F10, R187)

**Files:** Modify `src/core/connection/state.ts`, `src/ui/App.tsx:35,127-137`; Test `src/core/connection/state.test.ts` (create), `src/ui/App.browser.test.tsx`; `docs/decisions.md` (R6, R187).

**Interfaces:** Produces `export const STALE_AFTER_MS = 60_000` and `export function syncOnOpen(connection: ConnectionState, records: ChangeRecords, now: number): boolean` in `state.ts`. App drops its own `STALE_AFTER_MS` and calls `syncOnOpen(connection, changes, Date.now())`.

- [ ] **Step 1: Write `state.test.ts`** with `syncOnOpen` cases: fresh list (synced 10 s ago), no records → false; fresh list with a `pending` record → true; fresh list with only `failed` records → false; synced 61 s ago → true; never synced → true; `not-set-up` with a pending record → false; `syncingSince` 1 s ago with a pending record → false.
- [ ] **Step 2: Add an App browser test** "opening on a fresh list with a pending change record asks for a sync (R187)", seeding a connected state synced just now and one pending record, and asserting `commands.sync` was called once.
- [ ] **Step 3: Run** both. Expected: FAIL (`syncOnOpen` missing; no sync sent).
- [ ] **Step 4: Implement `syncOnOpen`:** false when `not-set-up` or `isSyncing`; true when never synced, older than `STALE_AFTER_MS`, or any record has `status === 'pending'`. Wire it into App's open effect.
- [ ] **Step 5: Run** `pnpm test && pnpm test:ui`. Expected: PASS.
- [ ] **Step 6: Amend R6 and add R187** "Opening the popup also starts a sync when any change is still pending, however fresh the list, so a background that stopped mid-request wakes and settles it." R6 gets status `Amended by R187` and its sentence gains "or while any change is pending".
- [ ] **Step 7: Commit** "Sync on open while a change is pending (F10, R187)".

### Task 3: Failure bar: key press restarts the fade, × keeps focus (O76, F7, R188)

**Files:** Modify `src/ui/components/FailureBar.tsx`, `src/ui/App.tsx:210-212`; Test `src/ui/components/FailureBar.browser.test.tsx`, `src/ui/App.browser.test.tsx`; `docs/decisions.md` (P24, R188).

**Interfaces:** `FailureBarProps.onClose` becomes `(focusInside: boolean) => void`: × passes whether `document.activeElement` is inside the bar, the fade's end passes `false`. App's `onBarClose(focusInside)` also calls `settingsButtonRef.current?.focus()` when `focusInside`.

- [ ] **Step 1: Write the tests.** In `FailureBar.browser.test.tsx`: "a key press anywhere in the popup restarts the fade (O76)": 60 s bar, `currentTime = 20_000`, `document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }))`, expect `currentTime < 1000`. "× by keyboard reports focus inside": Tab to ×, press Enter → `onClose` called with `true`; a fade `animationend` → `false`. "a key press after unmount throws nothing". In `App.browser.test.tsx`: "× on the failure bar by keyboard moves focus to the Settings gear (R188)".
- [ ] **Step 2: Run** `pnpm test:ui`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement:** a `keydown` listener on `document`, added in an effect and removed on unmount, calls `restartAnimations(bar, 'failure-bar-fade')`; the existing mousemove restart stays. Update the component's doc comment and the existing tests' `onClose` type.
- [ ] **Step 4: Run** `pnpm check && pnpm test:ui`. Expected: PASS.
- [ ] **Step 5: Add R188 and close P24:** "When the failure bar closes while keyboard focus is inside it, focus moves to the Settings gear, the one footer control present in every footer state." P24 becomes `Closed`, restated as all three items resolved, (a) by R188.
- [ ] **Step 6: Commit** "Failure bar: a key press restarts the fade, × keeps focus (O76, R188)".

### Task 4: Sync error wording and a stale API address (F12, R189)

**Files:** Modify `src/core/connection/errors.ts`, `presentation.ts:54-66`, `service.ts` (`sync` catch); Test `errors.test.ts`, `presentation.test.ts`, `service.test.ts`; `docs/decisions.md`.

- [ ] **Step 1: Update the tests.** `errors.test.ts`: server 503 → `'Fastmail returned an error (HTTP 503)'`, add 429 → `'Fastmail returned an error (HTTP 429)'`, server without a status → `'Fastmail returned an error'`. `presentation.test.ts`: every sync-error footer tooltip starts "Couldn’t sync with Fastmail." instead of "Couldn’t reach Fastmail." (five expectations). `service.test.ts`: "a sync failing on an untrusted API address removes the stored session" (status `sync-error`, `KEYS.session` absent) and "a sync failing on a timeout keeps the stored session".
- [ ] **Step 2: Run** `pnpm test`. Expected: those tests FAIL.
- [ ] **Step 3: Implement:** the two footer tooltips read `Couldn’t sync with Fastmail. It retries by itself; click to retry now.` and `Couldn’t sync with Fastmail. Showing the saved list from ${when}. It retries by itself; click to retry now.`; the `server` detail reads `Fastmail returned an error (HTTP ${status})`, or `Fastmail returned an error` without a status; `sync`'s catch removes `KEYS.session` (outside the lock, like a refetched session) when the error is a `JmapError` of kind `untrusted-host`, before `failWith`.
- [ ] **Step 4: Run** `pnpm check`. Expected: PASS.
- [ ] **Step 5: Add R189:** "The footer's sync error tooltip names no cause, because Settings' status is the only place a problem is described (handoff §9); Settings words an HTTP error Fastmail returned as 'Fastmail returned an error (HTTP n)'. A sync refused because of an untrusted API address drops the stored session, so the next retry fetches a fresh one."
- [ ] **Step 6: Commit** "Word sync errors truthfully and refetch a session with an untrusted API address (F12, R189)".

### Task 5: Manifest, licence and sources zip (O72–O75, F18, R190)

**Files:** Modify `wxt.config.ts`, `package.json`, `.gitignore`, `CLAUDE.md`; Create `LICENSE`; `docs/decisions.md`.

- [ ] **Step 1: Manifest:** `gecko.id` → `masked-email-fastmail@bljp` (drop the PLACEHOLDER comment); `data_collection_permissions.required` → `['authenticationInfo', 'browsingActivity']` with a one-line comment citing O72; delete `gecko_android` and its comment.
- [ ] **Step 2: Licence:** `LICENSE` is the standard MIT text with `Copyright (c) 2026 bljp`; `package.json` gains `"license": "MIT"`.
- [ ] **Step 3: Zip and ignores:** `zip` becomes `{ sourcesRoot: '.', includeSources: ['src/**', 'public/**', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.json', 'wxt.config.ts', 'README.md', 'LICENSE'] }` (no `excludeSources`).
- [ ] **Step 4: CLAUDE.md:** the `lint:ext` line says three warnings are expected: two innerHTML from React DOM and one Android minimum version while v1 is desktop only (O74); the `zip` line says the sources zip holds only the allowlist in `wxt.config.ts`.
- [ ] **Step 5: Verify:** `pnpm build`, then `node -e` on `.output/firefox-mv3/manifest.json` prints the new id, `required` equal to `["authenticationInfo","browsingActivity"]` and no `gecko_android`; `pnpm lint:ext` shows 0 errors, 3 warnings; `pnpm zip` then `unzip -l .output/*-sources.zip` lists only allowlisted paths (no `docs/`, `e2e/`, test files).
- [ ] **Step 6: Add R190** "The sources zip holds only an allowlist of the files a reviewer needs to rebuild the add-on, so untracked or local files can never ship."
- [ ] **Step 7: Commit** "Set the permanent ID, the data declaration, desktop only, MIT and a sources allowlist (O72–O75, R190)".
