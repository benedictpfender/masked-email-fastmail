# Simplification batch 8: service and JMAP helpers

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove three repetitions in core:

- the session fetch and 401 retry, copied into three services;
- the request plumbing, copied into the JMAP client's three POST methods;
- four status-to-text mappers that switch over the same statuses.

**Architecture:** Three tasks on branch `simplify-b8`, branched from `main` and merged once the reviews are clean (O59). No user-visible change, and no change in the requests sent.

**Tech Stack:** TypeScript (`src/core` is pure; `src/core/purity.test.ts` enforces it), Vitest.

**Spec:** `docs/plans/simplification-analysis.md` §3.4 (A9, A10, A11); `docs/decisions.md` R115, O54, O58 and O61. P16 candidate 5 stays skipped: the requests sent do not change.

## Global Constraints

- Prefix every `pnpm`, `node` or `git commit` with `env -u NODE_OPTIONS`. Never use `--no-verify`.
- **Requests unchanged.** The sequence of client calls each service makes in every case stays exactly as it is, including today's differences:
  - `connection.sync` does not retry a 401 for a session it fetched in the same sync.
  - `create` and `changes.apply` refetch and retry once even after fetching a missing session (P16(5)).
- **Existing tests stay unchanged.** The service and client tests in `src/core/**` must pass with no edits to their assertions. They are the safety net for this batch. A new helper gets its own small table test.
- **Lock untouched.** Every token check (`isCurrent`) and every lock section stays where it is (R115): the helper runs outside the lock and never takes it.
- A12 is out of this batch: it moved to batch 9. A13 is dropped:
  - `failure-sync.ts` keeps its own test, the only check of R95;
  - `useSortPrefs` and `useSiteIcons` stay separate hooks, and the second one is part of the first-paint gate.

  R173 records this.

- Rulings follow O58 and are appended at the end of `docs/decisions.md`.

## Review Focus

1. **A changed request sequence in an edge case:** a missing session followed by a 401, a token changed during the session fetch, or a session fetch that throws.
2. **A stale-token result written.** The helper must report "token changed" in a way every caller handles by writing nothing.
3. **A changed status text** in the footer or in Settings.

---

### Task 1: `withSession`

**Files:** create `src/core/connection/session.ts` and `src/core/connection/session.test.ts`. Modify `src/core/connection/service.ts`, `src/core/create/service.ts` and `src/core/changes/service.ts`.

**Interfaces:**

- Produces:
  ```ts
  export const TOKEN_CHANGED: unique symbol;
  export function withSession<T>(
    deps: { store: KeyValueStore; client: JmapClient },
    token: string,
    call: (session: JmapSession) => Promise<T>,
    options: { retryFetchedSession: boolean },
  ): Promise<T | typeof TOKEN_CHANGED>;
  ```
- **Behaviour.** The helper takes the stored session, or fetches one, re-checks the token and stores it. It then runs `call`. On a 401 it runs once more with a freshly fetched session, re-checking the token and storing it, unless the session was fetched in this call and `retryFetchedSession` is false. It returns `TOKEN_CHANGED` whenever the token re-check fails after a fetch. Any other error propagates.

- [ ] **Step 1: Branch and write the table test.** `git checkout -b simplify-b8`, then write `session.test.ts` as a table with these cases:
  1. stored session, call ok;
  2. stored session, a 401 then ok, where the fresh session is stored;
  3. stored session, a 401 twice, so the error propagates;
  4. no session, fetch, call ok;
  5. no session, then a 401 with `retryFetchedSession` false, so the error propagates and nothing is refetched;
  6. no session, then a 401 with it true, so the helper refetches once;
  7. the token changes during the first fetch, giving `TOKEN_CHANGED` with nothing stored;
  8. the token changes during the retry fetch, giving `TOKEN_CHANGED`;
  9. a non-401 error propagates.

  Each row asserts the exact client call sequence. Run it and see it fail.

- [ ] **Step 2: Implement `withSession`.**
- [ ] **Step 3: Use it in the three services.** Give each service the option value that keeps its current behaviour. Each turns `TOKEN_CHANGED` into today's "write nothing" outcome.
- [ ] **Step 4: Verify.** Run `pnpm check`; every existing test must pass unchanged. Report the line counts of the three services before and after.
- [ ] **Step 5: Commit.** "Share the session fetch and retry"

### Task 2: One POST helper in the JMAP client

**Files:** modify `src/core/jmap/client.ts`.

- [ ] **Step 1: Add the helper.** Add a private `post(session, token, call: [string, object, string]): Promise<[string, unknown]>`. It does what all three POST methods share: the host check (`untrusted-host`), the `using` list, `request(..., 'POST', ...)` and `firstMethodResponse`. `getMaskedEmails`, `createMaskedEmail` and `updateMaskedEmail` keep only their own argument building and result parsing.
- [ ] **Step 2: Verify.** Run `pnpm check`. `client.test.ts` must pass unchanged, including the guarantee-tagged host-check and token tests.
- [ ] **Step 3: Commit.** "Share the JMAP POST plumbing"

### Task 3: One connection description

**Files:** modify `src/core/connection/presentation.ts`, its test, `src/ui/App.tsx` and `src/ui/components/Settings.tsx`.

- [ ] **Step 1: Write the table test.** Replace the four mappers' tests with one table over every status (and `syncingSince`, `lastSyncedAt` and `errorDetail` where they matter), asserting the whole result of `describeConnection`. Every text the old tests asserted must appear in a row. Run it and see it fail.
- [ ] **Step 2: Implement `describeConnection`.** Its signature is `describeConnection(connection: ConnectionState, now: number): { footer: FooterStatus; settings: SettingsStatus; settingsFooter: string; tokenFieldOpen: boolean }`. It replaces `footerStatus`, `settingsStatus`, `settingsFooterText` and `tokenFieldOpen`. Leave `normaliseAddressDomain` where it is.
- [ ] **Step 3: Update the callers.** App and Settings call it once per render. Their output must be identical.
- [ ] **Step 4: Verify.** Run `pnpm check` and `pnpm test:ui` (the Settings and Footer browser tests must pass unchanged).
- [ ] **Step 5: Record R173 and commit.** Append R173: "The session fetch and 401 retry, the JMAP POST plumbing and the connection status texts each live in one place, with the requests sent unchanged (simplification A9 to A11). A13 is dropped: `failure-sync` keeps the only test of R95, and the two small hooks stay separate because one is part of the first-paint gate." Commit: "Describe the connection in one place (R173)".
