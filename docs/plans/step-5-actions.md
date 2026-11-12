# Plan: Step 5: row actions with optimistic updates

> **Status: written 2026-11-12 on `step-5-plan`; awaiting the owner's approval. No step 5 code exists.** Owner decisions are O32–O36 and rulings R102–R114 in `docs/decisions.md` (they win over this plan where they differ); known gaps P18–P19.

Spec: `design/handoff.md` §5.1 (alias row, expanded row, delete), §6, §7, §8, §11, §12, §14, §16, §19, §20. Owner decisions O1–O36, rulings R1–R114. Repo rules: `CLAUDE.md`. Prototype reference: the Alias row component and the Popup component's `attempt` logic (unpacked into scratch for reading only; nothing is copied).

## Goal

Every alias row works. The switch enables and disables. The expanded row edits the note. Delete turns a quiet alias into a 6 s Undo bar and asks once for an alias that had mail in the last 7 days. A deleted alias can be restored. Each change shows at once, is sent by the background (also when the popup is closed), and on failure the row reverts in place with a red strip that has Retry.

## Out of scope

- The failure bar above the footer, its 9 s timer and "Show", the row fade and its timers, and handoff §7's "reopen dismisses the strip" rule: step 6 (O34, R108).
- Saved site icons: step 7. The accessibility pass and any reduced-motion handling: step 8 (O36).
- Automatic resend of a change (O33). Batching and `ifInState` (handoff §16).

## Architecture

```
popup (AliasRow)  --alias/change {id, kind, patch}-->  background queue (one FIFO, O35)
   overlay (reducer, popup only)                          job: write changes[id] = pending
                                                                MaskedEmail/set update
                                                                one store.set: aliases (confirmed) + changes
popup <--reply when the job has ended------------------        or changes[id] = failed (cache unchanged)
popup shows: aliases ⊕ pending record ⊕ overlay   (storage.onChanged, nothing else)
```

Storage gains one key, `changes` (R103). The cache holds confirmed values only. The background alone writes `changes`, always inside a queue job, so there is no read-modify-write race and no generalised sync merge (O35 supersedes R79 and R92).

### New and changed core modules (pure; each with a colocated `*.test.ts`)

| Module                           | Exports                                                                                                                                                                                                                                                                                 |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core/queue.ts`              | `createSerialQueue(): SerialQueue` with `run<T>(job): Promise<T>` (FIFO, one at a time; a rejection reaches only its own caller) and `runSync(job): Promise<void>` (joins a sync job that is still waiting, else enqueues one).                                                         |
| `src/core/changes/types.ts`      | `ChangeKind` (`enable`, `disable`, `delete`, `restore`, `undo`, `note`), `ChangeState`, `ChangePatch { state?, description? }`, `ChangeRecord { kind, patch, status: 'pending' \| 'failed', at }`, `ChangeRecords = Record<string, ChangeRecord>`, `ChangeRequest { id, kind, patch }`. |
| `src/core/changes/wording.ts`    | `failureText(kind)` (R113), `undoText(address)`, `CONFIRM_TEXT` ("Still getting mail. Delete anyway?").                                                                                                                                                                                 |
| `src/core/changes/recent.ts`     | `hasRecentMail(alias, now: number): boolean` (R110).                                                                                                                                                                                                                                    |
| `src/core/changes/display.ts`    | `satisfies(alias, patch)`, `applyPatch(alias, patch)`, `effectiveAliases(aliases, records, overlay)` (R104; untouched rows keep their object identity, and the input array is returned when nothing applies).                                                                           |
| `src/core/changes/reconcile.ts`  | `reconcileRecords(records, aliases, { deadPage })` (R106), pure.                                                                                                                                                                                                                        |
| `src/core/changes/service.ts`    | `createChangeService({ store, client, now, onFailure })` → `apply(request)`, `dismiss(ids)`, `reconcile({ deadPage })`, `hasPending()`. Never throws, never logs.                                                                                                                       |
| `src/core/changes/rows.ts`       | The popup's pure reducer (R102): `RowsState`, `RowsEvent`, `initialRows()`, `transition(state, event, context) → { state, request, dismiss }`, `overlayPatches(state)`. `context` is `{ records }`.                                                                                     |
| `src/core/jmap/client.ts` (ext.) | `updateMaskedEmail(session, token, id, patch): Promise<'updated' \| 'rejected'>`.                                                                                                                                                                                                       |
| `src/core/list/view.ts` (ext.)   | `ListViewInput.heldIds?: ReadonlySet<string>` (R108).                                                                                                                                                                                                                                   |

`core/changes` must not import `core/site.ts` or `tldts` (R94). `Platform` gains `changes: { apply(request): Promise<void>; dismiss(ids): Promise<void> }`.

### Rows reducer (R102, R107, R108)

`RowsState` holds `overlay` (per alias: kind, patch, token), `undo` (per alias: the state to restore), `confirmId`, `held` (alias ids), `hidden` (strips dismissed locally) and `nextToken`. Events: `switch`, `delete` (takes `now`), `cancelDelete`, `deleteAnyway`, `undo`, `undoExpired`, `restore`, `saveNote`, `retry`, `dismissFailure`, `rowUsed`, `replied(id, token)`, `viewChanged`. Rules the tests pin: a switch sends `enable` or `disable` from the displayed state and ignores deleted rows; `delete` on an alias with recent mail sets `confirmId` and sends nothing; a quiet delete (or `deleteAnyway`) sends `delete`, records the previous state in `undo` and holds the row; `undo` sends `undo` with that state even while the delete is still queued; `undoExpired` removes the bar and releases the row at once; `saveNote` trims, sends nothing for an unchanged note; `replied` drops an overlay entry only when its token matches; `viewChanged` empties `undo`, `confirmId`, `held` and `hidden` and returns the ids of every `failed` record in `dismiss`; `dismissFailure` and `rowUsed` do the same for one id. The hook (Task 8) holds the state in `useState` and a synchronously updated ref, like `useCreate` (R100), but dispatches only from handlers, never in render.

## Decisions already taken

O32–O36 and R102–R114 in `docs/decisions.md`. In one line each: records plus a popup overlay, single writer (O32); a dead page's pending record is cleared or failed after the resync, never resent (O33); a failed record persists until dismissed, retried or superseded (O34); one FIFO queue (O35); no reduced-motion work (O36).

## Findings from reading the code (they shape the tasks)

- The popup writes only `listSort`; the cache is background-only today, and `KeyValueStore` has no transaction. Hence one writer per key (O32).
- A fetch does not keep the event page alive, but every `browser.*` call resets the 30 s timer and a request lasts at most 12 s (`REQUEST_TIMEOUT_MS`), so a queued job always has a storage write between requests. A page dies mid-request only on quit, crash, extension reload or sleep (`spikes/REPORT.md` §1, S2/S4 needed 45 s).
- `mergeSyncResult`, `cachedAtStart` and `cachedNow` in `connection/service.ts` exist only for create-during-sync; with the queue they are dead code (Task 9).
- `EditableLine` ends an edit the same way for Enter, Esc and blur (`onCommit` then `onStopEditing`); the row note needs Esc to cancel (R111).
- The `--t-undo: 6s` token already exists. No reduced-motion variant is added (O36).
- The fake Fastmail in `spikes/e2e_popup_create.py` handles only `create` in `MaskedEmail/set`.
- A startup that finds a `pending` record must sync before reconciling, but `startup()` only asks for a sync after a schema change or a dead sync. Task 5 adds the pending check.

## Global constraints (every task)

- Work on the branch the controller names (`step-5-actions`) in the shared working tree. Never check out an old commit. Never `git stash` or `git checkout <file>`. Stage files by path only. Leave the uncommitted `.vscode/settings.json` alone.
- Never bypass the pre-commit hook (`--no-verify`). It runs `pnpm check`. Run `pnpm exec oxfmt <your files>` before committing (not the bare `pnpm format`, which touches the whole repo). Inline `oxlint-disable` needs a reason after `--`.
- `src/core` stays free of `browser.*`, WXT and React. The background import graph must not reach `tldts` or `src/ui` (`src/shell/background-imports.test.ts`). Every core module gets a `*.test.ts`; write the test first.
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

### Task 3: The serial queue

Files: `src/core/queue.ts`, `queue.test.ts` (new).

1. `createSerialQueue()` as in the module table. Tests with controllable promises: jobs run one at a time in arrival order; a rejecting job rejects only its own promise and the next job still runs; a job enqueued from inside a running job waits for it (no deadlock when the caller does not await it); `runSync` while a sync job is waiting returns that job's promise and does not enqueue a second; `runSync` while a sync job is running enqueues exactly one more; two `runSync` calls while one runs share the one waiting job.
2. Commit: "Add the serial request queue".

### Task 4: The change service

Files: `src/core/changes/reconcile.ts`, `service.ts` and tests (new). Read `src/core/create/service.ts` first: the session handling, the one 401 retry and the `isCurrent` guard are the same pattern and are copied, not shared (P16 candidate 5 stays parked). Use `core/testing/memoryStore.ts` and a fake client.

1. `reconcileRecords(records, aliases, { deadPage })`: a `failed` record whose alias holds the patch is removed; with `deadPage` a `pending` record is removed if the alias holds the patch and becomes `failed` (with `at` unchanged) otherwise; without `deadPage` a `pending` record is left alone; a record for an alias that is not in the cache is removed. Returns the same object when nothing changes.
2. `apply(request)`: no token or an alias not in the cache → nothing is written and no request is made. Otherwise: write `changes[id] = { kind, patch, status: 'pending', at: now() }` first; get the stored session or fetch one; call `updateMaskedEmail`; on `unauthorized` fetch one fresh session and retry once; before every write check the stored token still equals the one the job started with (else write nothing). `'updated'` → one `store.set` with the cache row patched (`applyPatch`) and the record removed. `'rejected'`, any throw, or a second `unauthorized` → one `store.set` with the record `failed` (`at: now()`) and the cache untouched, then `await onFailure?.()` (a throw from it is swallowed).
3. `dismiss(ids)` removes only `failed` records (a `pending` record is never removed). `reconcile({ deadPage })` reads cache and records, runs `reconcileRecords`, writes only if the result differs. `hasPending()` is true when any record is `pending`.
4. Tests: success writes the patched row and removes the record in one `set` (assert a single write); the record is `pending` at the moment the request is sent; `notUpdated` and a 500 and a timeout all leave the cache unchanged, mark `failed` and call `onFailure` once; the 401 retry happens once and with a fresh session; a token cleared during the request writes nothing; an alias missing at settle still removes the record; `note` with `description: ''` is sent as such; two `apply` calls for the same alias run in order when put through a queue (the second sees the first's cached result); `dismiss` leaves `pending`; `reconcile` table tests (landed, not landed, dead page, live job); the service never throws when the store rejects.
5. Commit: "Add the change service and reconcile".

### Task 5: Shell and background wiring

Files: `src/shell/extension/messages.ts` and `messages.test.ts`; `src/core/platform.ts`; `src/shell/extension/platform.ts`; `src/entrypoints/background.ts`; `src/shell/preview/platform.ts`; `src/shell/background-imports.test.ts` (extend if the new modules need a line). Read the create message code first.

1. Messages (R105): `ChangeMessage { type: 'alias/change'; request: ChangeRequest }` and `DismissMessage { type: 'changes/dismiss'; ids: string[] }` with strict guards; `sendChangeMessage(request): Promise<void>` and `sendDismissMessage(ids): Promise<void>` swallow every rejection (the popup learns the outcome from storage). Guard tests: each kind with its allowed patch accepted; a patch that does not fit the kind, an extra key, an empty or non-string id, a 201-character description, `state: 'pending'`, a non-array `ids`, a non-plain object rejected.
2. `Platform.changes` and the extension and preview implementations. The preview applies a change after a short fake delay by editing the sample cache and `changes`; `?changeFail=1` makes it mark the record `failed`.
3. `background.ts` (O35): one `createSerialQueue()`. The first job, enqueued synchronously in `main()` before any listener, is startup: `service.startup()`, then a sync if it asked for one or `changes.hasPending()`, then `changes.reconcile({ deadPage: true })`. `ready` is that job's promise; `saveToken` and `clearToken` still await it and run outside the queue. `alias/create` and `alias/change` and `changes/dismiss` run through `queue.run`; `connection/sync` through `queue.runSync(syncThenReconcile)`, where `syncThenReconcile` is `service.sync()` then `changes.reconcile({ deadPage: false })`. The create failure hook and the change failure hook both call `failureSync(() => queue.runSync(syncThenReconcile))`; it must not be awaited from inside a job (R95's non-blocking reply stays). Replies: change → `undefined` when the job ends; create → as today.
4. The background chunk stays free of `tldts`, React and `src/ui` (the import-graph test is the proof). Measure `background.js` and the `storage` chunk before and after, and report them.
5. Commit: "Run background requests through one queue and add the change messages".

### Task 6: The rows reducer and held rows

Files: `src/core/changes/rows.ts`, `rows.test.ts` (new); `src/core/list/view.ts`, `view.test.ts`. Read `src/core/create/machine.ts` and its tests for the style.

1. `rows.ts` per the section above. `transition` is pure: no `Date` (the event carries `now`), no timers, no promises. Every rule in "Rows reducer" has a named test, plus: a second switch on the same alias replaces the overlay with a new token; an old `replied` token leaves the new entry; `retry` resends the record's kind and patch; `rowUsed` on a row without a failed record changes nothing and dismisses nothing; `viewChanged` returns exactly the failed ids; a switch on a `pending` or `deleted` alias is ignored; a delete of a `disabled` alias records `disabled` as the state to restore.
2. `buildListView`: a held alias that no longer matches the filter or the search stays in its natural group (site, other or results) and in Just created if it is pinned; it is excluded from the filter counts and the group header counts (R108); held ids that are not in the list are ignored. Tests: disable under Active; enable under Disabled; a note edit under a search that no longer matches; counts unchanged by held rows.
3. Commit: "Add the rows reducer and held rows".

### Task 7: Row components

Files: `src/ui/components/AliasRow.tsx` and `AliasRow.css`; `UndoBar.tsx`, `FailureStrip.tsx`, `RowNote.tsx` and their CSS (new); `src/ui/icons.tsx` (a trash, an undo/restore and a retry icon if none fits); their `*.browser.test.tsx`. First read the prototype's Alias row (scratch unpack) and the existing `AliasRow.tsx`; match its layout and states, copy no markup.

1. `AliasRow` props gain `row: { undo: boolean; confirming: boolean; failure: string | null }` and a stable `actions` object `{ onSwitch(alias), onDelete(alias), onDeleteAnyway(alias), onCancelDelete(), onUndo(id), onUndoExpired(id), onRestore(alias), onSaveNote(alias, text), onRetry(id), onDismissFailure(id), onUse(id) }`; it stays `memo`-friendly.
2. Switch: `onClick` calls `onSwitch`; `aria-checked` and the title follow the displayed state, which is already optimistic. The chevron, the copy target and the note call `onUse(id)` so a strip goes away (R113).
3. Undo bar (`undo` true): replaces the card (`role="status"`), "<address> deleted", an Undo button, and the 2 px line along the bottom animating `--t-undo`; `animation-play-state: paused` while hovered or `:focus-within`; `onAnimationEnd` calls `onUndoExpired`.
4. Expanded footer: Created on the left; Delete on the right ("Delete alias", title "Delete alias (you can undo)"); for a deleted alias, Restore. With `confirming`, the Last mail line gets the yellow highlight (`--warning-highlight`, `--warning-text`, semibold), the footer reads the confirm text as `role="alert"` with Cancel and Delete anyway.
5. Failure strip (`failure` non-null): below the head, `role="alert"`, the text, a quiet red Retry, and an × named "Dismiss message".
6. `RowNote` (R111): in the expanded row, a dashed-underline button named "Edit note: <text>" ("Add a note" when empty) becomes a 30 px field, selected and focused. Enter and blur save, Esc cancels, an IME composition's Enter/Esc is ignored, the counter shows from 180 ("Notes can be up to 200 characters" at 200). Deleted rows show the note as text.
7. Browser tests: the switch role, `aria-checked` and keyboard (Space and Enter) call `onSwitch` once; a deleted row has no switch; the Undo bar is announced, pauses on focus-within (computed `animation-play-state`) and calls `onUndoExpired` when the token is overridden to a few milliseconds; the confirm shows the alert, Cancel and Delete anyway and the highlight; the strip's role, button names and handlers; `RowNote` Enter, Esc, blur, unchanged-note, counter, IME, maxLength; the card's height does not change when the switch flips; the strip does not move the head.
8. Commit in two or three steps (bar and strip; footer and confirm; note).

### Task 8: `useRowActions`, App wiring and focus

Files: `src/ui/hooks/useRowActions.ts` and `useRowActions.browser.test.tsx` (new); `src/ui/hooks/useListView.ts`; `src/ui/App.tsx`; `src/ui/components/AliasList.tsx`; the preview fixtures if the preview needs a recent-mail alias.

1. `useRowActions({ aliases, records })` → `{ aliases: effective, held, rowState(id), actions, onViewChange }`. It holds `RowsState` (state and ref, as `useCreate`), sends `request` through `platform.changes.apply` and `dismiss` through `platform.changes.dismiss`, and dispatches `replied(id, token)` when the promise settles (resolve or reject). It reads `changes` with `useStored(KEYS.changes, NO_CHANGES)` in `App`.
2. `useListView(aliases, initialJustCreatedId, { heldIds, onViewChange })`: `setFilter`, `setQuery`, `chooseSortKey` and `reverse` call `onViewChange` exactly when they release (R36, R71). `App` passes the effective aliases and the held ids; `AliasList` passes each row its `row` state and the shared `actions`. A confirm row is expanded; a row showing the Undo bar is collapsed.
3. Focus (R109), done where the row and the list can see the DOM: after a quiet Delete or Delete anyway, the Undo button; after Undo or Restore, the row's copy target; after the bar expires with focus inside it, the next row's copy target, else the previous, else the search field; Cancel returns to Delete.
4. Browser tests (`renderHook` and a small list): the overlay shows the change at once and is dropped on the reply and on a rejected send; a reply from an older click does not drop a newer overlay; a pending record keeps the row changed after the overlay is gone; a failed record gives the strip and no row change; Retry sends the recorded patch; `viewChanged` sends one dismiss with the failed ids; focus after Delete, Undo, expiry (with and without a next row), Cancel and Restore; a held row stays under the wrong filter and goes on a filter change.
5. Commit: "Wire row actions into the popup".

### Task 9: Delete the sync merge

Files: `src/core/connection/merge.ts` and `merge.test.ts` (delete); `src/core/connection/service.ts`, `service.test.ts`.

1. Remove `mergeSyncResult`, `cachedAtStart` and `cachedNow` from `sync()`; the fetched list is written as it is (the queue guarantees nothing overlaps it, O35). Remove the tests that pinned the removed behaviour (create-during-sync); keep every other `sync` test. Keep the `isCurrent` guard.
2. `pnpm check`, `pnpm test:ui`, and Task 10's create-flow checks must still pass.
3. Commit: "Remove the sync merge the request queue makes unnecessary".

### Task 10: Fake Fastmail update and the e2e

Files: `spikes/e2e_popup_actions.py` (new, Marionette port 2855), and the fake's `update` branch (copied into it, as the helpers are). Read `spikes/e2e_popup_create.py`; build first (`pnpm build`) and use an empty work dir per run; do not touch another Firefox; the script writes an alias address to the system clipboard (P9).

1. The fake's `MaskedEmail/set` handles `update`: apply the patch to its list, answer `updated: { id: null }`; `FAKE.update_mode` is `updated`, `notUpdated`, `http500` or `hang`, with a delay; `FAKE.updates` logs each body.
2. Checks (real pointer actions for every mouse path; R98): a click on the switch disables the row at once, and the fake receives `{ update: { id: { state: 'disabled' } } }`; a quiet Delete shows the bar, hovering pauses the line, Undo restores the previous state (also for a disabled alias); an alias with mail in the last 7 days shows the confirm; Cancel keeps it, Delete anyway sends `deleted`; a note edit by keyboard sends `description` and an Esc sends nothing; Restore from the Deleted filter sends `enabled`; `notUpdated` shows "Couldn’t disable", the cache keeps the old state, Retry succeeds once the fake answers `updated`, and × dismisses; two quick clicks on one alias arrive in order and the last wins; a switch pressed and the popup closed before the reply: reopen shows the change landed, or (with `notUpdated`) the strip.
3. Run `spikes/e2e_popup_create.py` and `spikes/e2e_popup_list.py` as well: the queue changes the order of requests. Report the counts. If the create script's "13 s hang then Create works at once" case now fails because of O35, rewrite its expectation to the O35 wording and say so in the report; do not weaken any other check.
4. Commit: "Add the row actions e2e".

### Task 11: Documentation, sizes and wrap-up

1. `design/handoff.md`: §2 and §16 (no `useOptimistic`, R102; the queue, O35; "Undo and Restore" per O6), §5.1 and §7 (O34: strips persist until dismissed; O36), §12 "Open conflicts" (R104–R113 where they depart from the prototype), §19 (the record is written when its job starts), §20 "Open questions after step 5". Pad any Markdown table by hand (oxfmt ignores `design/`).
2. `docs/decisions.md`: set the plan's status; add whatever rulings the build produced (R115 onwards); P18–P19 stay accurate. No note about mutation checks (O31).
3. This plan: status line, an "As built" section, "Known limitations".
4. Sizes: popup chunk and the shared chunk before and after (baseline from P8: popup 488.56 kB, `storage` 7.57 kB, `background.js` 6.05 kB); no new dependency. `pnpm lint:ext` clean apart from the two known React `innerHTML` warnings.
5. Final report: the three e2e counts, `pnpm check` and `pnpm test:ui` results, the sizes, and the open items below. No merge until the owner says so.

## Verification

- `pnpm check` on every commit; `pnpm test:ui` before every push; core tests for every module in the table.
- The three e2e scripts after Tasks 9 and 10.
- The edge cases the tests must pin, each in the task that owns it: a double toggle on one alias (FIFO, last wins: Tasks 3, 4, 10); Delete then Undo while the delete is still queued (Tasks 6, 10); a note of 200 characters, only spaces, an emoji and an unchanged note (Tasks 6, 7); an alias that left the cache between the click and the job (Task 4); the token cleared mid-job (Task 4); a dead page with a record that landed and one that did not (Tasks 4, 5).
- Event-page budget: each job writes its record before the request and settles after it, so the 30 s idle timer cannot run out between requests; a chain of queued jobs is safe for the same reason. Not measured end to end.

## Flaws in the brief and the design that I am carrying, not hiding

- **The queue weakens O26.** After a timed-out create, a second Create waits behind the failure sync if the network is black-holed; a change can take about 24 s to fail (O35, P18). The owner accepted it for simplicity.
- **A queued change has no record.** A popup reopened while a change waits behind a long request shows the old value until the job starts (R103, P18).
- **Held rows without the fade.** Until step 6 a disabled row stays under the Active filter until the view changes (R108).
- **Strips outlive a reopen** and a failed Restore is invisible until the Deleted filter is chosen (O34, P18). Both are closed by step 6.
- **No reduced-motion handling** for new motion, against handoff §10, §13 step 8 and §14 (O36).
- **The handoff names `useOptimistic`;** the plan does not use it (R102).
- **A third copy of the e2e helpers** (P16 candidate 7 is parked).
- **Unverified against live Fastmail:** enable, disable, delete and a cleared description through `update` (P19).
- **The sequence-free reply** (R104) can show the old value for one frame if the reply outruns the storage event.

## Open items carried (not for this step)

P15 (Esc in a panel field and the search field in a headed Firefox), the live create check with a real token (also closes P6, and P19 for the new operations), P8 (popup open time), O8 and O9 (data-collection declaration and extension ID before AMO), designer sign-off on handoff §12 "Open conflicts from steps 3 and 4" (and the new ones from step 5), P17 (funnel menu groups have no accessible name), and whether the O31 row counts as a "note about mutation checks". P16 candidates 1, 2, 5, 7, 8 and 9 stay parked.
