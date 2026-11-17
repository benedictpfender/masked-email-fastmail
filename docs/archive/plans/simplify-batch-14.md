# Simplification batch 14: the decisions index, the archive and the plans

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `docs/decisions.md` an index of the current rules, archive the full text, the measurement logs and the merged plans, and keep what is still binding where a reader finds it.

**Architecture:** Seven tasks on branch `simplify-b14`, cut from `main`. Task 1 freezes the full text and the measurements in `docs/archive/`. Tasks 2–6 each rewrite one range of `docs/decisions.md` in place into index blocks. Task 7 moves the plans and fixes CLAUDE.md and the handoff. Documentation only: no file under `src/`, `e2e/` or the config changes.

**Tech Stack:** Markdown, oxfmt; a throwaway checker script in the workspace (not committed).

**Spec:** `docs/plans/simplification-analysis.md` §6 (D2–D4) and §7.2 row 14. `docs/decisions.md`: O54, O58, O60, O61, O63, R162, R176–R179.

## Remeasured on `5264cfb`

- `docs/decisions.md`: 143,338 bytes, 1,687 lines, 275 IDs (63 O, 179 R, 33 P), all as `#### ID` blocks.
- `src/` cites 99 distinct IDs in 87 files; `e2e/`, `design/handoff.md` and CLAUDE.md add more (118 distinct in all). Every one has a block; none cites a superseded ID.
- Stale "not yet merged" lines: `step-3-list.md` (lines 3 and 461), `step-4-create.md`, `step-4-simplify.md`, `ui-harness.md`.
- **The D3 list does not match the file.** R119 holds no measurement (it is row behaviours, amended by R178). The blocks that hold measurement logs are P8, P20, P25, R114, R120, R126, R134, R155 and R157; O40 and O63 hold one figure each as their outcome. The latency gate's detail is only in the archived batch 12–13 plan. (O66.)
- Messages, from the code: `alias/change`, `alias/create`, `changes/dismiss`, `connection/clearToken`, `connection/saveToken`, `connection/sync`, `icons/save`.
- Storage writers, from the code: the background writes every key under the one lock (connection, change, create and icon services); the popup writes only `listSort` and `addressDomain` and removes `unseenCreateId`.

## Global Constraints

- Prefix every `pnpm`, `node` and `git commit` with `env -u NODE_OPTIONS`. Never use `--no-verify`. Each task ends with `env -u NODE_OPTIONS pnpm check` green and the checker passing.
- **Index block format** (one block per ID, never a table, R162):
  - heading `#### <ID> · <Kind> · <Step> · <Status>`. Kind is `Owner`, `Ruling` or `Gap`. Step is the step whose build or review raised the entry, from its own text, else its archive section: `Spike`, `Step 2` … `Step 7`, `UI harness`, `Step 4 simplification`, `Simplification`. Status is one of `Active`, `Amended by X`, `Superseded → X`, `Open`, `Parked`, `Closed`, `Partly closed` (a gap with items).
  - body: the **current** rule in one or two sentences, with every later amendment folded in and no names of functions, events, files, sizes or hashes (O58). A gap with items says which items are still open.
  - a superseded ID is the heading alone, with no body.
- **Where the truth comes from, in order:** the code on the branch, then the latest amending block, then the archive text. Where the code and the archive disagree with no ruling to explain it, the implementer stops and reports it; it becomes a new ruling, not a silent rewrite.
- **The cross-reference file** `.superpowers/sdd/simplify-batch-14/xref.md` lists, for each ID, every later block that names it. An implementer reads every listed block before writing an ID's sentence; a reviewer does the same independently.
- The archive is byte-for-byte the `5264cfb` file plus a header and one `<a id="ID"></a>` line before each heading. Nothing in `docs/archive/` is edited after Task 1, except plans moved into it in Task 7 (their status lines fixed first).
- The index size is reported, never targeted: do not cut words to make it smaller.
- Reviews per task and the final review run on opus. Rulings follow O58 and are appended in the task that makes them.

## Review Focus

1. **An amendment not folded in.** A later block amends an ID whose heading never said so (for example R81, R94, R101 and R105 by R172, R141 by R157, R99 by R163). The xref finds them; the reviewer checks each one.
2. **A sentence true to the archive but not to the code.** R103 and R116 still describe the deleted queue module; R100 lists machine events. The sentence states what the code does now.
3. **A gap's items with the wrong status.** P16, P18, P24 and P29 have items closed by blocks that are themselves superseded (P18 cites O41 and R121 for items O60 now covers).
4. **An ID lost, doubled or unresolvable.** Every archive ID has exactly one index block; every ID cited in `src/`, `e2e/`, `design/`, CLAUDE.md and the non-archived docs has one.
5. **The archive drifts.** oxfmt or an editor changes a byte of the frozen text, or an anchor line is malformed.

---

### Task 1: Freeze the full text and the measurements

**Files:** create `docs/archive/decisions-full.md`, `docs/archive/measurements.md`; workspace `check.py`, `xref.md`.

- [ ] **Step 1: Branch** `git checkout -b simplify-b14` from `main`; commit this plan as "Plan simplification batch 14".
- [ ] **Step 2: Checker** `.superpowers/sdd/simplify-batch-14/check.py`, run as `python3 -I <path>`. It fails unless: (a) the archive with its header and anchor lines removed equals `git show 5264cfb:docs/decisions.md`; (b) the archive IDs and the index IDs are the same set plus the IDs added in this batch, each exactly once; (c) every ID cited outside `docs/archive/` has an index block; (d) every index heading matches the format above; (e) every passage in `measurements.md` is a substring of the archive, or of the batch 12–13 plan for the latency gate. (b) and (c) are expected to fail until Task 6.
- [ ] **Step 3: xref** generated from the archive: for each ID, the IDs of later blocks whose text names it, with the sentence that names it.
- [ ] **Step 4: Archive.** Copy the file, add the anchors and a header: frozen at batch 14, the index is `docs/decisions.md`, and IDs from R180 on exist only there.
- [ ] **Step 5: Measurements** (the O66 list). One section per ID, the measurement passages copied verbatim, plus a "Latency gate (batch 12)" section copied from `docs/archive/plans/simplify-batch-12-13.md`.
- [ ] **Step 6: Verify and commit:** `pnpm check`, checker (a), (e). Commit: "Archive the full decisions text and the measurement logs (D2, D3)".

### Task 2: Index the spike, step 2 and the first gaps

**Files:** `docs/decisions.md` lines for O1–O15, R1–R21, R37, P1–P12, and the file header.

- [ ] **Step 1: Header.** Replace the intro with: what the index is, the block format, the statuses, where the full text and the measurements are, and how to add (at most three sentences, O58), amend (O65: the amended block's status and sentence change together) and supersede.
- [ ] **Step 2: Rewrite** each block in the range to the format, reading its archive text, its xref entries and the code it describes. Section intros keep their plan links with the archived paths.
- [ ] **Step 3: Verify and commit:** `pnpm check`, checker (d) for the range. Commit: "Index the spike and step 2 decisions (D2)".

### Task 3: Index step 3

**Files:** `docs/decisions.md`, O16–O23 and R22–R71. Task 2's Steps 2 and 3. Commit: "Index the step 3 decisions (D2)".

### Task 4: Index step 4, the UI harness and the step 4 simplification

**Files:** `docs/decisions.md`, O24–O31, R72–R101, P13–P17. Task 2's Steps 2 and 3. R100's sentence states the create machine's behaviour, not its events. Commit: "Index the step 4 decisions (D2)".

### Task 5: Index steps 5 and 6

**Files:** `docs/decisions.md`, O32–O45, R102–R134, P18–P24. Task 2's Steps 2 and 3. R103 and R116 state R176's rule; R114's and R126's PASS counts and R120's and R134's logs leave the body (threshold and outcome only, pointer to the measurements file). Commit: "Index the step 5 and 6 decisions (D2, D3)".

### Task 6: Index step 7 and the simplification

**Files:** `docs/decisions.md`, O46–O63, R135–R179, P25–P33. Task 2's Steps 2 and 3, without the commit; P25's, R155's and R157's logs leave the body as in Task 5.

- [ ] **Append R180:** the decisions log is an index of current rules, one block per ID with kind, step and status and its amendments folded in; the full text as it stood before the index, and the measurement logs, are kept unchanged in the archive. Append O64, O65 and O66 as worded under Owner answers, and mark O58 amended by O65 (its sentence restated). Append R181 (the code/archive corrections), P34 (the single-label tab host) and P35 (a failed running change with another waiting leaves no strip). The final review added P36 (a click after a reopen hides the earlier popup's pending fields). Checker (b) and (c) now pass. Commit: "Index step 7 and the simplification decisions (D2, R180)".

### Task 7: Plans, CLAUDE.md, handoff and the final verify

**Files:** `docs/plans/*` → `docs/archive/plans/`, CLAUDE.md, `design/handoff.md`, `docs/decisions.md`.

- [ ] **Step 1: Status lines.** In the four stale plans, "not yet merged" becomes "Merged into `main` on <date> (<merge hash>)", from `git log --merges`.
- [ ] **Step 2: CLAUDE.md.** Under Architecture rules add: the seven message types are the only popup-to-background channel; the background import graph must not reach `tldts`, `src/core/site.ts`, React or `src/ui` (the background-imports test enforces it); the background writes every stored key under one lock that is never held across a request, and the popup writes only `listSort` and `addressDomain` and removes `unseenCreateId`. Update the decisions sentence to name the index and the archive.
- [ ] **Step 3: Move** the nine plans (step-2-settings-sync, step-3-list, step-4-create, step-4-simplify, step-5-actions, step-6-failure-bar, step-7-site-icons, ui-harness, simplify-batches-1-3) with `git mv`; the analysis stays (O64). Fix every path to them outside `docs/archive/`.
- [ ] **Step 4: Handoff.** §20 "Failure bar, fade and reopen rule": "Closed by step 6 (R121, R125)" cites O60, R177, R179 and R125. The "Designer sign-off" row cites O60, R177 and R179 in place of O41, O43, O45, R121, R122, R128, R130 and R131.
- [ ] **Step 5: Append R182:** the merged step plans are archived; what stays binding from them is in CLAUDE.md. Commit: "Archive the merged plans and keep their binding rules in CLAUDE.md (D4, R182)". (R181 became the code/archive corrections ruling, so the plans ruling is R182.)
- [ ] **Step 6: Final verify.** The full checker, `pnpm check`, `git diff --stat main -- src e2e` empty. Report the index size in bytes against 143,338 and the archive sizes. Final review on opus against the Review Focus, sampling at least one block per task against code. Merge per the batch process; this plan moves to `docs/archive/plans/`.

## Owner answers (2026-11-17), appended in Task 6

- **O64:** `docs/plans/simplification-analysis.md` stays in `docs/plans/`; it is not archived.
- **O65:** an amending ruling also rewrites the amended block: its status, and its sentence restated as the amended rule, in the same commit. Amends O58's "by changing its heading only".
- **O66:** the measurement logs that move are P8, P20, P25, R114, R120, R126, R134, R155 and R157, plus the batch 12 latency gate; R119 is not one (it corrects D3's list).
