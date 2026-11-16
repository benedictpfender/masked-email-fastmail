# Simplification batch 9: create glue and AliasRow

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Shorten two components without changing what the user sees:

- `CreateBar` takes the create model as one prop instead of eighteen;
- `AliasRow` gets its repeated wording from core and builds its footer buttons from one list.

**Architecture:** Two tasks on branch `simplify-b9`, branched from `main` and merged once the reviews are clean (O59).

**Tech Stack:** React 19, TypeScript, Vitest browser mode.

**Spec:** `docs/plans/simplification-analysis.md` §3.4 (A12) and §3.5 (A15); `docs/decisions.md` O54, O58, O61 and R100.

## Global Constraints

- Prefix every `pnpm`, `node` or `git commit` with `env -u NODE_OPTIONS`. Never use `--no-verify`. Run `pnpm check` and `pnpm test:ui`. P28's wall-clock App test may flake: rerun once.
- **No user-visible change (O54).**
  - Every text, focus move, ARIA attribute and render result stays the same.
  - The CreateBar, EditableLine, AliasRow, AliasList, useCreate and App browser tests keep their assertions. Only how a test harness builds its props may change.
- **Production lines must go down.** Each task reports the production and test line deltas. If a step does not shorten the code, skip it and say so.
- **Out of scope:**
  - the `useCallback` wrappers in `useCreate`, which give children stable identities;
  - moving the `RowState` and `RowActions` types, which batch 12 rewrites;
  - the read-only `RowNote` for deleted rows, unless it is clearly shorter.
- Rulings follow O58. Append `#### R174 · Ruling` at the end of `docs/decisions.md`.

## Review Focus

1. **A create guard removed that the machine does not cover.** Typing or pressing while creating, and pressing in a phase other than idle, must still change nothing.
2. **A text that changes by a character**: "Last mail …", "No mail yet", "Created …", "✓ Copied", "Couldn't copy". Also the order or labels of the footer buttons.
3. **A re-render loop or a lost memo.** `AliasRow` is `memo`. The props it gets must keep their identities.

---

### Task 1: `CreateBar` takes the model

**Files:**

- Modify: `src/ui/components/CreateBar.tsx`, `src/ui/App.tsx`, `src/ui/hooks/useCreate.ts` (export `CreateModel` if it is not exported already).
- Test: `src/ui/components/CreateBar.browser.test.tsx` (its harness only).

- [ ] **Step 1: Create the branch.** `git checkout -b simplify-b9`, then record the counts with `pnpm test` and `pnpm test:ui`.
- [ ] **Step 2: Change the props.** `CreateBar`'s props become `{ model: CreateModel; addressDomain: string | null }`, with the actual type of `addressDomain` kept. App passes `model={create}`. Delete the props interface fields and the destructure that only forwarded the model.
- [ ] **Step 3: Delete the repeated guards.** Delete the "ignore input while creating" and "press only when idle" checks in `CreateBar` and `useCreate` that the machine already applies (`src/core/create/machine.ts`: typing events are ignored while creating, and `press` acts only in idle). Keep any check the machine does not cover. Name each one you keep in the report and say why.
- [ ] **Step 4: Update the harness.** The `CreateBar` test harness builds one model object with the same defaults. Its assertions do not change.
- [ ] **Step 5: Verify and commit.** Run `pnpm check` and `pnpm test:ui`, and report the line deltas. Commit: "Pass the create model to CreateBar as one prop".

### Task 2: `AliasRow` wording and footer

**Files:**

- Modify: `src/ui/components/AliasRow.tsx` and `src/core/list/wording.ts`.
- Test: `src/core/list/wording.test.ts`.

- [ ] **Step 1: Write the failing test.** In `wording.test.ts`, add a table test for these functions, which do not exist yet:
  - `lastMailText(lastMail: Date | null, now: Date): string`, the summary line ("No mail yet", or "Last mail <relative> · <date time>");
  - `lastMailDetail(lastMail: Date | null, now: Date): string | null`, the detail line text after "Last mail";
  - `createdText(created: Date, now: Date): string`.

  Use the exact strings `AliasRow` renders today (AliasRow.tsx:180-189, :336-343, :389). Run it and see it fail.

- [ ] **Step 2: Implement them.** Write the three functions in `wording.ts`, using `relativeLong` and `formatDateTime` from `core/relativeTime`. `AliasRow` calls them, and its local `lowerFirst` goes.
- [ ] **Step 3: One list for the footer buttons.** Cancel, Delete anyway, Restore and Delete become one list of `{ label, className, onClick, … }` rendered in a single map, if that is shorter than four elements. Order, labels, classes and ARIA stay identical.
- [ ] **Step 4: Verify.** Run `pnpm check` and `pnpm test:ui`. The AliasRow and AliasList browser tests must pass unedited. Report the line deltas.
- [ ] **Step 5: Record R174 and commit.** Append R174: "CreateBar takes the create model as one prop and relies on the machine's guards; AliasRow takes its last-mail and created wording from core and renders its footer buttons from one list (simplification A12, A15)." Commit: "Move AliasRow's wording to core (R174)".
