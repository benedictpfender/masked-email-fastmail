# Ship v1 docs and listing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish everything before the history rewrite and AMO upload that needs no owner: two missing test layers (F13, F14), a working e2e and screenshot tool (F20), the documents that replace the handoff (O78), the listing material (P37), and the clear-out (O77).

**Architecture:** One test-only refactor in `src/shell/extension/`; e2e tooling in `e2e/`; new docs `README.md`, `PRIVACY.md`, `docs/architecture.md`, `docs/features.md`, `docs/design.md`, `docs/listing.md`; then the old spec, spike report, archive and stale plans leave the tree and every reference to them is repointed.

**Tech Stack:** WXT 0.21, TypeScript, Vitest; Python 3 Marionette scripts; Markdown.

**Spec:** `docs/decisions.md` (O77, O78, P37, and every rule the docs restate); `docs/plans/review-2026-12-02.md` findings F13, F14, F17, F20; `design/handoff.md`; `spikes/REPORT.md`; `docs/archive/measurements.md`.

## Global Constraints

- CLAUDE.md's architecture and token rules hold. No new dependencies. Commit messages carry no attribution or co-author lines; never `--no-verify`.
- Never launch `/Applications/Firefox.app`. Marionette runs use Playwright's Firefox: `FIREFOX=$(ls -d ~/Library/Caches/ms-playwright/firefox-*/firefox/Nightly.app | tail -1)/Contents/MacOS/firefox`.
- Docs are concise and current: they state what the add-on does now (decisions win over the handoff; where the code and a decision disagree, report it, do not pick), with no history and no build-step narrative. Each section ends with one line `Rules: <IDs>` naming the decision blocks that govern it.
- Docs name no commit hashes (the O79 rewrite changes them) and never show a real token, account or address.
- `docs/decisions.md` edits follow its header (O58, O65): at most three sentences per block, no names, paths, sizes or hashes; an amended block's status and sentence change in the same commit.

## Review Focus

1. A doc sentence the code contradicts (each reviewer checks a sample of rules against `src/`).
2. A build from the sources zip that differs from `.output/firefox-mv3` (Task 6 diffs them).
3. A reference left to a removed file or section (Task 7 greps for them).
4. A privacy policy that declares less than the manifest does (O72: token, and the site's domain on create).
5. The background's listener registered later than synchronously in `main()` after Task 1's extraction.

---

### Task 1: Background wiring and popup store tests (F13, F14)

**Files:** Create `src/shell/extension/background-wiring.ts` and `background-wiring.test.ts`, `src/shell/extension/storage.test.ts`; modify `src/entrypoints/background.ts`.

**Interfaces:** Produces `createBackground(deps: { store: KeyValueStore; client: JmapClient; now: () => number; rasterise: <rasteriseIcon's type> }): { handle(message: Message): Promise<unknown> }` holding everything `main()` builds today (services, lock, failure hook, `started`, `ready`, the message switch). `background.ts` keeps `defineBackground`, the store, the fetch wrapper, and registers `browser.runtime.onMessage` synchronously, calling `readMessage` then `handle`. Comments keep their rule references.

- [ ] **Step 1: Write the failing tests** in `background-wiring.test.ts` (memory store and `fakeClient` from `src/core/testing/`): "a dead page's pending record that did not land is failed after the startup sync"; "a dead page's pending record that landed is dropped"; "a failed change runs a sync, then the reconcile"; "a change sent during startup is not failed as a dead page's record (O33)"; "create waits only for startup". In `storage.test.ts` (stub `browser` as `messages.test.ts` does): the popup store rejects get and set of the token and writes nothing for a mixed set; its subscribe drops a token-only change and strips the token from a mixed one; the background store sees the token; changes from another area are ignored.
- [ ] **Step 2:** `pnpm vitest run --project core src/shell/extension` — the wiring tests fail (no module).
- [ ] **Step 3:** Move the wiring; no behaviour change.
- [ ] **Step 4:** Same command passes.
- [ ] **Step 5:** `pnpm check`, `pnpm test:ui`; commit "Test the background's wake wiring and the popup store's token hiding (F13, F14)".

### Task 2: e2e on a chosen Firefox; the failure screenshots (F20)

**Files:** Modify `e2e/lib.py` (`FIREFOX` read from the environment, default unchanged), `e2e/shots.py`.

- [ ] **Step 1:** Run `e2e_popup_list.py`, `e2e_popup_create.py`, `e2e_popup_actions.py` with `FIREFOX` set (Global Constraints) on a fresh `pnpm build`. Expected: the review's counts on main (actions 75/0/0, create 121/0/1 with the headless Esc probe skipped); record the list count. A different count is reported, not fixed.
- [ ] **Step 2:** Fix views `08-failure-strip` and `09-failure-bar`: the seeding page is itself an App and consumes the seeded failure (O60) before the real popup opens. Seed without mounting the App.
- [ ] **Step 3:** `python3 e2e/shots.py <args> .output/shots` produces all 15 PNGs; look at 08 and 09. Commit "Run the e2e on a chosen Firefox and shoot the failure views again (F20)".

### Task 3: `docs/architecture.md`

Layers and the `Platform` boundary; the event page (stateless, startup and wake order, the seven messages); storage keys, who writes each, the state lock; the change, create, icon and connection services; the token and host rules; the measured facts: Fastmail's Masked Email API and session (handoff §3, spike §3), the event page under suspension (spike §1), `activeTab` icon reading (spike §2), how the e2e drives the real popup and reaches the fake (spike §5–6), and the kept measurements (popup-open latency, large lists); the test layers. About 200 lines.

- [ ] **Step 1:** Write it from `src/`, CLAUDE.md, the handoff §3 and §16–19, `spikes/REPORT.md`, `docs/archive/measurements.md` and the decisions. **Step 2:** Commit "Write the architecture document (O78)".

### Task 4: `docs/features.md`

What the user sees and does, view by view: the list (site group, sections, search, filter, sort, row content, relative time), row actions (switch, note, copy, delete with Undo or the question, restore), the create flow, failures (strip, bar, footer, Settings), sync on open and retry, Settings, keyboard and accessibility behaviour, what survives closing the popup. Exact user-facing copy only where a rule fixes it. About 250 lines.

- [ ] **Step 1:** Write it from the handoff §4–9, §11, §14, §19 and the decisions, checked against `src/`. **Step 2:** Commit "Write the features document (O78)".

### Task 5: `docs/design.md`

Popup size and layout grid, typography (bundled Inter), colour and spacing roles with `src/ui/styles/tokens.css` as the only source of values (no copied numbers), each component's visual anatomy and states, motion and reduced motion, focus and contrast. About 150 lines.

- [ ] **Step 1:** Write it from the handoff §4–5, §10–12, the decisions and `src/ui/`. **Step 2:** Commit "Write the design document (O78)".

### Task 6: README, privacy policy, listing (O78, P37, F4)

**Files:** Create `README.md`, `PRIVACY.md`, `docs/listing.md`.

- [ ] **Step 1:** README: what it is (one paragraph), install, the Fastmail API token it needs, build from source (Node ≥ 22, pnpm 12.16.0 via `packageManager`, `pnpm install --frozen-lockfile`, `pnpm build`, output `.output/firefox-mv3/`), development (`pnpm dev`, `check`, `test:ui` after `browsers:install`, the e2e with `FIREFOX`), the docs, licence (MIT).
- [ ] **Step 2:** PRIVACY.md: what is stored (token, alias list, settings, site icons, all in `storage.local`), what leaves the browser and to whom (to `*.api.fastmail.com` only: the token, and on create the site's domain and the user's note), no analytics, no third parties, no remote code. Matches O72.
- [ ] **Step 3:** `docs/listing.md`: name, summary (at most 250 characters), description, categories, "requires payment" (yes), licence, homepage and support URL (`<repo URL>` until O79 publishes), the privacy policy (points at PRIVACY.md), screenshots (which of Task 2's views), reviewer notes (rebuild steps; a paid Fastmail account is needed to exercise it).
- [ ] **Step 4:** Commit, then `pnpm zip`; unzip the sources zip into a temporary folder, `pnpm install --frozen-lockfile && pnpm build` there, and `diff -r` its `.output/firefox-mv3` against the main tree's: identical. Commit "Add the README, privacy policy and listing text (P37, F4)".

### Task 7: Clear-out and repointing (O77, O78)

- [ ] **Step 1:** `git rm -r design spikes docs/archive docs/plans/review-2026-12-02.md docs/plans/simplification-analysis.md`.
- [ ] **Step 2:** `docs/decisions.md`: the header points to the three documents and to git history for the old full text and logs; section intros lose plan paths and hashes; every `handoff §N` becomes the matching document and section; O58 amended by O77 (a plan is deleted on merge; git history keeps it); O64, O66 and R182 superseded by O77; R180 amended (history, not archive); P37 restated with what is still open; add R191 (each document section names the decision IDs that govern it, so a ruling finds its passage by ID).
- [ ] **Step 3:** CLAUDE.md: the spec is the three documents plus the index (O78), a behaviour ruling updates its document in the same commit, plans are deleted on merge, no archive or spike sentences, the e2e `FIREFOX` note.
- [ ] **Step 4:** Every `handoff §N` in `src/`, `e2e/` and `wxt.config.ts` comments points to the matching document section; `spikes/REPORT.md` references point to `docs/architecture.md`; drop `design/**` and `spikes/**` from `.oxfmtrc.json` and `.oxlintrc.json`.
- [ ] **Step 5:** `git grep -n -E "handoff|spikes/|REPORT\.md|docs/archive|prototypes|simplification-analysis|review-2026"` returns nothing but deliberate history mentions; `pnpm check`; `pnpm test:ui`. Commit "Replace the handoff with the new documents and clear out the tree (O77, O78)".
