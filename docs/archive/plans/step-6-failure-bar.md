# Step 6: failure bar, row fade and the seen-handshake Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status: built and reviewed on `step-6-failure-bar`; merged into `main` on 2026-11-13 (e2f158d).** Owner decisions are O41–O45, rulings R121–R134, in `docs/decisions.md` (they win over this plan where they differ).

**Goal:** A failure whose row is not on screen gets a red bar above the footer with "Show"; a changed row that no longer matches the view fades out and leaves; a failure strip lives until it has been seen for 9 s or the popup is reopened (the seen-handshake).

**Architecture:** The background alone still writes `changes` (O32). A failed record gains a `seen` flag that the popup sets through a new `changes/seen` message once a popup has shown it: a strip counts as seen after it has been on screen for 9 s (`SEEN_AFTER_MS`, O43), a bar when it has run its 9 s, been closed with × or been followed with Show. A pure function `failureNotices` turns records, what is rendered and what is on screen into "these are on screen and unseen" and "show this bar". The row fade and the bar timer are CSS animations whose `animationend` ends them, as the Undo line already does (R112).

**Tech Stack:** unchanged (React 19, plain CSS tokens, Vitest, WXT). No new dependency, no new permission.

**Spec:** `design/handoff.md` §6, §7, §12 "Open conflicts from step 5", §20 "Open questions after step 5", and the motion line in §10 ("row fade 2.4 s (hold 40%, then fade); footer failure bar 9 s (hold 88%)"). Decisions: O16, O32–O34, O37, O39, O41, O42, R102–R120, R121–R128, P18–P21, O40. Repo rules: `CLAUDE.md`. Prototype reference (read only, never copied): the Popup component's `attempt`, `fadeIfGone`, `hiddenFail` and `onShow`, the Alias row's `.ar.fade`, the Popup footer's `.bar.fade` (unpacked to scratch).

## Global Constraints

- `src/core/` stays pure: no `browser.*`, `chrome.*`, WXT or React; it reaches the host only through `src/core/platform.ts`. `src/core/purity.test.ts` enforces it. Every new core module has a colocated `*.test.ts`.
- Requests to Fastmail run only in the background. The background alone writes `changes`; the popup asks through messages (O32). `changes/seen` and `changes/dismiss` touch only `failed` records, never a `pending` one.
- The token never appears in a message, log, error string, URL or the DOM. No new permission (`storage`, `activeTab`, `https://*.api.fastmail.com/*`); no new dependency.
- UI uses tokens from `src/ui/styles/tokens.css`, not magic numbers. Existing tokens: `--t-row-fade` (2.4 s), `--t-failure-bar` (9 s), `--danger`, `--danger-surface`, `--danger-border`, `--quiet-height`.
- Motion (handoff §10): row fade 2.4 s, hold 40 % then fade; footer failure bar 9 s, hold 88 %; both are replaced by short delays under `prefers-reduced-motion` (O39): the animation still runs so `animationend` still fires, after the full delay.
- Failure wording (R113): "Couldn’t enable" / "Couldn’t disable" / "Couldn’t delete" / "Couldn’t save note" / "Couldn’t restore" / "Couldn’t undo". Bar wording (handoff §7): "Couldn’t disable github.x7p2q · Show" for one; "N changes didn’t save · Show" for several. The row's address part is the local part of the address (before `@`).
- Inline `oxlint-disable` needs a reason after `--`. No `--no-verify`. Commits end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Small commits; the pre-commit hook runs `pnpm check`.
- Mutation checks: only when needed, never committed, no notes about them anywhere (O31).
- Do not touch saved site icons (step 7) or the accessibility pass (step 8). P21 (a) is the only P21 item fixed (O42).
- Do not merge or push.

## Review Focus

Failure modes the spec implies that no single task's happy path covers; each has a named test in the task that owns it.

1. A failure for an alias that a sync has since removed from the cache must not give a bar that says "Show" for a row that can never appear (Task 2, `failureNotices` drops records without a cached alias).
2. Two failures off screen read "2 changes didn’t save", Show reveals the first (oldest `at`), and the other one then gets its own bar with a fresh timer (Task 8).
3. A popup closed before a bar has ended, or before a strip has been on screen for 9 s, shows it again on the next open; one closed after the bar ended or ×, or after the strip's 9 s, shows nothing and the record is gone (Tasks 7 and 9).
4. A failed record written by step 5 (no `seen` field) counts as unseen, so an upgrade never loses or double-shows it (Tasks 1 and 2).
5. A failure that arrives while Settings is open gives no bar and no dwell timer until the list is back; a row that stops matching while its request is in flight and then fails must stop fading and show its strip (Tasks 7 and 5).

## Architecture notes (what shapes the tasks)

```
background (stateless)                      popup
  changes[id] = { kind, patch,    ───────►  records (storage.onChanged)
    status: 'failed', at, seen? }               │
        ▲                                      failureNotices(records, ignore, rendered, visible)
        │ changes/seen {ids}                    │            │
        │ changes/dismiss {ids}  ◄───────── seen ids      bar {ids, text, key}
                                                │            │
   list DOM: IntersectionObserver on strips ───►visible     <FailureBar> above <Footer>
```

- **On screen** (R122) is the strip's own box intersecting the list's scroll viewport by at least half (`IntersectionObserver`, root = the list). A failure whose row is not in the rendered list (filtered out, search, a Deleted row under All), is in a collapsed group (`display: none`) or is scrolled away is off screen. A rendered strip whose observer has not answered yet is neither on nor off screen: it earns no bar and no mark, so a visible failure never flashes a bar.
- **Owed to the bar** = `failed`, not `seen`, alias still cached, no request in flight and no local dismissal for it, off screen. **Dwelling** = the same but on screen: each such id has a 9 s timer that runs only while it stays on screen; when it fires the popup sends `changes/seen` for it. Leaving the screen, unmounting or closing the popup cancels the timer and the record stays unseen (it shows again on the next open).
- **Reopen** (R121): once, when the records have loaded, the popup hides and dismisses every `failed` + `seen` record (the existing `changes/dismiss`). **View change** (R128) dismisses every `failed` record except the ones the bar currently owes (the event carries them as `keep`), so typing in the search never swallows a failure that is only in the bar, and nothing depends on how fast a seen mark arrives.
- **Fade** (R125): `buildListView` reports `leavingIds` (held rows that no longer match the filter or search). The list fades a leaving row that has no strip, no Undo bar and no open confirm. `animationend` on the row releases it from `held`.

## File structure

| File                                                                                                               | Change                                                                                              |
| ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `src/core/changes/types.ts`                                                                                        | `ChangeRecord.seen?: true`                                                                          |
| `src/core/changes/service.ts`                                                                                      | `markSeen(ids)`                                                                                     |
| `src/core/changes/notice.ts` (+ test)                                                                              | new: `failureNotices`, `FailureBar`                                                                 |
| `src/core/changes/rows.ts`                                                                                         | `outlined`, events `popupOpened`, `showRow`, `released`; `viewChanged` dismisses seen failures only |
| `src/core/list/view.ts`                                                                                            | `ListView.leavingIds`                                                                               |
| `src/core/platform.ts`                                                                                             | `ChangeCommands.markSeen`                                                                           |
| `src/shell/extension/messages.ts`, `platform.ts`, `src/entrypoints/background.ts`, `src/shell/preview/platform.ts` | the `changes/seen` message end to end                                                               |
| `src/ui/components/AliasRow.tsx`, `.css`                                                                           | `leaving`, `onFadeEnd`, `row.outlined`, the P21 (a) focus effect                                    |
| `src/ui/components/AliasList.tsx`                                                                                  | fade wiring, pointer restart, strip visibility reporting                                            |
| `src/ui/restartAnimation.ts` (+ test)                                                                              | new: `restartAnimations`                                                                            |
| `src/ui/components/FailureBar.tsx`, `.css` (+ browser test)                                                        | new                                                                                                 |
| `src/ui/hooks/useFailureNotices.ts`                                                                                | new: notices, seen marks, bar close                                                                 |
| `src/ui/hooks/useRowActions.ts`, `useListView.ts`                                                                  | `popupOpened`, `showRow`, `onFadeEnd`; `showAll`                                                    |
| `src/ui/App.tsx`, `src/ui/icons.tsx`, `src/ui/styles/tokens.css`                                                   | the bar, the eye icon, the outline token                                                            |
| `src/ui/App.browser.test.tsx`                                                                                      | new: the popup wiring end to end on a memory platform                                               |
| `spikes/e2e_popup_actions.py`                                                                                      | new groups (R126)                                                                                   |
| `docs/decisions.md`, `design/handoff.md`, this plan                                                                | records, "As built"                                                                                 |

## Tasks

### Task 1: The `seen` flag end to end

**Files:** Modify `src/core/changes/types.ts`, `src/core/changes/service.ts`, `src/core/platform.ts`, `src/shell/extension/messages.ts`, `src/shell/extension/platform.ts`, `src/entrypoints/background.ts`, `src/shell/preview/platform.ts`; tests `src/core/changes/service.test.ts`, `src/core/changes/reconcile.test.ts`, `src/shell/extension/messages.test.ts`, `src/shell/preview/platform.test.ts`.

**Interfaces:**

- Produces: `ChangeRecord.seen?: true`; `ChangeService.markSeen(ids: readonly string[]): Promise<void>`; `ChangeCommands.markSeen(ids: readonly string[]): Promise<void>`; `isSeenMessage(value: unknown): value is SeenMessage` with `SeenMessage = { type: 'changes/seen'; ids: string[] }`; `sendSeenMessage(ids)`.

- [ ] **Step 1: Failing tests.** In `service.test.ts`: `markSeen` sets `seen: true` on a `failed` record and keeps `kind`, `patch`, `status` and `at`; leaves a `pending` record and an unknown id untouched; writes nothing when nothing changes; a later `apply` for the same alias writes a fresh record without `seen`; a rejecting store does not throw. In `reconcile.test.ts`: a `failed` record that stays keeps `seen`; a dead page's `pending` record that becomes `failed` has no `seen`. In `messages.test.ts`: `isSeenMessage` accepts `{ type: 'changes/seen', ids: ['a'] }` and rejects extra keys, a non-array, an empty id and a non-string id (mirror the `isDismissMessage` cases). In `platform.test.ts` (preview): `markSeen` sets the flag on failed records only.
- [ ] **Step 2: Run** `pnpm test -- src/core/changes src/shell` and see the new tests fail.
- [ ] **Step 3: Implement.** `markSeen` runs under the lock in `service.ts`, reads the records, sets `seen: true` on each `failed` record in `ids` that lacks it, and calls `store.set` only if something changed; never throws. `background.ts` handles `isSeenMessage` like `isDismissMessage` (`ready.then(() => changes.markSeen(message.ids))`, reply `undefined`). The extension platform's `changes.markSeen` calls `sendSeenMessage`; the preview platform does the same edit under its `edit` queue.
- [ ] **Step 4: Run** `pnpm check`; all green.
- [ ] **Step 5: Commit** "Add the seen flag to failed change records".

### Task 2: `failureNotices` (pure)

**Files:** Create `src/core/changes/notice.ts`, `src/core/changes/notice.test.ts`.

**Interfaces:**

- Consumes: `ChangeRecords`, `failureText(kind)` (`wording.ts`), `MaskedEmail`.
- Produces:

```ts
export interface FailureBar {
  ids: readonly string[];
  text: string;
  key: string;
}
export interface FailureNotices {
  bar: FailureBar | null;
  /** Unseen failures whose strip is on screen: each starts its dwell timer (O43). */
  onScreen: readonly string[];
}
export function failureNotices(input: {
  records: ChangeRecords;
  aliases: readonly MaskedEmail[];
  /** Strip hidden locally or a request in flight (rows hook): never owed. */
  ignore: ReadonlySet<string>;
  /** Ids whose strip is in the list's DOM (in a rendered row of the view). */
  rendered: ReadonlySet<string>;
  /** IntersectionObserver answers; an id that is absent has not been answered. */
  visible: ReadonlyMap<string, boolean>;
}): FailureNotices;
```

- [ ] **Step 1: Failing tests** (names and assertions): `a seen record is never owed`; `a pending record is ignored`; `a record whose alias is not cached is dropped` (Review Focus 1); `an ignored id is dropped`; `a rendered id with visibility true goes to onScreen and not to the bar`; `a rendered id with visibility false goes to the bar`; `a rendered id with no answer yet goes to neither` (no flash); `an id that is not rendered goes to the bar`; `one owed failure reads "Couldn’t restore github.x7p2q"` (local part of `github.x7p2q@fastmail.com`); `two read "2 changes didn’t save"`; `ids are ordered by at, then id`; `key changes when an id or its at changes`; `no owed failure gives bar null`; `a record without the seen field counts as unseen` (Review Focus 4).
- [ ] **Step 2: Run** `pnpm test -- src/core/changes/notice` and see it fail.
- [ ] **Step 3: Implement** `failureNotices` as above; `key` is the ordered `id@at` list joined with `|`. Only iterate `records` (usually empty), never the alias list except one lookup per failed id.
- [ ] **Step 4: Run** `pnpm check`; green.
- [ ] **Step 5: Commit** "Add the pure failure notice rule".

### Task 3: Reducer events: reopen sweep, Show, release, outline

**Files:** Modify `src/core/changes/rows.ts`, `src/core/changes/rows.test.ts`.

**Interfaces:**

- Produces: `RowsState.outlined: string | null` (initial `null`); events `{ type: 'popupOpened' }`, `{ type: 'showRow'; id: string }`, `{ type: 'released'; id: string }`.
- Rules the tests pin: `popupOpened` sets `hidden` to the ids of every `failed` + `seen` record in `context.records` (merged with the existing `hidden`) and returns the same ids in `dismiss`; nothing else changes; with none it returns the same state object. `showRow` returns `held: [id]`, `undo: {}`, `confirmId: null`, `outlined: id`, keeps `hidden` and `overlay`, and sends no request and no dismiss. `released` removes the id from `held` (same state object if absent). `viewChanged` carries `keep: readonly string[]` (the ids the bar owes) and returns in `dismiss` the ids of every `failed` record that is neither already `hidden` nor in `keep`; it clears `outlined`. `rowUsed`, `dismissFailure` and `send` for the outlined id clear `outlined`.

- [ ] **Step 1: Failing tests** for each rule above, plus `viewChanged leaves a kept id alone`, `viewChanged dismisses an unseen failed record that is not kept` and `popupOpened leaves an unseen failed record alone` (Review Focus 3 and 4).
- [ ] **Step 2: Run** `pnpm test -- src/core/changes/rows` and see them fail.
- [ ] **Step 3: Implement** in `rows.ts`; `initialRows()` gains `outlined: null`. Update the existing `viewChanged` tests that expected every failed id.
- [ ] **Step 4: Run** `pnpm check`; green.
- [ ] **Step 5: Commit** "Add the reopen sweep, Show and release events to the rows reducer".

### Task 4: `leavingIds` in the list view

**Files:** Modify `src/core/list/view.ts`, `src/core/list/view.test.ts`.

**Interfaces:** Produces `ListView.leavingIds: ReadonlySet<string>`: the ids of held rows that are in a group or in Results although they match neither the filter nor (in results mode) the query. The Just created row is never leaving.

- [ ] **Step 1: Failing tests:** `a held row that no longer matches the filter is leaving`; `a held row that still matches is not`; `in results mode a held row that fails the query is leaving`; `an unheld row never appears in leavingIds`; `the Just created row is not leaving`; `counts still exclude held-only rows` (existing, keep).
- [ ] **Step 2: Run** `pnpm test -- src/core/list/view` and see them fail.
- [ ] **Step 3: Implement** inside the two existing loops (`buildResults` and the group loop); no extra pass over the aliases.
- [ ] **Step 4: Run** `pnpm check`; green.
- [ ] **Step 5: Commit** "Report which held rows are leaving the view".

### Task 5: The row fade

**Files:** Create `src/ui/restartAnimation.ts` and `restartAnimation.browser.test.tsx`; modify `src/ui/components/AliasRow.tsx`, `AliasRow.css`, `AliasList.tsx`, `src/ui/hooks/useRowActions.ts`; tests `AliasRow.browser.test.tsx`, `src/ui/hooks/useRowActions.browser.test.tsx`.

**Interfaces:**

- Consumes: `ListView.leavingIds` (Task 4), reducer `released` (Task 3).
- Produces: `AliasRow` prop `leaving: boolean`; `RowActions.onFadeEnd(id: string): void`; `RowActionsModel` unchanged except `actions.onFadeEnd`.

Behaviour (R125): `AliasList` passes `leaving = view.leavingIds.has(id) && !row.undo && !row.confirming && row.failure === null`. A leaving row has `data-leaving="true"`; CSS `animation: row-fade var(--t-row-fade) ease-in forwards` with keyframes `0%, 40% { opacity: 1 } 100% { opacity: 0 }`; `.alias-row[data-leaving='true']:has(:focus-visible) { animation: none; opacity: 1 }`; under `prefers-reduced-motion` the same keyframes run for `0.01s` after a `1.5s` delay (`animation-duration` and `animation-delay` overrides). `onAnimationEnd` on the `li` calls `actions.onFadeEnd(alias.id)` only when `event.target === event.currentTarget` and `event.animationName === 'row-fade'`. `AliasList` wraps `onFadeEnd` exactly as it wraps `onUndoExpired` (move focus to the neighbouring copy target first, via the shared `focusNeighbour`). A delegated `onMouseMove` on the list restarts the leaving row under the pointer (not hover: a resting pointer does not restart) with the new helper `restartAnimations(element: Element, animationName: string): void` in `src/ui/restartAnimation.ts` (`element.getAnimations()` filtered to `instanceof CSSAnimation && animationName` equal, each `currentTime = 0`; a transition is never touched). It gets its own small browser test.

- [ ] **Step 1: Failing tests.** `AliasRow.browser.test`: `a leaving row has data-leaving and runs the row-fade animation`; `a row that is not leaving has no animation`; `animationend on the row calls onFadeEnd with its id`; `a focus-visible element inside a leaving row stops the animation`. `useRowActions.browser.test` (with `--t-row-fade` set to 80 ms on the container): `disabling a row under the Active filter keeps it, then removes it after the fade, and the counts update at once`; `a mousemove over the leaving row restarts its animation (currentTime goes back below 40 ms)`; `a failed change cancels the fade and shows the strip` (Review Focus 5); `a row with an Undo bar or an open confirm does not fade`; `focus inside a fading row moves to the next row's copy target when it is removed`.
- [ ] **Step 2: Run** `pnpm test:ui` (first run: `pnpm browsers:install` if Firefox is missing) and see them fail.
- [ ] **Step 3: Implement** as above; `useRowActions` exposes `onFadeEnd` that dispatches `{ type: 'released', id }`.
- [ ] **Step 4: Run** `pnpm check && pnpm test:ui`; green.
- [ ] **Step 5: Commit** "Fade a changed row that no longer matches the view".

### Task 6: The failure bar component

**Files:** Create `src/ui/components/FailureBar.tsx`, `FailureBar.css`, `FailureBar.browser.test.tsx`; modify `src/ui/icons.tsx` (add `EyeIcon`).

**Interfaces:** Produces `FailureBar({ text, title, onShow, onClose })` (props: the line's text, its hover explanation, and two handlers). First read the prototype's Popup footer `.bar` (scratch unpack) and the existing `Footer.css`; mirror its layout (30 px minimum height, `--danger-surface` background, `--danger-border` top border, warning icon, ellipsised text, "Show" with an eye icon, a quiet × at the right) and copy no markup.

Behaviour (R123): a `role="alert"` container; the whole text line plus "Show" is one `<button>` with `title`; the × is a second button named "Dismiss message" (title "Dismiss"). `animation: failure-bar-fade var(--t-failure-bar) linear forwards` with keyframes `0%, 88% { opacity: 1 } 100% { opacity: 0 }`; `:has(:focus-visible)` gives `animation: none; opacity: 1`; reduced motion: `0.01s` after a `var(--t-failure-bar)` delay. `onAnimationEnd` (container, `animationName === 'failure-bar-fade'`) calls `onClose`, as does ×. A `mousemove` on the bar restarts its animation with Task 5's `restartAnimations`.

- [ ] **Step 1: Failing tests:** `shows the text, Show and the dismiss button`; `the whole line is one button named by its text and Show`; `Show calls onShow, × calls onClose`; `animationend calls onClose` (token overridden to 80 ms); `a mousemove restarts the animation, a resting pointer does not`; `a keyboard-focused bar does not expire` (focus-visible via `userEvent.tab`); `the title is on the line button`.
- [ ] **Step 2: Run** `pnpm test:ui -- FailureBar`; fail.
- [ ] **Step 3: Implement** the component and the CSS.
- [ ] **Step 4: Run** `pnpm check && pnpm test:ui`; green.
- [ ] **Step 5: Commit** "Add the failure bar component".

### Task 7: Visibility, notices and the bar in the popup

**Files:** Create `src/ui/hooks/useFailureNotices.ts`, `src/ui/App.browser.test.tsx`; modify `src/ui/components/AliasList.tsx`, `src/ui/hooks/useRowActions.ts`, `src/ui/App.tsx`, `src/ui/App.css`.

**Interfaces:**

- `RowActionsModel` gains `suppressed: ReadonlySet<string>` (ids in `hidden` or with an overlay entry) and `rowState(id).failure` stays the single source of "a strip shows".
- `AliasList` gains `onStripVisibility(visible: ReadonlyMap<string, boolean>): void`: one `IntersectionObserver` (root: the list's scroll element, threshold `[0, 0.5]`, visible = `isIntersecting && intersectionRatio >= 0.5`) over the `.failure-strip` of each row whose `rowState(id).failure !== null`; re-created when the set of strip ids changes; it reports a fresh empty map first, then fills in as the observer answers, and an empty map on unmount. Strips are found by `[data-alias-id] .failure-strip`.
- `useFailureNotices({ aliases, records, suppressed, view, rowState, visible, active })` returns `{ bar: FailureBar | null; onBarClose(): void }` and sets `rows.keepRef.current = bar?.ids ?? []`, which `useRowActions.onViewChange` passes as `keep` (`RowActionsModel.keepRef: { current: readonly string[] }`). `rendered` = ids of the view's rows with `rowState(id).failure !== null`, computed only when some record is `failed`. Effects: for each id in `notices.onScreen` a `setTimeout(seenAfterMs)` (parameter, default `SEEN_AFTER_MS` = 9 000 exported from `notice.ts`) that calls `changes.markSeen([id])`, cancelled when the id leaves `onScreen` or the popup unmounts, and not restarted while its `id@at` is unchanged; `onBarClose` calls `markSeen(bar.ids)` and remembers `bar.key` so the bar is gone at once; `active` is false in Settings (no bar). A changed `key` shows the bar again.
- `App` renders `<FailureBar>` between `<main>` and `<Footer>` while `bar !== null`; text from `bar.text`; `title` "Fastmail didn’t accept the change. Show it to try again." (R123). `onShow` is wired in Task 8 (a no-op here is allowed but the test below must not rely on it).

- [ ] **Step 1: Failing tests** in `App.browser.test.tsx` (a memory platform as in `useRowActions.browser.test.tsx`, seeded connection, aliases, sort prefs, `changes`): `a failed record for a row under a collapsed group gives the bar "Couldn’t disable github.x7p2q"`; `a failed record for a row on screen gives no bar and is marked seen only after seenAfterMs (platform.changes.markSeen is not called before, then called with its id)`; `a strip that leaves the screen before seenAfterMs is not marked seen`; `a failed record for a row scrolled out of the list gives a bar and no dwell timer until it is scrolled into view` (list made 40 rows tall; scroll it); `a failed Restore for a Deleted row under All gives the bar`; `two off-screen failures read "2 changes didn’t save"`; `closing the bar with × marks its ids seen and hides it`; `the bar ending (token 80 ms) marks its ids seen`; `a changed set of failures shows the bar again with the new text`; `no bar in Settings, and the bar is there after Back` (Review Focus 5).
- [ ] **Step 2: Run** `pnpm test:ui -- App`; fail.
- [ ] **Step 3: Implement** as described. `App.css`: `.popup__main` keeps `flex: 1; min-height: 0`; the bar is `flex: none`.
- [ ] **Step 4: Run** `pnpm check && pnpm test:ui`; green.
- [ ] **Step 5: Commit** "Show the failure bar for a failure that is not on screen".

### Task 8: Show

**Files:** Modify `src/ui/hooks/useListView.ts`, `src/ui/hooks/useRowActions.ts`, `src/ui/components/AliasRow.tsx`, `AliasRow.css`, `AliasList.tsx`, `src/ui/App.tsx`, `src/ui/styles/tokens.css`; tests `App.browser.test.tsx`, `AliasRow.browser.test.tsx`.

**Interfaces:**

- `ListViewModel.showAll(): void`: filter `all`, query `''`, both groups open, no expanded row, Just created released; it does not call `onViewChange` (so failed records survive).
- `RowActionsModel.showRow(id: string): void` dispatches `{ type: 'showRow', id }`.
- `RowState.outlined: boolean` (interned key gains it). `AliasRow` sets `data-outlined`; CSS box-shadow `var(--row-outline)` (new token `0 0 0 2px rgb(36 80 211 / 0.45)`, the prototype's value, as a token); an effect on `row.outlined` becoming true calls `scrollIntoView({ block: 'nearest' })` (instant) on the `li` and focuses its `.failure-strip__retry` if present, else its copy target.
- `App`: `onShow` = `const [first] = bar.ids; rows.showRow(first); list.showAll();` (R124).

- [ ] **Step 1: Failing tests:** `Show clears the filter and the search, opens both groups and outlines the row with its strip` (start with filter Deleted, a search, both groups collapsed); `Show leaves every failed record in storage`; `Show scrolls the row into view and focuses its Retry`; `with two failures Show reveals the oldest and the bar then reads for the other one with a fresh timer` (Review Focus 2); `using the row, a view change or dismissing its strip removes the outline`; `the outline is the token's ring`.
- [ ] **Step 2: Run** `pnpm test:ui`; fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm check && pnpm test:ui`; green.
- [ ] **Step 5: Commit** "Add Show to the failure bar".

### Task 9: The reopen rule and the view change

**Files:** Modify `src/ui/hooks/useRowActions.ts`, `src/ui/App.tsx`; tests `App.browser.test.tsx`, `useRowActions.browser.test.tsx`.

**Interfaces:** `useRowActions({ aliases, records, recordsLoaded })`: a layout effect dispatches `{ type: 'popupOpened' }` once, in the commit where `recordsLoaded` first becomes true, so a seen strip never paints; `App` passes `changesLoaded`. `onViewChange` dispatches `{ type: 'viewChanged', keep: keepRef.current }`.

- [ ] **Step 1: Failing tests:** `opening with a failed and seen record hides its strip at once and dismisses it (changes.dismiss called once with its id)`; `opening with a failed and unseen record shows its strip and does not dismiss it`; `a record that is unseen and off screen gives the bar on open with a fresh timer` (Review Focus 3); `changing the filter dismisses a failed record whose strip was showing and keeps the one the bar owes, whose bar stays`; `a second open of the same stored records (render again on the same store) after the first open's dwell timer (seenAfterMs 50 ms) fired shows no strip and no bar`; `a second open after the popup was closed before the dwell timer fired shows the strip again`.
- [ ] **Step 2: Run** `pnpm test:ui`; fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm check && pnpm test:ui`; green.
- [ ] **Step 5: Commit** "Dismiss a seen failure when the popup is reopened".

### Task 10: P21 (a), focus after a failed delete

**Files:** Modify `src/ui/components/AliasRow.tsx`; test `AliasRow.browser.test.tsx` and `useRowActions.browser.test.tsx`.

Rule (R127): when a row stops showing the Undo bar while it stays in the list, and focus is on `body` (or nothing), focus goes to the row's copy target; if focus is on another element it stays. Pressing Undo keeps its own handling (`focusAfter = 'copy'`).

- [ ] **Step 1: Failing tests:** `a delete that fails while focus is on Undo moves focus to the row's copy target`; `the same failure while focus is in the search field leaves it there`.
- [ ] **Step 2: Run** `pnpm test:ui`; fail.
- [ ] **Step 3: Implement** with a `previousUndo` ref and the existing post-render effect (about six lines).
- [ ] **Step 4: Run** `pnpm check && pnpm test:ui`; green.
- [ ] **Step 5: Commit** "Return focus to the row when a failed delete removes the Undo bar".

### Task 11: e2e in the real popup (fast checks only)

**Files:** Modify `spikes/e2e_popup_actions.py` (new groups, R126; no new copy of the helpers).

No check waits for a timer to run out (O44): the fade, the 9 s bar and the 9 s dwell are covered by the UI tests with the tokens and `seenAfterMs` shortened, and have no real-popup test. New groups against the fake Fastmail, with real pointer input (R98): `bar-closed` (a failed Restore with the popup closed, reopen: the bar "Couldn’t restore …" shows, Show opens the row with its strip and outline, Retry succeeds); `bar-close` (× closes the bar, and the record in storage gains `seen`); `seen-reopen` (a `failed` + `seen` record seeded into storage with the existing `storage_set` helper: on open there is no strip and no bar, and the record is gone from storage); `unseen-reopen` (a `failed` record without `seen`, row on screen: the strip shows on open and the record is still in storage). Esc stays out (P15).

- [ ] **Step 1: Add the groups** and run `pnpm build && python3 -I spikes/e2e_popup_actions.py <empty-dir> .output/firefox-mv3`.
- [ ] **Step 2:** Expected: every new check PASS; the step 5 groups still 83 PASS, 0 FAIL; run the three other e2e scripts once and report their PASS/FAIL/SKIP counts.
- [ ] **Step 3: Commit** "Add the failure bar checks to the actions e2e".

### Task 12: Documentation, sizes and wrap-up

**Files:** Modify `docs/decisions.md`, `design/handoff.md`, this plan.

- [ ] **Step 1:** Re-read O41–O45 and R121–R128 against the built code and correct them where the build differed (rulings that changed get "Amended by").
- [ ] **Step 2: Handoff.** §7: replace the step 5 sentence about stored strips with the seen rule (O41); §12: a new "Open conflicts from step 6" list (what differs from the prototype: scroll-away detection, the seen flag and its 9 s dwell, Show's focus, the fade of a dismissed strip's row); §20: "Open questions after step 6" with the live-account check (P19, P6), popup open time (O40), P21 (b) and (c), Esc (P15) and the designer sign-off.
- [ ] **Step 3: Sizes and open time.** `pnpm build` (popup, `storage`, `background.js`, lazy chunks) and `spikes/e2e_popup_list.py` 500-alias open time, interleaved against the step 5 merge `458543c`, three pairs; report both, fix nothing (O40, R127).
- [ ] **Step 4:** Fill "As built" and "Known limitations" in this plan; move P18 (1) (2) and P21 (a) to closed in `docs/decisions.md`.
- [ ] **Step 5:** `pnpm check`, `pnpm test:ui` three times, `pnpm lint:ext`. Commit "Document step 6".

## Flaws in the brief and the design that I am carrying, not hiding

- **A strip needs 9 s on screen to count as seen** (O43). A popup closed sooner shows the failure again on the next open; the cost is a strip that can outlive what the user has read. The handoff's "reopen dismisses the strip" now applies to a strip that has had its 9 s.
- **A fast view change** dismisses a failure whose strip the user has just seen, whatever the timer says (R128); only what the bar owes survives it.
- **One record per alias stays.** A later change for the same alias still replaces a failed record (P21 c). The stale Undo bar (P21 b) stays too (O42).
- **A lost `changes/seen` fails safe:** the record stays unseen, so the strip or bar can come back once more on the next open. Nothing is lost.
- **The strip rule leans on the observer.** `display: none` (collapsed group) and a missing row both read "not on screen"; a strip half covered by the failure bar itself counts as on screen only at 50 %.
- **The fade, the bar timer and the dwell timer have no real-popup test** (O44): only UI tests with shortened tokens. A real pointer's effect on the fade restart is unchecked in the real popup.
- **The popup open time** may grow again (O40): this step adds one pass over `records` and a strip lookup, measured and reported, not fixed.
- **Unverified against live Fastmail:** unchanged (P19, P6); a failure that is a real `notUpdated` from Fastmail is still only simulated.

## Open items carried (not for this step)

P15 (Esc in a headed Firefox), P19 and P6 (the owner's live check), P17, P20 (O40), O8 and O9, designer sign-off on §12 (steps 3 to 6), P16 candidates, step 7 (site icons), step 8 (accessibility; P21 b and c stay parked).

## Execution

Subagent-driven development with Sonnet subagents, as in step 5: a fresh implementer per task, a task reviewer, scoped re-reviews, a whole-branch final review; ledger in `.superpowers/sdd/step-6-failure-bar/`. Implementation branch `step-6-failure-bar` cut from this plan branch after approval. Every ruling goes into `docs/decisions.md` before the ledger is cleaned up.

## As built

Everything in the Goal works. A failure whose row is not on screen gets a red bar above the footer with "Show"; a changed row that no longer matches the view fades out and leaves; a failure strip counts as seen after 9 s on screen and a reopened popup removes the strips it has already shown. Where this section and the plan above differ, this section describes the code.

**Core (pure, each with a colocated test).** `src/core/changes/types.ts` (`ChangeRecord.seen?: true`) and `service.ts` (`markSeen`, under the lock, only `failed` records). New `src/core/changes/notice.ts` (`failureNotices`, `FailureBar`, `FailureNotices`, `SEEN_AFTER_MS`). `src/core/changes/rows.ts` gained `outlined` and the events `popupOpened`, `showRow` and `released`, and `viewChanged` carries `keep`. `src/core/list/view.ts` reports `leavingIds`. `src/core/platform.ts` gained `ChangeCommands.markSeen`.

**Shell and background.** `src/shell/extension/messages.ts` (`SeenMessage`, `isSeenMessage`, `sendSeenMessage`), `src/shell/extension/platform.ts`, `src/entrypoints/background.ts` (the `changes/seen` message, handled like `changes/dismiss`) and the preview platform (`src/shell/preview/platform.ts`). No new permission, no new dependency.

**Popup.** New `src/ui/hooks/useFailureNotices.ts` (the bar, the dwell timers, `markSeen`), `src/ui/components/FailureBar.tsx` and `.css`, `src/ui/restartAnimation.ts` (`restartAnimations`, shared by the fade and the bar) and `EyeIcon` in `icons.tsx`. Changed: `AliasList.tsx` (the strip observer, the fade's `onFadeEnd` with focus moved first, the pointer restart), `AliasRow.tsx` and `.css` (`leaving`, `data-outlined`, the Show effect, the P21 (a) focus effect), `useRowActions.ts` (`recordsLoaded` and the `popupOpened` layout effect, `suppressed`, `keepRef`, `showRow`, `onFadeEnd`), `useListView.ts` (`showAll`), `App.tsx` and `tokens.css`. The popup wiring is tested end to end in `src/ui/App.browser.test.tsx` on a memory platform.

**e2e.** Four new groups in `spikes/e2e_popup_actions.py`, no new script: `bar-closed`, `bar-close`, `seen-reopen` and `unseen-reopen` (R126, O44). No check waits for a timer.

**Commits** (`git log --oneline 7e0cebd..d2f6778`):

| Task                                            | Commit(s)                                                                                                                                                                                                                                       |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. The `seen` flag end to end                   | b2e3be6 Add the seen flag to failed change records                                                                                                                                                                                              |
| 2. `failureNotices`                             | 43fa600 Add the pure failure notice rule                                                                                                                                                                                                        |
| 3. Reducer events                               | e2582be Add the reopen sweep, Show and release events to the rows reducer                                                                                                                                                                       |
| 4. `leavingIds`                                 | 7eb7ead Report which held rows are leaving the view                                                                                                                                                                                             |
| 5. The row fade                                 | 1b29417 Fade a changed row that no longer matches the view                                                                                                                                                                                      |
| 6. The failure bar component                    | fc33829 Add the failure bar component                                                                                                                                                                                                           |
| 7. Visibility, notices and the bar in the popup | deeb484 Report which failure strips are on screen and the ids the bar owes; 2ad2087 Show the failure bar for a failure that is not on screen; 9df2664 Keep a strip's visibility answer when the observer is re-created (the review's fix round) |
| 8. Show                                         | ca0d8a2 Add Show to the failure bar                                                                                                                                                                                                             |
| 9. The reopen rule and the view change          | d5447a0 Dismiss a seen failure when the popup is reopened                                                                                                                                                                                       |
| 10. P21 (a), focus after a failed delete        | ccd2b9b Return focus to the row when a failed delete removes the Undo bar                                                                                                                                                                       |
| 11. e2e                                         | 05002f0 Add the failure bar checks to the actions e2e; d2f6778 Check that Show clears a set filter and search (the review's fix round)                                                                                                          |
| 12. Documentation, sizes                        | Document step 6 (the decisions log, the handoff and this plan)                                                                                                                                                                                  |

**Differences from the plan.**

- The observer's answers for strips that stay in the DOM survive an observer re-creation (R131). The plan's "reports a fresh empty map first" would have dropped a showing bar and restarted its 9 s whenever another strip appeared or went; `AliasList` now keeps an answer per strip element and publishes the kept ones first. An empty map is published only when the list unmounts.
- The unseen on-screen ids are `FailureNotices.onScreen` (the plan was renamed to it before Task 2).
- `App` takes a test-only `seenAfterMs` prop (default 9 s), passed to `useFailureNotices`, so the UI tests need not wait 9 s.
- `viewChanged.keep` is required: Task 3 made `useRowActions.onViewChange` pass `keep: []` so it typechecked, and Task 7 replaced it with the bar's ids from `keepRef`. The event also skips a record whose strip is already hidden (R128).
- Show sends no `markSeen` for its target (R130); the target's strip counts through the normal 9 s dwell. R121's "followed with Show" is amended.
- Show focuses the strip's Retry, or the row's copy target if it has no strip (R124).
- A held Just created row in results mode fades like any other row (R129).
- Five tokens were added, not two: `--failure-bar-height`, `--row-outline`, `--t-row-fade-reduced`, `--t-row-fade-delay` and `--t-failure-bar-reduced` (R133).
- The e2e is four groups and 17 new checks (R126); the three other e2e scripts were run once (below).
- The edge of the P21 (a) rule that a bar expiring while the row stays and focus is on `body` is unreachable and not handled (R132).

**Sizes** (`pnpm build`, no new dependency, no new permission). Popup chunk 508.09 kB, `storage` chunk 8.97 kB, `background.js` 10.44 kB, lazy `platform` chunk 6.03 kB, popup CSS 32.83 kB. Against step 5's figures (502.06 / 8.68 / 10.02 / 5.81 kB) that is +6.03 / +0.29 / +0.42 / +0.22 kB. The popup loads 517.06 kB (popup plus `storage`), against 510.74 kB at step 5 (+6.32 kB). `pnpm lint:ext`: 0 errors, the two known React `innerHTML` warnings only.

**Open time** (R134). `spikes/e2e_popup_list.py`, 500 aliases, median first paint of the real popup, interleaved against a build of the step 5 merge `458543c`, three pairs: 107/105, 100/110 and 107/110 ms for `458543c` / step 6 (means 104.7 and 108.3 ms). The pairs differ in sign (-2, +10, +3 ms), so step 6 adds about 4 ms on average over three pairs (one pair +10 ms), indistinguishable from noise; the open time stays over the 100 ms target (P20, O40). Measured, not fixed.

**Checks at the end.** `pnpm check`: 1009 core tests (939 at the end of step 5), typecheck, lint and format clean. `pnpm test:ui`: 282 tests (220 at the end of step 5), green three times. `pnpm lint:ext` as above. e2e at the final build: `e2e_popup_actions.py` 100 PASS, 0 FAIL, 0 SKIP (83 before this step). The other scripts, run at Task 11: `e2e_popup_create.py` 149 PASS, 0 FAIL, 1 SKIP; `e2e_popup_list.py` 71 PASS, 1 FAIL (the 500-alias open time, R120, R134), 2 SKIP (it gave the same counts in all six open-time runs); `e2e_popup_token.py` aborted in Task 11 and passed twice at the end (P22). The SKIPs are the scripts' own.

## Known limitations

Carried from the plan's "Flaws" list and still true:

- A strip needs 9 s on screen to count as seen (O43): a popup closed sooner shows the failure again on the next open, and a strip can outlive what the user has read. A lost `changes/seen` fails safe the same way.
- A fast view change dismisses a failure whose strip the user has just seen, whatever the timer says; only what the bar owes survives it (R128). A failure the bar was not owing at that moment can be removed by a view change (R128): in the window before the observer has answered for a strip just rendered, and after the bar was closed with × (the view cannot change in Settings).
- One record per alias stays: a later change for the same alias replaces a failed record (P21 c), and the stale Undo bar after a failed delete that lands later stays (P21 b, O42).
- The strip rule leans on the observer: `display: none` (a collapsed group) and a missing row both read "not on screen", and a strip half covered by the failure bar itself counts as on screen only at 50 % (R122). A kept answer can be stale until the observer reports again (R131).
- The fade, the 9 s bar and the 9 s dwell have no real-popup test (O44, P23): UI tests with shortened tokens only. A real pointer's effect on the fade restart is unchecked in the real popup, and a real Esc is still unchecked (P15).
- The popup open time is over the 100 ms target and was measured, not fixed (O40, P20, R134).
- Unverified against live Fastmail: a failure that is a real `notUpdated` is still only simulated (P19, P6).

New from the build:

- Show sends no seen mark, so a popup closed within 9 s of Show shows the failure again (R130). A held Just created row fades under a non-matching search (R129).
- `spikes/e2e_popup_token.py` aborted once in Task 11 at its line 48 with "Unable to locate element: .settings__status output". The selector is not stale (Settings still renders an `<output>` there) and two reruns on the final build passed, so the cause is not found and it is not shown to be a step 6 regression (P22).
- The e2e infers "failed in storage" with the popup closed (the fake answered, plus 0.6 s), because storage cannot be read with the popup closed; check 9e cannot prove a seen strip never paints; the `seen-reopen` seed is not asserted before use.
- The UI tests have timing margins that could flake on a slow machine: the "strip appearing elsewhere" test's 1.5 s dwell against a click, the two-failure test's 500 ms wall clock, and a scroll-out test (about 1.6 s fixed sleep) that may pass vacuously. The "leaves focus in the search field" test asserts once, and `failDelete` does not stub the Undo window.
- Untested edges: the reduced-motion override and the 40 % hold of the fade, a neighbour that receives focus after a fade being itself leaving, a strip removed while the bar shows (the Retry case), and an outlined row that remounts and takes focus once more.
- `AliasRow` finds Retry through the class `.failure-strip__retry` (a coupling to `FailureStrip`); the `markSeen` loop is duplicated between the core service and the preview platform (as `dismiss` is); `FailureBar.css` has one magic `4px` in `calc(var(--failure-bar-height) - 4px)`.
- `design/handoff.md` §12 "Open conflicts from step 6" awaits the designer.
- Closing the failure bar with × leaves keyboard focus on the page body (the bar cannot expire under keyboard focus, so × is the only way a keyboard user closes it); a step 8 item (P24).
- After the open sweep a quick view change can repaint a seen strip for a frame or two until the background removes the record: R121's "a seen strip never paints" holds only until the first view change (P24).
- `changes/seen` identifies a record by alias id, not `id@at`, so a `markSeen` sent just before a retry fails again could mark the fresh record seen (a window of milliseconds; the dwell timers are cancelled on retry) (P24).
