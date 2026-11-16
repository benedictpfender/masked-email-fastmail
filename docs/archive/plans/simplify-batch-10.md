# Simplification batch 10: CSS utilities

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove repeated CSS blocks: the quiet icon button, the quiet text button, text truncation, the icon cell, and a second spin keyframe. The popup must look exactly the same.

**Architecture:** Two tasks on branch `simplify-b10`, branched from `main` and merged once the reviews are clean (O59).

- Task 1 writes a screenshot script and takes the baseline.
- Task 2 changes the CSS and compares the screenshots.

**Tech Stack:** Plain CSS with variables (`src/ui/styles/tokens.css`, `src/ui/styles/base.css`, one file per component). Python 3 and Marionette through `e2e/lib.py` for the screenshots.

**Spec:** `docs/plans/simplification-analysis.md` §3.5 (A14); `docs/decisions.md` O54, O58 and O61.

## Global Constraints

- Prefix every `pnpm`, `node` or `git commit` with `env -u NODE_OPTIONS`. Never use `--no-verify`.
- **Pixel-identical (O54).** Every screenshot taken after the change must equal its baseline. A difference is either explained by the report as invisible, with both images read, or fixed.
- **Lines must go down.** Report the CSS line count before and after. A utility that does not shorten the CSS is not added.
- **Classes may be added, never renamed.** The browser tests and the e2e select elements by component class names, so a utility class goes alongside the existing class (`class="alias-row__copy icon-button"`), and every existing class name stays.
- The screenshot script lives at `e2e/shots.py`, uses `e2e/lib.py`, and is run by hand. It is not a test and has no checks.
- The ruling follows O58. Append `#### R175 · Ruling` at the end of `docs/decisions.md`.

## Review Focus

1. **A cascade-order change.** A utility in `base.css` loads before or after a component rule and wins or loses where it did not before, especially for hover, `:focus-visible`, `[aria-disabled]` and dark-mode overrides.
2. **A view the screenshots miss**: a hover state, the reduced-motion path, or a disabled row.
3. **A token used once moved to a component file** where another component quietly used it too.

---

### Task 1: Screenshot script and baseline

**Files:** create `e2e/shots.py`.

- [ ] **Step 1: Create the branch.** `git checkout -b simplify-b10`.
- [ ] **Step 2: Write `e2e/shots.py`.** It reuses `lib.start` and the create script's fake and fixture setup: copy only what it needs, or import it if a clean import exists. It opens the real popup and saves a PNG of the popup panel for each of these views, to a directory given on the command line:
  1. the list, connected, on a site with aliases;
  2. one row expanded;
  3. a disabled row and a deleted row under the All filter;
  4. the create panel open, with the create line in text mode;
  5. the same line in field mode;
  6. Settings, connected;
  7. Settings, token rejected;
  8. a failure strip on a row;
  9. the failure bar;
  10. the funnel menu open;
  11. the Undo bar;
  12. the delete question ("Delete anyway").

  Seed each view through storage, the way the e2e groups do, and wait for a condition, not for time.

- [ ] **Step 3: Take the baseline.** Run `env -u NODE_OPTIONS pnpm build && python3 -I e2e/shots.py <work-dir> .output/firefox-mv3 <out-dir>` twice into two directories. Report whether each view is byte-identical between the two runs. A view that differs between two runs of the same build cannot serve as a baseline: fix its setup or drop it, and say which.
- [ ] **Step 4: Commit.** "Add a screenshot script for visual checks"

### Task 2: The CSS utilities

**Files:** modify `src/ui/styles/base.css`, `src/ui/styles/tokens.css`, the component CSS files named below, and the TSX that renders those elements (it only adds a utility class).

- [ ] **Step 1: Add the utilities.** Add each to `base.css` only where it replaces at least three identical blocks:
  - `.icon-button`, the quiet 28 px icon button, currently in FailureStrip, FailureBar, SearchField (two blocks), Settings, CreateBar and AliasRow;
  - `.quiet-button`, the quiet text button, currently in FailureStrip `__retry`, FailureBar `__show`, UndoBar `__button` and Settings `__retry`;
  - `.truncate`, the overflow, nowrap and ellipsis trio;
  - `.icon-cell`, `display: flex; flex: none` for icon spans.

  Delete the copies they replace, and add the class to the matching elements.

- [ ] **Step 2: Clean up the spin and the tokens.**
  - Keep one spin keyframe instead of `create-spin` and `footer-spin`, keeping each element's current duration.
  - Replace `height: 28px` with `var(--icon-button)` where the token equals it.
  - Move a token that `git grep` shows used in exactly one CSS file into that file, as a local custom property or an inline value, if that shortens `tokens.css`.
- [ ] **Step 3: Verify the code.** Run `pnpm check` and `pnpm test:ui`. Both must pass unedited (P28 may flake: rerun once).
- [ ] **Step 4: Verify the look.** Build, then run `e2e/shots.py` into a new directory and compare each PNG with the Task 1 baseline. Every view must be byte-identical, or be explained: read both images with the Read tool and describe the difference. Fix any visible difference.
- [ ] **Step 5: Record R175 and commit.** Report the CSS line count before and after (`find src -name '*.css' | xargs wc -l`). Append R175: "Repeated CSS for the quiet icon button, the quiet text button, truncation and icon cells lives once in base.css as utility classes, and the popup is pixel-identical before and after (simplification A14)." Commit: "Share the repeated CSS as utilities (R175)".
