# Simplification batch 6: e2e cut

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Marionette e2e scripts in `e2e/` shorter and faster without losing any check that only a real browser can make:

- share one helper library;
- delete the groups that repeat a lower layer;
- fold the token script into the create script;
- put the timing groups behind a flag;
- make the icons groups independent of their order (P29).

**Architecture:** Five tasks on branch `simplify-b6`, branched from `main` and merged once the reviews are clean (O59).

**Tech Stack:** Python 3 (standard library only), Marionette, headless `/Applications/Firefox.app`, and the WXT build in `.output/firefox-mv3`.

**Spec:** `docs/plans/simplification-analysis.md` §5.1 and §5.3; `docs/decisions.md` O44, O56, O58, O61, P22 and P29.

## Global Constraints

- Only files under `e2e/` and `docs/` change, plus `CLAUDE.md` if a command changes.
- **Running a script.** Build first with `env -u NODE_OPTIONS pnpm build`. Then run `python3 -I e2e/<script>.py <work-dir> .output/firefox-mv3 [group ...]`. Use a fresh work dir under a scratch folder outside the repo for every run, and give it a timeout of 10 minutes.
- **Importing the library.** `-I` does not put the script's directory on `sys.path`. Each script therefore starts with `sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))` before `import lib`.
- **No timer waits (O44).** No new check waits for a timer. A `time.sleep` is replaced only by `wait_for(condition)` on a condition the next check reads anyway.
- **Kept groups pass as before.** Every kept group must show the same PASS count before and after, apart from checks a task deletes on purpose. Task 1 records that baseline. A group that fails in the baseline is reported, not fixed. P22's token abort is known: rerun once.
- Rulings follow O58. Append them as `#### R<n> · Ruling` at the end of `docs/decisions.md`. This batch adds R170.

## Review Focus

1. **A lost check that only a real browser makes**: a real pointer, the real popup closing, a request body at the fake, storage across a close, the clipboard, or lock ordering under real clicks. The deletion lists below name only groups that a core or browser test covers.
2. **A shared helper that behaves differently from a copy.** One example is `run()` ignoring `ONLY` in a script that never had it. Another is a `Handler` branch that only one script needs.
3. **A `wait_for` that replaces a sleep but no longer waits for the state the next check reads.**

---

### Task 1: Baseline and the shared library

**Files:** create `e2e/lib.py`; modify all four `e2e/e2e_popup_*.py`.

- [ ] **Step 1: Record the baseline.** `git checkout -b simplify-b6`, build, then run each script once with no group filter. Record per group the PASS, FAIL, SKIP and INFO counts and the wall time of each script.
- [ ] **Step 2: Write `e2e/lib.py`.** Move into it the helpers that two or more scripts define with the same behaviour. That is at least:
  - the time helpers and the test data: `iso`, `ago`, `alias`;
  - the TLS setup: `openssl` and the certificate-authority setup;
  - the Marionette client `M`;
  - test bookkeeping: `record`, `check`, `skip`, `info`, `run`, which honours the group names given on the command line, and `wait_for`;
  - page helpers: `js`, `jsa`, `tab_keys`, `storage_set`, `storage_get`, `connection_fresh` and `chrome`;
  - popup helpers: `popup_msg`, `popup_eval`, `popup_keys`, `open_popup`, `close_popup` and `shot_popup`, plus `Popup` and `Tab`;
  - DOM helpers: `ev`, `exists`, `text_of`, `attr`, `focus`, `active`, `keys` and `storage_get_ui`.

  The fake Fastmail (`Fake`/`Handler`) goes in the library as one class whose session, get, set-create and set-update branches cover every script. A branch only one script needs stays in that script, as a subclass or a hook.

- [ ] **Step 3: Make the scripts use it.** Each script imports from `lib` and keeps only its own fixtures, groups and script-specific helpers. A helper whose copies differ stays local, and the report says why. Global state such as the Marionette connection and the fake becomes explicit library state set by one `lib.start(...)` call.
- [ ] **Step 4: Verify.** Build and run all four scripts. Every group must have its baseline counts.
- [ ] **Step 5: Commit.** "Share the e2e helpers in e2e/lib.py"

### Task 2: Delete the groups a lower layer covers

| Script                 | Delete these groups                                                                  | Covered by                                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `e2e_popup_actions.py` | `confirm`, `note-enter`, `note-esc`, `failure-kinds`, `seen-reopen`, `unseen-reopen` | The useRowActions confirm tests, RowNote and EditableLine, notice.test, and the App "opening the popup" tests         |
| `e2e_popup_create.py`  | `label`, `height`, `options`, `keys-tab`, `search`                                   | The CreateBar and useCreate tests (including the restored domain gate), O61 for height, and search.test               |
| `e2e_popup_list.py`    | `default list`, `funnel`, `commands`, `tab-out`, `search`, `expand`                  | view.test, sort.test, the FunnelMenu keyboard tests, commands.test, search.test, and the AliasRow and AliasList tests |

`seen-reopen` and `unseen-reopen` test the seen-handshake, which O60 replaces in batch 13. `funnel (mouse)` stays: it is the R98 real-pointer check.

- [ ] **Step 1: Check the `create` group before deleting `options`.** If `create` does not assert that a typed domain reaches the request's `forDomain`, move that single check out of `options` into `create`.
- [ ] **Step 2: Delete the groups.** Delete each group and any helper it leaves unused.
- [ ] **Step 3: Verify.** Build and run the three scripts. The kept groups must have their baseline counts.
- [ ] **Step 4: Commit.** "Delete the e2e groups a lower layer covers"

### Task 3: Fold the token script into the create script, and gate the timing groups

- [ ] **Step 1: Move the token checks.** Move the checks of `e2e_popup_token.py` (the token field locks to dots after accept and reopen) into `e2e_popup_create.py` as the group `token-reopen`, using the library. Then delete `e2e_popup_token.py`. Update the e2e mentions in `CLAUDE.md` and the handoff path lines that name the token script.
- [ ] **Step 2: Gate the timing groups.** `timing` and `icons timing` in `e2e_popup_list.py` run only when `--timing` is in the arguments. They are measurements (P8, R120), not checks.
- [ ] **Step 3: Verify.** Run the create script with the group `token-reopen`, twice. Run the list script once without `--timing`, where the timing groups do not run, and once with `--timing timing`.
- [ ] **Step 4: Commit.** "Fold the token e2e into the create script and gate the timing groups"

### Task 4: Independent icons groups (P29)

- [ ] **Step 1: Make each group set up its own state.** Each of `icons-create`, `icons-clear`, `icons-same-account` and `icons-account` in `e2e_popup_create.py` writes the storage state it needs at its start. No group reads state that another group leaves behind.
- [ ] **Step 2: Verify.** Run each of the four groups on its own and all four together. They must give the same counts both ways.
- [ ] **Step 3: Close P29.** Change P29's heading to `#### P29 · Closed by R170`.
- [ ] **Step 4: Commit.** "Make the icons e2e groups independent (P29)"

### Task 5: Waits instead of sleeps

- [ ] **Step 1: Replace the sleeps.** In the kept groups, replace each `time.sleep` that is directly followed by a check of a DOM or storage condition with `wait_for` on that condition. Use the library's 5 s timeout. Leave every sleep that waits for a real timer (the undo window, the hang test), and every sleep whose next check is an absence, such as "nothing was sent". Waiting cannot prove an absence, so those keep a short sleep.
- [ ] **Step 2: Verify.** Run all three scripts twice. Every kept group must keep its baseline counts in both runs. Report each script's wall time against the baseline.
- [ ] **Step 3: Record R170.** Append R170: "The e2e scripts share `e2e/lib.py`, keep only the groups that need a real browser, and wait for conditions instead of fixed sleeps; the timing measurements run with `--timing` (simplification §5.3, O61). The icons groups no longer depend on their order, which closes P29."
- [ ] **Step 4: Commit.** "Wait for conditions in the e2e instead of sleeping (R170)"
