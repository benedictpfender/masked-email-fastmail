# Plan: Step 5: row actions with optimistic updates

> **Status: built and reviewed on `step-5-actions` (code HEAD 7838176, then the documentation commits); awaiting the owner's merge decision. Nothing is merged.** Owner decisions are O32–O34, O37 and O39 (O35, O36 and O38 are superseded) and rulings R102–R120 in `docs/decisions.md` (they win over this plan where they differ); known gaps and open items P18–P21. The sections "As built" and "Known limitations" at the end say what exists.

Spec: `design/handoff.md` §5.1 (alias row, expanded row, delete), §6, §7, §8, §11, §12, §14, §16, §19, §20. Owner decisions O1–O39, rulings R1–R116. Repo rules: `CLAUDE.md`. Prototype reference: the Alias row component and the Popup component's `attempt` logic (unpacked into scratch for reading only; nothing is copied).

## Goal

Every alias row works. The switch enables and disables. The expanded row edits the note. Delete turns a quiet alias into a 6 s Undo bar and asks once for an alias that had mail in the last 7 days. A deleted alias can be restored. Each change shows at once, is sent by the background (also when the popup is closed), and on failure the row reverts in place with a red strip that has Retry.

## Out of scope

- The failure bar above the footer, its 9 s timer and "Show", the row fade and its timers, and handoff §7's "reopen dismisses the strip" rule: step 6 (O34, R108).
- Saved site icons: step 7. The accessibility pass: step 8. Reduced motion stays as it is, and the new motion follows it (O39).
- Automatic resend of a change (O33). Batching and `ifInState` (handoff §16).

## Architecture

```
popup (AliasRow)  --alias/change {id, kind, patch}-->  background: per-alias queue (O37)
   overlay (reducer, popup only)                          job: write changes[id] = pending (lock)
                                                                MaskedEmail/set update (no lock)
                                                                one store.set under the lock: aliases (confirmed) + changes
popup <--reply when the job has ended------------------        or changes[id] = failed (cache unchanged)
popup shows: aliases ⊕ pending record ⊕ overlay   (storage.onChanged, nothing else)
```

Storage gains one key, `changes` (R103). The cache holds confirmed values only. The background alone writes `changes`. Aliases are independent: each has its own queue (one running job, at most one waiting job that a newer request replaces), and different aliases, sync and create run concurrently. A short in-memory lock guards every read-modify-write of `aliases` and `changes`, and the sync merge (R79) also keeps the current cached row of any alias that changed during the sync (O37, R115, R116).

### New and changed core modules (pure; each with a colocated `*.test.ts`)

| Module                           | Exports                                                                                                                                                                                                                                                                                 |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core/lock.ts`               | `createLock(): Lock` with `run<T>(fn): Promise<T>`: one call at a time in arrival order, a rejection reaches only its own caller (R115).                                                                                                                                                |
| `src/core/changes/queues.ts`     | `createAliasQueues<R>({ merge, run }): { submit(id, request): Promise<void> }`: per alias one running and at most one waiting job; a new request merges into the waiting job and shares its completion (R116).                                                                          |
| `src/core/changes/types.ts`      | `ChangeKind` (`enable`, `disable`, `delete`, `restore`, `undo`, `note`), `ChangeState`, `ChangePatch { state?, description? }`, `ChangeRecord { kind, patch, status: 'pending' \| 'failed', at }`, `ChangeRecords = Record<string, ChangeRecord>`, `ChangeRequest { id, kind, patch }`. |
| `src/core/changes/wording.ts`    | `failureText(kind)` (R113), `undoText(address)`, `CONFIRM_TEXT` ("Still getting mail. Delete anyway?").                                                                                                                                                                                 |
| `src/core/changes/recent.ts`     | `hasRecentMail(alias, now: number): boolean` (R110).                                                                                                                                                                                                                                    |
| `src/core/changes/display.ts`    | `satisfies(alias, patch)`, `applyPatch(alias, patch)`, `effectiveAliases(aliases, records, overlay)` (R104; untouched rows keep their object identity, and the input array is returned when nothing applies).                                                                           |
| `src/core/changes/reconcile.ts`  | `reconcileRecords(records, aliases, { deadPage })` (R106), pure.                                                                                                                                                                                                                        |
| `src/core/changes/service.ts`    | `createChangeService({ store, client, now, lock, onFailure })` → `apply(request)`, `dismiss(ids)`, `reconcile({ deadPage })`, `hasPending()`. Never throws, never logs.                                                                                                                 |
| `src/core/changes/rows.ts`       | The popup's pure reducer (R102): `RowsState`, `RowsEvent`, `initialRows()`, `transition(state, event, context) → { state, request, dismiss }`, `overlayPatches(state)`. `context` is `{ records }`.                                                                                     |
| `src/core/jmap/client.ts` (ext.) | `updateMaskedEmail(session, token, id, patch): Promise<'updated' \| 'rejected'>`.                                                                                                                                                                                                       |
| `src/core/list/view.ts` (ext.)   | `ListViewInput.heldIds?: ReadonlySet<string>` (R108).                                                                                                                                                                                                                                   |
| `src/core/connection/merge.ts`   | `mergeSyncResult` keeps its signature and also keeps the current cached row of an alias that changed since the sync began (R79 as amended by O37).                                                                                                                                      |

`core/changes` must not import `core/site.ts` or `tldts` (R94). `Platform` gains `changes: { apply(request): Promise<void>; dismiss(ids): Promise<void> }`.

### Rows reducer (R102, R107, R108)

`RowsState` holds `overlay` (per alias: kind, patch, token), `undo` (per alias: the state to restore), `confirmId`, `held` (alias ids), `hidden` (strips dismissed locally) and `nextToken`. Events: `switch`, `delete` (takes `now`), `cancelDelete`, `deleteAnyway`, `undo`, `undoExpired`, `restore`, `saveNote`, `retry`, `dismissFailure`, `rowUsed`, `replied(id, token)`, `viewChanged`. Rules the tests pin: a switch sends `enable` or `disable` from the displayed state and ignores deleted rows; `delete` on an alias with recent mail sets `confirmId` and sends nothing; a quiet delete (or `deleteAnyway`) sends `delete`, records the previous state in `undo` and holds the row; `undo` sends `undo` with that state even while the delete is still queued; `undoExpired` removes the bar and releases the row at once; `saveNote` trims, sends nothing for an unchanged note; `replied` drops an overlay entry only when its token matches; `viewChanged` empties `undo`, `confirmId`, `held` and `hidden` and returns the ids of every `failed` record in `dismiss`; `dismissFailure` and `rowUsed` do the same for one id. The hook (Task 9) holds the state in `useState` and a synchronously updated ref, like `useCreate` (R100), but dispatches only from handlers, never in render.

## Decisions already taken

O32–O34, O37, O39 and R102–R116 in `docs/decisions.md`. In one line each: records plus a popup overlay, single writer (O32); a dead page's pending record is cleared or failed after the resync, never resent (O33); a failed record persists until dismissed, retried or superseded (O34); concurrent requests, a queue per alias with coalescing, a storage lock and a generalised sync merge (O37); existing reduced-motion handling kept, new motion follows it (O39).

## Findings from reading the code (they shape the tasks)

- The popup writes only `listSort`; the cache is background-only today, and `KeyValueStore` has no transaction. Hence one writer per key (O32).
- A fetch does not keep the event page alive, but every `browser.*` call resets the 30 s timer and a request lasts at most 12 s (`REQUEST_TIMEOUT_MS`), so a waiting job always has a storage write before its request. A page dies mid-request only on quit, crash, extension reload or sleep (`spikes/REPORT.md` §1, S2/S4 needed 45 s).
- `sync()` reads `cachedNow`, merges and writes with awaits between (`connection/service.ts`), and `create` reads, merges and writes the same way: two read-modify-writes of `aliases` that can interleave with a settle. The lock closes that window (P13) for all three.
- A `get` that read the server before a `set` landed can finish after the settle and write the old row back; the merge rule "keep the cached row if it changed during the sync" covers it, because a successful settle always changes the cached row.
- `EditableLine` ends an edit the same way for Enter, Esc and blur (`onCommit` then `onStopEditing`); the row note needs Esc to cancel (R111).
- The `--t-undo: 6s` token already exists. Reduced motion is handled by `@media (prefers-reduced-motion)` blocks in `tokens.css`, `CreateBar.css` and `Footer.css`, and `--t-quick` goes to 0 s under it; the Undo bar line follows the same rule (O39).
- The fake Fastmail in `spikes/e2e_popup_create.py` handles only `create` in `MaskedEmail/set`.
- A startup that finds a `pending` record must sync before reconciling, but `startup()` only asks for a sync after a schema change or a dead sync. Task 6 adds the pending check.
- A change must not write its pending record before the dead-page reconcile has run, or the reconcile would fail a live job's record. Change and dismiss messages therefore wait for startup to finish (`ready`); create still waits only for `started` (R95).

## Global constraints (every task)

- Work on the branch the controller names (`step-5-actions`) in the shared working tree. Never check out an old commit. Never `git stash` or `git checkout <file>`. Stage files by path only. Leave the uncommitted `.vscode/settings.json` alone.
- Never bypass the pre-commit hook (`--no-verify`). It runs `pnpm check`. Run `pnpm exec oxfmt <your files>` before committing (not the bare `pnpm format`, which touches the whole repo). Inline `oxlint-disable` needs a reason after `--`.
- `src/core` stays free of `browser.*`, WXT and React. The background import graph must not reach `tldts` or `src/ui` (`src/shell/background-imports.test.ts`). Every core module gets a `*.test.ts`; write the test first. Nothing holds the state lock across a network request.
- Requests to Fastmail run only in the background. The token never reaches the popup, a log, an error string or a URL. No new permission, no new dependency.
- Tokens, not magic numbers (`src/ui/styles/tokens.css`); a new token only where none fits, named in the task. New icons are drawn in the style of `src/ui/icons.tsx` (R47).
- UI tests are `*.browser.test.tsx` beside the code (`pnpm test:ui`; run it three times before a commit that touches `src/ui`, green and warning-free each time). They decide keyboard, focus, `aria-*` and layout; they decide nothing that needs a real pointer sequence, the real popup or the real Esc (R99).
- No notes about mutation checks anywhere (O31).
- Copy is exact: strips "Couldn’t disable", "Couldn’t enable", "Couldn’t delete", "Couldn’t save note", "Couldn’t restore", "Couldn’t undo"; the Undo bar "<address> deleted" with "Undo"; the confirm "Still getting mail. Delete anyway?" with "Cancel" and "Delete anyway"; the Deleted footer "Restore".
- Commit messages are short, imperative, and end with the line `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Write the report to the path in your dispatch.

## Tasks

### Task 1: Types, wording, recent mail and the display rule

Files: `src/core/changes/types.ts`, `wording.ts`, `recent.ts`, `display.ts` and their tests (new); `src/core/connection/state.ts` (`KEYS.changes = 'changes'`); `src/core/connection/service.ts` (`clearToken` also removes `KEYS.changes`; the `saveToken` success path removes it too, a new account has no use for the old one's notes).

1. Types as in the module table. `ChangeRecord.at` is epoch ms.
2. `hasRecentMail`: `lastMessageAt === null` is quiet; exactly 7 × 24 h ago is recent; 7 × 24 h + 1 ms is quiet; a future date and a string that does not parse are recent (R110).
3. `satisfies(alias, patch)` is true when every key in the patch equals the alias's field. `applyPatch` returns a new row. `effectiveAliases(aliases, records, overlay)` applies, per alias, the overlay patch, else the patch of a `pending` record, else nothing; a `failed` record changes nothing. Test: identity of untouched rows; the same array back when nothing applies; overlay wins over a record; `failed` ignored; an id not in the list is ignored.
4. `wording.test.ts`: the six strip texts, `undoText('a.b@fastmail.com')`, the confirm text.
5. `clearToken` test: the key is gone after it; `saveToken` success test: ditto.
6. Commit: "Add the change types, display rule and recent-mail test".

### Task 2: JMAP update

Files: `src/core/jmap/client.ts`, `client.test.ts`. Read `createMaskedEmail` and its tests first.

1. `JmapClient.updateMaskedEmail(session, token, id, patch)`. Request body exactly `{ using: [CORE, MASKED_EMAIL], methodCalls: [['MaskedEmail/set', { accountId, update: { [id]: patch } }, '0']] }`. `updated` containing `id` → `'updated'`; `notUpdated` containing `id` → `'rejected'`; a method-level error or anything else → the same `JmapError` kinds as `createMaskedEmail` (`no-permission` for the forbidden set, `bad-response` otherwise). Same host check, 12 s timeout, 401/403 → `unauthorized`.
2. Tests (fake `fetch`): the exact body for a state patch and for `description: ''`; `updated`, `notUpdated` (including `notFound`), a forbidden method error, 401, 5xx, timeout, network error, a response with neither key, an untrusted `apiUrl` refused before any request, no error text contains the token.
3. Commit: "Add MaskedEmail/set update to the JMAP client".

### Task 3: The lock and the per-alias queues

Files: `src/core/lock.ts`, `lock.test.ts`, `src/core/changes/queues.ts`, `queues.test.ts` (new).

1. `createLock()` (R115). Tests with controllable promises: calls run one at a time in arrival order; a rejecting call rejects only its caller and the next still runs; a call made from inside a running call, and not awaited, waits for it (no deadlock); the value returned by `fn` is returned.
2. `createAliasQueues<R>({ merge(waiting: R, incoming: R): R; run(id: string, request: R): Promise<void> })` (R116). `submit(id, request)` returns a promise that resolves when the job that carries the request has ended and never rejects (a rejecting `run` is swallowed; the change service never throws anyway). Tests: two aliases run concurrently; the same alias runs one job at a time in order; a second request while one runs becomes the waiting job; a third merges into the waiting job (`merge` called with the waiting request first) and its promise resolves when the merged job ends, as does the second's; a running job is never merged into or cancelled; after the waiting job starts a new request waits again; a rejecting `run` does not stop the alias's later jobs.
3. Commit: "Add the state lock and the per-alias job queues".

### Task 4: Sync and create under the lock; the generalised merge

Files: `src/core/connection/merge.ts`, `merge.test.ts`, `src/core/connection/service.ts`, `service.test.ts`, `src/core/create/service.ts`, `service.test.ts`. Read R79, R92 and R115 first.

1. `createConnectionService` and `createCreateService` take a `lock` dependency. In `sync()` the section from reading `cachedNow` to the final `store.set` runs inside `lock.run`; in `create` the section from reading the cache to the `store.set` of the merged list and the marker does. The token check (`isCurrent`) is done inside the lock. No network request inside it. `startup` does not take the lock; `saveToken` and `clearToken` take it around their store writes only (R115).
2. `mergeSyncResult(fetched, cachedAtStart, cachedNow)`: as today, plus for every alias that is in `fetched`, `cachedAtStart` and `cachedNow`, the `cachedNow` row replaces the fetched one when it differs from the `cachedAtStart` row in any field. An alias missing from `fetched` is still dropped; an alias added after the start is still kept.
3. Tests: the new rule (a row whose state changed during the sync survives a stale fetch; a row that did not change takes the fetched value; a row changed during the sync but gone from the server is dropped); a sync and a settle-like write that interleave at every await of a delaying store lose neither update; a create and a sync that interleave lose neither; all existing tests still pass unchanged apart from passing a lock.
4. Commit: "Run sync and create under the state lock and keep rows changed during a sync".

### Task 5: The change service

Files: `src/core/changes/reconcile.ts`, `service.ts` and tests (new). Read `src/core/create/service.ts` first: the session handling, the one 401 retry and the `isCurrent` guard are the same pattern and are copied, not shared (P16 candidate 5 stays parked). Use `core/testing/memoryStore.ts` and a fake client.

1. `reconcileRecords(records, aliases, { deadPage })`: a `failed` record whose alias holds the patch is removed; with `deadPage` a `pending` record is removed if the alias holds the patch and becomes `failed` (with `at` unchanged) otherwise; without `deadPage` a `pending` record is left alone; a record for an alias that is not in the cache is removed. Returns the same object when nothing changes.
2. `apply(request)` submits to the per-alias queues (`merge`: `state` and `description` each replaced by the newer value, `kind` from the newer request). The job `run(id, request)`: inside the lock, no token or an alias not in the cache means nothing is written and no request is made; otherwise write `changes[id] = { kind, patch, status: 'pending', at: now() }`. Outside the lock: get the stored session or fetch one; call `updateMaskedEmail`; on `unauthorized` fetch one fresh session and retry once. Then inside the lock, check the stored token still equals the one the job started with (else write nothing). `'updated'` → one `store.set` with the cache row patched (`applyPatch`) and the record removed. `'rejected'`, any throw, or a second `unauthorized` → one `store.set` with the record `failed` (`at: now()`) and the cache untouched, then `await onFailure?.()` (a throw from it is swallowed). The returned promise resolves when the job carrying the request has ended; it never rejects.
3. `dismiss(ids)` removes only `failed` records (a `pending` record is never removed). `reconcile({ deadPage })` reads cache and records and writes only if `reconcileRecords` changed something, under the lock. `hasPending()` is true when any record is `pending`.
4. Tests: success writes the patched row and removes the record in one `set` (assert a single write); the record is `pending` at the moment the request is sent; `notUpdated`, a 500 and a timeout leave the cache unchanged, mark `failed` and call `onFailure` once; the 401 retry happens once and with a fresh session; a token cleared during the request writes nothing; an alias missing at settle still removes the record; a `note` with `description: ''` is sent as such; three quick requests for one alias while the first is in flight send exactly two requests and the second carries the merged patch (delete then undo sends only the undo); two aliases are in flight at the same time; a settle that runs while a sync merge runs loses neither (a delaying store); `dismiss` leaves `pending`; `reconcile` table tests (landed, not landed, dead page, live job); the service never throws when the store rejects.
5. Commit: "Add the change service and reconcile".

### Task 6: Shell and background wiring

Files: `src/shell/extension/messages.ts` and `messages.test.ts`; `src/core/platform.ts`; `src/shell/extension/platform.ts`; `src/entrypoints/background.ts`; `src/shell/preview/platform.ts`; `src/shell/background-imports.test.ts` (extend if the new modules need a line). Read the create message code first.

1. Messages (R105): `ChangeMessage { type: 'alias/change'; request: ChangeRequest }` and `DismissMessage { type: 'changes/dismiss'; ids: string[] }` with strict guards; `sendChangeMessage(request): Promise<void>` and `sendDismissMessage(ids): Promise<void>` swallow every rejection (the popup learns the outcome from storage). Guard tests: each kind with its allowed patch accepted; a patch that does not fit the kind, an extra key, an empty or non-string id, a 201-character description, `state: 'pending'`, a non-array `ids`, a non-plain object rejected.
2. `Platform.changes` and the extension and preview implementations. The preview applies a change after a short fake delay by editing the sample cache and `changes`; `?changeFail=1` makes it mark the record `failed`.
3. `background.ts` (O37): one `createLock()` injected into the connection, create and change services. The startup chain (`started`, then a sync if it asked for one or `changes.hasPending()`, then `changes.reconcile({ deadPage: true })`) is `ready`. `alias/change` and `changes/dismiss` await `ready` and call the change service; `alias/create` awaits only `started`, as today (R95). `connection/sync` awaits `ready` then runs `syncThenReconcile` (`service.sync()`, then `changes.reconcile({ deadPage: false })`); `saveToken` and `clearToken` are unchanged. The create failure hook and the change failure hook both call `failureSync(syncThenReconcile)`, not awaited. The change reply is `undefined` when the job ends.
4. The background chunk stays free of `tldts`, React and `src/ui` (the import-graph test is the proof). Measure `background.js` and the `storage` chunk before and after, and report them.
5. Commit: "Add the change messages and wire the change service into the background".

### Task 7: The rows reducer and held rows

Files: `src/core/changes/rows.ts`, `rows.test.ts` (new); `src/core/list/view.ts`, `view.test.ts`. Read `src/core/create/machine.ts` and its tests for the style.

1. `rows.ts` per the section above. `transition` is pure: no `Date` (the event carries `now`), no timers, no promises. Every rule in "Rows reducer" has a named test, plus: a second request for the same alias merges its patch into the overlay per field (newest wins) with a new token; an old `replied` token leaves the new entry; `retry` resends the record's kind and patch; `rowUsed` on a row without a failed record changes nothing and dismisses nothing; `viewChanged` returns exactly the failed ids; a switch on a `pending` or `deleted` alias is ignored; a delete of a `disabled` alias records `disabled` as the state to restore.
2. `buildListView`: a held alias that no longer matches the filter or the search stays in its natural group (site, other or results) and in Just created if it is pinned; it is excluded from the filter counts and the group header counts (R108); held ids that are not in the list are ignored. Tests: disable under Active; enable under Disabled; a note edit under a search that no longer matches; counts unchanged by held rows.
3. Commit: "Add the rows reducer and held rows".

### Task 8: Row components

Files: `src/ui/components/AliasRow.tsx` and `AliasRow.css`; `UndoBar.tsx`, `FailureStrip.tsx`, `RowNote.tsx` and their CSS (new); `src/ui/icons.tsx` (a trash, an undo/restore and a retry icon if none fits); their `*.browser.test.tsx`. First read the prototype's Alias row (scratch unpack) and the existing `AliasRow.tsx`; match its layout and states, copy no markup.

1. `AliasRow` props gain `row: { undo: boolean; confirming: boolean; failure: string | null }` and a stable `actions` object `{ onSwitch(alias), onDelete(alias), onDeleteAnyway(alias), onCancelDelete(), onUndo(id), onUndoExpired(id), onRestore(alias), onSaveNote(alias, text), onRetry(id), onDismissFailure(id), onUse(id) }`; it stays `memo`-friendly.
2. Switch: `onClick` calls `onSwitch`; `aria-checked` and the title follow the displayed state, which is already optimistic. The chevron, the copy target and the note call `onUse(id)` so a strip goes away (R113).
3. Undo bar (`undo` true): replaces the card (`role="status"`), "<address> deleted", an Undo button, and the 2 px line along the bottom animating `--t-undo`; `animation-play-state: paused` while hovered or `:focus-within`; `onAnimationEnd` calls `onUndoExpired`. Under `prefers-reduced-motion: reduce` the line is hidden (`visibility`, not `animation: none`, so the animation still ends and the window is still 6 s) (O39).
4. Expanded footer: Created on the left; Delete on the right ("Delete alias", title "Delete alias (you can undo)"); for a deleted alias, Restore. With `confirming`, the Last mail line gets the yellow highlight (`--warning-highlight`, `--warning-text`, semibold), the footer reads the confirm text as `role="alert"` with Cancel and Delete anyway.
5. Failure strip (`failure` non-null): below the head, `role="alert"`, the text, a quiet red Retry, and an × named "Dismiss message".
6. `RowNote` (R111): in the expanded row, a dashed-underline button named "Edit note: <text>" ("Add a note" when empty) becomes a 30 px field, selected and focused. Enter and blur save, Esc cancels, an IME composition's Enter/Esc is ignored, the counter shows from 180 ("Notes can be up to 200 characters" at 200). Deleted rows show the note as text.
7. Browser tests: the switch role, `aria-checked` and keyboard (Space and Enter) call `onSwitch` once; a deleted row has no switch; the Undo bar is announced, pauses on focus-within (computed `animation-play-state`) and calls `onUndoExpired` when the token is overridden to a few milliseconds; the confirm shows the alert, Cancel and Delete anyway and the highlight; the strip's role, button names and handlers; `RowNote` Enter, Esc, blur, unchanged-note, counter, IME, maxLength; the card's height does not change when the switch flips; the strip does not move the head. If the harness can emulate `prefers-reduced-motion`, assert the line is hidden and the bar still expires; if it cannot, say so in the report and leave it to the e2e or a hand check.
8. Commit in two or three steps (bar and strip; footer and confirm; note).

### Task 9: `useRowActions`, App wiring and focus

Files: `src/ui/hooks/useRowActions.ts` and `useRowActions.browser.test.tsx` (new); `src/ui/hooks/useListView.ts`; `src/ui/App.tsx`; `src/ui/components/AliasList.tsx`; the preview fixtures if the preview needs a recent-mail alias.

1. `useRowActions({ aliases, records })` → `{ aliases: effective, held, rowState(id), actions, onViewChange }`. It holds `RowsState` (state and ref, as `useCreate`), sends `request` through `platform.changes.apply` and `dismiss` through `platform.changes.dismiss`, and dispatches `replied(id, token)` when the promise settles (resolve or reject). `App` reads `changes` with `useStored(KEYS.changes, NO_CHANGES)`.
2. `useListView(aliases, initialJustCreatedId, { heldIds, onViewChange })`: `setFilter`, `setQuery`, `chooseSortKey` and `reverse` call `onViewChange` exactly when they release (R36, R71). `App` passes the effective aliases and the held ids; `AliasList` passes each row its `row` state and the shared `actions`. A confirm row is expanded; a row showing the Undo bar is collapsed.
3. Focus (R109), done where the row and the list can see the DOM: after a quiet Delete or Delete anyway, the Undo button; after Undo or Restore, the row's copy target; after the bar expires with focus inside it, the next row's copy target, else the previous, else the search field; Cancel returns to Delete.
4. Browser tests (`renderHook` and a small list): the overlay shows the change at once and is dropped on the reply and on a rejected send; a reply from an older click does not drop a newer overlay; a pending record keeps the row changed after the overlay is gone; a failed record gives the strip and no row change; Retry sends the recorded patch; `viewChanged` sends one dismiss with the failed ids; focus after Delete, Undo, expiry (with and without a next row), Cancel and Restore; a held row stays under the wrong filter and goes on a filter change.
5. Commit: "Wire row actions into the popup".

### Task 10: Fake Fastmail update and the e2e

Files: `spikes/e2e_popup_actions.py` (new, Marionette port 2855), and the fake's `update` branch (copied into it, as the helpers are). Read `spikes/e2e_popup_create.py`; build first (`pnpm build`) and use an empty work dir per run; do not touch another Firefox; the script writes an alias address to the system clipboard (P9).

1. The fake's `MaskedEmail/set` handles `update`: apply the patch to its list, answer `updated: { id: null }`; `FAKE.update_mode` is `updated`, `notUpdated`, `http500` or `hang`, with a delay; `FAKE.updates` logs each body.
2. Checks (real pointer actions for every mouse path; R98): a click on the switch disables the row at once, and the fake receives `{ update: { id: { state: 'disabled' } } }`; a quiet Delete shows the bar, hovering pauses the line, Undo restores the previous state (also for a disabled alias); an alias with mail in the last 7 days shows the confirm; Cancel keeps it, Delete anyway sends `deleted`; a note edit by keyboard sends `description` and an Esc sends nothing; Restore from the Deleted filter sends `enabled`; `notUpdated` shows "Couldn’t disable", the cache keeps the old state, Retry succeeds once the fake answers `updated`, and × dismisses; with a 1.5 s fake delay, three quick clicks on one alias reach the fake as at most two updates and the last click's state wins; two different aliases clicked together are both in flight at once; a switch pressed and the popup closed before the reply: reopen shows the change landed, or (with `notUpdated`) the strip.
3. Run `spikes/e2e_popup_create.py` and `spikes/e2e_popup_list.py` as well: sync and create now take the lock, so their request order must not change. Report the counts; no check may be weakened.
4. Commit: "Add the row actions e2e".

### Task 11: Documentation, sizes and wrap-up

1. `design/handoff.md`: §2 and §16 (no `useOptimistic`, R102; per-alias queues and the lock, O37; "Undo and Restore" per O6), §5.1 and §7 (O34: strips persist until dismissed), §12 "Open conflicts" (R104–R113 where they depart from the prototype), §19 (the record is written when its job starts), §20 "Open questions after step 5". Pad any Markdown table by hand (oxfmt ignores `design/`).
2. `docs/decisions.md`: set the plan's status; add whatever rulings the build produced (R117 onwards); P18–P19 stay accurate; P13's non-atomic window is closed by the lock (say so). No note about mutation checks (O31).
3. This plan: status line, an "As built" section, "Known limitations".
4. Sizes: popup chunk and the shared chunk before and after (baseline from P8: popup 488.56 kB, `storage` 7.57 kB, `background.js` 6.05 kB); no new dependency. `pnpm lint:ext` clean apart from the two known React `innerHTML` warnings.
5. Final report: the three e2e counts, `pnpm check` and `pnpm test:ui` results, the sizes, and the open items below. No merge until the owner says so.

## Verification

- `pnpm check` on every commit; `pnpm test:ui` before every push; core tests for every module in the table.
- The three e2e scripts after Tasks 4, 9 and 10.
- The edge cases the tests must pin, each in the task that owns it: a burst of clicks on one alias (coalesced, last wins: Tasks 3, 5, 10); a sync overlapping a change, in both orders (Tasks 4, 5); Delete then Undo while the delete is still queued (Tasks 5, 7, 10); a note of 200 characters, only spaces, an emoji and an unchanged note (Tasks 7, 8); an alias that left the cache between the click and the job (Task 5); the token cleared mid-job (Task 5); a dead page with a record that landed and one that did not (Tasks 5, 6).
- Event-page budget: each job writes its record before the request and settles after it, so the 30 s idle timer cannot run out between requests; a waiting job is safe for the same reason. Not measured end to end.

## Flaws in the brief and the design that I am carrying, not hiding

- **The lock touches two shipped services** (sync and create) and the merge rule rests on "a cached row that changed during the sync was touched by a change". A change whose patch equals the cached value is a harmless no-op; a timed-out change that did land after the sync read is repaired by the failure sync and R106 (P18).
- **Coalescing names the latest kind.** A merged request that fails shows the strip for its latest kind even if it also carried an earlier field (R116).
- **A waiting change has no record.** A popup reopened while a change waits behind the same alias's running request shows the old value until the job starts (R103, P18).
- **Held rows without the fade.** Until step 6 a disabled row stays under the Active filter until the view changes (R108).
- **Strips outlive a reopen** and a failed Restore is invisible until the Deleted filter is chosen (O34, P18). Both are closed by step 6.
- **The handoff names `useOptimistic`;** the plan does not use it (R102).
- **A third copy of the e2e helpers** (P16 candidate 7 is parked).
- **Unverified against live Fastmail:** enable, disable, delete and a cleared description through `update` (P19).
- **The sequence-free reply** (R104) can show the old value for one frame if the reply outruns the storage event.

## Open items carried (not for this step)

P15 (Esc in a panel field and the search field in a headed Firefox), the live create check with a real token (also closes P6, and P19 for the new operations), P8 (popup open time), O8 and O9 (data-collection declaration and extension ID before AMO), designer sign-off on handoff §12 "Open conflicts from steps 3 and 4" (and the new ones from step 5), P17 (funnel menu groups have no accessible name), and whether the O31 row counts as a "note about mutation checks". P16 candidates 1, 2, 5, 7, 8 and 9 stay parked.

## As built

Everything in the Goal works. The switch enables and disables; the expanded row edits the note; Delete gives a 6 s Undo bar (or asks once for an alias with mail in the last 7 days); a deleted alias can be restored; a failed change reverts in place with a red strip and Retry. Changes are sent by the background, also with the popup closed. Where this section and the plan above differ, this section describes the code.

**Core (pure, each with a colocated test).** `src/core/lock.ts` (`createLock`, R115). `src/core/changes/`: `types.ts`, `wording.ts` (`failureText`, `undoText`, `CONFIRM_TEXT`), `recent.ts` (`hasRecentMail`, R110), `display.ts` (`satisfies`, `applyPatch`, `effectiveAliases`, R104), `queues.ts` (`createAliasQueues`, R116), `reconcile.ts` (`reconcileRecords`, R106), `service.ts` (`createChangeService`: `apply`, `dismiss`, `reconcile`, `hasPending`), `rows.ts` (the popup reducer: `initialRows`, `transition`, `overlayPatches`, R102). Extended: `core/jmap/client.ts` (`updateMaskedEmail`), `core/list/view.ts` (`heldIds`, R108), `core/connection/merge.ts` (the generalised merge, O37), and `core/connection/service.ts` and `core/create/service.ts` (they take the lock; the final sync write and the create write are under it).

**Shell and background.** `src/shell/extension/messages.ts` (guards for `alias/change` and `changes/dismiss`, R105), `src/shell/extension/platform.ts` (`changes` commands), `src/shell/preview/platform.ts` (the preview platform), `src/entrypoints/background.ts` (one lock, the change service wired in, reconcile with `deadPage` after the startup sync, and the ordinary sync then reconcile after a failed change).

**Popup.** `src/ui/hooks/useRowActions.ts` (the reducer, held rows, focus, the per-row state), `src/ui/components/AliasRow.tsx` (card, expanded details, delete footer and confirm, Undo bar, failure strip), `UndoBar.tsx`, `FailureStrip.tsx`, `RowNote.tsx` (and their CSS), `AliasList.tsx`, `App.tsx`, `src/ui/hooks/useListView.ts`, and in `src/ui/icons.tsx` and `src/ui/styles/tokens.css` the few icons and tokens the rows needed.

**e2e.** `spikes/e2e_popup_actions.py` (Marionette port 2855) against the fake Fastmail extended with a `MaskedEmail/set` `update` branch (R114).

**Commits** (`git log --oneline e85017d..7838176`):

| Task                                                 | Commit(s)                                                                                                                                                                 |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Types, wording, recent mail, display rule         | c6f96f2 Add the change types, display rule and recent-mail test                                                                                                           |
| 2. JMAP update                                       | 3ab4d89 Add MaskedEmail/set update to the JMAP client                                                                                                                     |
| 3. Lock and per-alias queues                         | ce4e601 Add the state lock and the per-alias job queues                                                                                                                   |
| 4. Sync and create under the lock; generalised merge | 950ccb5 Run sync and create under the state lock and keep rows changed during a sync                                                                                      |
| 5. Change service                                    | 9f12bc4 Add reconcileRecords; 8697644 Add the change service; c7e8c8b Make the change service store-rejection test real                                                   |
| 6. Shell and background wiring                       | 0d650c1 Add the change messages and wire the change service into the background                                                                                           |
| 7. Rows reducer and held rows                        | a4d1396 Add the rows reducer and held rows                                                                                                                                |
| 8. Row components                                    | 901848f Add the Undo bar and failure strip to the alias row; c60c985 Add the delete footer and confirm to the alias row; d06f851 Add the row note editor to the alias row |
| 9. `useRowActions`, App wiring, focus                | e2ec06f Wire row actions into the popup                                                                                                                                   |
| 10. e2e (and the Undo line pause fix)                | 1c63fae Add the row actions e2e; e654e32 Pause the Undo line only for hover and keyboard focus; 7838176 Check the Undo line pause by pointer and by keyboard in the e2e   |
| 11. Documentation, sizes                             | the decisions log, the handoff and this plan                                                                                                                              |

**Differences from the plan.** The Undo line pause is for hover and `:focus-visible`, not `:focus-within` (R118, found by the e2e). The confirm question is a hidden alert (R117). The row behaviours of R119 (retried delete, strip hidden in flight, what closes a confirm, expanded state after Undo) were chosen during the build. A small `display` chunk that appeared in Task 6 was folded into the `storage` chunk later; the build has no extra chunk.

**Sizes** (`pnpm build`, no new dependency, no new permission). Popup chunk 502.06 kB, `storage` chunk 8.68 kB, `background.js` 10.02 kB, lazy `platform` chunk 5.81 kB. Against P8's step 4 figures (488.56 / 7.57 / 6.05 kB) that is +13.50 / +1.11 / +3.97 kB; against a build of the step 4 merge `b978d97` (491.20 / 6.71 kB) it is +10.86 / +1.97 kB. The popup loads 510.74 kB (popup plus `storage`), against 497.91 kB at `b978d97`. `pnpm lint:ext`: 0 errors, the two known React `innerHTML` warnings only.

**Checks at the end.** `pnpm check`: 939 core tests, typecheck, lint and format clean. `pnpm test:ui`: 220 tests, green three times. e2e at 7838176: `e2e_popup_actions.py` 83 PASS, 0 FAIL, 0 SKIP; `e2e_popup_create.py` 149 PASS, 0 FAIL, 1 SKIP; `e2e_popup_list.py` 71 PASS, 1 FAIL (the 500-alias open time, R120), 2 SKIP. The SKIPs are the scripts' own.

## Known limitations

Carried from the plan's "Flaws" list and still true:

- The lock touches two shipped services (sync and create). The merge rule rests on "a cached row that changed during the sync was touched by a change". A change whose patch equals the cached value is a harmless no-op; a timed-out change that did land after the sync read is repaired by the failure sync and R106 (P18).
- Coalescing names the latest kind: a merged request that fails shows the strip for its latest kind even if it also carried an earlier field (R116).
- A waiting change has no record: a popup reopened while a change waits behind the same alias's running request shows the old value until the job starts (R103, P18).
- Held rows have no fade until step 6: a disabled row stays under the Active filter until the view changes (R108).
- Strips outlive a reopen, and a failed Restore is invisible until the Deleted filter is chosen (O34, P18). Step 6 closes both.
- The e2e helpers are copied a third time (P16 candidate 7 stays parked).
- Enable, disable, delete and a cleared description through `update` are unverified against live Fastmail (P19).
- The sequence-free reply (R104) can show the old value for one frame if the reply outruns the storage event.
- The event-page budget (a job writes its record before the request and settles after it) is reasoned, not measured end to end.

New from the build:

- The popup opens about 15 ms slower with 500 aliases (110.0 ms against 94.7 ms median), over the 100 ms target; the cause is not profiled (R120, P20).
- Focus is stranded on the page if a delete fails while focus is on the Undo button; a stale `undo[id]` can show an unexpected Undo bar if a failed delete actually landed later; a quiet Delete on one row leaves another row's confirm open (P21, R119).
- The delete confirm question is visible to screen readers only (R117).
- The Undo line pauses for hover and keyboard focus only, so a pointer user's bar expires 6 s after the click (R118).
- The e2e checks Esc in the note editor in a tab (a real Esc closes the real popup first, R99, P15), and its "last click wins" burst check does not discriminate with three alternating clicks (R114).
- `design/handoff.md` §12 "Open conflicts from step 5" awaits the designer.
