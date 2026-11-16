# Simplification batch 4: browser test cut

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Delete the browser tests that repeat core tests or pin implementation details, share the copied helpers, and tag the guarantee tests. No production code changes.

**Architecture:** Three tasks on branch `simplify-b4`, branched from `main`. They are merged to `main` once the reviews are clean (O59).

**Tech Stack:** Vitest browser mode (headless Playwright Firefox), React 19, TypeScript.

**Spec:** `docs/plans/simplification-analysis.md` §5.1, §5.2 (UI rows) and §5.4; `docs/decisions.md` O56, O58, O60.

## Global Constraints

- Prefix every `pnpm`, `node` or `git commit` with `env -u NODE_OPTIONS`. Never use `--no-verify`. Run focused runs as `pnpm test:ui <name>`, without `--`.
- Production files under `src/` (anything that is not a `*.test.*` file and not under `src/ui/testing/`) do not change.
- Locate tests by their exact names, quoted below. Line numbers drift.
- Rulings follow O58: at most three sentences, appended to the end of `docs/decisions.md` as `#### R<n> · Ruling`.
- **The seen-handshake tests stay untouched.** O60 rewrites them in batch 13. Leave alone the App tests under "the failure bar in the popup" and "opening the popup", and the `useRowActions` tests "hides and dismisses the seen failures…", "does nothing while the records are not loaded…" and "dismisses once under StrictMode". The one exception is in Task 2.
- **Kept although the analysis listed them**, by Claude's call, because each is the only check of a specified behaviour:
  - the fade restart on mousemove (R125): "a mousemove over the leaving row restarts its animation…" and "a mousemove over a row that is not leaving starts nothing";
  - layout stability (R99): "keeps the line the same height and position between text mode and field mode";
  - the yellow Last mail signal (R117): "highlights the Last mail line in yellow and semibold, and only then".

## Review Focus

1. **A deleted test that was the only check of a behaviour.** Each deletion below names the core test that covers it. The reviewer confirms that each named core test exists.
2. **A shared fixture whose defaults differ from the copy it replaces**, so a test now passes for the wrong reason. Task 1 keeps every test count and every assertion unchanged.
3. **A guarantee test deleted or weakened.** Task 3 tags all of them, so a later cut can be checked with `grep -c 'Guarantee:'`.

---

### Task 1: Shared UI test fixtures

**Files:**

- Create: `src/ui/testing/fixtures.ts`.
- Modify: the browser tests that define their own copies:
  - `makeAlias`: useRowActions, App, AliasRow, AliasList;
  - `makePlatform`: useRowActions, App;
  - `rowOf`/`rowFor` and `inRow`: useRowActions, App, AliasList;
  - `makeSpies`: CreateBar, EditableLine, RowNote;
  - `domClick` and `inputElement`: two copies each;
  - `ignore`: four copies.

**Interfaces:**

- Produces:
  - `makeAlias(overrides?: Partial<MaskedEmail>): MaskedEmail`;
  - `makePlatform(options?)`, which returns the same shape App's copy returns. It is a superset of the useRowActions copy; any option a single caller needed becomes an optional field;
  - `rowFor(container: HTMLElement, address: string): HTMLElement`;
  - `inRow(row: HTMLElement, selector: string): HTMLElement`;
  - `domClick(element: Element): void`;
  - `ignore(): void`.

  `makeSpies` stays local wherever its shape differs per component. Share it only where two copies are identical.

- [ ] **Step 1: Create the branch.** `git checkout -b simplify-b4`. Then record the counts with `env -u NODE_OPTIONS pnpm test:ui`; expected: 15 files and 330 tests.
- [ ] **Step 2: Write `fixtures.ts`.** Base each helper on its most general copy. Where copies differ, the shared default is the value most callers used. Callers that relied on another value pass it explicitly.
- [ ] **Step 3: Replace the copies.** Delete each local copy and import the shared helper.
- [ ] **Step 4: Verify.** Run `env -u NODE_OPTIONS pnpm check && env -u NODE_OPTIONS pnpm test:ui`. Expected: 15 files and 330 tests again, all passing.
- [ ] **Step 5: Commit.** "Share the UI test fixtures"

### Task 2: Delete repeated and pinned browser tests

**Files:** Modify the six test files named below. Each list item gives the test's exact name, followed by → and the core test that covers it.

**`src/ui/hooks/useRowActions.browser.test.tsx`** (23 tests):

- "keeps a newer overlay when the reply to an older click arrives" → rows.test "overlay"/"replied"
- "keeps a row changed by a pending record after the overlay is gone" and "shows a failed record as a strip and does not change the row" → display.test `effectiveAliases`
- "retries by sending the recorded kind and patch" → rows "retry"
- "hides a dismissed strip at once and removes its record" and "dismisses the strip when the row is used" → rows "dismissFailure and rowUsed"
- "sends one dismiss with the failed ids when the view changes" → rows "viewChanged"
- "holds and outlines only the row, and a view change clears the outline…" → rows "showRow"
- "gives the outlined row a new row state for every Show, and no other row" → rows "showRow repeated"
- The whole "useRowActions delete and Undo" describe (6 tests) → rows "delete", "undo", "undoExpired" and "restore"
- The whole "useRowActions confirm" describe (6 tests) → rows "cancelDelete and deleteAnyway" and "outlined"
- "holds each row the user acted on until the view changes" → rows "tokens: holds a row once"
- "hides and dismisses the seen failures when the records first load, using those records" → rows "popupOpened". This is the one exception to the seen-handshake rule: the two tests kept beside it cover the hook wiring.

**`src/ui/hooks/useCreate.browser.test.tsx`** (10 tests), each covered by machine.test:

- "moves untouched options to a new origin"
- "sends nothing and flags no domain when the connection forbids creating"
- "sends nothing and flags the domain when the domain is invalid"
- "ignores a second press in the same tick"
- "ignores a press while the button shows copied"
- "returns to idle with the error set when the request fails"
- "clears the error when onErrorEnd runs"
- "clears the domain, trimmed and flagged together"
- "closes the panel and stops editing when toggled while open"
- "does not toggle when the chevron is disabled"

**`src/ui/App.browser.test.tsx`** (5 tests):

- "two off-screen failures read "2 changes didn't save"" → notice.test
- From the icons describe → icons/trigger.test:
  - "opening on a site whose icon is already stored sends nothing (O53)"
  - "opening on a site with no alias sends nothing"
  - "opening with an https favIconUrl sends nothing"
  - "a create whose domain was edited to another site sends nothing"

**`src/ui/components/CreateBar.browser.test.tsx`:**

- The whole "CreateBar root classes" describe (class pins)
- "keeps the panel hidden when the chevron is disabled even though open is true" → machine.test

**`src/ui/components/EditableLine.browser.test.tsx`** (5 tests, computed-style and class pins):

- "shows the default cursor on the text button and the clear button when disabled"
- "shows the pointer cursor on the text button and the clear button when enabled"
- "changes the label underline and the clear button background on hover when enabled"
- "leaves the label underline and the clear button background alone on hover when disabled"
- "adds the amber class in field mode only"

**`src/ui/components/AliasRow.browser.test.tsx`** (1 test):

- "a delete that fails while focus is on Undo moves focus to the row's copy target" → the same test in useRowActions "focus after a failed delete (R127)"

- [ ] **Step 1: Delete each test listed above.** Then delete any helper or import that becomes unused. Before deleting a test, open its named core test and confirm it exists. If it doesn't, keep the test and say so in the report.
- [ ] **Step 2: Verify.** Run `env -u NODE_OPTIONS pnpm check && env -u NODE_OPTIONS pnpm test:ui`. Expected: everything passes, and the UI count is 330 minus the number deleted, which the report states.
- [ ] **Step 3: Record and commit.** Append R166: "Browser tests that repeated a core test, or pinned CSS classes and computed styles, are deleted (simplification §5.2, O56). The fade restart, layout stability and the yellow Last mail line keep their tests because nothing else checks them." Commit: "Delete browser tests that repeat core tests (R166)".

### Task 3: Tag the guarantee tests

**Files:** `App.browser.test.tsx`, `useCreate.browser.test.tsx`, `useRowActions.browser.test.tsx`, `SiteTile.browser.test.tsx`.

- [ ] **Step 1: Add the tags.** Put `// Guarantee: <name>` on the line above each of these `it(`:
  - App "the first paint already has the icon" and "the stored icons are the first read the popup asks for": `first-paint gate`;
  - useCreate "follows an origin that arrives late under StrictMode…" and "keeps an edit through an origin change under StrictMode…": `decode races`;
  - useRowActions "does nothing while the records are not loaded, then once when they are", "dismisses once under StrictMode" and "runs under StrictMode and sends each request once": `decode races`;
  - SiteTile, on every test whose name mentions decoding, a late or stale icon, or an icon change while loading: `decode races`. If none matches, report what each SiteTile test checks, and tag nothing.
- [ ] **Step 2: Verify.** `grep -rc 'Guarantee:' src/ui` matches what the report lists. Run `env -u NODE_OPTIONS pnpm check`.
- [ ] **Step 3: Commit.** "Tag the browser guarantee tests"
