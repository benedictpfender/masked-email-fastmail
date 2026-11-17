# Plan: Step 4 simplification pass (P16)

> **Status: implemented on `simplify-step4` (2026-11-11). Merged into `main` on 2026-11-12 (b978d97).** Approved by the owner on 2026-11-11 (candidates 3, 4 and 6, plus pruning the UI tests). Rulings are R100 and R101 in `docs/decisions.md`; P16 records which candidates are done and which are skipped.

Spec: `docs/decisions.md` P16 (the nine candidates), P4, R84, R85, R94, R99, O27, O31. Repo rules: `CLAUDE.md`. The UI test harness (`docs/plans/ui-harness.md`) is the safety net.

## Goal

No behaviour changes. Make the step 4 code easier to read and its tests cheaper, in small commits, with `pnpm check`, `pnpm test:ui` and both e2e scripts (`spikes/e2e_popup_create.py`, `spikes/e2e_popup_list.py`) as green as before.

## Decisions already taken (owner, 2026-11-11)

- Do candidates **3** (the create state machine becomes a pure core module with node tests), **4** (limits and patterns in one place) and **6** (inert variants), and prune the UI tests as part of it.
- **Skip** candidate 1 (marker as the only pin path: it can change the order of pin, copy and scroll, so it is not a pure refactor), 2 (R98 territory; the harness cannot see mouse sequences), 5 (changes the requests sent), 9 (changes first paint; P8 is open), 7 and 8 (low value). They stay in P16 with these reasons.
- Pruning (O31 applies: mutate only when needed to check a test, never commit a mutation, write no notes about one): the state transitions are tested in node against the pure machine; the `useCreate` browser tests keep only what needs a real hook: effect wiring, timers, unmount and the same-tick double press. A browser test may be deleted only when a machine test asserts the same behaviour.

## Findings from reading the code (they shape the tasks)

- Candidate 4 is mostly done at the constant level: `MAX_NOTE` and `MAX_PREFIX` already live once in `src/core/create/wording.ts`. What is repeated is the prefix pattern (`options.ts:49` and `messages.ts:41` each build `^[a-z0-9_]{1,64}$`; `domain.ts:76` strips with `[^a-z0-9_]`), and `PREFIX_PROBLEM` hard-codes "max 64".
- Candidate 6 is mostly `EditableLine`: the `create-line__text--inert` and `create-line__clear--inert` classes duplicate `aria-disabled` (`CreateBar.css` styles both). In `CreateBar` the main button's `create__button--inert` during `creating` is deliberately **not** `aria-disabled` (it has no disabled reason); do not change that. The `if (editing) inputRef.current?.focus()` line in the × `onClick` is redundant with the `mousedown` `preventDefault` and cannot be reached by keyboard (tabbing to the × blurs the field and ends the edit); remove it.
- Candidate 3 relocates code, it does not shorten it: a new core module and its tests appear, the hook shrinks. The gain is that the transitions are testable without a browser.

## Global constraints (every task)

- Work on branch `simplify-step4` in the shared working tree. Never check out an old commit. Never `git stash` or `git checkout <file>`. Stage files by path only. Leave the uncommitted `.vscode/settings.json` alone.
- Never bypass the pre-commit hook (`--no-verify`). It runs `pnpm check`: typecheck, `oxlint --type-aware --deny-warnings`, `oxfmt --check`, core tests. Run `pnpm format` before committing. Inline `oxlint-disable` needs a reason after `--`.
- No behaviour changes. The public props and return values of `CreateBar`, `EditableLine` and `useCreate` (`CreateModel`) stay as they are unless a task says otherwise; `App.tsx` stays unchanged.
- `src/core` stays free of browser, WXT and React imports. The background import graph must not reach `tldts` or `src/ui` (`src/shell/background-imports.test.ts`); the new core modules must not import `tldts`/`core/site.ts`.
- Add unit tests for every core module (`*.test.ts` beside it). Test-first for new logic.
- The UI harness runs with `pnpm test:ui` (headless Playwright Firefox; `pnpm browsers:install` once). Run it three times before a commit that touches `src/ui`; it must be green and warning-free each time. UI tests are `*.browser.test.tsx` and cannot reproduce real pointer sequences, the real popup or the real Esc (R99).
- No notes about mutation checks anywhere (O31): not in code, comments, commit messages or docs.
- The Stop hook may print lint errors from files another agent is editing; ignore errors outside your files.
- Commit messages are short, imperative, and end with the line `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Write the report to the path in your dispatch.

## Tasks

### Task 1: One home for the prefix and note limits (candidate 4)

Files: `src/core/create/limits.ts` and `limits.test.ts` (new), `wording.ts`, `options.ts`, `domain.ts`, `src/shell/extension/messages.ts`, and the tests that import the moved names. Read those files first.

1. `src/core/create/limits.ts` exports `MAX_NOTE` (200), `MAX_PREFIX` (64), `PREFIX_PATTERN` (the one regex, `^[a-z0-9_]{1,MAX_PREFIX}$`, built from `MAX_PREFIX`) and `stripToPrefix(text): string` (removes every character outside `[a-z0-9_]`, then cuts to `MAX_PREFIX`; this is the logic now inline in `domain.ts:67-77`; keep that function's exact output, including its lower-casing and first-label steps in `domain.ts`). No imports from `tldts`, `site.ts`, React or `browser.*`.
2. `PREFIX_PROBLEM` in `wording.ts` is built from `MAX_PREFIX` (`Letters, numbers and _ only (max ${MAX_PREFIX})`); its text is unchanged. `wording.ts` no longer defines or re-exports the limits.
3. `options.ts`, `domain.ts` and `messages.ts` import from `limits.ts` and drop their local copies of the pattern. The message guard (`messages.ts`) must still reject exactly what it rejects today: keep its existing tests green unchanged.
4. `limits.test.ts`: the pattern accepts 1 and 64 characters of `[a-z0-9_]`, rejects 0, 65, upper-case, `-`, `.`, whitespace and non-ASCII; `stripToPrefix` drops disallowed characters and cuts at 64; `PREFIX_PROBLEM` contains the number `MAX_PREFIX`.
5. Existing tests that import `MAX_PREFIX`/`MAX_NOTE` from `wording` are updated to import from `limits`; no other test changes. `pnpm check` and `pnpm test:ui` green (the UI tests are untouched).
6. Commit: "Keep the prefix and note limits in one core module".

### Task 2: The create state machine as a pure core module (candidate 3, part 1)

Files: `src/core/create/machine.ts` and `machine.test.ts` (new). Read `src/ui/hooks/useCreate.ts`, `src/core/create/options.ts` and `src/core/create/wording.ts` first, and `src/ui/hooks/useCreate.browser.test.tsx` for the behaviours that must be preserved.

Design (the implementer fills in details, keeping behaviour identical to `useCreate`):

- `MachineState`: `options`, `pristine`, `seenOrigin`, `open`, `editing` (`'prefix' | 'note' | 'domain' | null`), `phase` (`'idle' | 'creating' | 'copied' | 'created'`), `error` (`{ seq: number } | null`), `errorSeq` (counter), `trimmed`, `domainFlagged`.
- `initialMachine(origin: string | null): MachineState`.
- `transition(state, event, context): MachineState`, pure, no `Date`, no timers, no promises. `context` carries what the hook derives and the machine only reads: `{ disabledReason: string | null; chevronDisabled: boolean }` (the `createView` output for the current options, so the machine never imports `createView`'s inputs).
- Events: `originChanged(origin)`, `typePrefix(value)`, `typeNote(value)`, `typeDomain(value)`, `commitDomain`, `clearDomain`, `toggleOpen`, `editing(next)`, `press` (the Create button), `createSucceeded({ copied })`, `createFailed`, `doneElapsed`, `errorEnded`.
- Rules copied from `useCreate` (each needs a test): option edits and `commitDomain`/`clearDomain`/`toggleOpen`/starting an edit (`editing` non-null) are ignored while `phase === 'creating'`, ending an edit (`editing(null)`) is always allowed; `press` only acts in `idle`: with a `disabledReason` nothing is sent, and `REASON_DOMAIN` sets `domainFlagged`; otherwise `phase` becomes `creating` and `error` clears; `createSucceeded` sets `phase` to `copied` or `created`, resets `options` to `initialOptions(origin-at-press)` — keep the exact origin semantics the hook has (it resets with the `origin` captured when the press happened) — and clears `pristine`/`trimmed`/`domainFlagged`/`open`/`editing`; `createFailed` returns to `idle`, increments `errorSeq` and sets `error: { seq }`, keeping options and panel; `doneElapsed` moves `copied`/`created` to `idle`; `originChanged` replaces the options only while `pristine`; `typeDomain` clears `trimmed`; `commitDomain` sets `trimmed` from the commit result and `domainFlagged` when the committed domain is non-empty; `clearDomain` clears both; `toggleOpen` closes and clears `editing` when open, does nothing when `chevronDisabled`.
- The machine reports whether a press started a request by the state change itself (`phase` went `idle` → `creating`); it performs no effects.

Write `machine.test.ts` first (node project, no browser): cover every rule above, including: ignored-while-creating for each of the seven blocking events, `editing(null)` allowed, failure seq increments across two failures, reset after success keeps nothing of the old options, `press` twice in a row from `idle` changes state once (the second sees `creating`), `originChanged` while pristine vs after an edit. The module imports only from `./options`, `./wording`, `./limits` and `../types` (no `tldts`, no `site.ts`: check `src/core/create/options.ts`'s imports; if it already reaches `site.ts` the background-import test still passes because the background never imports the machine). `src/core/purity.test.ts` and `background-imports.test.ts` stay green.

Commit: "Add the create state machine as a pure core module".

### Task 3: useCreate runs on the machine (candidate 3, part 2)

Files: `src/ui/hooks/useCreate.ts` only (plus the machine if a missing event is found; then add its test). `CreateModel` and `UseCreateInput` stay exactly as they are; `App.tsx`, `CreateBar.tsx` and the existing `useCreate.browser.test.tsx` stay **unchanged and green**: that is the proof of no behaviour change.

- The hook holds the machine state in `useState` plus a ref that is updated synchronously on every transition (`const next = transition(ref.current, event, context); ref.current = next; setState(next)`), so two presses in one tick see the same in-flight state without the old `phaseRef`/`setPhase` pair.
- Effects stay in the hook: calling `createAlias(buildCreateArgs(options))` when a `press` moved `idle` → `creating`; awaiting `onCreated` and mapping a throw to `copied: false`; mapping a rejected `createAlias` to a failure; the `DONE_MS` timer that dispatches `doneElapsed`; the `mounted` guard and timer cleanup on unmount (no event after unmount, no timer left); `view` from `createView`.
- The hook shrinks; `CreateModel` handlers become thin dispatches.
- Run `pnpm test:ui` three times: all 144 browser tests green and unchanged.
- Commit: "Run useCreate on the create state machine".

### Task 4: Prune the useCreate browser tests

File: `src/ui/hooks/useCreate.browser.test.tsx`. For each browser test, decide: **keep** if it needs the real hook (effect wiring and arguments to `createAlias`/`onCreated`, `copied`/`created` from the `onCreated` result, a rejected `createAlias` or a throwing `onCreated`, the `DONE_MS` boundary, unmount while pending, no timer left, the same-tick double press, the `view`/`origin` plumbing); **delete** if a `machine.test.ts` test asserts the same behaviour (initial state, origin following while pristine, the seven blocked events, disabled press and `REASON_DOMAIN`, reset after success, failure seq, trimmed/flagged rules, toggle/chevron rules). List in the report, per deleted test, the machine test that covers it. Do not weaken a kept test. Shared helpers that no remaining test uses are deleted. `pnpm test:ui` three times green. Commit: "Keep only the hook wiring tests in useCreate.browser".

### Task 5: EditableLine without the inert modifier classes (candidate 6)

Files: `src/ui/components/EditableLine.tsx`, `src/ui/components/CreateBar.css`, `EditableLine.browser.test.tsx` and `CreateBar.browser.test.tsx` only where they assert the removed classes.

1. Remove the `create-line__text--inert` and `create-line__clear--inert` classes; style the disabled look with `[aria-disabled='true']` on `.create-line__text` and `.create-line__clear` (same visual result: the CSS rules at `CreateBar.css:197-203` and `:263` change their selectors only). `aria-disabled` is already on both buttons when `disabled`.
2. Remove the redundant `if (editing) inputRef.current?.focus();` in the × `onClick`; keep the text-mode `buttonRef.current?.focus()`.
3. Do not touch `create__button--inert` in `CreateBar` (see the findings).
4. Tests: replace assertions on the removed classes by assertions on `aria-disabled` (the behaviour); the × focus tests must stay green unchanged. Look at the computed style in one test only if a test already did.
5. `pnpm test:ui` three times green, then `pnpm check`. Commit: "Drop the EditableLine inert classes and a redundant focus call".

### Task 6: Documentation

Files: `docs/decisions.md`, `docs/plans/step-4-simplify.md` (status), `CLAUDE.md` only if a command or rule changed (it should not).

- P16: mark candidates 3, 4 and 6 done (with this plan as the pointer; name what was actually done, including that 4 was mostly already in one place and 6 was EditableLine only) and the others as skipped with the reasons in this plan; keep the row's numbering.
- A ruling (next free R number, same table and column set as neighbours, dated 2026-11-11) for the machine: pure `transition(state, event, context)` in `src/core/create/machine.ts`, effects stay in `useCreate`, the ref-synchronous transition replaces the phase ref; and one for the limits module. Amend R94's sentence about where `messages.ts` takes the limits from (`core/create/limits.ts`, not `wording.ts`).
- Update this plan's status line to implemented/not merged and add an "As built" section with what differed from the plan. No notes about mutation checks.
- Commit: "Record the step 4 simplification pass".

### Task 7: Run the e2e scripts

No code changes unless a script needs a path or port fix (then report it instead of fixing). Run `pnpm build`, then `python3 spikes/e2e_popup_create.py` and `python3 spikes/e2e_popup_list.py` as `CLAUDE.md`/`spikes/REPORT.md` describe (read their headers first for prerequisites; Marionette ports 2853 and 2851; each script writes an alias address to the real system clipboard, P9; the create script needs `openssl` and a throwaway CA). Baselines at the step 4 merge: create 149 PASS / 0 FAIL / 1 SKIP; list 72 PASS / 0 FAIL / 2 SKIP, whose 500-alias first-paint median sits at the 100 ms limit (P8, deferred; report the number, do not treat a marginal miss as a regression unless a clear change from the baseline). Report counts, any FAIL with its text, and the P8 median. No commit. If a FAIL appears, do not fix; report with the failing step's output.

## As built

What differed from the plan above, and what it did and did not buy.

### Deviations

- `MachineState` has a `pressOrigin` field that the plan did not list. The reset after success uses the origin captured at the press, as the old hook did, so the machine has to remember it.
- `createSucceeded`, `createFailed` and `doneElapsed` are ignored outside `creating` (the first two) and `copied`/`created` (the last). The plan did not say what a stray event does.
- The plan said the machine would not reach `tldts`. It does, transitively through `options.ts`. That is UI-only: the background never imports the machine, and `src/shell/background-imports.test.ts` stays green.
- `CreateBar.tsx` re-exports `CreatePhase` and `CreateField` from the machine instead of defining them.
- Candidate 4: the limits were already defined once, in `wording.ts`. The repeated parts were the prefix pattern (`options.ts`, `messages.ts`), the character class (`domain.ts`) and the "max 64" inside `PREFIX_PROBLEM`. `limits.ts` now holds all of them (R101).
- Candidate 6: only `EditableLine` changed. The `--inert` classes on its text and × buttons are gone (CSS keyed to `[aria-disabled='true']`), and so is the redundant focus call in the × `onClick`. `create__button--inert` on the main button and chevron stays, because its inert class applies in the creating, copied and created phases independently of `aria-disabled` (the main button carries `aria-disabled={off}`, the chevron `aria-disabled={view.chevronDisabled}`), so it was not merged into it. Nothing pinned the CSS that now carries the disabled look, so four computed-style tests were added (cursor and hover, enabled and disabled).
- Pruning: `useCreate.browser.test.tsx` went from 35 test declarations and 530 lines to 20 test declarations and 332 lines. Each deleted test is covered by a named test in `machine.test.ts`. Two wiring checks (chevron-disabled and editing) were deleted and then restored after review. The kept tests cover hook wiring, timers, unmount, the double press, the two disabled-press cases, and the handler wiring (chevron-disabled, editing, `onErrorEnd`, domain clear, panel close).

### What it bought

Production code went up by about 100 lines: the machine is new (166 lines) and the hook shrank only from 233 to 159 lines. The gain is that the transitions are tested in node (`machine.test.ts`) and the hook's browser tests are about 200 lines shorter. It is not fewer production lines.

### Limitations

- `useCreate` dispatches `originChanged` in the render body, which writes the ref during render (an `oxlint-disable react/refs` with a reason). No divergence between the ref and React state is reachable today: there is no Suspense, no transition and no error boundary, `origin` changes once, and StrictMode is safe. It would be unsafe under concurrent rendering. The alternative is an updater `setState` in render plus a layout-effect ref sync. Recorded in R100.
- The handlers `useCreate` returns now change identity when `status`, `addressDomain` or the tab host change, instead of when the options or the panel change. Nothing depends on their identity.

### Skipped

Candidates 1, 2, 5, 7, 8 and 9, for the reasons under "Decisions already taken". Candidate 1 stays open for the owner.
