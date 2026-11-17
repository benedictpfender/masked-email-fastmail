# Plan: UI test harness (P4, O18)

> **Status: implemented on `ui-harness` (2026-11-11). Merged into `main` on 2026-11-11 (2edb43a).** Owner decisions O28–O31 and ruling R99 are the record in `docs/decisions.md`. This plan is the argument; `docs/decisions.md` wins where they differ.

Spec: `docs/decisions.md` O18, P4, R70, R85, R98; `design/handoff.md` §5.2, §11, §12 (item 5), §16. Repo rules: `CLAUDE.md`.

## Goal

Component and hook tests that run in a real Gecko engine (Playwright's headless Firefox) through Vitest browser mode, for the UI logic that today is checked only by reading the code and by the Marionette e2e scripts: focus, keyboard, `aria-*` wiring, layout stability and the Create state machine.

## Decisions already taken (owner, 2026-11-11)

- **O28** The harness runs as a separate `pnpm test:ui`, wired to a **pre-push** hook. `pnpm check` and the pre-commit hook stay Node-only.
- **O29** The Playwright Firefox binary (about 294 MB, Firefox 157) is installed by an explicit `pnpm browsers:install`. `pnpm install` never downloads it. If the binary is missing, the pre-push hook prints "If Firefox is missing, run: pnpm browsers:install"; a direct `pnpm test:ui` shows Playwright's own error, which names `pnpm exec playwright install`.
- **O30** Tests mount React with `vitest-browser-react@2.3.0` (`render`, `renderHook`).
- **O31** Mutation checks: mutate to check a test only when needed; never commit a mutation, and write no note about one (no commit-message line, no test comment).
- Location: `Name.browser.test.tsx` next to its component or hook. The node project keeps `*.test.ts`.
- Scope rule (R99): rulings about real pointer sequences, the real popup context or the real Esc stay in the Marionette e2e. Playwright's Firefox click fires `pointerdown`, `focusin`, `click` and **no `mousedown`** when the page cancels `pointerdown`, so it cannot reproduce R98. No test may be named or commented as if it guards a pointer-sequence behaviour of the funnel trigger.

## Global constraints (every task)

- Work on branch `ui-harness` in the shared working tree. Never check out an old commit. Never `git stash` or `git checkout <file>`. Stage files by path only. Leave the uncommitted `.vscode/settings.json` alone.
- Never bypass the pre-commit hook (`--no-verify`). It runs `pnpm check`: typecheck, `oxlint --type-aware --deny-warnings`, `oxfmt --check`, core tests. Run `pnpm format` before committing. Inline `oxlint-disable` needs a reason after `--`.
- Exact dependency pins only, each at least 14 days old. The versions are fixed in Task 1. Commit `pnpm-lock.yaml`.
- No change to `src/` production code. If a test cannot be written without a production change, stop and report instead of changing the code.
- `src/core` stays free of browser, WXT and React imports. The background import graph must not reach `tldts` or `src/ui` (`src/shell/background-imports.test.ts`).
- The Stop hook prints lint errors from files another agent may still be editing. Ignore errors outside your own files.
- Commit messages are short, imperative and end with the line `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Tests: behaviour-named, one behaviour each, real assertions. Prefer `expect.element(...)` and role/label locators. No `setTimeout` sleeps for state that can be awaited. No `console` calls.
- Write the report to the path in your dispatch.

## Tasks

### Task 1: Harness setup

Files: `package.json`, `pnpm-lock.yaml`, `vitest.config.ts`, `src/ui/testing/setup.ts`, `src/ui/testing/harness.browser.test.tsx`, `.githooks/pre-push`, `.gitignore`.

1. Install, from the repo root: `pnpm add -D -E @vitest/browser-playwright@5.0.5 playwright@1.64.1 vitest-browser-react@2.3.0`. Do not change any other version. These three are the only new direct dependencies.
2. `vitest.config.ts`: use Vitest `projects`.
   - Project `core`: exactly the current settings (`include: ['src/**/*.test.ts']`, `environment: 'node'`). Keep the existing comment's point (no WXT plugin, so core tests pass with no extension globals).
   - Project `ui`: `include: ['src/**/*.browser.test.tsx']`, `setupFiles: ['src/ui/testing/setup.ts']`, browser mode enabled, headless, provider `playwright()` from `@vitest/browser-playwright`, one instance `{ browser: 'firefox' }`. No React plugin is needed (a trial ran without one).
3. `package.json` scripts: `"test": "vitest run --project core"`, `"test:watch": "vitest --project core"`, `"test:ui": "vitest run --project ui"`, `"browsers:install": "playwright install firefox"`. `pnpm check` must keep calling `pnpm test` and must not start a browser.
4. `src/ui/testing/setup.ts`: import the same global stylesheets the popup loads (find them from `src/ui/App.tsx` and `src/entrypoints/popup/`; at least `tokens.css`, `base.css`, `fonts.css`), so layout tests measure real styles.
5. `src/ui/testing/harness.browser.test.tsx`: one test that proves the setup loaded the styles. Read a real custom property or computed style that exists only because `tokens.css` or `base.css` was imported (pick one from those files) and assert its value. It must fail if the setup file stops importing the stylesheets.
6. `.githooks/pre-push`: executable (`chmod +x`, check the mode of `.githooks/pre-commit` and match it). It runs `pnpm test:ui`; if that fails it prints one line, `If Firefox is missing, run: pnpm browsers:install`, and exits non-zero. Keep it `#!/bin/sh`.
7. `.gitignore`: add `__screenshots__/` (Vitest writes failure screenshots there).
8. Make sure the Playwright Firefox is installed (`pnpm browsers:install`; it is probably already in `~/Library/Caches/ms-playwright/firefox-1555`). Verify: `pnpm test:ui` passes; `pnpm test` still reports the 617 node tests and starts no browser; `pnpm check` passes. Prove the missing-binary path by running `PLAYWRIGHT_BROWSERS_PATH=$CLAUDE_JOB_DIR/tmp/nobrowsers pnpm test:ui` and put the first lines of its output in your report (do not commit anything for this).
9. Commit: one commit, "Add the UI test harness: Vitest browser mode on Playwright's Firefox".

### Task 2: EditableLine tests

File: `src/ui/components/EditableLine.browser.test.tsx` (new). Read `src/ui/components/EditableLine.tsx` first. Use a small stateful wrapper in the test file that owns `editing` and `value`, with `vi.fn()` spies for `onStartEditing`, `onStopEditing`, `onCommit`, `onChange` and `clear.onClear`. Cover, as separate tests:

- Pressing the text button opens a field that has focus with the whole text selected.
- Enter ends the edit: `onCommit` runs before `onStopEditing`, `onStopEditing` runs once, and focus is on the text button afterwards. Esc does the same.
- Enter and Esc do not propagate: a `keydown` listener on a parent element sees neither.
- Enter followed by the blur that fires as the input unmounts calls `onStopEditing` exactly once.
- Blur by moving focus to another element ends the edit and leaves focus on that element, not on the text button.
- A `keydown` of Enter or Esc with `isComposing: true` (dispatch a `KeyboardEvent` on the input) does not end the edit.
- `disabled`: the text button and the × have `aria-disabled="true"` and no `disabled` attribute, and pressing them calls neither `onStartEditing` nor `onClear`.
- The ×: with the field open, pressing it keeps focus in the input; in text mode, pressing it moves focus to the text button. `onClear` is called once in both.
- Accessible names: the text button is named by `textLabel`, the field by `fieldLabel`, the × by `clear.label`.
- `maxLength` is on the input; `widthCh` sets the input's inline width in `ch`; `problem` adds the amber class only in field mode.
- Layout stability (handoff §12 item 5): the line's bounding box has the same height and top in text mode and in field mode (use the real stylesheet; `CreateBar.css` must be imported by the test so `.create-line` is styled; import it in the test file).

Commit: "Test EditableLine in a real browser".

### Task 3: CreateBar tests

File: `src/ui/components/CreateBar.browser.test.tsx` (new). Read `CreateBar.tsx`, `src/core/create/options.ts` and `src/core/create/wording.ts` first. `CreateBar` is fully controlled: build `options` with `initialOptions`/`typePrefix` etc. and `view` with `createView`, and use a stateful wrapper for `open` and `editing` where focus is tested. Cover:

- The main button: `aria-disabled` and `title` from `view.disabledReason`; `aria-describedby` points at the visually hidden reason element; pressing it in `idle` calls `onCreate` even when aria-disabled (the parent decides); pressing it in any other phase does not.
- The chevron: `aria-expanded` follows `open`; `aria-controls` names the panel only while it is shown; with `chevronDisabled` it is `aria-disabled`, pressing it does not call `onToggleOpen`, and the panel stays hidden even when `open` is true; in phase `creating` pressing it does nothing.
- Panel contents: three lines, each button named by `lineButtonName(...)` with its visible text; only the line named by `editing` shows a field, and its field label is the matching `LABEL_*_FIELD`.
- Tab order with the panel open: main button, chevron, prefix button, note button, domain button.
- Phase labels: `creating` shows the spinner label and the `output` element announces `CREATING_ANNOUNCE`; `copied` and `created` show `COPIED` and `CREATED`; in all three the main button has the inert class.
- Editing is blocked while `creating`: every line's text button is `aria-disabled`.
- Messages: the prefix problem line shows when `view.prefixProblem` is set; the domain problem shows only when `domainFlagged` is true; the "Trimmed" line shows when `trimmed` is true and no domain problem is shown.
- Failure footer: `role="alert"` shows when `error` is set and phase is not `creating`, is absent while `creating`, and a new `error.seq` replaces the element (keyed). An `animationend` event dispatched on the footer calls `onErrorEnd`; one that bubbles from a child does not.
- The panel attached/failing classes on the root for the four combinations of panel shown and failure shown.

Import `CreateBar.css` where layout or class assertions need it. Commit: "Test CreateBar in a real browser".

### Task 4: useCreate tests

File: `src/ui/hooks/useCreate.browser.test.tsx` (new). Read `useCreate.ts` first. Use `renderHook` from `vitest-browser-react`, `vi.fn()` for `createAlias` and `onCreated`, and fake timers (`vi.useFakeTimers()`) for the 1.5 s `DONE_MS`; restore real timers after each test. Build `MaskedEmail` and `CreateResult` values from `src/core/types.ts` and `src/core/create/service.ts`; look for an existing test helper in `src/core/testing/`. Cover:

- Initial state: `idle`, panel closed, options follow `origin` while untouched (rerender with a new origin), and stop following it after the first option edit.
- `onCreate` with a `disabledReason` sends nothing; when the reason is `REASON_DOMAIN` it also sets `domainFlagged`.
- Success with `onCreated` resolving `true`: `idle` → `creating` → `copied`, `createAlias` called once with `buildCreateArgs(options)`, options reset to `initialOptions(origin)`, panel closed, editing `null`, and after 1500 ms the phase is `idle`. With `false` the phase is `created`.
- Failure: `{ ok: false }` returns to `idle` and sets `error.seq` to 1; a second failure sets 2; `onErrorEnd` clears it; a rejected `createAlias` is a failure; a rejected `onCreated` still ends in `created`.
- Two `onCreate` calls in one tick call `createAlias` once.
- While `creating`: `onTypePrefix`, `onTypeNote`, `onTypeDomain`, `onCommitDomain`, `onClearDomain`, `onToggleOpen` and `onEditing('note')` change nothing; `onEditing(null)` still works.
- Unmounting while the request is pending: `onCreated` is never called and no timer is left running (`vi.getTimerCount()` is 0 after unmount).
- `onCommitDomain` sets `trimmed` from the commit result and `domainFlagged` when the domain is non-empty; `onTypeDomain` clears `trimmed`; `onClearDomain` clears both.
- `onToggleOpen` closes the panel and clears `editing`; it does nothing when `view.chevronDisabled`.

Commit: "Test useCreate in a real browser".

### Task 5: FunnelMenu keyboard tests

File: `src/ui/components/FunnelMenu.browser.test.tsx` (new). Read `FunnelMenu.tsx` first. Use a stateful wrapper owning `open`, with spies for `onFilter`, `onSort`, `onReverse`. Keyboard paths only for the trigger: do not write any test that claims to guard a mouse or pointer sequence on the trigger (R99). Cover:

- Enter, Space and ArrowDown on the focused trigger each open the menu, and focus is inside the menu.
- Esc closes the menu and focus returns to the trigger; with `returnFocusTo` set, focus returns to that element instead.
- ArrowDown and ArrowUp move between the items in document order (Show: All, Active, Disabled, Deleted; Sort by: Last mail, Created, Address; Reverse order).
- Selecting a Show item with Enter calls `onFilter` with that filter and closes the menu; the same for a Sort by item with `onSort`.
- Reverse order: Enter and Space call `onReverse` and the menu stays open.
- State is shown: the selected filter and sort have `aria-checked="true"`, the counts appear, the Reverse row shows the direction word from `directionLabel`, and the trigger has `data-changed` only when the filter, the sort key or the direction is not the default.
- Focus moved outside the menu (focus a button elsewhere, programmatically) closes it without pulling focus back to the trigger.
- An element with `data-sort-chip` outside the menu: a `pointerdown` dispatched on it does not close the menu.
- The headings "Show" and "Sort by" and the menu's accessible role structure (radio groups, one checkbox item).

Commit: "Test FunnelMenu keyboard behaviour in a real browser".

### Task 6: Documentation

Files: `CLAUDE.md`, `docs/decisions.md`, `docs/plans/step-4-create.md` (one status line only if it mentions the harness as due), this plan's status line.

- `CLAUDE.md`: under Commands add `pnpm test:ui` (Vitest browser mode, headless Playwright Firefox, run by the pre-push hook) and `pnpm browsers:install` (one-time, about 294 MB, outside the pnpm age gate; needed before `test:ui` and before a push). Under Architecture rules or a new short "UI tests" paragraph: UI tests are `*.browser.test.tsx` beside the code; they cannot reproduce real pointer sequences, the real popup or the real Esc (R99), which stay in the Marionette e2e. Keep the file's style and length discipline.
- `docs/decisions.md`: add O28–O31 to the owner decisions table and R99 to the rulings (use the same table format and column set as the neighbouring rows, dated 2026-11-11). Amend O18 (append: "Playwright's Firefox is a patched build; see R99 for what it cannot reproduce") and P4 (partly closed: Create panel, EditableLine, `useCreate` and the funnel menu's keyboard path are covered; other components still are not; the harness exists). R99 must record the measured probe: a Playwright Firefox click on the funnel trigger fires `pointerdown`, `focusin`, `click` and no `mousedown`, and a test with the R98 fix reverted still passed. Run `pnpm format`.
- Do not touch other rows.

Commit: "Record the UI harness decisions O28-O31 and R99".

## As built

Three deviations from the plan above:

- `optimizeDeps.include` in the `ui` project of `vitest.config.ts` (react, react-dom, react/jsx-dev-runtime, react-dom/client, vitest-browser-react, @radix-ui/react-dropdown-menu, tldts), added in commit dce3186 so the first run after a new import does not reload.
- `.vitest/` is also in `.gitignore`: failure attachments go there.
- O28–O31, R99 and P17 were written as a new section at the end of `docs/decisions.md` rather than as rows in the older tables.
