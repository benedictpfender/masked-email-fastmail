# Fold the decisions index into the documents — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Retire `docs/decisions.md`: every rule that still governs the add-on lives in `docs/features.md`, `docs/design.md` or `docs/architecture.md`; known gaps live in a new `docs/gaps.md`; no decision ID is left anywhere in the tree.

**Architecture:** The documents become the only spec. Each document section's `Rules:` line names the blocks that govern it; those blocks are folded into that section and the line is deleted. Blocks no section cites are triaged below. Code and test comments keep their explanation and lose the ID.

**Tech Stack:** Markdown; TypeScript, CSS and Python comments and test names only (no behaviour change).

**Spec:** the owner's rulings of 2026-12-19: "Fold into the docs" (retire the index, the documents are the only spec, CLAUDE.md's decision process is rewritten) and "docs/gaps.md" (one line per gap, no IDs, grouped Open / Parked; closed gaps dropped). Source of every rule: `docs/decisions.md` at the plan's base commit.

## Global Constraints

- Fold the substance of a rule (what the add-on does, how it looks, what it stores or sends, how it is built), not its history. State a reason only where it stops a well-meant wrong change (for example why the lock is never held across a request); never invent a reason the block does not give.
- Drop outright: superseded headings; closed gaps; amendment chains (the amended block already states the rule); process and bookkeeping (who decided, which model ran, plan and ledger rules, history rewrites, licence holder, repo name, git identity, version choice); records of past steps; rules for the decisions file itself.
- Where a document already states a rule, change nothing but the `Rules:` line. Never weaken or reword a stated rule while folding.
- No `O`, `R` or `P` decision ID (`[ORP][0-9]{1,3}` as a word) and no mention of `decisions.md` may remain in the tree when Task 6 ends, except inside this plan, which is deleted on merge.
- The documents are for people: short sentences, no file paths except where a maintainer needs one, no agent process text (that stays in CLAUDE.md). Rough ceilings: features 300 lines, design 210, architecture 280.
- No behaviour change: `pnpm check` passes on every commit; `pnpm test:ui` passes after Task 5; `python3 -m py_compile e2e/*.py` passes.
- Every implementer report lists, for each block it handled, one line: `ID → <doc>, <section>` or `ID → dropped (<category>)`. The review samples it against `docs/decisions.md`.
- Commits carry no attribution or co-author lines; never `--no-verify`.

## Review Focus

1. A rule stated only in a block (on no `Rules:` line) silently lost; the triage table below is the check.
2. A code comment whose only explanation was the ID (for example "(R123)" beside 88 %), now unexplained: it gets a short reason or a document pointer.
3. A partly closed gap carried whole instead of only its open items.
4. A test or e2e check name that becomes ambiguous or identical to a neighbour once its ID is gone.
5. A folded sentence that contradicts what the code does: where block and code disagree, state the code and list it in the report.

## Triage of blocks on no Rules line

- Architecture, new section "Build and tooling": O13, O14, O9 (ID permanent from the first upload), R63 (keep its reason), R190.
- Architecture, Tests: O18, R114, R126, R152 (keep its reason).
- Architecture, Create service: R100, R101.
- Features, Delete and Undo: R110.
- Design, Row or Site tile: R47.
- Gaps: R161 (two documented limits, Parked).
- Code comment only (check the comment at the code states the reason; add it if missing, in Task 5): R98, R147, R149.
- Dropped: O8, O15, O16, O42, O54, O55, O57, O58, O59, O65, O75, O77, O78, O79, O82, O83, O84, O85, R20, R37, R49, R52, R93, R120, R134, R144, R145, R146, R151, R160, R162, R164, R165, R166, R167, R168, R169, R173, R174, R175, R180, R181, R191, R195, R196.

---

### Task 1: docs/gaps.md

**Files:** Create `docs/gaps.md`.

- [ ] **Step 1:** Read every `P` block whose status is Open, Parked or Partly closed, and R161. Write `docs/gaps.md`: a one-sentence intro ("Known gaps: what is missing or wrong and deliberately not fixed yet. Add a line when you find one; delete it when it is fixed."), then `## Open` (needs an action or an owner decision, for example the live checks) and `## Parked` (known and deferred). One bullet per gap, one or two sentences: what goes wrong and where. A partly closed gap carries only its open items. No IDs, no "not needed for v1" boilerplate.
- [ ] **Step 2:** Run `pnpm check`. Commit: "Collect the known gaps in docs/gaps.md".

### Task 2: architecture.md

**Files:** Modify `docs/architecture.md`.

- [ ] **Step 1:** For each section, read the blocks on its `Rules:` line; fold any rule the section does not yet state (Global Constraints decide what and how much); delete the `Rules:` line and any inline ID in the prose. Inline mentions of a gap become a plain statement of the limitation.
- [ ] **Step 2:** Fold the triage rows for Architecture; add the section "Build and tooling" before "Tests".
- [ ] **Step 3:** Run `pnpm check` (format). Commit: "Fold the architecture rules into architecture.md".

### Task 3: features.md

**Files:** Modify `docs/features.md`.

- [ ] **Step 1:** As Task 2 Step 1, for `docs/features.md`, plus the triage row for Features. Exact user-visible strings that blocks fix (wording) are kept verbatim where the document already quotes strings of that view.
- [ ] **Step 2:** Run `pnpm check`. Commit: "Fold the feature rules into features.md".

### Task 4: design.md

**Files:** Modify `docs/design.md`.

- [ ] **Step 1:** As Task 2 Step 1, for `docs/design.md`, plus the triage row for Design. Token names stay; values stay in `tokens.css`.
- [ ] **Step 2:** Run `pnpm check`. Commit: "Fold the design rules into design.md".

### Task 5: IDs out of code, tests and config

**Files:** Modify the files under `src/`, `e2e/` and `pnpm-workspace.yaml` that cite an ID (`git grep -n -w -E '[ORP][0-9]{1,3}' -- src e2e pnpm-workspace.yaml`), and the two `wording.ts` headers that name `docs/decisions.md`.

- [ ] **Step 1:** Remove each ID with its brackets and separators, keeping the sentence grammatical. Where the comment then gives no reason for a non-obvious choice, add the reason in a few words or a pointer `docs/<doc>.md, <Section>` that holds it. Test, describe and e2e `check(...)` names lose their IDs and stay unique within their file. The wording headers say the strings are the add-on's visible wording, described in `docs/features.md`. The `pnpm-workspace.yaml` comment points at architecture.md, Build and tooling.
- [ ] **Step 2:** Check R98, R147 and R149's reasons are stated at their code (triage row); add any that is missing.
- [ ] **Step 3:** Run `pnpm check`, `pnpm test:ui`, `python3 -m py_compile e2e/*.py`. Commit: "Drop decision IDs from code, tests and config".

### Task 6: retire the index

**Files:** Delete `docs/decisions.md`. Modify `CLAUDE.md`, `README.md`, `PRIVACY.md`, `docs/listing.md`.

- [ ] **Step 1:** Replace CLAUDE.md's first paragraph with one that keeps its non-decision content (the three documents and what each holds; README, PRIVACY.md and listing.md's audiences and duty to stay true; step plans in `docs/plans/` under about 150 lines, deleted on merge) and states the new process: if reality contradicts the spec, report it and propose a change, never silently deviate; a change to behaviour, looks or internals updates the matching section of the three documents in the same commit, and its reason goes in the commit message; known gaps live in `docs/gaps.md`. Remove every other ID in CLAUDE.md, keeping the sentence.
- [ ] **Step 2:** README's Documentation list drops decisions.md and adds gaps.md. PRIVACY.md and listing.md lose their `Rules:` lines and any ID.
- [ ] **Step 3:** `git rm docs/decisions.md`. Run `git grep -n -w -E '[ORP][0-9]{1,3}' -- . ':!docs/plans'` and `git grep -n decisions.md -- . ':!docs/plans'`: both print nothing, or only hits you list and justify in the report as not decision IDs. Run `pnpm check`. Commit: "Retire the decisions index; the documents are the spec".
