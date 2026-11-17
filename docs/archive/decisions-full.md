# Decisions log (full archive)

Frozen at batch 14 from commit 5264cfb: this is the original `docs/decisions.md`, unchanged apart from one anchor line before each block. The index of current rules is `docs/decisions.md`. IDs from R180 and O64 on exist only there. The measurement logs that moved out of the index are also in `docs/archive/measurements.md`.

<!-- END OF ARCHIVE HEADER: the original file follows unchanged, with an anchor line added before each block -->

# Decisions log

One block per ID (`#### ID · Status`; a status longer than 40 characters goes in a closing `- **Status:**` line instead), never a table: oxfmt pads table columns, and the padding was 59 % of this file (R162).

Where a decision here conflicts with `design/handoff.md` or a plan in `docs/plans/`, this log wins until the handoff is updated. Add new decisions at the end of the relevant section, and never delete one: mark it superseded instead.

Each new block is at most three sentences and states behaviour: no function or event names, file paths, sizes or commit hashes (those go in the commit message or the plan). Amend or supersede by changing the old block's heading (O58).

Status values: **Owner** (decided by the project owner), **Ruling** (decided by Claude while building, awaiting owner review), **Parked** (a known gap, deliberately deferred), **Open** (needs a decision).

## Owner decisions (2026-11-10)

The full reasoning and evidence are in `spikes/REPORT.md` §4.

<a id="O1"></a>

#### O1 · Owner

The handoff wins over the prototypes; conflicts get flagged. (Handoff §1 updated.)

<a id="O2"></a>

#### O2 · Owner

The "Address domain" setting stays, as a display-only value for the Create button preview. The API cannot choose the domain.

<a id="O3"></a>

#### O3 · Owner

Create aliases with `state: "enabled"` and `forDomain: "https://<host>"`. Read `forDomain` in both origin and bare-host form, because Fastmail stores whatever a client sends. Fastmail's own interface cannot set `forDomain`, so aliases made there have no site.

<a id="O4"></a>

#### O4 · Owner

`pending` aliases (created by other clients) are hidden from the list and the counts.

<a id="O5"></a>

#### O5 · Owner

Prefixes are lower case only (Fastmail rejects upper case): lower-case the input as the user types.

<a id="O6"></a>

#### O6 · Owner

Undo restores the previous state (enabled or disabled), replacing "back to enabled" in handoff §16. Restore from the Deleted filter sets `enabled`.

<a id="O7"></a>

#### O7 · Owner

Requests time out quickly and pending records are reconciled on every wake; no heartbeat. (Implemented as 12 s, see R1.)

<a id="O8"></a>

#### O8 · Open

Data-collection declaration: deferred. It must be settled before the first AMO submission.

<a id="O9"></a>

#### O9 · Open

Extension ID: deferred. Replace the placeholder `masked-email@placeholder.invalid` before the first AMO submission.

<a id="O10"></a>

#### O10 · Superseded

~~Token field: paste only fills the field; Enter or leaving it (16+ characters) sends it; the text stays editable after a rejection and the error clears on edit.~~ **Superseded by O11.**

<a id="O11"></a>

#### O11 · Owner

Token field: with nothing submitted, the field is open; pasting or typing fills it and shows the token as dots. Enter, or leaving the field with any text, accepts and sends it. From then on the row shows fixed dots with a Clear (×) button, whether the check is running, passed or failed; a rejected token's dots are red and Status shows the error. The only way back is Clear, which also clears the error (status returns to Not set up). This also holds after reopening the popup. Replaces handoff §9's open red field for a bad token and the 16-character blur minimum. (2026-11-10)

<a id="O12"></a>

#### O12 · Owner

The Settings row "Address domain" is labelled "Domain" (visible label, field name and setup step 4: "then enter it as Domain above"). (2026-11-10)

<a id="O13"></a>

#### O13 · Owner

Lint and format with oxlint (type-aware via oxlint-tsgolint) and oxfmt, the VoidZero Oxc tools; not Biome, not ESLint + Prettier. Full Vite+ deferred because WXT owns the Vite/Vitest loop. (2026-11-10)

<a id="O14"></a>

#### O14 · Owner

Package manager is pnpm 12 (pinned), with a 14-day minimum release age and blocked install scripts; not npm or Bun. (2026-11-10)

<a id="R20"></a>

#### R20 · Ruling

oxfmt `printWidth` 100, single quotes, trailing commas. Why: closest to the existing code (fewer than 120 needs far less rewrapping than 80). Cost if wrong: one reformat commit.

<a id="O15"></a>

#### O15 · Owner

The Claude Code `Stop` hook is one inline command in `.claude/settings.json`: oxfmt, then type-aware oxlint with warnings failing, on the whole repo; a failure exits 2. No script, no per-edit hook, no `jq`. Why: the whole run takes about 0.5 s, so scoping to changed files saves nothing; formatting at Stop also covers files changed by Bash, which a `PostToolUse` hook on `Edit|Write` never sees; and there is no state to go wrong. `stop_hook_active` is deliberately not checked: lint errors are fixable and Claude Code ends any loop after 8 consecutive Stop continuations. Typecheck and tests stay out (the TypeScript LSP covers type errors; the pre-commit hook, R37, runs `pnpm check`). (2026-11-10)

<a id="R21"></a>

#### R21 · Ruling

oxlint config: `react/exhaustive-effect-dependencies` off (duplicates `react-hooks/exhaustive-deps`); the test override also covers `*.test.tsx`; `no-restricted-imports` in `src/core` bans React, WXT and `#imports` at edit time (`purity.test.ts` stays as the backstop). Why: the architecture rules should fail in the editor, not only in a test run. Cost if wrong: a legitimate core import needs a reasoned `oxlint-disable`.

<a id="R37"></a>

#### R37 · Ruling

A git pre-commit hook (`.githooks/pre-commit`, enabled by the `prepare` script setting `core.hooksPath`) runs `pnpm check`. No husky, lefthook or lint-staged. Why: CLAUDE.md said to run `pnpm check` before every commit but nothing enforced it; the whole check takes about 2 s, so staged-file tooling buys nothing, and the dependency rule says keep dependencies minimal. Numbered R37 because R22-R36 are reserved by the step 3 plan. Cost if wrong: a slower hook as the repo grows; then adopt lefthook.

## Step 2 rulings (Settings, JMAP client, cached list, footer)

Made during subagent-driven development of `docs/plans/step-2-settings-sync.md`. The rulings that changed the plan's text supersede it; the plan is kept as written for history.

<a id="R1"></a>

#### R1 · Ruling

Request timeout is 12 s, not the approved "about 15 s" (`REQUEST_TIMEOUT_MS`).

- **Why:** A token check is two sequential requests and must fit Firefox's 30 s event-page idle window.
- **Cost if wrong:** A Fastmail response taking 12–15 s shows as a sync error.

<a id="R2"></a>

#### R2 · Ruling

The first run (status `not-set-up`) opens Settings automatically.

- **Why:** Handoff §20 suggests it; the first-run main popup is undesigned.
- **Cost if wrong:** The designer may want a "Connect Fastmail" empty state instead.

<a id="R3"></a>

#### R3 · Ruling

The footer uses the §8 long form ("last synced 2 hours ago"), not "2 h ago".

- **Why:** §8 is the wording table; §12.3 asks for consistent wording.
- **Cost if wrong:** A one-line change in `presentation.ts`.

<a id="R4"></a>

#### R4 · Ruling

Sync-error auto-retry runs every 30 s only while the popup is open. No `alarms` permission.

- **Why:** Background refresh is optional in the handoff; permissions stay minimal.
- **Cost if wrong:** The cache stays stale between popup opens.

<a id="R5"></a>

#### R5 · Ruling

A rejected pasted token (401 or no permission) is discarded. A token that can't be checked (network failure) is stored.

- **Why:** The handoff says only that the field is open and empty for a bad token.
- **Cost if wrong:** Someone offline at paste time keeps an unchecked token that later shows Token error.

<a id="R6"></a>

#### R6 · Ruling

The cache is stale after 60 s, which triggers sync-on-open.

- **Why:** The handoff gives no number.
- **Cost if wrong:** More or fewer requests than wanted.

<a id="R7"></a>

#### R7 · Superseded

~~Setup step 4 says "Address domain above".~~ **Superseded by O12.**

- **Why:**
- **Cost if wrong:**

<a id="R8"></a>

#### R8 · Ruling

When a pasted token can't be checked, the stored session is also removed. **Supersedes the plan.**

- **Why:** A session belongs to the token that fetched it; a mismatched one would fail every retry.
- **Cost if wrong:** One extra session request.

<a id="R9"></a>

#### R9 · Ruling

The footer gear keeps the tooltip "Settings" instead of the sync tooltip.

- **Why:** A gear titled with sync text would mislabel it.
- **Cost if wrong:** One attribute.

<a id="R10"></a>

#### R10 · Ruling

Footer announcements live in hidden `role="status"` and `role="alert"` regions outside the buttons, with a fixed message per state. **Supersedes the plan.**

- **Why:** Text inside a button isn't reliably announced; changing relative-time text re-announced every tick.
- **Cost if wrong:** Announcements differ from the plan text.

<a id="R11"></a>

#### R11 · Ruling

Footer buttons use `aria-disabled` while syncing and keep keyboard focus.

- **Why:** Handoff §14 requires keyboard-only operation.
- **Cost if wrong:** A minor focus-behaviour difference.

<a id="R12"></a>

#### R12 · Superseded

~~While a token is being checked, Settings shows the token field disabled and empty.~~ **Superseded by O10, then O11**: a submitted token shows as dots that can only be cleared.

- **Why:** The dots would claim a saved token that may still be rejected.
- **Cost if wrong:** A brief visual difference during the check.

<a id="R13"></a>

#### R13 · Ruling

Tabbing from the token field to its own Show or Clear buttons doesn't submit the token.

- **Why:** Handoff §14 requires keyboard-only operation.
- **Cost if wrong:** None significant.

<a id="R14"></a>

#### R14 · Ruling

Settings CSS uses tokens only; the red field border keeps a constant width.

- **Why:** `CLAUDE.md`: tokens, not magic numbers.
- **Cost if wrong:** None significant.

<a id="R15"></a>

#### R15 · Superseded by O57

The preview platform (sample data for screenshots) loads through a dynamic import, only outside the extension. It stays in the build as an inert 2.2 KB chunk.

- **Why:** Screenshots of the production build need it; the extension never loads it.
- **Cost if wrong:** AMO reviewers see an unused chunk with sample data.

<a id="R16"></a>

#### R16 · Ruling

`sync()` with no stored token resets the state only from `connected`, `checking` or `sync-error`; `invalid-token`, `no-permission` and `not-set-up` are left alone. **Supersedes the plan.**

- **Why:** A rejected-token error must persist until fixed (handoff §14); the plan's version erased it when the popup reopened.
- **Cost if wrong:** A stale error could survive an outside token removal, which nothing does today.

<a id="R17"></a>

#### R17 · Ruling

`startup()` always clears a leftover `syncingSince` marker and re-syncs if a token exists.

- **Why:** On startup any such marker belongs to a killed background page.
- **Cost if wrong:** One extra sync after a kill.

<a id="R18"></a>

#### R18 · Ruling

Token error is announced as an alert. `sync()` does nothing while a token check is running. Esc in an empty token field leaves Settings.

- **Why:** Handoff §11.
- **Cost if wrong:** Small.

<a id="R19"></a>

#### R19 · Ruling

The token field keeps `autocomplete="off"`, as handoff §18 says.

- **Why:** It's in the spec.
- **Cost if wrong:** Firefox ignores it on password fields; its password manager may offer to save the token.

## Known gaps

<a id="P1"></a>

#### P1 · Parked (about a 1 s flicker)

Reopening the popup during a first-run token check can briefly show "Not set up" (R16 lists `checking` as a resetting state).

<a id="P2"></a>

#### P2

The first-run auto-open focuses the Back button, not the token field.

- **Status:** Parked until the step-8 accessibility pass

<a id="P3"></a>

#### P3 · Parked (trade-off for R10)

A manual retry from a sync error is silent to screen readers until it finishes.

<a id="P4"></a>

#### P4

There are no UI component tests. Focus and announcement logic is verified only by reading the code and by `spikes/e2e_popup_token.py`.

- **Status:** Partly closed (2026-11-11): the harness exists (O28–O31, `pnpm test:ui`) and covers `EditableLine`, `CreateBar` (the Create panel), `useCreate` and the funnel menu's keyboard path. The other components are not covered

<a id="P5"></a>

#### P5

The step 2 list is flat: no groups, sort, filter or search, and truncated addresses have no tooltip.

- **Status:** Closed: done in step 3 (`docs/plans/step-3-list.md`)

<a id="P6"></a>

#### P6 · Open

Not yet run with a real Masked-Email-only token through the extension.

<a id="P7"></a>

#### P7

Disabled vs Deleted is explained only in an expanded row and in the `:` list (Deleted only); the funnel menu has no explanation (O22, handoff §12.6).

- **Status:** Parked (owner: no explanations on the filters)

<a id="P8"></a>

#### P8

Real action popup, 500 aliases: median open-to-first-paint 93 ms (meets the 100 ms target), but the first (cold) open after a trigger took 116–125 ms (misses it); 14 aliases: about 32 ms. O23 says report rather than virtualise. The popup chunk is 476 KB (238 KB before step 3: tldts and Radix). Step 4 re-measurement (2026-11-11): the 500-alias median open-to-paint is 91 ms with the Create bar present (runs 127/88/91 ms) against 93 ms before. The popup chunk (`chunks/popup-*.js`) is now 359.24 kB, which is not comparable with “476 KB”: a build of the step 3 merge (e4a1330) gives a popup chunk of 476.52 kB plus a 4.07 kB `storage` chunk, so 476 KB was right for step 3. Since then the bundler has moved about 132 kB (tldts and shared core code) out of the popup chunk into the shared `storage` chunk (now 136.25 kB), most likely because the background now imports `core/create/domain` (via `shell/extension/messages.ts`), which imports `core/site`. The JavaScript the popup loads (popup plus the preloaded `storage` chunk) is 495.49 kB now against 480.59 kB at step 3, up 14.9 kB; the Task 7 wiring alone added 11.2 kB (348.06 to 359.24 kB), no new dependency. The background import of `core/create/domain` was the cause, and R94 removes it: the host-shape helpers moved to `core/create/host.ts`, which does not import `tldts`, and the background import graph is now guarded by a test. After that split (final build of step 4): popup chunk 488.56 kB, `storage` chunk 7.57 kB (was 136.25 kB), so the JavaScript the popup loads is 496.13 kB against 495.49 kB before the split and 480.59 kB at step 3 (up 15.5 kB, no new dependency), and `background.js` is 6.05 kB. The background now loads only `background.js` plus the 7.57 kB `storage` chunk (13.6 kB, against about 142 kB before the split); the popup also has a 5.09 kB `platform` chunk, loaded lazily. The background's wake time was not measured. Step 5 measurement (2026-11-12, `pnpm build` at 7838176): popup chunk 502.06 kB, `storage` chunk 8.68 kB, `background.js` 10.02 kB, the lazy `platform` chunk 5.81 kB, and no other chunk (Task 6's small `display` chunk was folded into `storage` later). Against the step 4 figures above (488.56 / 7.57 / 6.05 kB) that is +13.50 / +1.11 / +3.97 kB. Against a build of the step 4 merge `b978d97` measured just before step 5 (491.20 kB popup, 6.71 kB `storage`) it is +10.86 / +1.97 kB. The JavaScript the popup loads (popup plus `storage`) is 510.74 kB, against 497.91 kB at `b978d97` (+12.83 kB) and 496.13 kB in the step 4 figures (+14.61 kB). The background loads `background.js` plus `storage`: 18.70 kB, against 13.62 kB in the step 4 figures. No new dependency, no new permission. The open-time regression that came with it is R120 and P20.

- **Status:** Open: owner to decide (accept, swap to `tldts-icann` for about −45 KB, or optimise); the step 5 open-time regression is P20

<a id="P9"></a>

#### P9 · Parked (disclosed in the script)

The e2e script writes an alias address to the real system clipboard on every run.

<a id="P10"></a>

#### P10 · Parked

Keyboard behaviour inside the real action popup panel is not e2e-tested (only in the page opened as a tab); the Address sort, collapsing Other aliases and the "Couldn’t copy" path are not e2e-tested. Step 4 update: the create flow, the Just created group and the footer failure path are now e2e-tested by `spikes/e2e_popup_create.py`; a real Esc in the popup still is not (P15).

<a id="P11"></a>

#### P11 · Parked (designer)

The open funnel menu covers the site group's sort chip at 380 px.

<a id="P12"></a>

#### P12 · Parked

A search highlight can be cut off by the note's ellipsis.

## Step 3 decisions and rulings (the list)

Plan: `docs/plans/step-3-list.md`. The owner approved the plan on 2026-11-10; its rulings are below.

<a id="O16"></a>

#### O16 · Owner

Step 3 builds only the row states it can produce: enabled, disabled, deleted (through the Deleted filter), expanded with read-only details, Copied, and the Just created group (core and preview only; step 4 sets it). The switch stays visible but does nothing until step 5. The undo bar, failure strip and fade wait for steps 5 and 6. (2026-11-10)

<a id="O17"></a>

#### O17 · Owner

Grouping: subdomains group under the registrable domain (`login.github.com` with `github.com`); the expanded row shows the alias's full host. Matching uses `tldts` (pinned), chosen by the owner over a vendored Public Suffix List; its risk is a single maintainer, mitigated by the lockfile and the 14-day age limit. Ruling within this decision: use tldts's default `allowPrivateDomains: false`, so platform subdomains also group (`a.github.io` with `b.github.io`), as "subdomains should be grouped" asks. (2026-11-10)

<a id="O18"></a>

#### O18 · Owner

No UI component test harness in step 3: step 3 keeps its list and keyboard logic in core reducers with node tests, and covers the UI wiring with the Marionette e2e script. The harness comes before step 5 (P4), as Vitest browser mode on Playwright's Firefox (a real Gecko engine), not happy-dom (whose focus and layout are approximations) and not Storybook (a catalogue that duplicates the preview platform, with a large dependency tree). Playwright's Firefox is a patched build; see R99 for what it cannot reproduce. (2026-11-10)

<a id="O19"></a>

#### O19 · Owner

Sort wording (§12.3), the same everywhere: the sorts are **Last mail**, **Created** and **Address** (the prototype's "Name" sorted by alias address). Direction words: "Newest first" / "Oldest first" for Last mail and Created, "A–Z" / "Z–A" for Address. The sort chip shows the sort and the direction ("Last mail · newest", "Address · A–Z"), with the tooltip "Sorted by last mail, newest first. Click to change." The Reverse row shows the current direction ("Newest first"). Replaces "Recent mail", "Newest", "Name", "Newest mail" and "Newest mail first" in handoff §4 and §5.3. (2026-11-10)

<a id="O20"></a>

#### O20 · Owner

Copy feedback (§12.1): for 1.5 s after a copy, "✓ Copied" (green) replaces the note text on the row's second line. The address keeps its full width, and the switch and mail age stay where they are. Known cost, accepted: the note is hidden for those 1.5 s. Claude recommended the mail-age slot instead. "Couldn’t copy" (R33) uses the same place, in red. Announced through `role="status"`. (2026-11-10)

<a id="O21"></a>

#### O21 · Superseded

~~Funnel menu (§12.6): keep all eight items and stick to the prototype's menu design: a check column, an icon column, the label, and the count on the right; "Show" and "Sort by" headings; dividers around Deleted and before Reverse; "Reverse order" as a `menuitemcheckbox` with the current direction words on the right (O19 wording). The one addition: Disabled and Deleted get a short muted explanation after the label, "mail goes to Trash" and "mail bounces", in the design's muted 12 px style, here and in the `:` command list. The 256 px width is checked in the e2e screenshot. (2026-11-10)~~ **Superseded by O22.**

<a id="O22"></a>

#### O22 · Owner

Funnel menu: keep all eight items in the prototype's menu design (check column, icon column, label, count; "Show" and "Sort by" headings; dividers around Deleted and before Reverse; "Reverse order" as a `menuitemcheckbox` with the current direction on the right, O19 wording). **No explanations are added to the filters.** The `:` command list keeps the prototype's own descriptions ("Active aliases", "Disabled aliases", "Deleted aliases · mail bounces"). The §12.6 item "Disabled vs Deleted is not explained until a row is expanded" is left open as P7. (2026-11-10)

<a id="O23"></a>

#### O23 · Owner

Large accounts (§20): the owner's account will never have more than a few hundred aliases. Render every row: no virtualisation, no row cap, no `content-visibility`. Guard: the e2e script times open-to-paint with a 500-alias fixture (target under 100 ms). Known risk: other AMO users may have thousands; revisit if anyone reports a slow popup. (2026-11-10)

### Step 3 rulings

<a id="R22"></a>

#### R22 · Ruling

The sort chip sits on the first **sorted** header: this site, else Other/All aliases, else Results. Just created never carries it. **Conflicts with handoff §4** ("the first list header always carries a sort chip"); the prototype puts it on the site header even when Just created is above. Proposed handoff edit: "the first sorted header".

- **Why:** Just created holds one alias and isn't sorted; a chip there would describe a sort it doesn't apply.
- **Cost if wrong:** The designer may want the chip on Just created; a one-line change in view.ts.

<a id="R23"></a>

#### R23 · Ruling

Section headers are 28 px tall (the prototype uses 28; §5.4 says 26). The title and chevron are one toggle button with `aria-expanded` (§12.4). The sort chip is a 28 px tall button with a 20 px visual pill, so the first header has two tab stops.

- **Why:** §12.4 asks for a 28 px chip and fewer tab stops; a 28 px control can't fit in a 26 px row.
- **Cost if wrong:** Headers 2 px taller than §5.4; the chip/toggle layout changes if the designer disagrees.

<a id="R24"></a>

#### R24 · Ruling

Sort and direction persist in `storage.local` key `listSort`. Clearing the token keeps it. Filter, search, expanded row and collapsed groups reset on each open. "Collapse state is per session" (§5.4) means per popup open, as §19 says.

- **Why:** §5.3, §19.
- **Cost if wrong:** A user may expect collapsed groups to persist; adding storage later is small.

<a id="R25"></a>

#### R25 · Ruling

Search: the query is trimmed and lower-cased, then matched as a substring of the email, the site **host** (not the raw `https://` origin, or "https" would match everything) and the note. It applies within the current filter, as in the prototype. Matches highlight in the note only (§5.1). Just created is hidden while searching, and its alias appears in Results if it matches.

- **Why:** §5.3 "global" means across groups, not across filters. The prototype's no-results copy ("No disabled aliases match …") confirms this.
- **Cost if wrong:** Users wanting search across filters must clear the filter first.

<a id="R26"></a>

#### R26 · Ruling

Ordering. Last mail (O19): by `lastMessageAt`, never-mailed aliases last in both directions, ties broken by newest created then by address. Created: by `createdAt`, ties by address. Address: the alias email, compared with `Intl.Collator('en', { numeric: true })`. Reverse flips only the primary key. Choosing a sort resets the direction to its default (§5.3).

- **Why:** §5.3 says never-mailed aliases always go last; ties must be stable or rows reshuffle on every sync.
- **Cost if wrong:** A different tie-break order shows as a slightly different row order.

<a id="R27"></a>

#### R27 · Ruling

Group membership: an alias is in "this site" when its `siteKey` equals the current tab's. Aliases with no site are always in Other. The site group shows even with no matching aliases, with empty-state copy. IP addresses and `localhost` are sites keyed by the full host. Only `http:` and `https:` tabs have a site (already true in `currentSite`).

- **Why:** §5.1, §20 "Pages with no domain".
- **Cost if wrong:** IP/localhost aliases group oddly; rare.

<a id="R28"></a>

#### R28 · Ruling

Letter tiles use `tileColour(siteKey)` now (step 7 keeps the saved-icon part). Disabled and deleted tiles use a grey surface with a `--muted` letter instead of white at 45% (§12.2: that is 2.9:1). The palette is my pick, flagged for the designer.

- **Why:** The site header needs a tile; the current placeholder colour is a fake.
- **Cost if wrong:** The designer may prefer other colours; the palette is one constant.

<a id="R29"></a>

#### R29 · Ruling

Counts all come from the cache, with pending excluded. Section headers count the group's aliases under the current filter (ignoring search); Results counts matches ("3 matches"). The placeholder reads "Search N aliases" with N = the All count, or "Search" when a filter chip is showing. This settles §12.6 item 2: the prototype's mismatch came from hard-coded sample counts.

- **Why:** §3.5, §5.3.
- **Cost if wrong:** None significant.

<a id="R30"></a>

#### R30 · Ruling

Empty-state copy: "No aliases for github.com yet. Create makes one and copies it." / "No disabled aliases for github.com." / "No aliases yet" / "No aliases match “x”." / "No disabled aliases match “x”." The prototype says "New alias", which the button doesn't show on a site (§12.6). Until step 4 lands, the copy names a button that isn't built yet.

- **Why:** §12.6.
- **Cost if wrong:** Copy names a Create button that only appears in step 4.

<a id="R31"></a>

#### R31 · Ruling

The expanded row is read-only in step 3: the note as text, the alias's full host (O17) or "No site", "Last mail …" or "No mail yet" (hover shows the exact date), the Disabled or Deleted status line, and "Created …". No Delete or Restore button until step 5. One row is expanded at a time; changing the filter collapses it.

- **Why:** Follows O16; the prototype's `expandedId` is single.
- **Cost if wrong:** Read-only details until step 5.

<a id="R32"></a>

#### R32 · Ruling

Truncation tooltips (§12.6, P5): the copy target's `title` is the full address, plus the full note on a second line. **This fixes a step 2 bug:** the existing `title` attributes on the address and note can never show, because `.alias-row__text` has `pointer-events: none`.

- **Why:** The text has to stay click-through so the whole card copies.
- **Cost if wrong:** The native tooltip shows on every hover, not only when truncated.

<a id="R33"></a>

#### R33 · Ruling

Clipboard: `navigator.clipboard.writeText` only. If it rejects, a red "Couldn’t copy" replaces the note text for 3 s (the Copied slot, O20), announced as an alert. No `execCommand` fallback: it's deprecated and would need `clipboardWrite` to be reliable, which is a new permission.

- **Why:** §20 "Clipboard"; CLAUDE.md permission rule.
- **Cost if wrong:** A browser that refuses the clipboard API gets no fallback.

<a id="R34"></a>

#### R34 · Ruling

Keyboard: `/` focuses search unless focus is in a field or a modifier is held. Esc in search blurs it. Backspace in an empty field clears the filter chip. `:` at the start opens a `role="listbox"` of `role="option"` items under an input with `role="combobox"`, `aria-expanded` and `aria-activedescendant`. ArrowUp/Down wrap; Enter or Tab accepts; Esc closes the list. Accepting clears the query.

- **Why:** §5.3, §11; matches the prototype.
- **Cost if wrong:** Small keyboard differences from what the designer intended.

<a id="R35"></a>

#### R35 · Ruling

The funnel menu is controlled (`open` state) and always anchors to the funnel. The sort chip opens the same menu. On close, focus goes back to whichever control opened it (Radix `onCloseAutoFocus` is prevented and focus set by hand). Show and Sort are `DropdownMenu.RadioGroup`s with `menuitemradio`. "Reverse order" is a `DropdownMenu.CheckboxItem` (O22) whose `onSelect` calls `preventDefault()` so the menu stays open.

- **Why:** §5.3, §11, §15.
- **Cost if wrong:** Focus-return handling is custom code around Radix.

<a id="R36"></a>

#### R36 · Ruling

Changing filter, sort, direction or search releases Just created (§6). Only a filter change collapses the expanded row.

- **Why:** §6; the prototype does the same.
- **Cost if wrong:** Sort or search changes keep the expanded row open.

<a id="R38"></a>

#### R38 · Ruling

Tile palette: `#4338CA`, `#0E7490`, `#0F766E`, `#15803D`, `#B45309`, `#BE185D`, `#A21CAF`, `#6D28D9`, chosen by 32-bit FNV-1a of the site key. Red is left out.

- **Why:** Each gives at least 5:1 with the white letter (computed); red reads as an error.
- **Cost if wrong:** The designer may want different colours; one constant.

<a id="R39"></a>

#### R39 · Ruling

Disabled and deleted tiles: `#E9ECEF` background with a `--muted` letter.

- **Why:** 5.06:1, replacing white at 45% (2.9:1, §12.2).
- **Cost if wrong:** One token.

<a id="R40"></a>

#### R40 · Ruling

`siteKey` falls back to the lower-cased host when tldts finds no registrable domain. `tileLetter` takes its letter from `siteKey`, so `login.github.com` shows `G`.

- **Why:** A bare suffix or an odd host still needs a stable key; the tile should match the group.
- **Cost if wrong:** An odd host groups by itself.

<a id="R41"></a>

#### R41 · Ruling

A collapsible section header is one toggle button covering the whole row (the row copy-target pattern). The sort chip sits above it; the prototype's visual order (tile, label, count, chip, chevron) stays. Accessible name: "github.com, 3 aliases".

- **Why:** Merges title and chevron into one tab stop (§12.4) without changing the design.
- **Cost if wrong:** Hover over the chip also tints the row.

<a id="R42"></a>

#### R42 · Ruling

The Other group with a site and no rows says "No other aliases." or "No other <word> aliases."

- **Why:** The handoff gives no copy for this case.
- **Cost if wrong:** One string.

<a id="R43"></a>

#### R43 · Ruling

Sort chip tooltips: "Sorted by last mail, newest first. Click to change.", "Sorted by date created, …", "Sorted by address, A–Z. …"

- **Why:** O19 gives the last-mail form; "Sorted by created" doesn't read.
- **Cost if wrong:** One string each.

<a id="R44"></a>

#### R44 · Ruling

Exact-date tooltips read "12 Mar 2025, 14:05" (en-GB, 24-hour).

- **Why:** §8 asks for the exact date and time on hover.
- **Cost if wrong:** Locale preference.

<a id="R45"></a>

#### R45 · Ruling

The read-only expanded row shows "No note" for an empty note.

- **Why:** Step 5 brings the editable "Add a note" line.
- **Cost if wrong:** One string until step 5.

<a id="R46"></a>

#### R46 · Ruling

Clicking the mail age also copies; it keeps its tooltip.

- **Why:** §5.1: the whole card is the copy target.
- **Cost if wrong:** None significant.

<a id="R47"></a>

#### R47 · Ruling

New icons are drawn in the style of `src/ui/icons.tsx`; no icon library, no prototype SVG copied.

- **Why:** CLAUDE.md forbids copying prototype markup; dependencies stay minimal.
- **Cost if wrong:** Icons differ slightly from the prototype's.

<a id="R48"></a>

#### R48 · Ruling

Search highlight marks every occurrence; if lower-casing changes the text length, nothing is highlighted.

- **Why:** Index mapping breaks for such characters; no highlight beats a wrong one.
- **Cost if wrong:** A rare missing highlight.

<a id="R49"></a>

#### R49 · Ruling

All subagents run on Sonnet, as the owner asked, including the final review and fix-loop rounds 4–5 (the SDD skill would use a more capable model there).

- **Why:** Owner instruction.
- **Cost if wrong:** Subtle issues a stronger reviewer would catch can slip through.

<a id="R50"></a>

#### R50 · Ruling

The popup waits for the current site before the first list paint.

- **Why:** Avoids painting "All aliases" and then switching to the site groups.
- **Cost if wrong:** A few ms later first paint.

<a id="R51"></a>

#### R51 · Superseded by O57

The preview platform gains `?site=`, `?aliases=` and `?justCreated=` (the last through a preview-only `initialJustCreatedId` prop on `App`, like `initialView`).

- **Why:** Screenshots of the site group and Just created without a test hook in the extension path.
- **Cost if wrong:** One optional prop on App.

<a id="R52"></a>

#### R52 · Ruling

Subagent commits carry their own model's Co-Authored-By trailer (Sonnet 5.5).

- **Why:** Accurate attribution.
- **Cost if wrong:** Trailer amendments.

<a id="R53"></a>

#### R53 · Ruling

An unparseable `createdAt` sorts as oldest.

- **Why:** The brief was silent; `createdAt` is server-set, so this is a corrupt-data path only.
- **Cost if wrong:** A corrupt row sorts last instead of first.

<a id="R54"></a>

#### R54 · Ruling

`parseSortPrefs` falls back to the default for the whole value if either field is invalid.

- **Why:** Matches "an unknown shape falls back".
- **Cost if wrong:** A valid stored sort is lost once after a schema slip.

<a id="R55"></a>

#### R55 · Ruling

The sort chip's accessible name is its visible text ("Last mail · newest"); the tooltip is its `title`. **Overrides the plan's Task 7 brief, which made the chip's accessible name the tooltip text.**

- **Why:** WCAG 2.5.3 (label in name).
- **Cost if wrong:** Screen readers announce less context (the description still carries it).

<a id="R56"></a>

#### R56 · Ruling

Copy results are announced by one popup-level status region and one alert region, not a live region per row; the visible "✓ Copied" / "Couldn’t copy" text stays readable. A repeat result is announced again.

- **Why:** Hundreds of live regions are noisy.
- **Cost if wrong:** None significant.

<a id="R57"></a>

#### R57 · Ruling

"Last mail …" in the expanded row lower-cases the first letter ("Last mail just now", "Last mail yesterday"), like "Created …".

- **Why:** Reads as one sentence.
- **Cost if wrong:** One string.

<a id="R58"></a>

#### R58 · Ruling

The deleted row's "Deleted" badge may be wider than the switch column, so deleted addresses truncate sooner (the full address is in the tooltip).

- **Why:** §5.1 puts the badge in the switch's place.
- **Cost if wrong:** The designer may want a narrower badge.

<a id="R59"></a>

#### R59 · Ruling

An expanded Just created row keeps its green border rather than `--border-strong`.

- **Why:** The Just created identity matters more than the expanded outline.
- **Cost if wrong:** One CSS order swap.

<a id="R60"></a>

#### R60 · Ruling

On grey cards (disabled, deleted), faint text uses `--muted`, not `--text-faint`.

- **Why:** `--text-faint` on `--surface-grey` is 4.46:1, below AA (§12.2).
- **Cost if wrong:** Deleted and disabled text look alike (the badge still differs).

<a id="R61"></a>

#### R61 · Ruling

Leaving `:` command mode by Esc or blur clears the command text and leaves the query empty, as the prototype does.

- **Why:** Otherwise ":d" becomes a search for ":d" with no results.
- **Cost if wrong:** The user retypes the command.

<a id="R62"></a>

#### R62 · Ruling

The filter chip's × is labelled "Clear <Filter> filter" (for example "Clear Active filter").

- **Why:** The chip word disappears while typing, so screen-reader users otherwise can't tell which filter is on.
- **Cost if wrong:** One string.

<a id="R63"></a>

#### R63 · Ruling

The build aliases `tldts` to `tldts/dist/index.esm.min.js` (`wxt.config.ts`); types and tests use the package normally.

- **Why:** Measured: the popup chunk was 238.5 KB before tldts, 510 KB with its ES module source, 371 KB with the prebuilt build. The plan's "+130 KB" was wrong.
- **Cost if wrong:** One config line; re-check it on a tldts upgrade.

<a id="R64"></a>

#### R64 · Ruling

After an outside click closes the funnel menu, focus is not moved back to the opener; Esc and choices still return it (refines R35).

- **Why:** Mirrors Radix's own default, which our `preventDefault` bypasses.
- **Cost if wrong:** Focus stays where the user clicked.

<a id="R65"></a>

#### R65 · Ruling

The funnel button tints accent while the filter or the sort is not the default, as in the prototype.

- **Why:** The prototype shows it; nothing hidden.
- **Cost if wrong:** One CSS rule.

<a id="R66"></a>

#### R66 · Ruling

Choosing the sort that is already selected resets its direction.

- **Why:** Radix fires a change for every choice; §5.3 says choosing a sort resets the direction.
- **Cost if wrong:** One guard.

<a id="R67"></a>

#### R67 · Ruling

The sort chip toggles the funnel menu: a click while it is open closes it (outside-interaction handling ignores the chip).

- **Why:** Otherwise the menu closes on pointerdown and reopens on click.
- **Cost if wrong:** None significant.

<a id="R68"></a>

#### R68 · Ruling

`useCurrentSite` gives up after 500 ms and treats the page as no site.

- **Why:** A hung `tabs.query` must never keep the popup blank.
- **Cost if wrong:** In that pathological case the popup shows "All aliases" for the whole open.

<a id="R69"></a>

#### R69 · Ruling

When the Just created alias belongs to the current site, the site group counts it ("github.com · 1 alias") and shows no empty text while it is the group's only alias; the alias itself still renders only under Just created. It is counted only while it matches the active filter, like every group count.

- **Why:** Otherwise the main step-4 flow shows "0 aliases · No aliases for github.com yet…" directly under the alias just made.
- **Cost if wrong:** The count includes a row shown in another group.

<a id="R70"></a>

#### R70 · Ruling

Esc in the search field with the list closed calls `preventDefault` before blurring, so the first Esc leaves the field and does not also close the action popup; a second Esc closes it.

- **Why:** Handoff §5.3: "Esc leaves the field".
- **Cost if wrong:** One extra Esc to close the popup.

<a id="R71"></a>

#### R71 · Ruling

Choosing the filter that is already selected is a no-op: it neither collapses the expanded row nor releases Just created.

- **Why:** No view change happened (Radix fires on reselect; `:active` is offered while Active is on).
- **Cost if wrong:** None significant.

## Step 4 decisions and rulings (the create flow)

Plan: `docs/plans/step-4-create.md`. The plan was approved by the owner and is implemented.

<a id="O24"></a>

#### O24 · Owner

The Create panel's default linked domain is the tab's full host with a leading `www.` stripped (`login.github.com`, not `github.com`), and the `forDomain` written to Fastmail is `https://<host>`: always `https`, never the tab's scheme or port. The expanded row can then show the real host (O17), and the alias still groups under the registrable domain. The prefix comes from `siteKey` (`github`). (2026-11-11)

<a id="O25"></a>

#### O25 · Owner

When Create succeeds while a search query is active, the search is cleared (the filter is kept) before the alias is pinned under Just created, because Just created is hidden while searching (R25) and clearing the query would otherwise release it (R36). (2026-11-11)

<a id="O26"></a>

#### O26 · Owner

A create failure is decided by the response alone: a `created` answer is success; a `notCreated` answer, a 4xx or a method error is a definite failure. After a timeout or network error there is no check for a matching new alias and no stored pending record: the user sees "Couldn’t create the alias. Try again." and can press Create at once. **Supersedes handoff §16** ("refetch the list and look for a new alias matching the same site and note before offering Create again"). Known cost, accepted: a timed-out create that did reach Fastmail can leave a duplicate (P13). Claude recommended an inline refetch-and-match. (2026-11-11)

<a id="O27"></a>

#### O27 · Owner

If the popup closed before a create finished, the new alias is pinned under Just created the next time the popup opens. It is not copied (the clipboard needs the popup's own user gesture). **Supersedes R81 in part** (the alias is pinned, not just listed). The owner also amended R84: edits to the Create panel are blocked while a create is running. Popup open-time (P8) stays deferred. (2026-11-11)

### Step 4 rulings

<a id="R72"></a>

#### R72 · Ruling

The automatic prefix is the first label of the domain's `siteKey` with every character outside `a-z`, `0-9` and `_` removed, cut to 64. IP addresses give no prefix (the button reads "New alias"). **Fixes the prototype**, which takes `domain.split('.')[0]` and so gives `login` for `login.github.com`.

- **Why:** Same function as the grouping key (the step 3 plan said so); `my-site.com` gives `mysite`.
- **Cost if wrong:** A prefix some users would rather not have; they edit it.

<a id="R73"></a>

#### R73 · Ruling

Domain input is normalised when the line is committed (Enter or blur): trimmed, lower-cased, a leading `www.` removed; text containing `/ : ? # @` is parsed as a URL and reduced to its host, with the grey line "Trimmed to the site’s domain". Valid means a legal host with a dot, `localhost`, an IPv4 or bracketed IPv6 address, or the tab's own host. Empty is valid (no site). **Fixes the prototype**, whose regex rejects `localhost`, IP addresses, punycode TLDs and single-label intranet hosts, so Create would be greyed out by default on those tabs (R27).

- **Why:** The default from the tab must never be invalid; typed input is where typos need catching.
- **Cost if wrong:** An odd host typed by hand is rejected.

<a id="R74"></a>

#### R74 · Ruling

Create arguments: `state: "enabled"`; `forDomain: "https://<host>"` only when a domain is set; `description` only when the trimmed note is not empty; `emailPrefix` only when the prefix is not empty. Nothing is sent as an empty string.

- **Why:** O3; Fastmail stores what it is sent (spike).
- **Cost if wrong:** None significant.

<a id="R75"></a>

#### R75 · Ruling

The prefix message reads "Letters, numbers and _ only (max 64)", not the spike report's "Lowercase letters…". **Differs from `spikes/REPORT.md` §4 item 4.**

- **Why:** Capitals are lower-cased as typed (O5), so upper case never reaches validation and "lowercase" would tell the user to do what the field already did.
- **Cost if wrong:** The word "lowercase" never appears; users may not learn why capitals changed.

<a id="R76"></a>

#### R76 · Ruling

Disabled reasons (tooltip and hidden description): token rejected or no permission: "Fix the Fastmail token in settings to create aliases" (§5.2); not set up: "Add a Fastmail token in settings to create aliases"; checking: "Checking the Fastmail token…"; invalid prefix: "Fix the address prefix to create"; invalid domain: "Enter a valid domain to create". A sync error does not disable Create.

- **Why:** §5.2 gives the first; the rest follow the prototype's wording. Offline is a normal create failure.
- **Cost if wrong:** One string each.

<a id="R77"></a>

#### R77 · Ruling

Only token reasons grey the chevron. Invalid options grey the main button only, so the panel stays open to fix them. **Differs from the prototype**, which greys both and then lets the chevron work anyway.

- **Why:** A greyed control that still works misleads, and a locked panel could not be fixed.
- **Cost if wrong:** The chevron looks active while the button is greyed.

<a id="R78"></a>

#### R78 · Ruling

The button label is "Create <prefix>.xxxxx@<domain>" while the prefix is not empty, else "New alias". The domain is the O2 display value (`addressDomain`); ".xxxxx" is illustrative (the spike saw one sample of the address shape, P14). The suffix is at 85% white, not 70% (§12.2). The focus ring on the blue button is `--ink`, as in the prototype, because an accent ring on accent is invisible.

- **Why:** §4, §12.2.
- **Cost if wrong:** The real suffix may differ from "xxxxx".

<a id="R79"></a>

#### R79 · Ruling

A sync that finishes while a create is in flight keeps every cached alias that was added after that sync started (pure `mergeSyncResult`). Opening the popup starts a sync when the cache is stale, and Create can be pressed straight away, so the overlap is real. **Amended by O37 (2026-11-12):** step 5 generalises the merge: it also keeps the current cached row of any alias whose cached row changed since the sync began.

- **Why:** Otherwise the sync's older list overwrites the new alias, Just created points at nothing and the alias vanishes until the next sync (§16: pending changes must not flicker).
- **Cost if wrong:** A small merge function the sync path now depends on; step 5's pending changes will reuse it.

<a id="R80"></a>

#### R80 · Ruling

After any create failure the background runs the ordinary sync. No matching logic (O26). It refreshes the list and, on a 401, sets the token-error state, which greys Create.

- **Why:** A rejected token is otherwise only found on the next sync; a timed-out create that did land becomes visible in the list. The sync runs after the reply and the reply does not wait for it (R95): the popup is never held for it.
- **Cost if wrong:** One extra request after a failure.

<a id="R81"></a>

#### R81 · Ruling

The create request returns its result as the message reply (the alias only, never the token or session) and also writes the alias to `storage.local`. The popup then copies the address: the clipboard needs the popup's user gesture, and a background write would need a new `clipboardWrite` permission. If the popup closed first, the alias is created and listed but neither copied nor pinned (P13). **Amended by O27 (2026-11-11):** it is then pinned, not copied, the next time the popup opens (R96); the sentence above is kept as the original ruling. Unverified: the popup copies after the reply and `navigator.clipboard.writeText` needs transient user activation (about 5 s in Firefox, by recollection), so a create slower than that may land on the “Created” + “Couldn’t copy” path (R83); the e2e fake answers instantly.

- **Why:** CLAUDE.md permission rule; §16 says the popup renders from storage.
- **Cost if wrong:** A create finished after the popup closed is not copied (it is pinned on the next open, O27).

<a id="R82"></a>

#### R82 · Ruling

The cached row is the create response merged with the arguments (`state: enabled`, `forDomain`, `description`), because Fastmail echoes neither. The next sync replaces it with Fastmail's own row.

- **Why:** Spike: "Create response".
- **Cost if wrong:** A field Fastmail changes on write shows its old value until the next sync.

<a id="R83"></a>

#### R83 · Ruling

If the clipboard write fails after a successful create, the alias is still pinned; the row shows the red "Couldn’t copy" (R33) and the button shows "Created" with a check instead of "Copied". The user can click the row to copy.

- **Why:** The alias exists; the failure is only the copy.
- **Cost if wrong:** One more label.

<a id="R84"></a>

#### R84 · Ruling

Success resets the options (domain from the tab, automatic prefix, empty note) and closes the panel, as the prototype does; failure keeps the options and the panel as they were and shows the red footer, which fades after about 6 s (reduced motion: removed after 5 s). ~~Edits typed in the panel while a create is running are discarded when it succeeds (the options reset); the panel is not locked while creating.~~ **Amended by O27 (2026-11-11):** edits are blocked while a create is running. The three text lines and the × are `aria-disabled` and ignore presses (never the `disabled` attribute, R11), a field cannot be opened, and the option handlers in `useCreate` are no-ops until the create ends. The panel stays open and visible; a failure leaves the lines editable again with the options unchanged.

- **Why:** §5.2 and the prototype.
- **Cost if wrong:** None significant.

<a id="R85"></a>

#### R85 · Ruling

In a panel field, Enter and Esc return to the text line and put focus on that line's button; both call `preventDefault`, so the first Esc does not also close the popup (as R70). The prototype loses focus to the page when the field unmounts.

- **Why:** §14 keyboard-only operation.
- **Cost if wrong:** None significant.

<a id="R86"></a>

#### R86 · Ruling

Panel lines are 34 px tall as text and as fields, and the note placeholder is "Add a note" in both. Validation lines still add height under their own line. **Settles §12.5.**

- **Why:** §12.5; the prototype has a 30 px line and a 34 px field and two placeholders.
- **Cost if wrong:** A validation line still moves the lines under it by one line.

<a id="R87"></a>

#### R87 · Ruling

Announcements: a hidden `role="status"` region says "Creating alias…" while the request runs (text inside the button is unreliable, R10); the outcome uses the existing copy status and alert regions; the red footer is `role="alert"`. The tooltip reasons are also exposed through `aria-describedby`, because `title` does not show on keyboard focus.

- **Why:** §11; R10, R56.
- **Cost if wrong:** One more hidden element.

<a id="R88"></a>

#### R88 · Ruling

After a pin, the list scrolls to the top instantly (Just created is the first group). The Just created alias is replaced by the next create and released by the usual view changes (R36).

- **Why:** §5.2.
- **Cost if wrong:** None significant.

<a id="R89"></a>

#### R89 · Ruling

The tab's own host is always a valid linked domain, even when it is not a legal host (underscore, trailing dot, single label); typed text is validated strictly. **Refines R73.**

- **Why:** R73: the default from the tab must never be invalid. Found in the Task 1 review.
- **Cost if wrong:** A tab host Fastmail rejects fails at create time with the generic footer.

<a id="R90"></a>

#### R90 · Ruling

Each panel line button's accessible name is "<action>: <visible text>" (for example "Edit note: Receipts", "Edit address prefix: github.xxxxx@fastmail.com"), built by `lineButtonName` in the core wording module, so the visible text is in the name. **Supersedes the plan's bare `aria-label` text.**

- **Why:** WCAG 2.5.3 (label in name), as R55.
- **Cost if wrong:** Slightly longer announcements.

<a id="R91"></a>

#### R91 · Ruling

Options the user has not touched follow the current-tab origin once it arrives (`useCreate` runs before App's loaded gate, so the first render has no origin). Edited options never change. Typing in the domain field also hides the "Trimmed…" line until the next commit.

- **Why:** The default must come from the tab even though the tab is read asynchronously.
- **Cost if wrong:** An option the user meant to keep but did not edit still changes when the tab arrives.

<a id="R92"></a>

#### R92 · Ruling

`mergeSyncResult` (R79) is wired into `sync()` only, not `saveToken()`, because a token re-entry may switch account and must replace the whole cache. **Corrects the plan's "used by sync() and saveToken()".**

- **Why:** Merging the old account's aliases into the new account's list would be wrong.
- **Cost if wrong:** An alias created during a token re-entry vanishes until the next sync.

<a id="R93"></a>

#### R93 · Ruling

All step 4 subagents (implementers, task reviewers and the final review) ran on Sonnet, as the owner asked.

- **Why:** Owner instruction; same as R49.
- **Cost if wrong:** Subtle issues a stronger reviewer would catch can slip.

<a id="R94"></a>

#### R94 · Ruling

The background import graph must not reach `tldts`, `core/site.ts`, React or anything under `src/ui`. A test (`src/shell/background-imports.test.ts`) walks the static imports from `src/entrypoints/background.ts` and prints the chain on a failure. `shell/extension/messages.ts` takes `isLegalHost` from `core/create/host.ts` and the limits from `core/create/limits.ts` (R101).

- **Why:** The public-suffix list is only needed by the popup; before this the background loaded it through `messages.ts` -> `domain.ts` -> `site.ts` (P8).
- **Cost if wrong:** One more test; new background imports must be checked against it.

<a id="R95"></a>

#### R95 · Ruling

A failed create’s follow-up sync (R80) runs after the reply: the create service’s `onFailure` starts it and returns at once (`failureSync`). A create also waits only for the background’s startup, not for the startup’s own follow-up sync, so Create is available at once (O26).

- **Why:** O26; the popup should not wait for a sync to show the failure.
- **Cost if wrong:** A create can run while the startup sync is still in flight; both write the cache through the same merge (R79, R92).

<a id="R96"></a>

#### R96 · Ruling

The background writes `unseenCreateId` (the new alias's id) in the same `store.set` as the merged aliases, so a popup never sees the alias without the marker or the marker without the alias. Only a success writes it; a failure, or a token cleared or replaced mid-request, writes nothing. The marker is removed by the popup that pins the alias or by `clearToken` (handoff §18). A popup pins whatever the marker names, once the alias is in the cache, under Just created, and never copies it: it works for a marker already stored at open and for one that arrives through `storage.onChanged`. The popup that started the create pins and copies from the reply and drops the marker if it still names that alias; pinning twice is harmless.

- **Why:** O27; one write keeps the pair consistent, and the popup that pins removes the marker so nothing pins twice.
- **Cost if wrong:** A second create finished while the first was unseen overwrites the marker: only the newest is pinned (the first is listed normally).

<a id="R97"></a>

#### R97 · Ruling

The marker has no expiry: it is removed only when consumed (pinned by a popup) or on `clearToken`. A marker naming an alias that is not in the cache stays and does nothing until the alias arrives.

- **Why:** An expiry would need a timestamp and a clock rule for no visible gain; a stale marker pins one alias once.
- **Cost if wrong:** A marker whose alias was deleted elsewhere stays in `storage.local` (a few bytes) until the next clearToken.

<a id="R98"></a>

#### R98 · Ruling

The funnel button cancels `mousedown` (on top of Radix's `pointerdown` cancel). **Bug fix, found by the owner after step 4; present since step 3.** In Firefox a real mouse click opened the menu on `pointerdown`, then Firefox still dispatched `mousedown`, whose default moved focus from the new menu back to the button; the non-modal Radix menu treated that as focus leaving and closed within ~5 ms, so the menu never appeared. Chromium suppresses that `mousedown`, so the preview page looked fine, and the e2e only opened the funnel by keyboard. `spikes/e2e_popup_list.py` now clicks it with real pointer actions (group `funnel (mouse)`). Verified in the extension page opened as a tab; a mouse click inside the real toolbar popup panel is not e2e-driven (P10).

- **Why:** The same content-level events reach the popup; Radix's focus handling is the cause, not the panel.
- **Cost if wrong:** Clicking the funnel no longer focuses it first; focus still returns to it on close (`onCloseAutoFocus`).

### Step 4 known gaps

<a id="P13"></a>

#### P13

A create that timed out but reached Fastmail can leave a duplicate (O26); a create that finishes after the popup closed is listed and pinned under Just created on the next open, but not copied (R81, O27, R96). Under the Last mail sort a never-mailed new alias sits at the bottom of its group. `sync()` also has a tiny non-atomic window between re-reading the cache and storing it (`KeyValueStore` has no transaction): a create finishing inside it can drop its alias from the cache until the next sync. **Closed in step 5:** the state lock (R115) now makes that read-modify-write atomic against create, change and dismiss, and the generalised merge (O37) keeps a row changed during the sync. A create that succeeds at Fastmail while the token was cleared in flight reports failure (nothing is cached; the alias exists).

- **Status:** Parked (owner accepted the duplicate risk)

<a id="P14"></a>

#### P14 · Parked

The `.xxxxx` in the button label and panel is illustrative: the spike saw one address shape (`prefix.` plus five letters). If Fastmail's suffix differs, the label is wrong by a few characters.

<a id="P15"></a>

#### P15

A real Esc pressed in a panel field (and, by the same reasoning, R70's first Esc in search) may close the real toolbar popup: under headless Firefox 159 the keydown never reached the page and the popup closed (`spikes/e2e_popup_create.py` SKIP, `spikes/REPORT.md`). Only a dispatched `KeyboardEvent` was verified.

- **Status:** Open: the owner presses Esc in a panel field and in the search field in a headed Firefox once; if the popup closes, R70 and R85 need a ruling

<a id="P16"></a>

#### P16

Simplification candidates after step 4 (owner: some areas can be simpler; none is a bug). (1) Two paths pin a created alias: the reply path (`onCreated`) and the unseen marker effect (`useUnseenCreate`); the marker could be the only pin path, with the reply path only copying. **Skipped**: not a pure refactor, because the order of pin, copy and scroll could change. (2) The sort chip and the funnel trigger open the same menu through two mechanisms (plain `onClick` toggle versus Radix's trigger), plus the `data-sort-chip` outside-interaction exception (R35, R67, R98). **Skipped**: R98 territory, and the harness cannot see mouse sequences (R99). (3) `useCreate` holds options, panel, editing, phase, error and timers in one hook; the state machine could be a pure core reducer with tests (also closes part of P4). **Done** (2026-11-11): the machine is `core/create/machine.ts` with node tests, and `useCreate` runs on it (R100). (4) Limits and patterns are repeated: `MAX_PREFIX`, `MAX_NOTE` and the prefix pattern in wording, options and the message guard. **Done** (2026-11-11): `core/create/limits.ts` (R101). The constants were already defined once, in `wording.ts`; what was repeated was the prefix pattern (`options.ts`, `messages.ts`), the character class (`domain.ts`) and the "max 64" in `PREFIX_PROBLEM`. (5) `create/service.ts` fetches a session twice when none was stored and the create gets a 401. **Skipped**: it changes the requests sent. (6) `EditableLine` and `CreateBar` carry several inert/disabled/phase variants that could be one state. **Done for `EditableLine` only** (2026-11-11): the `create-line__text--inert` and `create-line__clear--inert` classes are gone (the CSS keys on `aria-disabled`), and a redundant focus call in the × handler is removed. `create__button--inert` on `CreateBar`'s main button and chevron is kept on purpose: the inert class applies in the creating, copied and created phases independently of `aria-disabled` (the main button carries `aria-disabled={off}`, the chevron `aria-disabled={view.chevronDisabled}`), so it was not merged into it. (7) The create e2e script is long (about 900 lines) and shares helpers by copy with the list script. **Skipped**: low value. (8) The preview platform's fake create. **Skipped**: low value. (9) `useUnseenCreate` holds the first paint until a storage remove settles. **Skipped**: it changes the first paint, and P8 is open.

- **Status:** Partly done (2026-11-11): candidates 3, 4 and 6 are done (see the marks above and `docs/plans/step-4-simplify.md`); 1, 2, 5, 7, 8 and 9 are skipped for the reasons marked above. Candidate 1 stays open for the owner.

<a id="P17"></a>

#### P17 · Open

The funnel menu's "Show" and "Sort by" headings are plain text; the two radio groups have no accessible name (Radix `Label` is not associated with the groups). Found while writing the funnel menu tests; no code was changed.

## UI test harness decisions and rulings (P4, O18)

Plan: `docs/plans/ui-harness.md`. Implemented on `ui-harness`; not yet merged.

<a id="O28"></a>

#### O28 · Owner

The UI harness is its own command, `pnpm test:ui` (Vitest browser mode, headless Playwright Firefox), and the pre-push hook (`.githooks/pre-push`) runs it. `pnpm check` and the pre-commit hook stay Node-only: `pnpm test` runs only the `core` project and starts no browser. Known cost: `node_modules` grows by about 26 MB; the popup bundle is unaffected. (2026-11-11)

<a id="O29"></a>

#### O29 · Owner

The Playwright Firefox binary (Firefox 157, about 294 MB, in `~/Library/Caches/ms-playwright`) is installed only by the explicit `pnpm browsers:install`; `pnpm install` never downloads it, and the download is outside the pnpm age gate. When `test:ui` fails, the pre-push hook prints "If Firefox is missing, run: pnpm browsers:install". A direct `pnpm test:ui` with the binary missing shows Playwright's own error, which names `pnpm exec playwright install`, not the pnpm script; `CLAUDE.md` names the script. (2026-11-11)

<a id="O30"></a>

#### O30 · Owner

UI tests mount React with `vitest-browser-react@2.3.0` (`render`, `renderHook`). The three new dev dependencies are pinned exactly: `@vitest/browser-playwright@5.0.5` (27 days old when pinned), `playwright@1.64.1` (28 days) and `vitest-browser-react@2.3.0` (68 days). `playwright@1.65.0` and `vitest@5.1.0` were left out as younger than 14 days. (2026-11-11)

<a id="O31"></a>

#### O31 · Owner

Mutation checks: mutate production code to check a test only when needed; never commit a mutation; write no notes about one (no commit-message line, no test comment, no row in this log). (2026-11-11)

### UI test harness rulings

<a id="R99"></a>

#### R99 · Amended by R163

The harness decides keyboard behaviour, focus, `aria-*` wiring, layout stability and the Create state machine. It decides nothing that depends on a real pointer sequence, the real toolbar popup or the real Esc; those stay in the Marionette e2e (`spikes/e2e_popup_*.py`) and the owner's hand checks (P10, P15). No test may be named or commented as if it guards a pointer-sequence behaviour of the funnel trigger (R98). Playwright's Firefox is a patched build. UI tests are `*.browser.test.tsx` beside the component or hook; the node project keeps `*.test.ts`. (2026-11-11)

- **Why:** Measured probe: a Playwright Firefox click on the funnel trigger fires `pointerdown`, `focusin` and `click` and no `mousedown` (the page cancels `pointerdown`), and a test with the R98 fix reverted still passed. R98's bug needs the `mousedown` that a real Firefox dispatches, so the harness cannot see it.
- **Cost if wrong:** A pointer-sequence regression passes `test:ui` and only the e2e or a hand check would catch it. If a later Playwright dispatches `mousedown`, probe again before relaxing the rule.

## Step 4 simplification pass rulings (P16)

Plan: `docs/plans/step-4-simplify.md`. Implemented on `simplify-step4`; not yet merged.

<a id="R100"></a>

#### R100 · Amended by R164

The Create bar's state lives in a pure function, `transition(state, event, context)` in `src/core/create/machine.ts`, with `initialMachine(origin)`, `MachineState`, `CreatePhase` and `CreateField`. Events: `originChanged`, `typePrefix`, `typeNote`, `typeDomain`, `commitDomain`, `clearDomain`, `toggleOpen`, `editing`, `press`, `createSucceeded`, `createFailed`, `doneElapsed`, `errorEnded`. `context` is `{ disabledReason, chevronDisabled }` from `createView`; the machine reads it and performs no effects (no `Date`, timers or promises). `useCreate` keeps the effects: `createAlias` and `onCreated` after a `press` that moved `idle` to `creating`, the 1500 ms timer that sends `doneElapsed`, and the mounted guard. The hook holds the machine state in `useState` and in a ref that every event updates synchronously, so two presses in one tick see the same in-flight state; this replaces the old `phaseRef`/`setPhase` pair. `MachineState` has a `pressOrigin` field: the reset after success uses the origin captured at the press, as the hook did before. `createSucceeded`, `createFailed` and `doneElapsed` are ignored outside `creating` and the copied/created phases. `CreateBar.tsx` re-exports `CreatePhase` and `CreateField` from the machine. The machine reaches `tldts` through `options.ts`; that is UI-only, because the background never imports the machine (R94). **Known limitation:** `useCreate` dispatches `originChanged` in the render body, which writes the ref during render (an `oxlint-disable react/refs` with a reason). No divergence is reachable today (no Suspense, transitions or error boundaries; `origin` changes once; StrictMode is safe), but it would be unsafe under concurrent rendering. The ref write is unsafe wherever a render can be discarded, not only under concurrent rendering: a Suspense boundary reproduces it (handlers from the committed render see a ref ahead of the committed state; after a retry it converges, and it stays divergent only if the discarded render is followed by the origin reverting). This app has no Suspense, `lazy`, transition, deferred value, error boundary or `useSyncExternalStore`, and `origin` changes once (null to the site). A StrictMode test now covers the double render. The alternative is an updater `setState` in render plus a layout-effect ref sync. The returned handlers now change identity when `status`, `addressDomain` or the tab host change, instead of on options or open; nothing depends on handler identity. (2026-11-11)

- **Why:** The transitions become testable in node, and the `useCreate` browser tests that only checked transitions were deleted, each covered by a named machine test (the file went from 35 test declarations and 530 lines to 20 test declarations and 332 lines; the kept ones cover hook wiring, timers, unmount, the double press, the two disabled-press cases and the handler wiring). Production code did not get shorter: it grew by about 100 lines (the machine is new; the hook shrank from 233 to 159 lines). The gain is the node tests and the cheaper hook tests, not fewer production lines.
- **Cost if wrong:** If the app ever renders concurrently (Suspense, transitions), the render-time ref write can diverge from React state, and the fix above is needed first. A rule copied wrongly from the old hook would show only in the kept hook wiring tests and the e2e.

<a id="R101"></a>

#### R101 · Ruling

The prefix and note limits live once in `src/core/create/limits.ts`: `MAX_NOTE` (200), `MAX_PREFIX` (64), `PREFIX_PATTERN` (the one regex, built from `MAX_PREFIX`) and `stripToPrefix`. `wording.ts` builds `PREFIX_PROBLEM` from `MAX_PREFIX` (text unchanged, R75) and no longer defines the limits. `options.ts`, `domain.ts`, `shell/extension/messages.ts`, `CreateBar.tsx` and `wording.ts` import from `limits.ts`. The module imports nothing from `tldts`, `site.ts`, React or `browser.*`. (2026-11-11)

- **Why:** The constants were already defined once; what was repeated was the pattern in `options.ts` and `messages.ts`, the character class in `domain.ts` and the hard-coded "max 64". A background-reachable module (`messages.ts`) needs them without the public-suffix list (R94).
- **Cost if wrong:** One more small module; the message guard accepts exactly what it did before, and its tests are unchanged.

## Step 5 decisions and rulings (row actions)

Plan: `docs/plans/step-5-actions.md` (written 2026-11-12). Built, reviewed and merged into `main` (2026-11-13, O40). Rulings R117 to R120 and open items P20 to P21 below came out of the build.

<a id="O32"></a>

#### O32 · Owner

Row actions (switch, note, delete, undo, restore) are optimistic through records owned by the background. The background alone writes one `changes` record per alias (the desired patch, the kind of action, `pending` or `failed`, a time); the alias cache holds confirmed values only; the popup shows the cache, then pending records over it, then a short-lived popup overlay for the gap before the background has started the job. The request and its settle run in the background and must work with the popup closed. Kept simple: one record per alias, no sequence numbers, no per-alias worker. Owner: "A probably, but we want this to remain simple. But the request and logic needs to be handled if the extension popup is closed." (2026-11-12)

<a id="O33"></a>

#### O33 · Owner

A `pending` record found when the background starts belongs to a dead page. After the startup sync it is cleared if the cache already holds the desired value (the change landed) and becomes `failed` otherwise, so the row shows the failure strip with Retry. Nothing is resent automatically. Claude recommended; the owner agreed. (2026-11-12)

<a id="O34"></a>

#### O34 · Owner

In step 5 a `failed` record lives until the user dismisses it, retries it or changes that alias again, until a view change (filter, sort or search), or until `clearToken`; it also goes when a sync shows the server already holds the desired value. It does not go when the popup is reopened: handoff §7's "reopen" rule needs a seen-handshake and moves to step 6. Persisting failures moves the storage half of handoff step 6 into step 5. Claude recommended; the owner agreed. (2026-11-12) **The reopen part is superseded by O41 (built in step 6)** (a failed record is removed on reopen when a popup has already seen it).

<a id="O35"></a>

#### O35 · Superseded

Every background request runs through one FIFO queue: sync, create, change and dismiss. At most one sync waits in the queue. `saveToken` and `clearToken` stay outside it; their existing `isCurrent` guards cover them. This gives one request in flight and latest-wins without a per-alias worker, and removes the sync-versus-create and sync-versus-change races. **Supersedes R79 and R92** (the merge code is deleted) and **amends R95 and O26**: Create waits behind whatever request is running, so on a black-holed network a second Create can wait behind a hung request. Accepted costs: a change waits behind a running request (usually under a second, at most one 12 s timeout), a failure can show up to about 24 s after the click, and a record is written when its job starts. The owner proposed serial requests; asked to choose between the queue and concurrency with a lock, the owner answered "can we keep concurrency simple?", which Claude reads as the queue. To confirm at plan review. (2026-11-12) **Superseded by O37 (2026-11-12):** the owner chose concurrent requests.

<a id="O36"></a>

#### O36 · Superseded

Step 5 adds no reduced-motion handling: the undo window is 6 s for everyone and the new motion is not adapted to `prefers-reduced-motion`. Existing handling (`tokens.css`, `CreateBar.css`, `Footer.css`, R84) is left as it is. **Conflicts with handoff §10, §13 step 8 and §14**, which expect it; the designer and step 8 decide whether to extend or remove it. Owner: "this is complication we don't need, we don't need to adapt to a reduced motion setting." (2026-11-12) **Superseded by O38 (2026-11-12).**

<a id="O37"></a>

#### O37 · Owner

Row-action requests run concurrently, not through one queue. Each alias has its own FIFO queue with at most one waiting job: a new change for an alias replaces the waiting job, merging the patches (latest wins per field, the kind is the latest). Different aliases are independent. Sync and create are independent of both. Consistency with sync: one short in-memory lock guards every read-modify-write of `aliases` and `changes` (record write, settle, dismiss, reconcile, create's write, sync's final write; no network inside it), and `mergeSyncResult` (R79) also keeps the current cached row of any alias whose cached row changed since the sync began. **Supersedes O35**; O26 and R95 stand as they were, and R79 and R92 stay. Owner: "concurrent requests seem to make more sense? each alias can have a fifo queue - we could even make queues smarter by overwriting existing requests? but aliases are independent. the only question is how to make sure the sync is consistent"; chose the generalised merge plus the lock over an exclusive sync gate. (2026-11-12)

<a id="O38"></a>

#### O38 · Superseded

Reduced-motion handling is removed from the project, not just left out of step 5: an extra feature, and the design is settled. Remove the three `@media (prefers-reduced-motion)` blocks (`tokens.css`, `CreateBar.css`, `Footer.css`), the tokens only they use (`--t-create-failure-reduced`, `--t-create-failure-delay`) and the `--t-quick: 0s` override, and the reduced-motion comments. The undo window is 6 s for everyone. **Supersedes O36 and the reduced-motion clause of R84; conflicts with handoff §10, §11/§14 ("with reduced motion") and §13 step 8**, which the plan amends. Owner: "is reduced motion handling part of accessibility. feels like an extra feature that we should move [remove] entirely for simplicity at the moment. we have a settled design, we shouldn't need to adapt it". Claude's answer: it is an accessibility feature (WCAG animation from interactions, vestibular disorders); removing it is the owner's call. (2026-11-12) **Superseded by O39 (2026-11-12).**

<a id="O39"></a>

#### O39 · Owner

Reduced-motion handling stays: the existing `@media (prefers-reduced-motion)` blocks, tokens and R84's reduced path are kept, and the new motion in step 5 follows them. The undo window is 6 s for everyone; under reduced motion only the shrinking line on the Undo bar is hidden (the animation still runs, so it still expires the bar), and pausing on hover and focus is unchanged. **Supersedes O38** (and O36). Owner: "seems like reduced motion doesn't add much code. keep it". The undo-line detail is Claude's reading of that, reusing the earlier recommendation. (2026-11-12)

<a id="O40"></a>

#### O40 · Owner

The step 5 popup-open slowdown (P20: 500 aliases, median 110 ms against 94.7 ms, about 10 ms over the 100 ms target) is accepted for now and kept as a future consideration; it is not slow enough to matter yet. Step 5 is merged into `main` with it. Owner: "merge and add to future considerations. it's not slow enough to matter right now." (2026-11-13)

### Step 5 rulings

<a id="R102"></a>

#### R102 · Ruling

The popup does not use React's `useOptimistic` (handoff §2, §16 name it). The optimistic state is a plain pure reducer in `src/core/changes/rows.ts`.

- **Why:** `useOptimistic` reverts when its async action ends, but the truth arrives through `storage.onChanged`, not the action's promise, so it would flash the old value between the ack and the stored record.
- **Cost if wrong:** A reducer to write and test; the handoff line is amended.

<a id="R103"></a>

#### R103 · Amended by R176

The key `changes` is `Record<aliasId, { kind, patch, status, at }>` with `patch` limited to `state` (`enabled`, `disabled` or `deleted`) and `description`. Only the background writes it, always while holding the state lock (O37). A change job writes its record when it starts, sends the update, then writes the confirmed row and removes the record (success), or sets `status: 'failed'` and leaves the cache unchanged (failure), in one `store.set`, after checking the token is still the one it started with. A change still waiting behind its alias's running job has no record. `SCHEMA_VERSION` stays 1; `clearToken` removes the key.

- **Why:** One writer and the lock mean no read-modify-write race (O37). One `set` means a popup never sees the cache and the record disagree.
- **Cost if wrong:** A change queued behind a long request shows only in the popup overlay: a popup reopened in that wait shows the old value until the job starts.

<a id="R104"></a>

#### R104 · Amended by R178

What the popup shows for an alias: the overlay patch if there is one, else the patch of its `pending` record, else the cache row; a `failed` record changes nothing in the row (the cache already holds the last confirmed value) and drives the strip. Counts, groups, filter and search all use this effective list. A new request for an alias merges its patch into the alias's overlay entry per field, the newest value winning, and takes a new token (like the background's merge, R116), so a switch followed by a note on the same row shows both until the replies are in, and the older job's reply leaves the entry alone. The overlay entry is dropped when the background replies that the job with the entry's newest token has ended, or when the message cannot be delivered (the row then simply reverts, with no strip).

- **Why:** One rule for every surface.
- **Cost if wrong:** A reply that outruns the storage events can show the old value for one frame.

<a id="R105"></a>

#### R105 · Ruling

Messages: `alias/change { id, kind, patch }` (reply when the job ends) and `changes/dismiss { ids }` (removes only records that are `failed`). Strict guards: the patch must fit the kind (`enable`, `restore`: state enabled; `disable`: disabled; `delete`: deleted; `undo`: enabled or disabled; `note`: description, 0 to 200 characters), no other keys, a non-empty id. Retry sends the recorded kind and patch as a new `alias/change`. After a failed change the background starts the ordinary sync (R80, not awaited) and then the reconcile.

- **Why:** The background sends these on to Fastmail, so anything unexpected is dropped, as for create.
- **Cost if wrong:** Two more message types.

<a id="R106"></a>

#### R106 · Ruling

`reconcile(records, aliases, { deadPage })` is pure. A `failed` record whose patch the cached row already holds is removed. With `deadPage` (background start only) a `pending` record is removed if the cache holds its patch and becomes `failed` otherwise. It runs after the startup sync, after every sync and after a failed change, under the lock.

- **Why:** One rule covers a timeout that did land (R80's case), a dead page (O33) and a change made in Fastmail's web app.
- **Cost if wrong:** A dead-page change that landed after a failed sync shows a strip until Retry.

<a id="R107"></a>

#### R107 · Ruling

Undo (O6). Delete sends `delete`; the row shows the Undo bar and remembers the state it had (`enabled` or `disabled`) in the popup only. Undo sends `undo` with that state, even while the delete is still queued (FIFO keeps the order). The bar goes away at once. If the delete fails, the row is a normal card again with "Couldn’t delete". If the undo fails, the row is a Deleted card with "Couldn’t undo". Restore from the Deleted filter sends `restore` (enabled). The bar lives only in the popup that deleted (handoff §19): after a reopen the alias is simply Deleted.

- **Why:** O6 and handoff §19.
- **Cost if wrong:** None significant.

<a id="R108"></a>

#### R108 · Ruling

Held rows. Each row the user acts on is held: it stays in the list although it no longer matches the filter or search, until the view changes (filter, sort or search) or the popup closes. Counts in the funnel menu and in the group headers are computed without held-only rows, so they update at once (handoff §6). The fade and its timers are step 6; step 5 holds without fading. An expired undo bar releases its row at once.

- **Why:** Handoff §6 forbids the list jumping; O16 puts the fade in step 6.
- **Cost if wrong:** Between steps 5 and 6 a disabled row stays visible under the Active filter until the view changes.

<a id="R109"></a>

#### R109 · Ruling

Focus. After Delete on a quiet alias focus goes to the Undo button. After Undo it goes to the row's copy target. When the bar expires while focus is inside it, focus moves to the next row's copy target, else the previous row's, else the search field. Cancel in the confirm returns focus to the Delete button; Delete anyway goes to the Undo button. After Restore it goes to the row's copy target. A note edit ends as in the Create panel: Enter and Esc return focus to the note button, blur does not.

- **Why:** A control that unmounts must not strand focus on the page.
- **Cost if wrong:** Covered by the UI tests.

<a id="R110"></a>

#### R110 · Ruling

"Mail in the last 7 days" (handoff §8) is `now - lastMessageAt <= 7 * 24 h`. A `lastMessageAt` in the future or that does not parse counts as recent; no mail is quiet.

- **Why:** The confirm is the safe side; the prototype rounds to whole days.
- **Cost if wrong:** An unparseable date asks once more than needed.

<a id="R111"></a>

#### R111 · Ruling

The row note editor is a new small component, not `EditableLine`. Enter and blur save, Esc cancels, the value is trimmed, an unchanged note sends nothing, and the input has `maxLength` 200 with a counter from 180. Deleted rows show the note as text (as the prototype does). The text button's accessible name follows R90 ("Edit note: <text>").

- **Why:** `EditableLine` cannot tell Esc (cancel) from Enter (save), and its box is the Create panel's 34 px line (R86) where the row field is 30 px (handoff §5.1).
- **Cost if wrong:** Two editors with the same Enter/Esc/blur/IME guards.

<a id="R112"></a>

#### R112 · Ruling

The undo window is a CSS animation of the `--t-undo` token (6 s) on the bar's 2 px line. `animation-play-state` pauses while the bar is hovered or has focus inside; `animationend` expires it. UI tests override the token with a few milliseconds. Under `prefers-reduced-motion` the line is hidden but the animation and the 6 s window stay (O39). **Amended by R118:** the pause is for hover and for keyboard focus (`:focus-visible`), not for any focus inside the bar.

- **Why:** One timer in one place, correct pause behaviour for free (O39).
- **Cost if wrong:** The window is not available to a screen reader that never focuses the bar; Restore still works afterwards.

<a id="R113"></a>

#### R113 · Ruling

Strips: the texts are "Couldn’t enable", "Couldn’t disable", "Couldn’t delete", "Couldn’t save note", "Couldn’t restore", "Couldn’t undo"; a quiet red Retry and an × named "Dismiss message"; `role="alert"`. Using the row (switch, chevron, copy, note, delete) replaces or dismisses the strip. A dismiss hides the strip at once in the popup and removes the record through `changes/dismiss`.

- **Why:** Handoff §7 and the prototype; "enable" is not in §7 but needs a text.
- **Cost if wrong:** None significant.

<a id="R114"></a>

#### R114 · Ruling

Step 5's e2e is a new script, `spikes/e2e_popup_actions.py` (Marionette port 2855), against the existing fake Fastmail extended with a `MaskedEmail/set` `update` branch. It covers what the harness cannot: real pointer clicks, the update bodies the fake receives, a change made and the popup closed before the reply, and a failure with Retry, and a burst of clicks on one alias (the waiting request is replaced). The dead-page wake and a sync overlapping a change are node tests only. The helpers are copied a third time (P16 candidate 7 stays parked). Measured at 7838176 (2026-11-12): `e2e_popup_actions.py` 83 PASS, 0 FAIL, 0 SKIP; `e2e_popup_create.py` 149 PASS, 0 FAIL, 1 SKIP (its own Esc skip); `e2e_popup_list.py` 71 PASS, 1 FAIL (the 500-alias timing, R120), 2 SKIP (its own). Two limits: it checks Esc in the note editor in a tab, because a real Esc closes the real popup first (R99, P15), and its "last click wins" burst check does not discriminate with three alternating clicks (deferred, minor).

- **Why:** Owner: keep it uncomplicated; the logic is in core.
- **Cost if wrong:** Two paths are not exercised in a real extension.

<a id="R115"></a>

#### R115 · Ruling

The state lock is `createLock()` in `src/core/lock.ts`: `run(fn)` runs `fn` after every earlier call has finished, one at a time, and a rejection reaches only its own caller. It is created once in the background and injected into the change service, the create service and the connection service. Held only around storage reads and writes, never around a network request. `startup` does not take it: it runs before any request. `saveToken` and `clearToken` take it around their store writes only (the `remove` and `set` calls of the token, session, aliases, unseen marker and change records, and the connection record), never around the token check's requests; so a settle in flight finishes first, and a settle that comes later finds the token changed (its token check is inside the lock) and writes nothing. Nothing that holds the lock calls either of them, so they cannot deadlock.

- **Why:** Concurrent jobs interleave at every `await`; without it two read-modify-writes of `aliases` can lose an update (P13 is one such window).
- **Cost if wrong:** Three services take one more dependency.

<a id="R116"></a>

#### R116 · Amended by R176

Per-alias queue (`createAliasQueues()` in `src/core/changes/queues.ts`): an alias has at most one running and one waiting job. A new request for an alias with a waiting job merges into it (`description` and `state` each replaced by the newer value, the kind taken from the newer request) and its caller gets the merged job's completion; with no waiting job it becomes the waiting job (or runs at once if none is running). A running job is never cancelled. A request that merges away a whole earlier intent is still correct: Delete then Undo before the delete started sends only the Undo.

- **Why:** Latest-wins without sending requests that would be overwritten at once.
- **Cost if wrong:** A failure strip names the latest kind even if the failed request also carried an earlier field.

<a id="R117"></a>

#### R117 · Ruling

The delete confirm question ("Still getting mail. Delete anyway?") is a visually hidden `role="alert"` in the expanded footer. The visible signal is the yellow Last mail line (handoff §5.1); there is no extra warning text.

- **Why:** Handoff §5.1 forbids visible extra warning text; handoff §11 requires the alert. The prototype does the same.
- **Cost if wrong:** A sighted user who misses the highlight has no text explaining why Delete asked. One CSS and test change makes it visible.

<a id="R118"></a>

#### R118 · Ruling

**Amends R112.** The Undo line pauses while the bar is hovered, or while a `:focus-visible` element is inside it (`:has(:focus-visible)`), not on `:focus-within`. A pointer user's bar expires 6 s after the click unless hovered; a keyboard user's bar stays until focus leaves it. Firefox 140 is the minimum, so `:has` is available. Handoff §5.1 ("The line pauses while the pointer or focus is on it") is kept for keyboard focus.

- **Why:** R109 moves focus to Undo after Delete. With `:focus-within` that focus paused the line, so after a pointer Delete the bar never expired (found by the real-popup e2e).
- **Cost if wrong:** A screen-reader or switch user who never gets `:focus-visible` on the bar sees it expire after 6 s; Restore still works afterwards.

<a id="R119"></a>

#### R119 · Amended by R178

Row behaviours the build chose. (1) A retried delete shows the Undo bar again while the reducer's `undo[id]` entry survives (a failed delete does not clear it; the bar renders only while the displayed alias is `deleted`); after a popup reopen, Retry of a persisted failed delete gives a plain Deleted card with no bar (handoff §19). (2) A request in flight hides that row's failure strip (`hidden`, cleared by the next send); a rejected send brings the old strip back. (3) Using a row (switch, restore, retry, note edit) closes an open delete confirm, a Delete on another row included (`deleteNow` clears `confirmId`); an Undo bar expiring on another row does not. (4) After Undo an expanded row comes back expanded; a row whose bar expired un-undone is an expanded Deleted card under the All filter. (5) The Undo bar is as tall as the collapsed card (the row height less the borders), not the prototype's about 40 px, so the list does not jump when a row turns into the bar (handoff §6); its colours use the nearest tokens, not the prototype's one-off greys.

- **Why:** The handoff and the plan are silent on these; each is the smallest rule that keeps the row consistent with R104, R107 and R113.
- **Cost if wrong:** Small visual differences from a designer's expectation; none loses data. Known limits are in P21.

<a id="R120"></a>

#### R120 · Ruling

Step 5 makes the popup open slower, and the plan reports it instead of fixing it (O23). Measured with `spikes/e2e_popup_list.py`, 500 aliases, median open-to-first-paint, interleaved, step 4 merge `b978d97` against step 5 HEAD, three pairs: 92/109, 96/112, 96/109 ms (means 94.7 and 110.0 ms). Every pair is 13 to 17 ms slower, so it is not machine load. The popup chunk grew from 491.20 to 502.06 kB and the `storage` chunk from 6.71 to 8.68 kB. The cause is not profiled (probably per-row render work). Owner decision in P20.

- **Why:** O23 says report rather than optimise; an optimisation without a profile would be a guess.
- **Cost if wrong:** The popup misses the 100 ms target by about 10 ms until the owner decides.

### Step 5 known gaps

<a id="P18"></a>

#### P18

Known limits of step 5 as designed: (1) the failure bar for a row that is not on screen, its 9 s timer, "Show", the fade and the "reopen" rule are step 6, so a failed Restore is invisible until the Deleted filter is chosen; (2) a failure strip persists across reopens until dismissed (O34); (3) a record is written when its job starts, so a change queued behind a long request is invisible to a reopened popup (R103); (4) sync consistency rests on the rule "a cached row that changed during the sync was touched by a change" (O37): a change whose patch equals the cached value is a harmless no-op, and a timed-out change that did land after the sync read is repaired by the failure sync and R106. **Items 1 and 2 are closed by step 6 (O41, R121 to R125, R128); item 3 is closed by R176; item 4 stays.**

- **Status:** Parked (the owner accepted items 1 to 3 as first listed; the first plan's items 4 and 5 were superseded by O37 and O39, and item 4 above comes from O37)

<a id="P19"></a>

#### P19

The live account has confirmed only deleted to enabled and the rejection of enabled to pending (`spikes/REPORT.md` §3). Enable, disable, delete and clearing a description through `MaskedEmail/set` update are unverified against live Fastmail.

- **Status:** Open: the owner's live check should include one switch, one note edit (including clearing it), one delete and one restore

<a id="P20"></a>

#### P20

Popup open time with 500 aliases is about 15 ms slower than before step 5: median 110.0 ms against 94.7 ms (R120), over the 100 ms target by about 10 ms; popup chunk 502.06 kB (P8). The cause is not profiled.

- **Status:** Parked: future consideration (O40): profile the row render when the open time starts to matter, or virtualise (O23 ruled that out for now); re-measured after step 6 in R134

<a id="P21"></a>

#### P21 · Parked

Known limits of the row wiring (R119): (a) focus is stranded on `body` if a delete fails while focus is on the Undo button (a short effect in `AliasRow` would restore it to the copy target; a candidate for step 8, the accessibility pass); (b) a stale `undo[id]` shows an unexpected Undo bar if a failed delete (for example a timeout) actually landed later. **Item (a) is closed by step 6 (O42, R127, R132); (b) and (c) stay parked.**

## Step 6 decisions and rulings (failure bar, row fade, seen-handshake)

Plan: `docs/plans/step-6-failure-bar.md` (written 2026-11-13). Built and reviewed on `step-6-failure-bar`; merged into `main` on 2026-11-13 (e2f158d). Rulings R129 to R134 and open items P22 and P23 below came out of the build. Owner decisions O41 to O45 (O41 and O42 asked one at a time; O43 to O45 are the owner's review of the plan); the rulings follow from them, the handoff and the prototype.

<a id="O41"></a>

#### O41 · Superseded by O60

The seen-handshake (handoff §7's reopen rule, O34) is a `seen` flag on the failed `changes` record. The popup sets it through a new `changes/seen { ids }` message; the background stays the only writer of `changes`. A reopened popup removes the `failed` + `seen` records (the existing `changes/dismiss`); a view change removes the failed records except those the bar owes (**amended by O43 and R128**: it first removed only `seen` ones). Rejected: a popup-written `failuresSeen` key (a second writer, cleanup of stale ids, a race with reconcile) and no handshake at all (it drops handoff §7's "failure while the popup is closed" rule, so a failed Restore with the popup closed would be lost). Claude recommended A; the owner chose it. **Supersedes O34's reopen part.** (2026-11-13)

<a id="O42"></a>

#### O42 · Owner

Of the three P21 limits step 6 fixes only (a): the focus stranded on `body` after a delete fails while focus is on Undo. (b) a stale Undo bar when a failed delete lands later and (c) a failed change's strip lost when a later change for the same alias succeeds stay parked: (b) conflicts with R119 (1), where Retry of a failed delete shows the Undo bar again, and (c) needs several records per alias, against O32. Claude recommended it; the owner chose it. (2026-11-13)

<a id="O43"></a>

#### O43 · Superseded by O60

A failure strip counts as seen only after a timeout (9 s on screen), not the moment it appears, so a popup closed early shows it again on the next open. The 9 s is Claude's (the bar's own `--t-failure-bar`). A view change then dismisses every failed record except those the bar owes (R128), so it no longer reads `seen`. Owner: "strips should only count as seen after timeout (not immediately)". Amends O41's view-change rule and the immediate seen mark of Claude's first plan. (2026-11-13)

<a id="O44"></a>

#### O44 · Owner

The step 6 e2e has no check that waits for a timer (the fade, the 9 s bar, the 9 s dwell): those are UI tests with shortened tokens. Owner: "we can't make test take excessive amounts of time". Claude read "face checks" as the fade checks and dropped every timed check. (2026-11-13)

<a id="O45"></a>

#### O45 · Superseded by O60

"Not on screen" includes a rendered row that is scrolled out of view, so the popup keeps the IntersectionObserver (R122). Claude recommended it over deriving "on screen" from the view alone, which would let a scrolled-out failure be marked seen unseen; the owner agreed. (2026-11-13)

### Step 6 rulings

<a id="R121"></a>

#### R121 · Superseded by O60

Seen rules (revised after review, O43). A record is unseen when it has no `seen` field (a step 5 record is unseen). `changes/seen` and `changes/dismiss` touch only `failed` records; a new change for the alias writes a fresh record without `seen`. A strip counts as seen after it has been on screen (R122) for 9 s (`SEEN_AFTER_MS`, the bar's own 9 s): an on-screen unseen id has a timer that leaving the screen, unmounting or closing the popup cancels, and when it fires the popup sends `changes/seen`; a bar counts as seen when it ends (9 s) or is closed with × (~~or is followed with Show~~; **amended by R130**: Show marks nothing, the target's strip counts through its own 9 s). A seen record stays `failed` until a reopen, a view change, Retry, dismissal or a change to the alias. On open, the rows reducer hides the `failed` + `seen` records at once and dismisses them (event `popupOpened`, in a layout effect, so a seen strip never paints).

- **Why:** Handoff §7: the strip goes on reopen; the bar returns only if the popup closed before the bar had run its time. The owner wanted the strip to count only after a timeout.
- **Cost if wrong:** A strip can outlive what the user has read; the handoff's reopen rule applies only to a strip that has had its 9 s.

<a id="R122"></a>

#### R122 · Superseded by O60

"On screen" is the strip's own box intersecting the list's scroll viewport by at least half (`IntersectionObserver`, root = the list). A row that is not rendered (filtered out, search, a Deleted row under All), in a collapsed group (`display: none`) or scrolled away is off screen. A rendered strip whose observer has not answered is neither: no bar, no seen mark, so a visible failure never flashes a bar. **Amended by R131:** the answers for strips that stay in the DOM survive the observer's re-creation, so another strip appearing or going does not reset the bar or the dwell timers.

- **Why:** Handoff §7 names filtered out, collapsed and scrolled away; one rule covers all three and the prototype's per-view check does not cover scrolling.
- **Cost if wrong:** A row half covered by the bar counts as on screen only at 50 %.

<a id="R123"></a>

#### R123 · Amended by R177

The failure bar. Owed = `failed`, unseen, alias still cached, no request in flight, strip not dismissed here, off screen. Text: one failure "<failure text> <local part of the address>" (for example "Couldn’t disable github.x7p2q"), several "N changes didn’t save"; oldest `at` first. The whole line is one button ("Show", eye icon); × named "Dismiss message". A `role="alert"` container above the footer, 30 px minimum, danger tokens, list view only (none in Settings; it shows when the list is back, with a fresh timer). 9 s CSS animation (`--t-failure-bar`, hold 88 %), pointer movement restarts it, `:has(:focus-visible)` holds it, reduced motion is `0.01s` after the same delay (O39). A changed set of failures (key = ordered `id@at`) shows the bar again and restarts the timer. Hover title: "Fastmail didn’t accept the change. Show it to try again."

- **Why:** Handoff §7 and the prototype's Popup footer.
- **Cost if wrong:** The hover wording is mine.

<a id="R124"></a>

#### R124 · Amended by R177

Show acts on the first owed failure. It sets filter All, clears the search, opens both groups, collapses the expanded row, releases Just created, undo bars and an open confirm, holds only the target row, outlines it (the prototype's 45 % accent ring, as a token) until the view changes or the row is used, scrolls it into view (`block: nearest`, instant), and focuses its strip's Retry (the copy target if it has none). It is not a view change in the O41 sense: no failed record is dismissed. The failures still owed give a new bar. Show sends no seen mark for its target (**amended by R130**).

- **Why:** The bar unmounts under a keyboard user's focus, so focus must move; Retry is the next action.
- **Cost if wrong:** A pointer user sees no focus ring after Show; that is the usual `:focus-visible` rule.

<a id="R125"></a>

#### R125 · Ruling

The row fade (supersedes the "no fade" part of R108). The list view reports `leavingIds` (held rows that match neither the filter nor, in results, the query; the pinned Just created row never, **amended by R129** for results mode, where a held Just created row is an ordinary row). A row fades if it is leaving and has no strip, no Undo bar and no open confirm: it starts when it stops matching (a request in flight included), holds full strength 40 % of `--t-row-fade` then fades; pointer movement over it restarts it (a resting pointer does not), `:has(:focus-visible)` holds it; `animationend` releases it from `held`, after moving focus to a neighbour if focus is inside it. A failure cancels the fade (the strip shows). Reduced motion is `0.01s` after 1.5 s. An expired Undo bar still releases its row at once (R108, handoff §5.1). Dismissing the strip of a row that no longer matches lets it fade.

- **Why:** Handoff §6 and the prototype's `.ar.fade`.
- **Cost if wrong:** A user who dismisses "Couldn’t undo" on a Deleted card under All loses the card after 2.4 s.

<a id="R126"></a>

#### R126 · Ruling

Step 6's e2e adds groups to `spikes/e2e_popup_actions.py` (fade, bar after a closed popup, bar timer and reopen, strip reopen) instead of a new script. This supersedes R114's "new script" for this step only. **Amended by O44:** only fast checks (the bar after a closed popup with Show and Retry, × and its `seen` flag, a seeded `seen` record removed on open, an unseen one kept); no check waits for a timer. Built as four groups, `bar-closed`, `bar-close`, `seen-reopen` and `unseen-reopen`, with 17 new checks (the actions e2e went from 83 to 100 PASS).

- **Why:** A fourth copy of the helpers is the P16 candidate 7 cost.
- **Cost if wrong:** A longer single script.

<a id="R127"></a>

#### R127 · Ruling

P21 (a) mechanism: when a row stops showing the Undo bar while it stays in the list, and focus is on `body` or nothing, focus goes to the row's copy target; focus on another element is left alone. The popup open time and sizes are measured and reported at the end of the step, not fixed (O40); the figures are in R134.

- **Why:** The smallest rule that keeps focus on the page; O40.
- **Cost if wrong:** A user whose focus was on `body` before the failure gets focus on the copy target.

<a id="R128"></a>

#### R128 · Superseded by O60

A view change (filter, sort, search) dismisses every `failed` record except the ones the bar currently owes; the rows reducer's `viewChanged` event carries them as `keep`, and the popup keeps the bar's ids in a ref the event reads. Show is not a view change (R124). As built, the event also skips a record whose strip is already hidden here (its dismissal is already sent).

- **Why:** O43 made `seen` a 9 s fact, so a view change must not depend on it, and an off-screen failure the user has not been told about must survive typing in the search.
- **Cost if wrong:** A failure the bar owes can still be removed by a view change in two windows: before the list's observer has answered for a strip that has just been rendered (the bar is down until it does), and after the user closed the bar (`closedKey`), when the bar no longer keeps its ids. The view cannot change in Settings, so that is not a window.

<a id="R129"></a>

#### R129 · Ruling

In results mode (a search is set) a held Just created row is an ordinary row: `buildResults` makes no Just created group, so a held row that matches neither the filter nor the query is in `leavingIds` and may fade like any other. R125's "Just created never" holds for the groups view, where the pinned row is never held-leaving. **Amends R125.**

- **Why:** The groups view pins the row; the results view has no such group, and a special case there would exist only for this alias (Task 4).
- **Cost if wrong:** A just-created alias held under a search that does not match it fades after 2.4 s like any other row.

<a id="R130"></a>

#### R130 · Superseded by O60

Show sends no `changes/seen` for its target. The target's row is rendered and on screen after Show, so its strip counts as seen through the normal 9 s dwell (O43). **Amends R121** (a bar counts as seen when followed with Show) and R124.

- **Why:** Marking the record seen at once would let a popup closed a second after Show drop a failure the user has not yet read; the dwell is the one place a strip becomes seen.
- **Cost if wrong:** A popup closed within 9 s of Show shows the failure again on the next open (the strip, or the bar if it left the screen). It fails safe: nothing is lost.

<a id="R131"></a>

#### R131 · Superseded by O60

The IntersectionObserver's answers for strips that stay in the DOM survive the observer's re-creation. `AliasList` keeps the answer per strip element; when the set of strips changes the observer is re-created, answers of removed strips are dropped, the kept ones are published at once and new strips are answered as the observer reports them; unmounting publishes an empty map. **Amends R122** and the plan's Task 7 ("reports a fresh empty map first").

- **Why:** A fresh empty map made every strip unanswered for a moment, so a showing bar dropped and its 9 s restarted, and the dwell timers reset, whenever another strip appeared or went (R123, O43). The first plan's literal brief broke them (found in Task 7's review).
- **Cost if wrong:** A kept strip can show a stale answer until the observer reports again; it reports every observed strip once when it starts observing, so the span is short.

<a id="R132"></a>

#### R132 · Ruling

The R127 focus rule has an edge it does not handle and that cannot be reached: a bar that expires while the row stays in the list and focus is on `body`. A row can only be deleted from a view that does not show deleted rows, so a row whose Undo bar expired always leaves the list (R108); the rule is only exercised by a failed delete. No code for it (Task 10's review).

- **Why:** An unreachable case is not worth code.
- **Cost if wrong:** If a view ever shows a deleted row beside a live Undo bar, focus is pulled to that row's copy button when the bar goes.

<a id="R133"></a>

#### R133 · Ruling

Tokens added to `src/ui/styles/tokens.css` (the plan named a bar height and an outline): `--failure-bar-height` 30px (the bar's least height, handoff §7); `--row-outline` `0 0 0 2px rgb(36 80 211 / 0.45)` (the prototype's ring for the row Show brought into view, R124); and for reduced motion (O39), mirroring `--t-create-failure-reduced` and `-delay`: `--t-row-fade-reduced` 0.01s, `--t-row-fade-delay` 1.5s and `--t-failure-bar-reduced` 0.01s (the bar's own delay is `--t-failure-bar`).

- **Why:** CLAUDE.md: tokens, not magic numbers.
- **Cost if wrong:** None; five tokens instead of two.

<a id="R134"></a>

#### R134 · Ruling

Step 6's sizes and popup open time are reported, not fixed (O40, R127). `pnpm build`: popup chunk 508.09 kB, `storage` chunk 8.97 kB, `background.js` 10.44 kB, lazy `platform` chunk 6.03 kB, popup CSS 32.83 kB; the popup loads 517.06 kB (popup plus `storage`). Against step 5 (502.06 / 8.68 / 10.02 / 5.81 kB, loads 510.74 kB) that is +6.03 / +0.29 / +0.42 / +0.22 kB, loads +6.32 kB; a build of the step 5 merge `458543c` made the same day gave 502.09 / 8.70 / 10.12 / 5.81 kB. Open time: `spikes/e2e_popup_list.py`, 500 aliases, median first paint of the real popup, interleaved in a separate worktree, `458543c` against step 6 HEAD `d2f6778`, three pairs: 107/105, 100/110 and 107/110 ms (means 104.7 and 108.3 ms; step 6 minus `458543c`: -2, +10, +3 ms). The pairs do not agree in sign and the spread is as wide as the difference, so step 6 adds about 4 ms on average over three pairs (one pair +10 ms), indistinguishable from noise; the 500-alias open time is at or over the 100 ms target in all six runs (P20, O40). The machine ran `458543c` about 5 ms faster than R120's 110.0 ms.

- **Why:** O40 says report rather than optimise; step 6 adds one pass over `records` and a strip lookup per row.
- **Cost if wrong:** The open time may be a few ms worse than measured; the three pairs cannot separate it from noise.

### Step 6 open items

<a id="P22"></a>

#### P22

`spikes/e2e_popup_token.py` aborted once, in Task 11, at its line 48 with "Unable to locate element: .settings__status output"; the cause was not found. The selector is not stale: `Settings.tsx` still renders an `<output>` inside `.settings__status`. At the end of step 6 the script was run twice on the final build and passed both times (it ends after its step 5, "Invalid token" after Enter), so the abort did not reproduce and is not shown to be a step 6 regression. It was not run against `458543c`, because nothing failed to compare. A guess, not verified: it reads the status after a fixed 2 s sleep, so a slow first open could miss the element. Not fixed.

- **Status:** Open: rerun it a few times; if it aborts again, keep the error text

<a id="P23"></a>

#### P23

The row fade, the 9 s failure bar and the 9 s dwell have no test in the real popup (O44): only UI tests with shortened tokens. The e2e also infers "failed in storage" while the popup is closed (the fake answered, plus 0.6 s), because storage cannot be read then; a real pointer's effect on the fade restart is unchecked in the real popup.

- **Status:** Parked: a timed e2e check if the owner wants one (O44 ruled the cost out for step 6)

<a id="P24"></a>

#### P24

Known limits of the step 6 failure bar found in the final review: (a) × on the failure bar leaves keyboard focus on the page body (the bar cannot expire under keyboard focus, so × is a keyboard user's way to close it); (b) after the open sweep a quick view change can repaint a seen strip for a frame or two until the background removes the record, so R121's "a seen strip never paints" holds only until the first view change; (c) `changes/seen` identifies a record by alias id, not `id@at`, so a `markSeen` sent just before a retry fails again could mark the fresh record seen (a window of milliseconds; the dwell timers are cancelled on retry).

- **Status:** (b) and (c) are closed by R177, since the seen-handshake is gone; (a) stays open as a step 8 item

## Step 7 decisions and rulings (saved site icons)

Plan: `docs/plans/step-7-site-icons.md` (written 2026-11-16, branch `step-7-plan`). Built and reviewed on `step-7-site-icons`; merged into `main` on 2026-11-16 (b15597c). Owner decisions O46 to O52 were asked one at a time on 2026-11-16; rulings R135 to R143 are Claude's, made while planning. R144 to R155 came out of the build and its reviews; O53 and R156 to R161 came out of the final whole-branch review and its fix wave; where one amends a planning ruling, the old row says "Amended by" in its Status.

<a id="O46"></a>

#### O46 · Owner

The background rasterises and writes saved icons. The popup sends `icons/save { key, favIconUrl }` (it computes the site key, because tldts is popup-only, R94); the background validates, rasterises with a DOM canvas in the event page and writes under the lock that `clearToken` also takes. Claude recommended it over the popup doing the work (canvas work on the popup thread, an unlocked race with `clearToken`). (2026-11-16)

<a id="O47"></a>

#### O47 · Owner

An icon is saved only for a site the user has an alias for: on open, when the cached list has a non-`pending` alias whose site key equals the tab's; after a create in the open popup, when the new alias's site key equals the tab's. Departs from handoff §18 ("when the user opens the popup on a site … save"), which would save an icon for every site the popup is opened on. Claude recommended it: storage is bounded by the alias list and no record of visited sites builds up. (2026-11-16)

<a id="O48"></a>

#### O48 · Owner

A saved icon fills the tile: 28 px in a row and 18 px in the site header, clipped to the tile radius (7 / 5 px), on white. Claude recommended a 16 px icon centred on a white bordered tile (crisp from a 32 px source at 2×); the owner chose the fill. The prototype has no icon state, so this is a departure for the designer. (2026-11-16)

<a id="O49"></a>

#### O49 · Owner

Stored resolution: the source's natural size, never upscaled, capped at 64 × 64; an SVG source is drawn at 64. Claude recommended it over always 32 (soft SVG in a filled tile) and always 64 (upscaled raster bytes for no detail). (2026-11-16)

<a id="O50"></a>

#### O50 · Owner

A saved icon on a disabled or deleted row is drawn at `grayscale(1)` and 45 % opacity on the R39 grey surface: the prototype's own tile treatment (`row.tpl`). R39's contrast reason applies to the letter (text), not to a decorative icon. (2026-11-16)

<a id="O51"></a>

#### O51 · Owner

Clearing the token keeps saved icons. They are wiped when a token for a different Fastmail account is accepted (the stored icons record the account they belong to). Claude recommended wiping them in `clearToken`, because the icon keys are the sites the user has aliases on (O47), the same private list §18 has `clearToken` wipe; the owner chose "keep them - potentially clear on different token/account? or manual option to clear icon cache?" and then the account-change wipe, with no manual control. Cost carried: after a clear, `storage.local` still names the sites the account had aliases on. (2026-11-16)

<a id="O52"></a>

#### O52 · Owner

A `favIconUrl` that is not a `data:` URL is ignored: nothing is fetched, shown or stored, and the letter tile stays. Departs from handoff §18's fallback (show it in an `<img>` for the current site, unpersisted), which Firefox 159 never reached (spike §2) and which would make the popup request the site. (2026-11-16)

<a id="O53"></a>

#### O53 · Owner

First seen wins: an icon is saved only for a site that has no saved icon. Opening the popup on a site that already has one sends nothing (no background wake, no write, no re-render), and a create there sends nothing; the background also writes nothing when the stored icons belong to the same account and already hold a usable icon for the key. Asked after the final review found that a site whose favicon changes between visits (GitHub's CI status on pull request pages, Slack, Gmail) was re-saved on nearly every open. Claude recommended it over "overwrite on change" (as built until then) and "first seen, refreshed after 30 days". Cost carried: a variant or an old logo captured first stays until a different account connects. (2026-11-16)

### Step 7 rulings

<a id="R135"></a>

#### R135 · Ruling

Storage: one key `icons` = `{ account: string; sites: Record<siteKey, string> }`, each value a `data:image/png;base64,…` URL. Only the background writes it, under the shared lock. Absent means no icons. No timestamps and no eviction.

- **Why:** One read at popup open; one atomic write; the bound comes from O47.
- **Cost if wrong:** Icons for a site whose aliases are all gone stay until the account changes.

<a id="R136"></a>

#### R136 · Ruling

`icons/save` is strict. `key` matches `^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$` and is at most 253 characters (an IPv6 key never matches: no icon). `favIconUrl` is a string of at most 262 144 characters that starts `data:` with a MIME type in `image/png`, `image/jpeg`, `image/gif`, `image/webp`, `image/bmp`, `image/x-icon`, `image/vnd.microsoft.icon`, `image/svg+xml` (case-insensitive, parameters allowed). Anything else is dropped before any decode.

- **Why:** The source comes from a web page; the cheapest checks run first.
- **Cost if wrong:** A real icon of over 256 KB or an odd MIME type gets no icon.

<a id="R137"></a>

#### R137 · Amended by R148

Rasterise: an `Image` decodes the data URL in the event page (never parsed or inserted as markup; an SVG loaded as an image runs no script and loads no resource), with a 2 s timeout. Size: SVG gives 64; a raster gives `min(64, max(naturalWidth, naturalHeight))`, drawn centred and contained in a square canvas. A decode failure, timeout, zero size, all-transparent output, an output that does not start `data:image/png;base64,` or one longer than 16 384 characters gives no icon, and nothing is written.

- **Why:** Re-encoding to PNG flattens SVG and ICO and strips anything odd (spike §2); the caps bound storage.
- **Cost if wrong:** A legitimate large or complex icon is refused and keeps the letter.

<a id="R138"></a>

#### R138 · Amended by R153 and R156

Write rule, under the lock: no `connection.account` means nothing is written; `icons.account` different from it means the map is replaced by this one site; the same PNG already stored means no write (so reopening on the same site causes no `storage.onChanged` and no re-render); otherwise the site's entry is set. A failed rasterise keeps the stored icon.

- **Why:** Every icon belongs to a known account (O51); P20 forbids work on every open.
- **Cost if wrong:** None known.

<a id="R139"></a>

#### R139 · Amended by R153

Account wipe: the locked success writes of `saveToken` and `sync` remove `icons` when `icons.account` differs from `session.username`. `clearToken` and the invalid-token path keep `icons`. A schema change removes `icons` with the cache.

- **Why:** O51; the wipe is atomic with the new account's alias list, so a frame with the old account's icons over the new list never exists.
- **Cost if wrong:** None known.

<a id="R140"></a>

#### R140 · Amended by R150, R154 and R156

Popup trigger: once per open, in an effect after the first paint, when the tab has a site, `favIconUrl` starts `data:` and a non-`pending` cached alias has the tab's site key (O47): send `icons/save` (fire and forget). After a successful create in the open popup, send it if the new alias's site key equals the tab's and none was sent this open. The site key is always the tab's, never the create's edited domain.

- **Why:** O46, O47; after paint so it never delays the list.
- **Cost if wrong:** A popup closed before a first create on a new site finishes saves no icon until the next open there.

<a id="R141"></a>

#### R141 · Amended by R154 and R158

Popup render: `icons` is read with `useStored` and is part of the first-paint gate, so a row never paints a letter and then swaps to the icon. The map is filtered once per change (only `data:image/png;base64,` values are used); rows and the site header look it up by site key, and nothing is looked up when it is empty. One shared `SiteTile` component draws the row and header tiles: the icon is an `<img alt="" draggable="false">` with `object-fit: cover` on `--surface`; an `error` event falls back to the letter tile. Tokens: `--tile-icon-surface`, `--tile-icon-muted-opacity` (0.45).

- **Why:** §5.1 and §5.4 tiles; P20 (no per-row work with no icons).
- **Cost if wrong:** An icon that decodes late shows an empty white tile for a frame.

<a id="R142"></a>

#### R142 · Ruling

The no-site "@" tile never shows an icon (its key is null).

- **Why:** Nothing to look up.
- **Cost if wrong:** None.

<a id="R143"></a>

#### R143 · Amended by R154; superseded by O57

Preview platform: `icons.save` does nothing; `?icons=1` seeds generated icons for the sample sites, for screenshots.

- **Why:** The preview holds sample data only.
- **Cost if wrong:** None.

<a id="R144"></a>

#### R144 · Ruling

Task 1 also exports `iconMime(source)` from `src/core/icons/validate.ts`: the lower-cased MIME type of a `data:` URL, from `^data:([^;,]+)[;,]`, or null. `isIconSource` and the rasteriser's SVG check both use it. (Controller ruling P1.)

- **Why:** Task 3 had to know whether a source is `image/svg+xml` and Task 1 exported no MIME parser; one parser, not two.
- **Cost if wrong:** One more function in Task 1's interface.

<a id="R145"></a>

#### R145 · Ruling

In Task 5, `AliasList` passes a module-level empty `ReadonlyMap` to every `AliasRow` and `icon: null` to the site header. Task 6 replaced both with the stored icons and the lookup. (Controller ruling P2.)

- **Why:** It keeps Task 5 compiling and its tests independent of Task 6.
- **Cost if wrong:** None; Task 6 rewired it.

<a id="R146"></a>

#### R146 · Ruling

Every subagent of step 7 ran on Sonnet, including the final whole-branch review and the fix wave that followed it, as the owner asked ("using Sonnet subagents ... as in steps 5 and 6"). Fix rounds 4 and 5 would have moved to Opus; none went past round 2. The final review (2f22244..378709b) found no Critical issue and three Important ones, which, with O53 and the minors, made one fix wave (R156 to R161). (Controller ruling P3.)

- **Why:** The owner's instruction overrides the skill's advice to use the most capable model for the final review.
- **Cost if wrong:** A weaker final review than a larger model would give.

<a id="R147"></a>

#### R147 · Ruling

Task 3's review found that the SVG `<script>` test could not fail whatever the rasteriser did. It was rated Important and fixed: the test observes `document` with a `MutationObserver` during the rasterise and expects no added node, and a global set by the script stays unset on `globalThis` and `window.parent`. The input is still the `<script>` SVG.

- **Why:** R137 says an SVG runs as an image only and is never inserted as markup; a test that cannot fail proves nothing about that.
- **Cost if wrong:** One more fix round.

<a id="R148"></a>

#### R148 · Ruling

Task 3's other review minors were folded into the same round: a test with a non-square `viewBox` SVG (drawn contained and centred, 64 × 64, transparent bands above and below); the ICO test also checks the PNG prefix; the decode timer and the `decode()` call sit inside the `try`; and `rasteriseIcon` returns null for a source that fails `isIconSource` before it touches `image.src`, so the rasteriser itself never loads a non-`data:` source. **Amends R137.**

- **Why:** A global constraint says only `data:` sources are used; the rasteriser is the sink, so it checks too, whatever its callers did.
- **Cost if wrong:** A slightly larger diff; one more check per rasterise.

<a id="R149"></a>

#### R149 · Ruling

Test PNGs for the tile tests must decode. `makePng` (in `src/ui/testing/makePng.ts`, used by `SiteTile`, `AliasRow` and `App` tests) draws a 1 px or 2 px PNG on a canvas, and the tests poll until the `img` is `complete` before they read it. Task 5's first fixtures were truncated PNGs, and the re-reviewer's note that the new `AliasRow` test still read one while an `error` could land was rated Important, not Minor.

- **Why:** A fixture that fails to decode makes the tile fall back to the letter at a random moment: the same flake class that round 1 removed.
- **Cost if wrong:** Two more fix rounds.

<a id="R150"></a>

#### R150 · Ruling

The open-time save check is not one-shot. `useSaveSiteIcon`'s effect re-runs when `ready`, `origin`, `favIconUrl` or the cached `aliases` change, until one `icons.save` has been sent in this mount; then it returns at once (`sent` ref). A first open on a site whose alias arrives with the first sync therefore saves its icon, and nothing is sent twice. A first build made the check one-shot; the review reverted it to the brief. **Amends R140** ("once per open").

- **Why:** R140 and O47: the first open after an empty cache must still save. The re-run is cheap: it returns at once with no `data:` icon, and the list changes only on a sync.
- **Cost if wrong:** One cheap effect re-run per sync until a save is sent.

<a id="R151"></a>

#### R151 · Ruling

Task 6's other review minors were folded into the same round: the effect's `sent` guard; settle points in the negative tests instead of timers (typing in the search field and polling for its value) and an exact count of 1 sends; and a test that a create after an open-time send sends nothing.

- **Why:** They pin "at most once per mount" and stop the negative tests from passing before the effect ran.
- **Cost if wrong:** A slightly larger round.

<a id="R152"></a>

#### R152 · Ruling

The 14-alias popup in `spikes/e2e_popup_list.py` runs on a site with aliases and saves a github icon, which stayed in storage for the 500-alias open-time check. Task 8 removes `icons` from storage before the 500-alias seed (its own commit), so the 500-alias baseline has no icons and compares with step 6. Task 7's 500-alias first-paint figures carried that icon and are not comparable with step 6.

- **Why:** Without it the step 7 baseline drew one tile icon that step 6 never had.
- **Cost if wrong:** A two-line e2e edit in a documentation task.

<a id="R153"></a>

#### R153 · Ruling

The service and the wipe share one shape check, `parseSiteIcons` in `validate.ts`: a non-empty string `account` and an object `sites` (entries are checked where used). The icon service writes nothing when `connection.account` is missing or an empty string, rasterises outside the lock, and replaces a malformed or other-account value by the one site. `saveToken` and `sync` remove `icons` when it is stored and does not belong to the new account, a malformed value included (`iconsAreStale`); `clearToken` and the invalid-token path keep it; a schema change removes it. **Amends R138 and R139.**

- **Why:** One rule for "belongs to this account" in both services; a value no code can read is as good as another account's.
- **Cost if wrong:** A malformed `icons` value is wiped at the next account check instead of being kept.

<a id="R154"></a>

#### R154 · Ruling

Popup differences from R140, R141 and R143. `usableIcons` keeps an entry only when its key passes `isSiteKeyShape` and its value passes `isStoredIcon` (PNG prefix and at most 16 384 characters), in a `useMemo` on the stored value, not just the prefix. The shared tile's root class is `site-tile`; `alias-row__tile` and `section-header__tile` are gone, and tile tests select `.site-tile`. `SiteTile` resets a failed icon when a different icon arrives. `useCurrentSite` returns `{ origin, favIconUrl, loaded }`, and `useSaveSiteIcon` is ready when the list is rendered (`loaded && view !== null`). The preview platform takes an injectable PNG generator; `?icons=1` seeds one icon per registrable-domain key of the sample sites, only for connected-like states, and the very long host has none so its letter tile stays. **Amends R140, R141 and R143.**

- **Why:** The same rules as planned, with the checks at the one place the stored value is read; the injectable generator keeps the core preview tests in Node.
- **Cost if wrong:** None known.

<a id="R155"></a>

#### R155 · Ruling

Step 7's sizes and open time are reported, not fixed (O40). `pnpm build` at the end of the fix wave: popup chunk 510.15 kB, `storage` 10.34 kB, `background.js` 12.22 kB, lazy `platform` 6.68 kB, popup CSS 33.14 kB; the popup loads 520.49 kB (popup plus `storage`). Against R134's step 6 figures that is +2.06 / +1.37 / +1.78 / +0.65 / +0.31 kB, loads +3.43 kB. A rebuild of the step 6 merge `2f22244` in a separate worktree the same day gave 508.31 / 8.97 / 10.44 / 6.03 / 32.83 kB (the popup chunk is 0.22 kB more than R134's 508.09; not explained); against it step 7 is +1.84 / +1.37 / +1.78 / +0.65 / +0.31 kB, loads +3.21 kB. No new dependency, no new permission. Open time, measured after the fix wave (R157): the step 6 merge `2f22244` and step 7 HEAD were built separately and run alternately on the same machine, 500 aliases, no icons, first paint of the real popup after the trigger. Each figure is the median of three popup opens in one run of a scratch copy of `spikes/e2e_popup_list.py` that keeps only the open-time groups; the copy is outside the repo and was not kept. Twelve pairs, step 6 / step 7 in ms: 112/116, 114/117, 113/119, 111/127, 117/112, 113/111, 112/117, 114/115, 113/111, 114/111, 112/108, 113/121. Means 113.2 and 115.4 ms, medians 113 and 115.5 ms; step 7 minus step 6 is +4, +3, +6, +16, -5, -2, +5, +1, -2, -3, -4, +8 ms (mean +2.3, median +2); seven pairs are slower and five faster. With no icons, step 7 is about 2 ms slower than step 6, which is inside the run-to-run spread, so no difference can be claimed. With 300 saved icons (about 2.6 kB each; the 500 rows share the key `example.com`, so 400 of 450 rows draw an `img`, a worst case), nine pairs over three runs of the same copy, no icons / 300 icons in ms: 129/152, 127/127, 136/151, 123/151, 120/144, 122/135, 128/147, 125/148, 155/145. Medians 127 and 147 ms (means 129.4 and 144.4); seven pairs are slower with icons, one equal, one faster (differences from -10 to +28, median +19 ms). With 300 icons the popup is about 19 ms slower again. Every run was over the 100 ms target (P20, O40). The three-pair figure of the build (step 7 about 10 ms slower with no icons: 110/128, 116/122, 119/127) was taken before the fix wave. Why the gap closed is not established: the clip is now only on icon tiles and the icons read is issued first (R157), and the two were applied together and not measured separately; the final review had benchmarked the stateful `SiteTile` at about 0.1 to 0.2 ms per 500 rows, so it is not the cause. The machine ran step 6 at 111 to 117 ms today, so compare the pairs, not R134's figures.

- **Why:** O40 says report rather than optimise; step 7 adds one stored key to the first paint and an `img` per row that has an icon.
- **Cost if wrong:** The three pairs cannot give the cost to better than a few ms; the icon cost has an outlier at every run.

<a id="R156"></a>

#### R156 · Ruling

First seen wins (O53), as built. `shouldSaveIcon` takes `stored` (the popup's usable icons, any `has(key)`) and returns null for a site that has one before it looks at any alias; the create path in `useSaveSiteIcon` (`afterCreate`) checks the same set. `createIconService.save`, under the lock, writes nothing when `icons.account` equals `connection.account` and the entry for the key passes `isStoredIcon`; an entry that is not a usable PNG, another account's map and a malformed value are still replaced. The rasterise still runs before that check, so a save for a stored site spends one decode (the popup no longer sends one). **Amends R138 (the same PNG already stored is now any usable icon already stored) and R140.**

- **Why:** The common repeat case (a site that changes its favicon between visits) now causes no background wake, no write and no re-render; the popup and the background agree, so a popup with a stale map is harmless.
- **Cost if wrong:** A first icon that is a variant or an old logo stays until a different account connects (O53).

<a id="R157"></a>

#### R157 · Ruling

Open-time fixes of the fix wave. `.site-tile` clips (`overflow: hidden`) only when it shows an icon (`[data-icon='true']`); letter tiles carry no clip, as at step 6. `useSiteIcons()` is the first stored read in `App`, so the largest read starts first. `<img loading="lazy" decoding="async">` was tried and left out: lazy loading works for `data:` URLs in Firefox (an off-screen image stays incomplete and loads when scrolled into view) and no UI test broke, but a build with it gave no open-time gain (twelve pairs, no icons: mean 115.7 ms against 115.4 ms without it; nine pairs with 300 icons: median 149 ms against 147 ms) and a row scrolling into view could paint a blank tile first. The measurement is R155's. **Amends R141** (tile CSS and read order).

- **Why:** The final review could not show which part of step 7 cost the 10 ms; these were the cheap candidates, and the re-measurement shows no difference beyond noise.
- **Cost if wrong:** Which of the two changes closed the gap is not known (R155).

<a id="R158"></a>

#### R158 · Ruling

A write for one site re-renders only that site's rows. `AliasList` computes the row's site key once and passes `siteKey` and `icon: string | null` to `AliasRow`, which no longer takes the icon map or computes the key; the header tile still gets its icon from the map. A UI test counts the renders of four rows through an instrumented alias and shows a write for github.com re-renders the two github.com rows and not the two example.org rows. **Amends R141** (where the row looks the icon up) **and R145.**

- **Why:** `useSiteIcons` makes a new `Map` on every `storage.onChanged`; passing it whole defeated `AliasRow`'s `memo` for every row on every icon write.
- **Cost if wrong:** `AliasRow` has two more props.

<a id="R159"></a>

#### R159 · Ruling

`iconsAreStale` (`saveToken`, `sync`) first reads the stored `connection`, under the lock, and returns false without reading `icons` when `connection.account` already equals the session's account: icons are written only for the connected account, so they cannot belong to another. When the account differs, is null (after `clearToken` or an unverifiable token) or the connection is missing, `icons` is read and compared as before, so a different account's icons and a malformed value are still removed, and `clearToken` keeps icons. **Amends R153.**

- **Why:** A sync no longer reads the largest stored value (about 780 kB with 300 icons) to compare one string.
- **Cost if wrong:** An `icons` value that is malformed under the connected account is kept until the account changes; the icon service replaces it at the next save.

<a id="R160"></a>

#### R160 · Ruling

The first-paint test ("the first paint already has the icon") now waits for all six gating reads before it releases the icons read: connection, aliases, changes, address domain, sort preference and the unseen-create marker. A new test pins that the stored icons are the first key the popup reads.

- **Why:** The test said it left only the icons gate holding the paint, but it waited for three of the six other reads.
- **Cost if wrong:** None known.

<a id="R161"></a>

#### R161 · Ruling

The final review's fix wave (controller ruling, 2026-11-16): F1 open time, F2 per-row icon, F3 first seen wins, the `iconsAreStale` shortcut, the first-paint test and the Task 8 minors are fixed. Two findings are not: there is no pixel-dimension guard before a decode (a 256 KB PNG can declare about 7 000 × 7 000 px; the size caps bound the bytes, not the decoded area), and `shouldSaveIcon` still scans up to 500 aliases' site keys on a site with a `data:` icon and no alias, and again on each cached-list change until a match. Both stay as documented limitations.

- **Why:** The first is low risk because Firefox re-encodes a tab's favicon before `favIconUrl`; the second matters less now that a site with a saved icon is skipped first (R156).
- **Cost if wrong:** Costs a later fix if either proves wrong.

### Step 7 open items

<a id="P25"></a>

#### P25

Popup open time with 500 aliases: with no icons, step 7 is about 2 ms slower than step 6, inside the run-to-run spread, so no difference can be claimed (twelve interleaved pairs, mean +2.3 ms, median +2 ms; seven pairs slower, five faster; R155). With 300 saved icons that 400 rows draw it is about 19 ms slower again (nine pairs, median 127 ms against 147 ms; seven pairs slower, one equal, one faster; differences -10 to +28 ms). All runs are over the 100 ms target. The cause of the earlier +10 ms (three pairs, before the fix wave) is not established.

- **Status:** Open: reported, not fixed (O40, P20); the plan's remedies if it matters are a smaller cap or a key per site, and virtualising the list (O23 ruled it out; it is the known-risk fallback)

<a id="P26"></a>

#### P26

That Firefox returns a `data:` URL as a tab's `favIconUrl` is observed, not documented (spike §2; Firefox 159 in the e2e, for a `/favicon.ico` page and an SVG `<link>` page). If a future Firefox returns `https:` URLs, every tile stays a letter (O52) with no error.

- **Status:** Open: rerun the icon e2e after a Firefox update

<a id="P27"></a>

#### P27

`privacy.resistFingerprinting` may randomise canvas readback in an extension page. If it does, a stored icon is noise. Not verified: the e2e checks the stored PNG's prefix and size, not its pixels.

- **Status:** Open: check with the setting on if anyone reports noisy icons

<a id="P28"></a>

#### P28

Two step 6 UI tests that wait on the wall clock failed once each under load while step 7 was built, and passed on rerun: "a record that is unseen and off screen gives the bar on open with a fresh timer" (390 against a 400 ms floor) and the `markedAt >= 40` assertion near `App.browser.test.tsx:531`. Step 7 did not touch them.

- **Status:** Closed: batch 12 deleted both tests with the seen-handshake (R177)

<a id="P29"></a>

#### P29 · Partly closed by R170

The e2e limits of step 7: the groups `icons-create`, `icons-clear`, `icons-same-account` and `icons-account` in `spikes/e2e_popup_create.py` are order-coupled (`icons-same-account` reads the state `icons-clear` leaves, so the `ONLY` filter gives a false FAIL); `icons-no-alias` proves absence with an awaited witness save for another key, which orders the popup's own save before the check in practice but not strictly; `icons-create`'s "nothing saved on open" is a read at one moment; and `make_png`, `png_url` and the favicon PNG are copied into both scripts (`python3 -I` cannot import a shared module). Storage is read from the popup's own page, not an extension-page tab.

- **Status:** Partly closed by R170: each icons group writes its own state and the PNG helpers are shared; the witness ordering in icons-no-alias and the one-moment read in icons-create remain.

## Simplification analysis decisions (2026-11-16)

Analysis: `docs/plans/simplification-analysis.md` (branch `simplify-analysis`). No code changes until the owner approves a batch.

<a id="O54"></a>

#### O54 · Owner

The simplification pass keeps user-visible behaviour. A candidate that changes behaviour is listed separately for discussion and enters the work order only if the owner picks it. Abstractions stay where they pay their way (for example `Platform` for a future PWA shell); maintainability, meaning the owner can read and understand the code, is the goal. Owner: "behaviour changes only with discussion". (2026-11-16)

<a id="O55"></a>

#### O55 · Owner

A rewrite of the steps 5–6 row-action pipeline is allowed, provided the guarantees stay tested (token isolation, host check, first-paint gate, decode races, lock ordering, write-pending-before-send, reconcile on wake). Owner: "open to a rewrite if the guarantees stay tested". (2026-11-16)

<a id="O56"></a>

#### O56 · Owner

Test rule: each behaviour is tested once, at the cheapest layer that can see it. Core logic in node tests as tables; browser tests for wiring and what the user sees, never re-driving a core reducer or pinning CSS classes, computed styles, pixels or animation internals; e2e only for what needs the real browser (real popup, real pointer, real request bodies, storage across close, clipboard, lock ordering under real clicks). Guarantee tests are tagged and listed. Target: tests no larger than production. Claude proposed it; owner: "sounds right". (2026-11-16)

<a id="O57"></a>

#### O57 · Owner

The preview platform (`src/shell/preview/`, the sample-data page used when the popup opens as a plain page) is not used and is deleted, with its tests, the plain-page branch in `main.tsx` and App's preview-only props. Screenshots for visual checks come from the e2e popup. Supersedes the step 2 plan's preview page. Claude recommended slimming it while the designer might still use it; owner: "Not used". (2026-11-16)

<a id="R162"></a>

#### R162 · Ruling

`docs/decisions.md` holds one block per ID instead of tables (simplification D1). No word changed: a checker compared every ID's cells against the previous commit. 376 KB → 133 KB.

<a id="R163"></a>

#### R163 · Ruling

Spike code deleted and the e2e scripts moved to `e2e/` (simplification A1, A2). `spikes/REPORT.md` stays as the evidence the rulings cite. The raw logs in `spikes/results/` were git-ignored, so deleting them lost the only copy; this report's results are the record. R99's real-popup checks now live in `e2e/e2e_popup_*.py`.

<a id="R164"></a>

#### R164 · Ruling

The create failure is a boolean; `errorSeq` and `error.seq` are gone (simplification A4). The footer unmounts while creating, so a new failure always mounts a fresh alert and its fade restarts without a key. Amends R100's state shape.

<a id="R165"></a>

#### R165 · Ruling

The preview platform is deleted (O57, simplification A5): `src/shell/preview/`, the plain-page branch in `main.tsx` and App's preview-only props. The popup opened as a plain page now fails on `browser.*`; nothing ships that opens it.

<a id="O58"></a>

#### O58 · Owner

Rulings are short: at most three sentences of behaviour, with implementation detail in the commit message or the plan. A step plan stays under about 150 lines and moves to `docs/archive/plans/` on merge. Applies from batch 4 of the simplification; older blocks are condensed in batch 14 (simplification D5, 2026-11-16).

<a id="O59"></a>

#### O59 · Owner

Simplification batches 4 to 11 go ahead without a stop between them: each is planned, built on its own branch, reviewed, and merged to `main` once its review is clean and the suites pass. Work stops before batch 12, the row-action rewrite, for the owner (2026-11-16).

<a id="O60"></a>

#### O60 · Owner

A failed change counts as seen once it is shown: a failure recorded while the popup was closed shows on the next open, as its row's strip, or as the bar when the row is not rendered in the current view (a rendered row scrolled out of sight counts as shown), and does not come back after that. There is no on-screen dwell time and no separate seen message. Supersedes O41's seen flag, O43, O45 and the rulings that implement them (R121, R122, R128, R130); built with the row-action rewrite in batches 12 and 13 (simplification B1(a), 2026-11-16).

<a id="P30"></a>

#### P30 · Parked

The small behaviour changes B2 (drop `pressOrigin`), B3 (one done phase), B4 (pin from the unseen marker only, P16 candidate 1) and B6 (drop the current-site timeout) from the simplification analysis are parked by the owner for a later decision; none is in the work order (2026-11-16).

<a id="R166"></a>

#### R166 · Ruling

Browser tests that repeated a core test, or pinned CSS classes, computed styles, pixels or animation internals, are deleted (simplification §5.2, O56, O61). Tests of hook logic no core test reaches stay: the confirm question and Undo bar wiring, the same-tick press guard, the domain gate, the edited-domain icon guard and CreateBar's hidden panel when the chevron is disabled.

<a id="O61"></a>

#### O61 · Owner

A test stays only if it checks something the user notices or a named guarantee, no other layer checks it, a likely change could break it, and it is cheap and not timing-sensitive. O56 has no exceptions: the fade restart, the yellow Last mail line and the create line height lose their pinned tests, and the batch 10 screenshot check covers the create line in both modes (2026-11-16).

<a id="R167"></a>

#### R167 · Ruling

The three deleted confirm tests (recent mail asks first, Delete anyway and Cancel, a switch closes the question) are covered by rows.test and by kept list and focus tests in useRowActions. The useRowActions test named "closes the question when the row is used or its note is edited" exercises only the use path; the note-save, restore and retry paths have no test until batch 12.

- **Status:** Gap closed by batch 12: the rows reducer's tests cover every event that closes the question

<a id="P31"></a>

#### P31 · Closed: test deleted in batch 12

The App test "Show scrolls the row into view and focuses its Retry" fails under load about one run in five and passes on rerun, like the P28 tests (2026-11-16).

<a id="R168"></a>

#### R168 · Ruling

Node tests share one set of fixtures and use tables for repeated cases; constant wording tables, a wall-clock performance test and read-count pins are deleted (simplification §5.2, O61). The change, rows, notice and queue tests wait for the batch 12 rewrite.

<a id="P32"></a>

#### P32 · Open

On startup with a token but no stored connection, the background shows the sync error but asks for no sync; the stuck checking state with a token asks for one. The test pins the current behaviour; whether startup should sync here is the owner's call (2026-11-16).

<a id="R169"></a>

#### R169 · Ruling

Two gaps are accepted until batch 12: the strip texts for enable, note, undo and delete have no test of `failureText`, and no core test pins the create machine's start state (an initial error would show a red footer on open, visible at once in use). Batch 12 moves the row display into core with tests.

- **Status:** The strip-text gap is closed by batch 12 (every failure text has a core test); the create machine's start state is still not pinned

<a id="R170"></a>

#### R170 · Ruling

The e2e scripts share `e2e/lib.py`, keep only the groups that need a real browser, and wait for conditions instead of fixed sleeps; the timing measurements run with `--timing` (simplification §5.3, O61). The icons groups no longer depend on their order, which closes that part of P29.

<a id="R171"></a>

#### R171 · Ruling

Three e2e checks are gone with no end-to-end replacement: the note-edit request body (the client and change-service tests assert its shape), a real Esc in a tab (it reaches the same handler the browser tests drive) and the token's real 401 from Fastmail (the fake answers it, so no e2e run contacts Fastmail); the seen and unseen reopen checks went too, because O60 replaces the seen-handshake in batch 13. A typed domain reaching the request is covered in parts by the options and useCreate tests.

<a id="P33"></a>

#### P33 · Open

The e2e `create` group once raised a 30 s WebDriver timeout and passed on rerun (2026-11-16). It was seen again once in the actions bar-close group during a probe run.

<a id="R172"></a>

#### R172 · Ruling

Messages are checked only for their type and the fields each handler reads, because only this extension's pages can send them; the create message keeps its domain check (O62) and the icon message its strict check, because its data comes from a web page (R136). Contents are otherwise trusted from core and the UI (the note's 200-character limit is the field's maxLength). Amends R105's strict guards, R81's reply parsing, R94's and R101's import notes.

<a id="O62"></a>

#### O62 · Owner

A create whose linked domain is the tab's own host but not a legal host name (R89) still fails locally with no request; the background keeps that one check. Claude recommended sending it to Fastmail; owner: keep failing locally (2026-11-16).

<a id="R173"></a>

#### R173 · Ruling

The session fetch and 401 retry, the JMAP POST plumbing (which also checks the method name) and the connection status texts each live in one place, with the requests sent unchanged (simplification A9 to A11). `useSortPrefs` and `useSiteIcons` stay separate hooks and `failure-sync` keeps the only test of R95; A12 moves to batch 9, and A13's `quiet()` shipped with R172.

<a id="R174"></a>

#### R174 · Ruling

CreateBar takes the create model as one prop and relies on the machine's guards (simplification A12). A15 is dropped: moving AliasRow's wording to core and listing its footer buttons both made the code longer.

<a id="R175"></a>

#### R175 · Ruling

Repeated CSS for the quiet icon button, the quiet text button, truncation and icon cells lives once in base.css as utility classes; the 15 screenshot views in e2e/shots.py are byte-identical before and after (simplification A14). Tokens used in one file stay in tokens.css (tokens, not magic numbers), so A14's token move is dropped, and the footer spinner keeps 0.9 s while the create spinner keeps --t-spin.

<a id="O63"></a>

#### O63 · Owner

The row-action rewrite keeps a minimal popup overlay: each alias holds the patch of its latest click until the background replies, so every click toggles from what the row shows, however fast the clicks come. The latency gate passed (a click reaches the stored record in a median 7 ms, 18 ms with the background asleep), but without the overlay a second click before the record arrives would ask for the same state again. Claude recommended keeping it; the owner agreed (2026-11-17).

<a id="R176"></a>

#### R176 · Ruling

An alias's change record holds its newest desired state, including a change waiting behind the one in flight, and it is written before anything is sent; only a change already sent under an earlier token is left out of it. When the running change ends, only the waiting change is sent next, with the token stored at that moment, and it is dropped with its record when there is no token or its alias left the cache. A failure with a change waiting leaves the waiting one pending without the failed field.

<a id="R177"></a>

#### R177 · Amended by R179

The popup keeps its own copy of each failure it shows while the list is up and asks the background to remove the stored record at once; the same failure is never shown twice in one popup. The strip, the bar and Retry read the copy, which goes when the row is used or its strip dismissed, the view changes (except what the bar shows), the change lands, or a newer change for the alias is pending; a failure whose bar was closed or ran out does not return to the bar. A row that is not rendered (in a collapsed group, filtered or searched out, or Deleted under All) gets the bar, a row scrolled out of view counts as shown, and nothing counts as shown in Settings.

<a id="R178"></a>

#### R178 · Ruling

The minimal overlay holds per alias the merged patch of the latest clicks and is cleared when the reply to the newest of them arrives, so a click that cannot be delivered leaves no change shown and brings back any strip the row had.

<a id="R179"></a>

#### R179 · Ruling

A failure whose alias still has a click waiting for its reply in the popup is not shown (the row shows the click), so it is neither copied nor removed from storage until that reply arrives; it then shows as its strip or the bar. A popup closed in that window shows the failure on the next open.
