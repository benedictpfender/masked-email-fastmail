# Simplification batches 1–3 implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the decision log's table padding, the spike scaffolding, dead code and the preview platform. User-visible behaviour does not change.

**Architecture:** Five tasks are spread over three stacked branches, one per batch.

- `simplify-b1` (from `simplify-analysis`): Task 1.
- `simplify-b2` (from `simplify-b1`): Tasks 2–4.
- `simplify-b3` (from `simplify-b2`): Task 5.

Each batch is reviewed by diffing its branch against its parent.

**Tech Stack:** WXT 0.21, TypeScript, React 19, Vitest, and Python 3 for the Marionette e2e.

**Spec:** `docs/plans/simplification-analysis.md` §3.1, §3.2, §6 (D1) and §7.2 (batches 1–3); `docs/decisions.md` O54–O57.

## Global Constraints

- Every `pnpm`, `node` or `git commit` command runs with `env -u NODE_OPTIONS`. Never use `--no-verify`. The pre-commit hook runs `pnpm check`, and the pre-push hook runs `pnpm test:ui` (nothing is pushed).
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Every ruling goes in `docs/decisions.md` (CLAUDE.md). This plan adds R162–R165.
- No behaviour change (O54). Nothing is merged or pushed.
- Throwaway scripts (the converter and the checker) live in `$CLAUDE_JOB_DIR/tmp` and are never committed.

## Review Focus

1. **Lost or changed decision text in the conversion.** Rows hold `\|` escapes (2 of them) and long backtick spans. Task 1's checker compares every ID's cells, with whitespace collapsed, against `HEAD`.
2. **A stale path to deleted spike code** in a comment or doc that someone follows later. Task 2 ends with a `git grep` that must come back empty.
3. **The AMO sources zip picking up `e2e/`** once it leaves the excluded `spikes/**`. Task 2 adds `e2e/**` to `excludeSources` and checks the zip listing.
4. **A second create failure no longer restarting the red footer's fade** once `error.seq` is gone. Task 4 pins it: the alert element is a new node after creating, then failing again.
5. **The popup opened as a plain page** (no `browser.runtime.id`) after the preview is gone. It is expected to throw from `browser.*`. Nothing ships that opens it, so this is accepted and noted in R165.

---

### Task 1: Write `decisions.md` as one block per ID (batch 1, D1)

**Files:**

- Modify: `docs/decisions.md`, the whole file and its format only.
- Scratch, not committed: `$CLAUDE_JOB_DIR/tmp/depad.py` and `$CLAUDE_JOB_DIR/tmp/check_depad.py`.

**Interfaces:**

- Produces: every ID `X` gets a heading `#### X · <Status>`, so the anchor is `#x--<status>`. Code comments cite bare IDs only, so nothing in `src` changes.

- [ ] **Step 1: Branch.** Run `git checkout -b simplify-b1`.
- [ ] **Step 2: Write `depad.py`.** It reads `docs/decisions.md` and rewrites every table, leaving every non-table line as it is. A table row becomes:
  - For a `| # | Decision | Status |` or `| # | Gap | Status |` row: `#### <ID> · <Status>`, a blank line, then the decision or gap text.
  - For a `| # | Ruling | Why | Cost if wrong | Status |` row: `#### <ID> · <Status>`, a blank line, the ruling text, a blank line, then `- **Why:** <why>` and `- **Cost if wrong:** <cost>`.

  It drops each table's header and separator rows. It splits cells on unescaped `|` only, and turns `\|` into `|`. It strips the padding at the ends of each cell.

- [ ] **Step 3: Write `check_depad.py`.** It parses `git show HEAD:docs/decisions.md` into `{id: [cells…]}` and parses the new file's blocks the same way. Both sides collapse runs of whitespace to one space and unescape `\|`.
  - Assert that both have the same 247 IDs (O1–O57, R1–R161, P1–P29).
  - Assert that every ID's cells are identical.
  - Assert that the non-table lines appear in the same order.
- [ ] **Step 4: Run them.** Run `python3 -I $CLAUDE_JOB_DIR/tmp/depad.py docs/decisions.md && python3 -I $CLAUDE_JOB_DIR/tmp/check_depad.py`. Expected: `247 ids identical`. Then run `env -u NODE_OPTIONS node_modules/.bin/oxfmt docs/decisions.md` and the checker again. Expected: the same, and `wc -c docs/decisions.md` is under 135,000.
- [ ] **Step 5: Add the format note and R162.**
  - Under `# Decisions log`, add one line: "One block per ID (`#### ID · Status`), never a table: oxfmt pads table columns, and the padding was 59 % of this file (R162)."
  - Under the existing `## Simplification analysis decisions (2026-11-16)` section, after O57, add this block: `#### R162 · Ruling` — "`docs/decisions.md` holds one block per ID instead of tables (simplification D1). No word changed: a checker compared every ID's cells against the previous commit. 372 KB → <size>."
- [ ] **Step 6: Commit.** Commit with the message "Write the decisions log as one block per ID (R162)".

### Task 2: Delete the spike code and move the e2e scripts to `e2e/` (A1, A2)

**Files:**

- Delete: `spikes/event-page/`, `spikes/favicon/`, `spikes/results/`, `spikes/run-event-page.sh`, `spikes/marionette_favicon.py`, `spikes/server.py`, `spikes/fastmail-live.mjs`.
- Move: `spikes/e2e_popup_{actions,create,list,token}.py` → `e2e/`.
- Modify:
  - the usage docstrings of the four scripts;
  - `spikes/REPORT.md:3`;
  - `wxt.config.ts:23` (`excludeSources`);
  - `.oxfmtrc.json:7` and `.oxlintrc.json:25` (`ignorePatterns`);
  - `CLAUDE.md`, the UI tests paragraph: name `e2e/`;
  - `design/handoff.md:506` and `:533`, for the path only.

- [ ] **Step 1: Branch.** Run `git checkout -b simplify-b2`.
- [ ] **Step 2: Delete and move.** Run `git rm -r` on the deleted paths, then `git mv` the four scripts into `e2e/`. In the scripts, replace `spikes/e2e_` with `e2e/e2e_`. Change `npm run build` to `pnpm build` in the token script. Keep the "see spikes/REPORT.md" references, because REPORT.md stays.
- [ ] **Step 3: Update REPORT.md.** Replace line 3 with: "The spike code and raw logs were deleted on 2026-11-16 (R163); `git show b8ce173:spikes/<path>` recovers them. The e2e scripts moved to `e2e/`."
- [ ] **Step 4: Update the configs.** Add `"e2e/**"` to `excludeSources` and to both `ignorePatterns`.
- [ ] **Step 5: Check for stale paths.** Run `git grep -n -E 'spikes/(e2e_|event-page|favicon/|results|server\.py|run-event-page|marionette_favicon|fastmail-live)' -- ':!docs/decisions.md' ':!docs/plans/'`. Expected: no output. `docs/decisions.md` and `docs/plans/` keep the old paths as history.
- [ ] **Step 6: Verify the zip and one e2e script.**
  - Run `env -u NODE_OPTIONS pnpm zip && unzip -l .output/*-sources.zip | grep -c -E '^.* (e2e|spikes)/'`. Expected: `0`.
  - Run `env -u NODE_OPTIONS pnpm build && python3 -I e2e/e2e_popup_token.py "$CLAUDE_JOB_DIR/tmp/e2e-token" .output/firefox-mv3`. Expected: the same outcome as before the move (P22 notes a rare abort; rerun once if it hits).
- [ ] **Step 7: Record R163 and commit.** Append, after R162, the block `#### R163 · Ruling`: "Spike code deleted and the e2e scripts moved to `e2e/` (simplification A1, A2). `spikes/REPORT.md` stays as the evidence the rulings cite." Commit with the message "Delete the spike code and move the e2e scripts to e2e/ (R163)".

### Task 3: Delete dead code (A3)

**Files:**

- Modify:
  - `src/core/relativeTime.ts:75-78`: delete `hasRecentMail`, and also `RECENT_MAIL_MS` if `git grep` finds no other user;
  - `src/core/relativeTime.test.ts:5` and `:95-101`;
  - `src/ui/components/Footer.css:72-74` (`.footer__sync--icon`);
  - `src/ui/styles/tokens.css:33, :50, :101` (`--on-accent-muted`, `--success-tint`, `--header-height`).

- [ ] **Step 1: Confirm each name is unused.** Run `git grep -n -E 'hasRecentMail|RECENT_MAIL_MS|footer__sync--icon|on-accent-muted|success-tint|header-height' -- src`. Expected: only the definitions above, `changes/recent.ts`'s own `hasRecentMail`, and `rows.ts`, which imports from `./recent`. Also confirm that `Footer.tsx`'s footer kinds never produce `icon`.
- [ ] **Step 2: Delete them.**
- [ ] **Step 3: Verify.** Run `env -u NODE_OPTIONS pnpm check && env -u NODE_OPTIONS pnpm test:ui`. Expected: everything passes; the core count drops by 1 test.
- [ ] **Step 4: Commit.** Commit with the message "Delete dead code: relativeTime.hasRecentMail, one footer class, three tokens".

### Task 4: Make the create failure a boolean (A4)

**Files:**

- Modify:
  - `src/core/create/machine.ts:33-35, :74, :155-158`;
  - `src/ui/hooks/useCreate.ts:41`;
  - `src/ui/components/CreateBar.tsx:53-54, :330`.
- Test:
  - `src/core/create/machine.test.ts:49, :221, :370-392, :408-409, :442`;
  - `src/ui/components/CreateBar.browser.test.tsx:64`, every `error={{ seq: n }}`, and `:546`;
  - `src/ui/hooks/useCreate.browser.test.tsx:255, :276`.

**Interfaces:**

- Produces: `MachineState.error: boolean`, with no `errorSeq`; `CreateModel.error: boolean`; the `CreateBar` prop `error: boolean`.

- [ ] **Step 1: Write the failing tests.**
  - In `machine.test.ts`: change `expect(failed.error).toEqual({ seq: 1 })` to `.toBe(true)` and the initial shape to `error: false` with no `errorSeq`. Replace the seq-counting tests at 370–392 and 442 with one test: "a second failure after a new press is failing again: press → createFailed → press gives `error: false` → createFailed gives `error: true`".
  - In `CreateBar.browser.test.tsx`: change `error={{ seq: n }}` to `error`, and the harness type to `error?: boolean`. Replace the test at 546 with "a failure after a create shows a fresh alert": render `error` idle, take `getByRole('alert')`, rerender `phase="creating" error={false}`, then rerender idle `error`. Expect the new alert element to be `not.toBe(first)`.
  - In `useCreate.browser.test.tsx`: `expect(...error).toBe(true)`.
- [ ] **Step 2: Run them to see the failure.** Run `env -u NODE_OPTIONS pnpm test` and `env -u NODE_OPTIONS pnpm test:ui CreateBar`. Expected: the type errors and assertion failures that name `error`.
- [ ] **Step 3: Implement.**
  - In the machine, `createFailed` returns `{ ...state, phase: 'idle', error: true }` and `press` sets `error: false`.
  - Delete `errorSeq`.
  - In `CreateBar`, drop `key={error.seq}`; `failureShown = error && phase !== 'creating'`.
- [ ] **Step 4: Verify.** Run `env -u NODE_OPTIONS pnpm check && env -u NODE_OPTIONS pnpm test:ui`. Expected: everything passes.
- [ ] **Step 5: Record R164 and commit.** Append the block `#### R164 · Ruling`: "The create failure is a boolean; `errorSeq` and `error.seq` are gone (simplification A4). The footer unmounts while creating, so a new failure always mounts a fresh alert and its fade restarts without a key. Amends R100's state shape." Commit with the message "Make the create failure a boolean (R164)".

### Task 5: Delete the preview platform (batch 3, A5, O57)

**Files:**

- Delete: `src/shell/preview/` (`platform.ts`, `platform.test.ts`, `platform.browser.test.tsx`).
- Modify:
  - `src/entrypoints/popup/main.tsx:15-37`: drop `inExtension`, the plain-page branch and the two props, and render `<App />` with `extensionPlatform`;
  - `src/ui/App.tsx:40-49, :72, :135, :141`: drop the `initialView` and `initialJustCreatedId` props and pass `null` to `useListView`. `useListView`'s second parameter stays for now; batch 4 decides on it together with the test at `useRowActions.browser.test.tsx:705`.

- [ ] **Step 1: Branch.** Run `git checkout -b simplify-b3`.
- [ ] **Step 2: Delete and edit.** Run `git rm -r src/shell/preview`, then make the edits above.
- [ ] **Step 3: Check for leftovers.** Run `git grep -n -E 'shell/preview|parsePreviewOptions|createPreviewPlatform|initialView|initialJustCreatedId' -- src`. Expected: only the `useListView` parameter `initialJustCreatedId` (`useListView.ts:90, :101`).
- [ ] **Step 4: Verify that the build no longer ships it.** Run `env -u NODE_OPTIONS pnpm build && grep -l -E 'parsePreviewOptions|createPreviewPlatform' .output/firefox-mv3/chunks/* ; ls .output/firefox-mv3/chunks`. Expected: no file matches, and there is no `platform-*.js` chunk. Then run `env -u NODE_OPTIONS pnpm lint:ext`. Expected: only the two known React DOM `innerHTML` warnings.
- [ ] **Step 5: Run the full checks.** Run `env -u NODE_OPTIONS pnpm check && env -u NODE_OPTIONS pnpm test:ui`. Expected: everything passes; the test counts drop by the preview's tests (core 1147 → about 1130, ui 331 → 330).
- [ ] **Step 6: Record R165 and commit.** Append the block `#### R165 · Ruling`: "The preview platform is deleted (O57, simplification A5): `src/shell/preview/`, the plain-page branch in `main.tsx` and App's preview-only props. The popup opened as a plain page now fails on `browser.*`; nothing ships that opens it." Commit with the message "Delete the preview platform (O57, R165)".
- [ ] **Step 7: Report.** For each branch, give `git diff --stat <parent>..<branch>`, the line totals from `docs/plans/simplification-analysis.md` §1 measured again, and the test counts. Stop for the owner's review.
