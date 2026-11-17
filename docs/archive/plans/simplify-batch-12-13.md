# Simplification batches 12 and 13: the row-action pipeline and shown-once failures

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give a pending change one model and replace the seen-handshake with O60's shown-once rule, with the guarantees still tested.

**Architecture:** Four tasks on branch `simplify-b12`, cut from `main`. Task 1 is the background (`src/core/changes/service.ts`). Task 2 is the popup's pure model in core (`rows.ts`, `display.ts`). Task 3 is the popup wiring. Task 4 is the e2e and the docs.

**Tech Stack:** TypeScript, React 19, Vitest (node and browser), Python e2e over Marionette.

**Spec:** `docs/plans/simplification-analysis.md` §3.6, §4 B1(a), §5.1, §5.4. `docs/decisions.md`: O33, O37, O54, O55, O58, O60, O61, R103 to R109, R113, R116, R119, R123 to R125.

## Remeasured on `c14b97a`

- **The latency gate (§3.6).** A throwaway script, not committed, used 500 aliases and real clicks. It timed a trusted click to the pending record reaching the popup's `storage.onChanged`.
  - Background awake: median 7 ms over 40 runs, p90 12 ms, with two outliers at 62 and 65 ms.
  - Background suspended (idle timeout lowered): median 18 ms over 11 runs, maximum 25 ms.
  - The e2e burst sends three clicks within 20 ms. They all landed before the first record did.
- **Why a minimal overlay stays, although the median passes.** Without the overlay, a second click on the same switch arrives before the record. It then reads the old state and asks for the same change again, so a fast double click leaves the switch flipped instead of back where it was. The overlay that stays is per-alias patches with no counter. Its entry is cleared when the call for its newest click returns. The owner chose it (O63).
- **Expected savings.** The analysis claimed about 500–550 production lines for §3.6 plus B1(a). Counted against the files, the cut is about 350–420 production lines and about 1,100–1,300 test lines:
  - `queues.ts` −74, `notice.ts` −72, `useFailureNotices.ts` −127;
  - the observer in `AliasList.tsx` −65;
  - `useRowActions.ts` about −65, `rows.ts` about −35;
  - the seen message and platform method about −15;
  - `display.ts` about +40, `AliasRow.tsx` about +8.

## Global Constraints

- Prefix every `pnpm`, `node` and `git commit` with `env -u NODE_OPTIONS`. Never use `--no-verify`. Each task runs `pnpm check` and `pnpm test:ui` and reports the production and test line deltas.
- **Behaviour.** There is no user-visible change beyond O60, plus one more: a change waiting behind another is now in storage, so a reopened popup shows it (this closes P18 item 3). The strip texts, the bar texts, focus (R109, R127), Show (R124), the fade (R125), held rows (R108), Undo (R107) and the confirm (R117, R119 (3)) stay as they are.
- **O60, as built.**
  - A failed record counts as shown in the first commit where the list view is up and the record is in storage. The popup copies the record and sends `changes/dismiss` for it at once.
  - The strip, the bar and Retry all read the copy.
  - A row in a collapsed group, a row the filter or search hides, and a Deleted row under All are not rendered, so they get the bar. A row scrolled out of view is rendered.
  - Settings shows nothing, so a failure that arrives there is shown and dismissed only after Back.
- **Tests (O56, O61).** Use node tables for logic. Browser tests are for wiring only. A deleted test is named in its task. A replacement keeps its `// Guarantee:` tag. Count `grep -rc 'Guarantee:' src` before and after each task; the count may go up but must not go down. Each task checks that the guarantee tests it touches still fail when their guarantee is broken (O31).
- **Out of scope:** P30 (B2–B4, B6), P32, P24 (a), the fade and Undo timers, and the icon and create services.
- Rulings follow O58. Each one is appended at the end of `docs/decisions.md` in the task that builds it.

## Review Focus

1. **A record written after its send, or a lost update.** A waiting request's merged record must be in storage before that request is sent. Each settle is one `store.set` under the lock.
2. **A failure lost before it is shown.** A failed record that arrives in Settings, before the records have loaded, or in a StrictMode double effect is still shown once and dismissed once.
3. **A strip that outlives its cause.** The copy goes when its change lands (the cache holds its patch), when a newer change for the alias is pending, or when its alias leaves the cache. A Retry that cannot be delivered brings the old strip back (R119 (2)).
4. **The bar is lost to typing.** A view change keeps the copies the bar is showing (R128's rule, kept).
5. **A memo regression.** `AliasRow` must still skip rows whose content did not change (O40, P20).

---

### Task 1: The background holds the desired state

**Files:** modify `src/core/changes/service.ts`. Delete `queues.ts` and `queues.test.ts`. Test: `service.test.ts`.

**Interfaces:** `ChangeService` keeps `apply`, `dismiss`, `reconcile` and `hasPending` with their current signatures. `markSeen` stays until Task 3 deletes it.

- [ ] **Step 1: Branch.** Run `git checkout -b simplify-b12`, then record the test counts and the guarantee count.
- [ ] **Step 2: Write the failing tests** in a `describe('apply: one running and one waiting request per alias (R116)')` that replaces the current queue describe. Keep its five tests, under the same names. Add:
  - "writes the merged record of the running and waiting requests before the waiting one is sent" (tag: write pending before send);
  - "after the running request lands, the record holds only the waiting patch, still pending";
  - "after the running request fails with one waiting, the record holds the waiting patch, pending, and onFailure runs once";
  - "a request merged into the waiting one resolves when the waiting job settles";
  - "drops the waiting request and its record when the alias left the cache while the running one was in flight".

  Port these cases from `queues.test.ts`: "never merges into or cancels the running job", "lets a new request wait again after the waiting job has started" and "never lets a request arriving right after a job ends overlap the next job". Tag "has written the pending record when the request is sent" and "writes the patched row and removes the record in one set" as write pending before send. Tag the two interleaving grids and "does not hold the lock during the request" as lock ordering. Tag "never puts the token in the stored record" as token never leaks.

- [ ] **Step 3: Implement.** Keep one `Map<id, { running: ChangeRequest; waiting: { request; done; finish } | null }>` inside the service.
  - `apply` takes the lock and checks the token and the cache. In that same locked section it writes the record (`merge(running, waiting, request)` as the patch, the newest kind, `pending`, `now()`) and decides whether this request runs or waits.
  - A settle is one locked `store.set`. If the running request landed, it writes the cache. A waiting request then becomes the record (pending) and is sent next. With nothing waiting, the record is removed, or marked failed if the request failed.
  - `onFailure` runs outside the lock.
- [ ] **Step 4: Delete** `queues.ts` and `queues.test.ts`.
- [ ] **Step 5: Verify and commit.** Append R176: the record holds the alias's newest desired state, including a change waiting behind the one in flight, and it is written before anything is sent. Only the waiting change is sent next. A failure with a change waiting leaves the waiting one pending without the failed field. Mark the status of R103 and R116 as amended by R176, and close P18 item 3. Commit: "Hold the desired state in the change record (R176)".

### Task 2: The popup model in core

**Files:** rewrite `src/core/changes/rows.ts` and `rows.test.ts`. Extend `display.ts` and `display.test.ts`. Delete `notice.ts` and `notice.test.ts`.

**Interfaces (Produces):**

- `RowsState = { overlay: Record<id, ChangePatch>; shown: Record<id, ChangeRecord>; undo; confirmId; held; outlined; showSeq }`. `hidden`, `nextToken` and the token type go.
- `RowsResult = { state; request: ChangeRequest | null; dismiss: readonly string[] }`.
- New events:
  - `settled { id; patch }`: drops `overlay[id]` only if it is that same patch object;
  - `recordsChanged { records; aliases }`: copies each failed record whose `id@at` is new, returns those ids in `dismiss`, and drops the copies that are superseded (Review Focus 3).
- Deleted events: `replied` and `popupOpened`. `viewChanged { keep }` returns no `dismiss`. `dismissFailure` and `rowUsed` only drop the copy and the outline. `retry` resends the copy's kind and patch. `switch`, `restore`, `saveNote`, `retry` and `rowUsed` close the confirm, even when they send nothing; `undo` and `undoExpired` do not.
- `rowView(state, alias: MaskedEmail, records): RowState` (the `RowState` type moves to core):
  - the Undo bar only while the shown alias is `deleted`;
  - the failure text from the copy, unless a request for the alias is in flight (an overlay entry or a pending record).
- `failureBar({ state, records, aliases, view, collapsed }): FailureBar | null`. It lists the copies whose alias is cached, with no request in flight, whose row is not in a group that is shown and not collapsed. Text, order and key are as R123 has them.

- [ ] **Step 1: Write the failing tests** as tables: `it.each` over events × the fields that change.
  - Keep the cases of the old describes `switch`, `delete`, `cancelDelete and deleteAnyway`, `undo`, `undoExpired`, `restore`, `saveNote`, `retry`, `showRow`, `released`, `outlined` and `purity`.
  - Replace `replied` with `settled`, `popupOpened` with `recordsChanged`, and `dismissFailure and rowUsed` with copy-drop cases.
  - Rewrite `the overlay while an older request for the alias is in flight (R104)` without tokens.
  - Delete `initialRows` and `tokens`.
  - In `display.test.ts`, port every case of the old `failureNotices` describe that does not depend on visibility to `failureBar`. Add a collapsed-group case and `rowView` cases for all six failure texts (this closes R169's gap).
- [ ] **Step 2: Implement** until `pnpm test` is green, then delete `notice.ts`.
- [ ] **Step 3: Verify and commit.** Report the deltas. Commit: "Model the rows' failures as shown copies (O60)".

### Task 3: Popup wiring

**Files:** modify `useRowActions.ts`, `App.tsx`, `AliasList.tsx`, `AliasRow.tsx` (memo comparator), `src/core/platform.ts`, `src/shell/extension/{platform,messages}.ts`, `src/entrypoints/background.ts` and `service.ts` (delete `markSeen`), and the `makePlatform` fixtures. Delete `useFailureNotices.ts`.

- [ ] **Step 1: The hook.**
  - `useRowActions({ aliases, records, recordsLoaded, active })` dispatches `recordsChanged` in a layout effect while `active && recordsLoaded`.
  - On a reply it dispatches `settled` with the patch that was sent.
  - It returns `{ aliases, held, rowState, actions, keepRef, showRow, onViewChange, state }`.
  - The intern cache, `suppressed`, `hasFailures`, `closeConfirm` and the open effect go.
- [ ] **Step 2: App and the list.**
  - App declares `view` before `useRowActions`. It computes `failureBar` and keeps `closedKey`, and writes `keepRef` in an effect.
  - The `seenAfterMs` prop and `stripVisible` go.
  - `AliasList` loses the observer, `onStripVisibility` and `hasFailures`.
  - `AliasRow`'s memo compares `row` field by field.
- [ ] **Step 3: Delete the seen message:** `changes/seen`, `markSeen` everywhere (with the `markSeen` describe in `service.test.ts`), the record's `seen` field, its cases in `messages.test.ts`, and "keeps the seen flag of a failed record that stays" and "gives a dead page pending record that becomes failed no seen flag" in `reconcile.test.ts`.
- [ ] **Step 4: Tests.**
  - **useRowActions:**
    - Delete "shows the change at once and sends the request without its token" (replaced by "a click shows the change at once and sends the request"), "drops the overlay when the background replies" and "drops the overlay when the message cannot be delivered". Keep that last one (O63), renamed "brings the row and any strip back when the message cannot be delivered".
    - Delete the `hasFailures` describe, "returns the cached aliases when no change applies", and the row-state half of "keeps one actions object and one row state per row while its content is unchanged", which becomes "keeps one actions object".
    - Replace `useRowActions on open (R121)` with "shows and dismisses a failed record once when the records load late" and "dismisses once under StrictMode" (both tagged decode races).
  - **App:**
    - Delete "a failed record for a row on screen gives no bar and is marked seen only after seenAfterMs" (replaced by "a failure for a row in the view shows its strip, no bar, and is dismissed at once"), "a strip that leaves the screen before seenAfterMs is not marked seen", "a failed record for a row scrolled out of the list gives a bar and no dwell timer until it is scrolled into view", "a failed Restore for a Deleted row under All gives the bar" and "the bar ending (token 80 ms) marks its ids seen".
    - Delete "a strip appearing elsewhere leaves the bar and the on-screen dwell timer alone", the whole `opening the popup (R121, O41)` describe (P28's flake), "Show leaves every failed record in storage", "Show scrolls the row into view and focuses its Retry" (P31's flake; AliasRow's outline tests cover it), "a second Show for the same row scrolls and focuses again", "dismissing its strip removes the outline" and "a view change removes the outline".
    - Rewrite "closing the bar with × marks its ids seen and hides it" as "closing the bar with × hides it until the set of failures changes", and merge "a changed set of failures shows the bar again with the new text" into it.
    - Rewrite R128's view-change test as "a view change removes the strips but keeps the failures the bar shows", and "no bar in Settings, and the bar is there after Back" as "no bar and nothing dismissed in Settings; after Back the bar shows and the record is dismissed".
    - Add "a failure recorded while the popup was closed shows on open, is dismissed, and a second open shows nothing".
    - Every other test in the file stays unchanged.
- [ ] **Step 5: Verify and commit.**
  - Append R177: the popup keeps a copy of each failure it shows and removes the stored record at once. The strip, the bar and Retry read the copy, which goes when the row is used or dismissed, the view changes (except what the bar shows), the change lands, or a newer change is pending. A row that is not rendered (collapsed group, filtered, or Deleted under All) gets the bar; nothing counts as shown in Settings.
  - Mark R123 and R124 as amended by R177, and R131 as superseded by O60. Close P24 (b) and (c), P28, P31, and R167's and R169's gaps.
  - Commit: "Show each failure once and drop the seen-handshake (O60, R177)".

### Task 4: e2e, handoff and the final verify

**Files:** `e2e/e2e_popup_actions.py`, `design/handoff.md` §7, `docs/decisions.md`.

- [ ] **Step 1: e2e.**
  - In `bar-closed`, "the bar is a role=alert and the record is failed and not seen" becomes "the bar is a role=alert and the stored record is gone (O60)". Delete "Show does not dismiss the failed record".
  - In `bar-close`, "the stored record gains seen: true and stays failed" becomes "after a reopen neither the bar nor the strip comes back".
  - Update the docstring.
- [ ] **Step 2: Handoff §7.** Rewrite the seen sentences to O60, and cite O60 in place of O41, O43, R121 and R128 (the handoff follows the log; this is flagged in the PR text, not a silent change).
- [ ] **Step 3: Final verify.**
  - Run `pnpm build` and all three e2e scripts. Report PASS counts per script against main's.
  - Report the shortstat, production and test lines, and the guarantee count.
  - Run the final review on opus against Review Focus and §5.4. Merge with `--no-ff` and a message file, then move this plan to `docs/archive/plans/`.
