# Simplification batch 5: core test cut

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Shorten the node tests:

- share the fixtures that are copied between files;
- turn repeated cases into tables;
- delete the tests that pin constants or details nobody sees;
- tag the guarantee tests.

No production code changes.

**Architecture:** Four tasks on branch `simplify-b5`, branched from `main` and merged once the reviews are clean (O59).

**Tech Stack:** Vitest in Node, TypeScript.

**Spec:** `docs/plans/simplification-analysis.md` §5.1, §5.2 (node rows) and §5.4; `docs/decisions.md` O56, O58, O61.

## Global Constraints

- Prefix every `pnpm`, `node` or `git commit` command with `env -u NODE_OPTIONS`. Never use `--no-verify`. `pnpm test` runs the core suite in under 1 s.
- No file changes outside `*.test.ts` and `src/core/testing/`.
- A test stays only if it meets O61: it checks something the user notices or a named guarantee, no other layer checks it, a likely change could break it, and it is cheap. A table (`it.each` / `describe.each`) keeps every case it replaces; only the duplicated setup goes.
- **Not touched in this batch:** `src/core/changes/service.test.ts`, `src/core/changes/rows.test.ts`, `src/core/changes/notice.test.ts` and `src/core/changes/queues.test.ts`. Batches 12 and 13 rewrite them (O55, O60). They only take the shared `alias()` fixture in Task 1.
- Find tests by their exact names; line numbers drift.
- **Guarantee tags.** Each task puts `// Guarantee: <name>` above every `it(` in its files that protects one of these:
  - `token never leaks`
  - `host check`
  - `lock ordering`
  - `write before send`
  - `reconcile on wake`

  The analysis §5.4 lists them.

- Rulings follow O58 and are appended as `#### R<n> · Ruling` at the end of `docs/decisions.md`. This batch adds R168 in Task 4.
- Every task ends with `env -u NODE_OPTIONS pnpm check` passing and the count of deleted tests stated.

## Review Focus

1. **A table that silently drops a case.** The case count in a table must equal the number of tests it replaced.
2. **A shared fixture whose defaults differ from a copy**, so a test now asserts something weaker. If the copies differ, the caller passes the difference.
3. **A guarantee test deleted or merged away.** Count the tags before and after each task.

---

### Task 1: Shared core test fixtures

**Files:**

- Create: `src/core/testing/fixtures.ts`.
- Modify: the node tests that define `alias(…)`, `TOKEN`, `SESSION`, `FRESH_SESSION`, `fakeClient(…)`, a connected-state factory, or `deferred`/`gate`. Twelve files define `alias`. `grep -rn "function alias\|const alias = (" src --include=*.test.ts` finds them.

**Interfaces:**

- Produces:
  - `alias(id: string, overrides?: Partial<MaskedEmail>): MaskedEmail`;
  - the constants `TOKEN`, `SESSION` and `FRESH_SESSION`;
  - `fakeClient(overrides?: Partial<JmapClient>): JmapClient`, in which every method is a `vi.fn` with a safe default;
  - `connected(overrides?)`, which returns the stored connected state;
  - `deferred<T>(): { promise: Promise<T>; resolve(v: T): void; reject(e: unknown): void }`.

  Keep a local copy wherever its shape truly differs, and say why in the report.

- [ ] **Step 1: Create the branch.** `git checkout -b simplify-b5`, then record the counts with `env -u NODE_OPTIONS pnpm test` (38 files, 1130 tests).
- [ ] **Step 2: Write `fixtures.ts`.** Replace the copies with imports.
- [ ] **Step 3: Verify.** Run `pnpm check`. Expected: 1130 tests, and `git diff --shortstat` shows more deletions than insertions.
- [ ] **Step 4: Commit.** "Share the core test fixtures"

### Task 2: `src/core/jmap/client.test.ts` as tables

- [ ] **Step 1: Write the transport-error table.** One `describe.each` over the four methods (`getSession`, `getMaskedEmails`, `createMaskedEmail`, `updateMaskedEmail`), with one `it.each` of the error cases each method has now:
  - HTTP 401 and 403 → `unauthorized`;
  - 5xx → `server`;
  - fetch rejects → `network`;
  - timeout → `timeout`;
  - `json()` rejects → `bad-response`;
  - a forbidden method error → `no-permission`;
  - any other method error → `bad-response`;
  - an untrusted `apiUrl` is refused before any request;
  - the token is never in an error.

  Each method keeps exactly the cases it has today; the report lists the case counts per method.

- [ ] **Step 2: Compare request bodies as parsed JSON.** Assert `JSON.parse(init.body)` with `toEqual`, not string equality. Assert the headers once, in the `getSession` test.
- [ ] **Step 3: Delete one test.** Delete "accepts a regional Fastmail host"; the `isFastmailApiHost` table covers it.
- [ ] **Step 4: Tag the guarantee tests.** Tag the host-check and token cases.
- [ ] **Step 5: Verify and commit.** Run `pnpm check` and report how many tests were deleted. Commit: "Write the JMAP client tests as tables".

### Task 3: `src/core/connection/service.test.ts`

- [ ] **Step 1: Delete these.**
  - The describe "sync interleaved with a settle-like write (R115)". `changes/service.test` "a settle interleaved with a sync (R115, O37)" covers that race with the real service.
  - "sync for the connected account does not read the icons" and "saveToken for the connected account does not read the icons", which pin a read count.
- [ ] **Step 2: Merge and tabulate.**
  - Merge the three clearToken describes ("clearToken", "clearToken and the change records (R103)" and "clearToken and the unseen-create marker") into one test that asserts every removed and kept key.
  - Make the five "startup" repair tests, from "repairs a stuck checking state with no token…" to "writes a sync-error connection when a token exists but no connection is stored", one `it.each`. Each case gives the stored state, the expected state and `needsSync`.
  - Make the three `isSyncing` tests one `it.each`.
- [ ] **Step 3: Assert status, not wording.** Where a test asserts `errorDetail` text that `connection/errors.test.ts` already maps, assert the `status` alone.
- [ ] **Step 4: Tag the guarantee tests.** Tag the lock-ordering tests ("does not hold the lock during the fetch", "does not write a stale sync after the token changed while it waited for the lock", "does not hold the lock during the token check", "saveToken for a different account removes icons before the new aliases are written"), the startup tests that ask for a sync (reconcile on wake), and "records a plain Error from the client as a generic sync-error" (token never leaks).
- [ ] **Step 5: Verify and commit.** Run `pnpm check` and report the deleted count. Commit: "Shorten the connection service tests".

### Task 4: Create service, machine, list view and wording tests

- [ ] **Step 1: Shorten `src/core/create/service.test.ts`.**
  - Make one never-throw `it.each` out of "fails on a non-JMAP error", "swallows an onFailure that throws", "swallows an onFailure that throws synchronously", "works without onFailure", "does not throw when the store throws" and "does not throw when reading the store throws".
  - Shrink the `cases` grid in "create interleaved with a sync (R115)" from 24 × 4 × 4 to 8 × 3 × 3 combinations. Keep its first, last and middle positions and both of its tests, the no-lock twin included.
  - Tag "never puts the token in the result or in a stored value", "never logs", "does not hold the lock during the request", "writes nothing when the token changed while it waited for the lock" and the two interleaving tests.
- [ ] **Step 2: Shorten `src/core/create/machine.test.ts`.** Delete the test that asserts the whole `initialMachine(ORIGIN)` shape with `toEqual`. Make the press-blocked tests one `it.each`.
- [ ] **Step 3: Shorten `src/core/list/view.test.ts`.** Delete the describe "buildListView: performance", a wall-clock test (O23 says measure, don't gate).
- [ ] **Step 4: Cut the wording tests.**
  - Delete `src/core/changes/wording.test.ts` and `src/core/create/wording.test.ts`.
  - In `src/core/list/wording.test.ts`, delete "labels the sort keys", "labels the filters" and "describes the commands", which are constant tables. Keep "uses an en dash and a spaced middle dot" and every test of a function.
- [ ] **Step 5: Record R168.** Append R168: "Node tests share one set of fixtures and use tables for repeated cases; constant wording tables, a wall-clock performance test and read-count pins are deleted (simplification §5.2, O61). The change, rows, notice and queue tests wait for the batch 12 rewrite."
- [ ] **Step 6: Verify and commit.** Run `pnpm check` and report the counts, the shortstat for the batch, and `grep -rc 'Guarantee:' src/core`. Commit: "Shorten the create, machine, view and wording tests (R168)".
