# Decisions index

This file is the index of the project's current rules: one block per decision ID, each stating the rule as it stands now with every later amendment folded in, so a reader never follows a chain. Where a block conflicts with `design/handoff.md` or a plan, the block wins until the handoff is updated.

Each block is a heading `#### <ID> · <Kind> · <Step> · <Status>` followed by the current rule in one or two sentences; a superseded block is the heading alone. Blocks are never tables, because oxfmt pads table columns (R162).

- **Kind:** `Owner` (an O block, decided by the project owner), `Ruling` (an R block, decided by Claude while building) or `Gap` (a P block, a known gap).
- **Step:** the step whose build or review raised the entry: `Spike`, `Step 2` to `Step 7`, `UI harness`, `Step 4 simplification` or `Simplification`.
- **Status:**
  - `Active`: the rule holds as written.
  - `Amended by X`: the later block X changed the rule; X may be a list (for example "Amended by R153 and R156"), and the sentence here already states the amended rule.
  - `Superseded → X`: the block X replaced the rule; read X.
  - `Open`: a decision or an action is still needed.
  - `Parked`: a known gap, deliberately deferred.
  - `Closed`: a gap that is resolved.
  - `Partly closed`: a gap with several items, some resolved; the block says which items are still open.

The full text of every block as it stood before this index is frozen in `docs/archive/decisions-full.md`, one anchor per ID (`docs/archive/decisions-full.md#<ID>`, for example `#O11`); it is never edited. The measurement logs are in `docs/archive/measurements.md`.

To change the log, never delete an ID:

- **Add** a block at the end of the relevant section, with the next free number: at most three sentences of behaviour, with no function or event names, file paths, sizes or hashes, which go in the commit message or the plan (O58).
- **Amend** a rule with a new block and, in the same commit, set the amended block's status to `Amended by <new ID>` and restate its sentence as the amended rule (O65).
- **Supersede** a rule with a new block and, in the same commit, change the old block's heading to `Superseded → <new ID>` and remove its body.

## Owner decisions (2026-11-10)

The full reasoning and evidence are in `spikes/REPORT.md` §4.

#### O1 · Owner · Spike · Active

The handoff wins over the prototypes, and every conflict between them is flagged.

#### O2 · Owner · Spike · Active

The Domain setting stays, as a display-only value for the Create button's address preview, because the API cannot choose the domain of a new alias.

#### O3 · Owner · Spike · Active

Aliases are created enabled, with the site stored as an https origin whenever the create has a domain; a stored site is read in both origin and bare-host form, because Fastmail keeps whatever a client sends. Aliases made in Fastmail's own interface have no site, because it cannot set one.

#### O4 · Owner · Spike · Active

Aliases in the pending state (created by other clients) are hidden from the list and from the counts.

#### O5 · Owner · Spike · Active

Prefixes are lower case only, because Fastmail rejects upper case, so the prefix field lower-cases the input as the user types.

#### O6 · Owner · Spike · Active

Undo after a delete restores the state the alias had before (enabled or disabled), replacing handoff §16's "back to enabled"; Restore from the Deleted filter sets enabled.

#### O7 · Owner · Spike · Active

Requests time out quickly (R1) and the background reconciles pending change records every time it wakes; there is no heartbeat.

#### O8 · Owner · Spike · Open

The data-collection declaration in the manifest is provisional and must be settled before the first AMO submission.

#### O9 · Owner · Spike · Open

The extension ID is a placeholder and must be replaced by the permanent ID before the first AMO submission.

#### O10 · Owner · Step 2 · Superseded → O11

#### O11 · Owner · Step 2 · Active

With no token submitted, the Settings token field is open, shows what is pasted or typed as dots, and sends the token on Enter or when focus leaves the field with text in it, with no minimum length. From then on, also after a reopen, the row shows fixed dots with a Clear (×) button whether the check is running, passed or failed (a rejected token's dots are red and Status shows the error), and only Clear, which also clears the error and returns the status to Not set up, brings the open field back.

#### O12 · Owner · Step 2 · Active

The Settings row for the address domain is labelled "Domain", both as its visible label and as the field's name, and setup step 4 reads "then enter it as Domain above".

#### O13 · Owner · Step 2 · Active

Linting and formatting use oxlint (type-aware) and oxfmt, the Oxc tools, not Biome and not ESLint with Prettier; the full Vite+ toolchain is deferred because WXT owns the Vite and Vitest loop.

#### O14 · Owner · Step 2 · Active

The package manager is pnpm 12, pinned, with a 14-day minimum release age and dependency install scripts blocked; not npm or Bun.

#### R20 · Ruling · Step 2 · Active

oxfmt formats with a print width of 100, single quotes and trailing commas, the settings closest to the code as it was.

#### O15 · Owner · Step 3 · Active

The hook that runs at the end of each Claude Code turn is one inline command that runs oxfmt and then type-aware oxlint with warnings failing, on the whole repo, and exits 2 on a failure; there is no script, no per-edit hook and no check of the hook's re-entry flag. Typecheck and tests stay out of it, because the TypeScript language server shows type errors and the pre-commit hook runs the full check (R37).

#### R21 · Ruling · Step 3 · Active

The lint config turns off the effect-dependency rule that duplicates the hooks rule, applies the test override to TSX tests too, and bans React, WXT and extension-API imports in core at edit time, with the core purity test kept as the backstop.

#### R37 · Ruling · Step 3 · Active

A git pre-commit hook, switched on by the install step, runs the full check on every commit; there is no husky, lefthook or lint-staged, and lefthook is the fallback if the hook grows slow. The number skips R22 to R36, which the step 3 plan had reserved.

## Step 2 rulings (Settings, JMAP client, cached list, footer)

Made while building `docs/archive/plans/step-2-settings-sync.md`; where a ruling changed the plan's text, the ruling wins.

#### R1 · Ruling · Step 2 · Active

Each request to Fastmail times out after 12 seconds, not the approved "about 15", so a token check's two sequential requests fit Firefox's 30-second idle window for the event page.

#### R2 · Ruling · Step 2 · Active

When nothing is set up, the popup opens on Settings instead of the list, because the first-run main popup is undesigned.

#### R3 · Ruling · Step 2 · Active

The footer uses the long relative-time form of the handoff's wording table ("Synced 2 hours ago", "Sync error · last synced 2 hours ago"), not "2 h ago".

#### R4 · Ruling · Step 2 · Active

While the popup is open and shows a sync error, it retries the sync every 30 seconds; nothing retries while it is closed, so the extension needs no alarms permission.

#### R5 · Ruling · Step 2 · Active

A submitted token that Fastmail rejects (unauthorised, or without Masked Email permission) is discarded with its session, and the cached list stays. A token that cannot be checked (Fastmail unreachable, slow or answering oddly) is stored, so a later sync can use it.

#### R6 · Ruling · Step 2 · Active

The cached list is stale 60 seconds after the last successful sync, and opening the popup on a stale list (or one never synced) starts a sync unless nothing is set up or a sync is already running.

#### R7 · Ruling · Step 2 · Superseded → O12

#### R8 · Ruling · Step 2 · Active

When a submitted token cannot be checked, the stored session is removed as well, because a session belongs to the token that fetched it and may be the previous account's.

#### R9 · Ruling · Step 2 · Active

The footer's Settings gear keeps the tooltip "Settings"; the sync tooltip belongs to the sync button only.

#### R10 · Ruling · Step 2 · Active

The footer's announcements come from two hidden live regions outside the buttons, a status region and an alert region for the sync and token errors, each with one fixed message per state, so the changing relative time is never re-announced. A retry that follows a sync error, automatic or manual, keeps the sync error as the announced state while it runs, so the alert does not fire again (P3).

#### R11 · Ruling · Step 2 · Active

While a sync runs, the footer's sync button ignores presses and is marked disabled for assistive technology only, never with the disabled attribute, so it keeps keyboard focus.

#### R12 · Ruling · Step 2 · Superseded → O11

#### R13 · Ruling · Step 2 · Active

Moving focus from the token field to its own buttons (show or hide, clear the typed text) does not submit the token.

#### R14 · Ruling · Step 2 · Active

Settings styles take their colours, radii and gutter from the design tokens, with spacing (gaps, paddings, margins) and borders in literal pixels. A rejected token shows as red dots, not as a red field border (O11).

#### R15 · Ruling · Step 2 · Superseded → O57

#### R16 · Ruling · Step 2 · Active

A sync with no stored token resets the connection to Not set up only from Connected, Checking or Sync error; Invalid token, No permission and Not set up are left alone, so a rejected-token error stays until it is fixed. The cost is P1.

#### R17 · Ruling · Step 2 · Active

When the background starts, it clears any leftover marker of a running sync, which can only belong to a killed page, and syncs again if a token is stored.

#### R18 · Ruling · Step 2 · Active

A token error is announced as an alert, and a sync does nothing while a token check is running, apart from the first-run reset of R16 (P1). Esc in Settings goes back to the list unless a field uses it first: in the token field it discards typed text, so only an Esc in an empty token field leaves Settings.

#### R19 · Ruling · Step 2 · Active

The token field sets autocomplete off, as handoff §18 says, although Firefox ignores that on password fields and its password manager may offer to save the token.

## Known gaps

#### P1 · Gap · Step 2 · Parked

Reopening the popup while a first-run token check is running can briefly show Not set up, because a sync with no stored token resets the Checking state (R16).

#### P2 · Gap · Step 2 · Parked

The first-run opening of Settings focuses the Back button, not the token field; parked until the step 8 accessibility pass.

#### P3 · Gap · Step 2 · Parked

A manual retry from a sync error is silent to screen readers until it ends, the trade-off of keeping one announced state per error (R10).

#### P4 · Gap · Step 2 · Partly closed

The UI test harness exists (O28 to O31) and covers the list and its rows, the Create panel, the funnel menu's keyboard path, the row actions, the undo and failure bars and the site tiles. Still open: the Settings page, the sync footer, the search field and the command list have no component tests of their own, and the token field's lock to dots is checked only by the e2e.

#### P5 · Gap · Step 2 · Closed

The flat step 2 list (no groups, sort, filter or search, and no tooltip on a truncated address) was replaced in step 3, with the truncation tooltips in R32.

#### P6 · Gap · Step 2 · Open

The extension has not yet been run with a real token that has Masked Email access only; the owner's live check settles it.

#### P7 · Gap · Step 3 · Parked

Disabled versus Deleted is explained only in an expanded row and in the command list (Deleted only); the funnel menu has no explanation, by owner decision (O22, handoff §12.6).

#### P8 · Gap · Step 3 · Open

The target is a popup open-to-first-paint under 100 ms with 500 aliases (O23): the warm median met it at step 3 but the first cold open did not, and the step 5 regression is P20. The popup bundle grew with the public-suffix library and Radix in step 3 and since then without a new dependency, and the background no longer loads the public-suffix library (R94); still open is the owner's choice to accept the bundle, switch to that library's smaller ICANN-only build or optimise, and the figures are in the measurements archive.

#### P9 · Gap · Step 3 · Parked

Every e2e run writes alias addresses to the real system clipboard; each script says so.

#### P10 · Gap · Step 3 · Parked

Not e2e-tested: keyboard use of the list in the real toolbar popup (the browser tests cover it only in the harness, R99), a real mouse click on the funnel in the real toolbar popup (R98), a real Esc in the popup (P15), the Address sort, collapsing Other aliases and the "Couldn’t copy" path. The create flow and the create panel's keys in the real popup, the Just created group and the create footer's failure path are e2e-tested.

#### P11 · Gap · Step 3 · Parked

At 380 px the open funnel menu covers the site group's sort chip; left to the designer.

#### P12 · Gap · Step 3 · Parked

A search match late in a long note can be hidden by the note's ellipsis.

## Step 3 decisions and rulings (the list)

Plan: `docs/archive/plans/step-3-list.md`. The owner approved the plan on 2026-11-10; its rulings are below.

#### O16 · Owner · Step 3 · Active

Step 3 built only the row states it could produce: enabled, disabled, deleted (through the Deleted filter), the expanded details, Copied and the Just created group. What it deferred has since been built: step 4 sets Just created, step 5 the working switch, the row actions, the undo bar and the failure strip, and step 6 the fade.

#### O17 · Owner · Step 3 · Active

Aliases group by registrable domain, so subdomains group with their parent (login.github.com with github.com), and private suffixes are ignored, so platform subdomains group too (a.github.io with b.github.io); the expanded row shows the alias's own host, less a leading www. The matching uses tldts, pinned and chosen by the owner over a vendored Public Suffix List, with its single-maintainer risk mitigated by the lockfile and the 14-day age gate; only the popup loads it (R94).

#### O18 · Owner · Step 3 · Amended by O56

Component tests run in Vitest browser mode on Playwright's Firefox, a patched build of the real Gecko engine, chosen over happy-dom and Storybook; step 3 had none and kept its list and keyboard logic in core reducers with node tests, and the harness came before step 5 (O28). Browser tests cover the wiring and what the user sees, and the e2e keeps only what needs the real browser, including what the harness cannot reproduce (O56, R99).

#### O19 · Owner · Step 3 · Active

The sorts are Last mail, Created and Address everywhere, with the directions "Newest first" and "Oldest first" for Last mail and Created and "A–Z" and "Z–A" for Address, replacing the handoff's "Recent mail", "Newest", "Name", "Newest mail" and "Newest mail first" (§4, §5.3). The sort chip shows the sort and the direction ("Last mail · newest", "Address · A–Z") with a tooltip such as "Sorted by last mail, newest first. Click to change." (R43), and the Reverse order item shows the current direction.

#### O20 · Owner · Step 3 · Active

For 1.5 seconds after a copy, a green "✓ Copied" replaces the note text on the row's second line, so the address keeps its full width and the switch and mail age stay in place; the note is hidden meanwhile, a cost the owner accepted over Claude's mail-age slot. A failed copy shows a red "Couldn’t copy" in the same place (R33), and both are announced from the popup's shared live regions (R56).

#### O21 · Owner · Step 3 · Superseded → O22

#### O22 · Owner · Step 3 · Active

The funnel menu keeps all eight items in the prototype's design (check, icon, label and count columns; Show and Sort by headings; dividers around Deleted and before Reverse order, a checkbox item showing the current direction in O19's words), and no explanations are added to the filters. The `:` command list keeps the prototype's descriptions ("Active aliases", "Disabled aliases", "Deleted aliases · mail bounces"), and Disabled versus Deleted stays unexplained in the menu (P7).

#### O23 · Owner · Step 3 · Amended by R170

Every row is rendered, with no virtualisation, no row cap and no deferred rendering, because the owner's account will never hold more than a few hundred aliases. The target is open-to-first-paint under 100 ms with 500 aliases, timed by an e2e check that runs only on request (R170) and fails above the target; a miss is reported, not fixed (O40, P8, P20, P25), and virtualising is the fallback if users with thousands of aliases report a slow popup.

### Step 3 rulings

#### R22 · Ruling · Step 3 · Active

The sort chip sits on the first sorted header: the site group, else Other or All aliases, else Results; Just created, which holds one unsorted alias, never carries it. This departs from handoff §4 ("the first list header always carries a sort chip"), for which "the first sorted header" is the proposed wording.

#### R23 · Ruling · Step 3 · Active

Section headers are 28 px tall, as in the prototype, against handoff §5.4's 26 px; a collapsible header's title and chevron are one toggle button that reports whether its group is expanded (R41). The sort chip is a 28 px tall button around a 20 px pill, so the first header has two tab stops.

#### R24 · Ruling · Step 3 · Active

The sort and its direction persist in local storage and survive clearing the token. The filter, the search, the expanded row and the collapsed groups reset on every open, which is how handoff §5.4's "per session" is read (§19).

#### R25 · Ruling · Step 3 · Active

The search query is trimmed and lower-cased, then matched as a substring of the address, the site's host (never the "https" of the stored origin) and the note, within the current filter, as in the prototype; matches are highlighted in the note only (R48). While a search is set, Just created is hidden and its alias appears in Results if it matches, and a successful create clears the search first (O25).

#### R26 · Ruling · Step 3 · Active

Last mail orders by the time of the last mail, with never-mailed aliases last in both directions and ties broken by newest created, then by address; Created orders by creation time, ties by address; Address orders by the address ignoring case and accents, with numbers in numeric order, ties by alias id. Reverse flips only the primary key, and choosing a sort resets the direction to its default (§5.3, R66).

#### R27 · Ruling · Step 3 · Active

An alias is in the site group when its site key equals the current tab's; aliases with no site are always in Other, and the site group shows even with no matching aliases, with its empty text (R30). IP addresses and localhost are sites keyed by their full host, and only http and https tabs have a site.

#### R28 · Ruling · Step 3 · Active

Letter tiles take their colour from the site key (R38), and disabled, deleted and no-site tiles use a grey surface with a muted letter instead of white at 45 % opacity, which gave 2.9:1 (R39, §12.2); a saved site icon, where there is one, replaces the letter (O48, O50). The palette is Claude's pick, flagged for the designer.

#### R29 · Ruling · Step 3 · Amended by R104 and R108

Counts come from the list the popup shows (the cache with pending changes applied, R104), without aliases in Fastmail's pending state (O4): the funnel menu counts each filter, a section header counts its group's aliases under the current filter, ignoring the search and any held row that no longer matches (R108), and Results counts matches ("3 matches"). The search placeholder is "Search N aliases" with N the All count ("Search aliases" when there are none) under the All filter and "Search" under any other, which settles handoff §12.6 item 2.

#### R30 · Ruling · Step 3 · Active

The empty texts are "No aliases for github.com yet. Create makes one and copies it.", "No disabled aliases for github.com.", "No aliases yet", "No disabled aliases.", "No aliases match “x”." and "No disabled aliases match “x”.", with the filter's own word in place of "disabled"; the Other group's text is R42's. They name Create, not the prototype's "New alias" (§12.6).

#### R31 · Ruling · Step 3 · Amended by R107 and R111

The expanded row shows the note (an editable line, R111, or text on a deleted row), the alias's own host or "No site", "Last mail …" or "No mail yet" with the exact date on hover, the Disabled or Deleted status line, "Created …", and the Delete or Restore button (R107); while a delete asks first (R117), Cancel and Delete anyway replace the "Created …" line and the Delete button. One row is expanded at a time; a filter change or the failure bar's Show collapses it, and the row stays open while the question is asked.

#### R32 · Ruling · Step 3 · Active

The row's copy target has the full address as its tooltip, with the full note on a second line, because the address and note text pass clicks through to the copy target and so cannot show tooltips of their own (P5).

#### R33 · Ruling · Step 3 · Active

Copying uses the asynchronous clipboard API only; when it rejects, a red "Couldn’t copy" replaces the note text for 3 seconds in the Copied slot (O20) and is announced as an alert (R56). There is no fallback to the deprecated copy command, which would need the clipboard-write permission to be reliable.

#### R34 · Ruling · Step 3 · Active

"/" focuses the search unless focus is in a text field or an open menu or Ctrl, Alt or Meta is held; Esc in the search leaves it (R70), and Backspace in an empty field clears the filter chip. A ":" followed only by letters opens a combobox list of the filter commands, where the arrow keys move with wrap-around, Enter or Tab accepts, Esc closes the list (R61), and accepting sets the filter and clears the query.

#### R35 · Ruling · Step 3 · Amended by R64, R67 and R98

The funnel menu is controlled and always anchored to the funnel, the sort chip toggles the same menu (R67), Show and Sort by are radio groups, and Reverse order is a checkbox item that keeps the menu open. On close, focus returns to whichever control opened it, except after a click or focus move outside the menu (R64), and the funnel button stops Firefox's follow-up mouse press from taking focus back, so a real click no longer closes the menu as it opens (R98).

#### R36 · Ruling · Step 3 · Amended by R71

Changing the filter, the sort, the direction or the search releases Just created (§6), and only a filter change also collapses the expanded row. Choosing the filter that is already selected does neither (R71).

#### R38 · Ruling · Step 3 · Active

The tile colours are #4338CA, #0E7490, #0F766E, #15803D, #B45309, #BE185D, #A21CAF and #6D28D9, picked by a hash of the site key; each gives at least 5:1 with the white letter, and red is left out because it reads as an error.

#### R39 · Ruling · Step 3 · Active

Disabled, deleted and no-site letter tiles use a #E9ECEF surface with the muted letter colour (5.06:1), replacing white at 45 % opacity (2.9:1, §12.2). A saved icon on a disabled or deleted row sits on the same grey, in greyscale at 45 % opacity, because the contrast reason applies to the letter, not to a decorative icon (O50).

#### R40 · Ruling · Step 3 · Active

When tldts finds no registrable domain, the site key is the lower-cased host. The tile letter is the first letter or digit of the site key, upper-cased ("@" for no site), so login.github.com shows G.

#### R41 · Ruling · Step 3 · Active

A collapsible section header's toggle button covers the whole row, the sort chip sits above it, and the prototype's visual order (tile, label, count, chip, chevron) stays. The toggle's accessible name is the label and the count, for example "github.com, 3 aliases".

#### R42 · Ruling · Step 3 · Active

With a site group present, an empty Other group reads "No other aliases." or "No other <filter> aliases.".

#### R43 · Ruling · Step 3 · Active

The sort chip's tooltips read "Sorted by last mail, newest first. Click to change.", "Sorted by date created, newest first. Click to change." and "Sorted by address, A–Z. Click to change.", with the direction words of the current sort.

#### R44 · Ruling · Step 3 · Active

Exact-date tooltips read "12 Mar 2025, 14:05": day, three-letter month, year and 24-hour time.

#### R45 · Ruling · Step 3 · Amended by R111

In the expanded row an empty note reads "No note" only on a deleted row, whose note is plain text; every other row shows the editable note line, which reads "Add a note" when empty (R111).

#### R46 · Ruling · Step 3 · Active

Clicking the mail age also copies the address, and the mail age keeps its own tooltip.

#### R47 · Ruling · Step 3 · Active

New icons are drawn in the style of the project's own icon set; there is no icon library and no SVG copied from the prototype.

#### R48 · Ruling · Step 3 · Active

The search highlight marks every occurrence, and nothing is highlighted when lower-casing changes the text's length, because no highlight beats a wrong one.

#### R49 · Ruling · Step 3 · Active

Every step 3 subagent ran on Sonnet, as the owner asked, including the final review and fix-loop rounds 4 and 5, where the SDD skill would use a more capable model.

#### R50 · Ruling · Step 3 · Active

The first list paint waits for the current tab's site (at most 500 ms, R68), so the popup never paints All aliases and then switches to the site groups.

#### R51 · Ruling · Step 3 · Superseded → O57

#### R52 · Ruling · Step 3 · Active

A subagent's commits carry the Co-Authored-By trailer of its own model.

#### R53 · Ruling · Step 3 · Active

An unparseable creation time sorts as the oldest.

#### R54 · Ruling · Step 3 · Active

A stored sort preference with either field invalid falls back to the default as a whole.

#### R55 · Ruling · Step 3 · Active

The sort chip's accessible name is its visible text ("Last mail · newest"), with the longer description only as its tooltip, so the label is in the name (WCAG 2.5.3).

#### R56 · Ruling · Step 3 · Active

Copy results are announced by one status region and one alert region for the whole popup, not a live region per row, while the visible "✓ Copied" or "Couldn’t copy" stays in the row; a repeated result is announced again.

#### R57 · Ruling · Step 3 · Active

"Last mail …" lower-cases the first letter of the relative time ("Last mail just now", "Last mail yesterday"), in the expanded row and in the mail age's tooltip, like "Created …".

#### R58 · Ruling · Step 3 · Active

A deleted row's Deleted badge, in the switch's place, may be wider than the switch, so a deleted address truncates sooner; the full address is in the copy target's tooltip (R32).

#### R59 · Ruling · Step 3 · Active

An expanded Just created row keeps its green Just created border rather than the stronger expanded border.

#### R60 · Ruling · Step 3 · Active

On the grey cards of disabled and deleted rows, the address, the note and the empty-value texts use the muted text colour, because the faint one is below AA on that grey (§12.2).

#### R61 · Ruling · Step 3 · Active

Leaving `:` command mode by Esc or by moving focus away clears the command text and leaves the query empty, as the prototype does, so a half-typed command never becomes a search; focus moving to the Clear search button keeps the text.

#### R62 · Ruling · Step 3 · Active

The filter chip's × is labelled "Clear <Filter> filter" (for example "Clear Active filter"), because the chip's word disappears while the user types.

#### R63 · Ruling · Step 3 · Active

The build uses tldts's prebuilt minified build rather than its ES module source, which bundles much larger; types and tests use the package as published, and the choice is re-checked on a tldts upgrade.

#### R64 · Ruling · Step 3 · Active

After a click or a focus move outside the funnel menu closes it, focus stays where the user put it; Esc and choices still return focus to the control that opened the menu.

#### R65 · Ruling · Step 3 · Active

The funnel button is tinted with the accent colour while the filter or the sort is not the default (All, Last mail newest first), as in the prototype.

#### R66 · Ruling · Step 3 · Active

Choosing the sort that is already selected resets its direction, like any sort choice.

#### R67 · Ruling · Step 3 · Active

The sort chip toggles the funnel menu: a click while the menu is open closes it, because the menu's outside-interaction handling ignores the chip.

#### R68 · Ruling · Step 3 · Active

When the current tab's site has not come back within 500 ms, or its query fails, the popup treats the page as having no site for that open and ignores a later answer; dropping the timeout is parked (P30).

#### R69 · Ruling · Step 3 · Active

When the Just created alias belongs to the current site and matches the filter, the site group counts it and shows no empty text while it is the group's only alias, although the alias renders only under Just created.

#### R70 · Ruling · Step 3 · Active

Esc in the search field with the command list closed only leaves the field and cancels the key's default action, so it does not also close the toolbar popup; a second Esc closes it. Whether a real Esc in the toolbar popup reaches the page first is unverified (P15).

#### R71 · Ruling · Step 3 · Active

Choosing the filter that is already selected is not a view change: it neither collapses the expanded row nor releases Just created.

## Step 4 decisions and rulings (the create flow)

Plan: `docs/archive/plans/step-4-create.md`. The plan was approved by the owner and is implemented.

#### O24 · Owner · Step 4 · Active

The Create panel's default linked domain is the tab's full host less a leading `www.` (login.github.com, not github.com), and the site sent to Fastmail is always `https://<host>`, never the tab's scheme or port. The expanded row can then show the real host (O17), the alias still groups under its registrable domain, and the automatic prefix comes from the grouping key (R72).

#### O25 · Owner · Step 4 · Active

When Create succeeds while a search is active, the search is cleared and the filter kept before the alias is pinned under Just created, because Just created is hidden while searching (R25) and clearing the query the usual way would release it (R36).

#### O26 · Owner · Step 4 · Active

A create's outcome is decided by its response alone: a created answer is success, and a not-created answer, an error status or a method error is a failure; after a timeout or a network error there is no check for a matching new alias and no stored pending record, so the user sees "Couldn’t create the alias. Try again." and can press Create at once, which replaces handoff §16's refetch-and-match. The accepted cost is that a timed-out create that did reach Fastmail can leave a duplicate (P13).

#### O27 · Owner · Step 4 · Active

If the popup closed before a create finished, the new alias is pinned under Just created the next time the popup opens but is not copied, because the clipboard needs the popup's own user gesture (R96). Edits to the Create panel are blocked while a create runs (R84).

### Step 4 rulings

#### R72 · Ruling · Step 4 · Active

The automatic prefix is the first label of the linked domain's grouping key with every character outside a–z, 0–9 and \_ removed, cut to 64 characters, so login.github.com gives `github` and my-site.com gives `mysite` (the prototype took the host's first label and gave `login`); an IP address gives no prefix and the button reads "New alias". Until the user edits the prefix it follows the domain line.

#### R73 · Ruling · Step 4 · Amended by R89

Domain text is normalised when its field ends (Enter, Esc or blur): trimmed, lower-cased and stripped of a leading `www.`, with non-ASCII text converted to punycode, and text containing `/ : ? # @` is parsed as a URL and reduced to its host with the grey line "Trimmed to the site’s domain". A domain is valid when it is empty (no site), when it is the tab's own host whatever its shape (R89), or when it is a legal host with a dot, `localhost`, or an IPv4 or bracketed IPv6 address, so the default from the tab is never invalid, unlike the prototype's check.

#### R74 · Ruling · Step 4 · Active

A create sends the state enabled, the site as `https://<host>` only when a domain is set, the note only when its trimmed text is not empty and the prefix only when it is not empty; nothing is sent as an empty string (O3).

#### R75 · Ruling · Step 4 · Active

The prefix message reads "Letters, numbers and \_ only (max 64)", not the spike report's "Lowercase letters…", because capitals are lower-cased as they are typed (O5).

#### R76 · Ruling · Step 4 · Active

Create's disabled reason, given as its tooltip and its hidden description, is "Fix the Fastmail token in settings to create aliases" for a rejected token or missing permission (§5.2), "Add a Fastmail token in settings to create aliases" when not set up, "Checking the Fastmail token…" while checking, "Fix the address prefix to create" for an invalid prefix and "Enter a valid domain to create" for an invalid domain, the first that applies in that order. A sync error, offline included, does not disable Create; an offline create is an ordinary failure.

#### R77 · Ruling · Step 4 · Active

Only the connection reasons (the token, not set up, checking) grey the chevron, which then ignores presses and hides the panel; an invalid prefix or domain greys only the main button, so the panel stays open to fix it, unlike the prototype. A press on the greyed main button sends nothing, but when the domain is the reason it shows the domain problem.

#### R78 · Ruling · Step 4 · Active

The button reads "Create <prefix>.xxxxx@<domain>" while the prefix is not empty, else "New alias"; the domain is the Domain setting's display value (O2), ".xxxxx" is illustrative (P14), the suffix is white at 85 % on the blue button (§12.2), and the button's focus ring is ink, because an accent ring on accent is invisible.

#### R79 · Ruling · Step 4 · Amended by O37

When a sync finishes, the merge keeps every cached alias that entered the cache after the sync started, so a create that overlaps a sync is not lost, and keeps the current cached row of any alias whose cached row changed since the sync began (O37).

#### R80 · Ruling · Step 4 · Active

After a create fails in the background, the background starts the ordinary sync, with no matching logic (O26): it refreshes the list and, on a rejected token, sets the token-error state that greys Create, and the reply does not wait for it (R95). A create that the message check refuses (O62) sends no request and starts no sync.

#### R81 · Ruling · Step 4 · Amended by O27 and R172

A create runs in the background, which writes the new alias to storage and replies with the alias only, never the token or the session; the popup counts any reply other than a success carrying an alias as a failure and checks the alias no further (R172). The popup that sent the create copies the address, because the clipboard needs its user gesture and a background write would need a new permission; if it closed first, the alias is pinned but not copied on the next open (O27, R96), and whether a create slower than Firefox's user-activation window still copies is unverified (it would show "Created" and "Couldn’t copy", R83).

#### R82 · Ruling · Step 4 · Active

A new alias's cached row is the create response with the create's state, site and note merged in, because Fastmail echoes none of them; the next sync replaces it with Fastmail's own row.

#### R83 · Ruling · Step 4 · Active

If the copy fails after a successful create, the alias is still pinned, the row shows the red "Couldn’t copy" (R33) and the button shows "Created" with a check instead of "Copied"; the user can click the row to copy it.

#### R84 · Ruling · Step 4 · Amended by O27

Success resets the options (the domain and the automatic prefix from the tab as it was at the press, an empty note) and closes the panel; a failure keeps the options and the panel as they were and shows the red footer, which fades out and is gone after 6 s (reduced motion: no fade, gone after 5 s, O39). While a create runs the panel stays open and its edits are blocked: the three text lines and the × are `aria-disabled` and ignore presses (never the `disabled` attribute, R11), no field opens, the panel does not toggle and option edits are ignored, and a failure leaves the lines editable again with the options unchanged.

#### R85 · Ruling · Step 4 · Active

In a panel field, Enter and Esc end the edit and put focus on that line's button; both keys go no further than the field and their default action is cancelled (during an IME composition they are left to the IME), so the first Esc does not also close the popup (as R70), and the domain line commits its text on either key as on blur (R73). Whether a real Esc in the real toolbar popup reaches the page first is unverified (P15).

#### R86 · Ruling · Step 4 · Active

Panel lines are 34 px tall both as text and as fields, the note placeholder is "Add a note" in both modes, and a validation line adds height under its own line (settles §12.5); no test pins the line height and the hand-run screenshots show it (O61).

#### R87 · Ruling · Step 4 · Active

While the request runs, a hidden status region says "Creating alias…", because text inside the button is unreliable (R10); the outcome uses the popup's copy status and alert regions (R56), the red footer is an alert, and the disabled reasons are also the buttons' descriptions, because a tooltip does not show on keyboard focus.

#### R88 · Ruling · Step 4 · Active

After a pin the list jumps to the top at once, because Just created is the first group; the Just created alias is replaced by the next create and released by the usual view changes (R36).

#### R89 · Ruling · Step 4 · Active

The tab's own host is always a valid linked domain, even when typed text of its shape would be rejected (an underscore, a trailing dot, a single label), while typed text is validated strictly (R73). A create whose tab host is not a legal host name (an underscore, a trailing dot) fails locally with no request and shows the generic footer (O62); a single-label tab host is sent to Fastmail.

#### R90 · Ruling · Step 4 · Active

Each panel line button's accessible name is "<action>: <visible text>" (for example "Edit note: Receipts" or "Edit address prefix: github.xxxxx@fastmail.com"), so the visible text is in the name (WCAG 2.5.3, as R55); the row note editor follows the same rule (R111).

#### R91 · Ruling · Step 4 · Active

While the user has neither edited an option nor committed the domain line, the options follow the current tab's origin once it arrives, because the tab is read asynchronously; after any edit or domain commit, even one that changes nothing, none of them changes with the tab. Typing in the domain field hides the "Trimmed…" line until the next commit.

#### R92 · Ruling · Step 4 · Active

The sync merge (R79) runs only in a sync, not when a token is entered again: a token re-entry may switch account, so it replaces the whole cache.

#### R93 · Ruling · Step 4 · Active

All step 4 subagents (implementers, task reviewers and the final review) ran on Sonnet, as the owner asked.

#### R94 · Ruling · Step 4 · Amended by R172

The background's import graph must not reach the public-suffix library, the site helpers that load it, React, Radix or the popup's UI code; a test walks the background's static imports and prints the chain on a failure. The background's message check takes its legal-host check from a host module that loads no public-suffix list, and since R172 it uses no other create helper.

#### R95 · Ruling · Step 4 · Active

A failed create's follow-up sync (R80) starts when the create fails, and the reply does not wait for it, and a create waits only for the background's startup, not for the startup's own follow-up sync, so Create is available at once (O26). A create can therefore run while the startup sync is in flight, and the sync's merge keeps the new alias (R79).

#### R96 · Ruling · Step 4 · Active

Only a successful create writes the unseen marker (the new alias's id), in the same write as the alias, so a popup never sees one without the other; a failure, or a token cleared or replaced during the request, writes nothing, and the marker is removed by the popup that pins it or when the token is cleared (handoff §18). A popup pins whatever alias the marker names once it is cached, under Just created and without copying, whether the marker was stored at open or arrives later; the popup that started the create pins and copies from the reply and drops the marker if it still names that alias, and a second create finished while the first is unseen replaces the marker, so only the newest is pinned.

#### R97 · Ruling · Step 4 · Active

The unseen marker has no expiry: it is removed only when a popup pins its alias or when the token is cleared, and a marker naming an alias that is not cached stays and does nothing until the alias arrives.

#### R98 · Ruling · Step 4 · Active

The funnel button also cancels the mouse press that Firefox sends after the pointer press Radix already cancels, because its default moved focus out of the just-opened non-modal menu, which then closed at once, so a mouse click never opened the menu (present since step 3); a click therefore no longer focuses the button first, and focus still returns to it when the menu closes. The list e2e clicks the funnel with real pointer actions in the extension page opened as a tab; a mouse click in the real toolbar popup is not e2e-driven (P10), and the browser tests cannot see this bug (R99).

### Step 4 known gaps

#### P13 · Gap · Step 4 · Partly closed

Parked by the owner, who accepted the duplicate risk: a timed-out create that reached Fastmail can leave a duplicate (O26); a create that finishes after the popup closed is pinned under Just created on the next open but not copied (O27, R96); under the Last mail sort a never-mailed new alias sits at the bottom of its group; and a create that succeeds at Fastmail while the token is cleared during the request reports failure and caches nothing, although the alias exists. Closed in step 5: the sync's non-atomic window that could drop a new alias from the cache, now covered by the state lock and the generalised merge (R115, O37).

#### P14 · Gap · Step 4 · Parked

The ".xxxxx" in the button label and the panel is illustrative, because the spike saw one address shape (the prefix, a dot and five letters); if Fastmail's suffix differs, the label is wrong by a few characters.

#### P15 · Gap · Step 4 · Open

A real Esc in a Create panel field may close the real toolbar popup before the page sees it, and by the same reasoning so may R70's first Esc in search and the row note editor's Esc (R114): in headless Firefox the key never reached the page and the popup closed, the create e2e reports that probe as a skip, and only a dispatched key event is verified. Open: the owner presses Esc in a panel field, in the search field and in the row note editor once in a headed Firefox, and if the popup closes, R70, R85 and R111 need a ruling.

#### P16 · Gap · Step 4 · Partly closed

Of the step 4 simplification candidates, the create state machine (R100), the shared limits (R101) and the panel line's single disabled state are done (the Create button keeps its separate inert state on purpose), the e2e helpers are shared since R170, and the preview's fake create went with the preview (O57). Still open, skipped for the reasons given: pinning from the unseen marker alone, parked by the owner (P30); the sort chip and the funnel opening one menu by two routes (R98's territory, which the harness cannot see, R99); the create's second session fetch after a 401 (it would change the requests sent); and the first paint waiting for the unseen marker's removal (it would change the first paint, P8).

#### P17 · Gap · UI harness · Open

The funnel menu's "Show" and "Sort by" headings are plain text, and its two radio groups have no accessible name.

## UI test harness decisions and rulings (P4, O18)

Plan: `docs/archive/plans/ui-harness.md`. Implemented on `ui-harness`; merged into `main` on 2026-11-11 (2edb43a).

#### O28 · Owner · UI harness · Active

UI tests run as their own command in Vitest browser mode on headless Playwright Firefox, and the pre-push hook runs them; the full check and the pre-commit hook stay Node-only, running only the core tests and starting no browser. The harness adds dev dependencies only, so the popup bundle is unaffected.

#### O29 · Owner · UI harness · Active

Playwright's Firefox is installed only by an explicit install script, never by the package install, and its download is outside the pnpm age gate. When the UI tests fail, the pre-push hook prints the hint to run that script; a direct run with the browser missing shows Playwright's own error, which names Playwright's install command instead, and CLAUDE.md names the script.

#### O30 · Owner · UI harness · Active

UI tests mount React with vitest-browser-react, and the harness's three dev dependencies (Vitest's Playwright provider, Playwright and vitest-browser-react) are pinned exactly, each at least 14 days old when pinned.

#### O31 · Owner · UI harness · Active

Production code is mutated to check a test only when needed, a mutation is never committed, and no note is written about one: no commit-message line, no test comment and no entry in this log.

### UI test harness rulings

#### R99 · Ruling · UI harness · Amended by R100, O56 and R163

Browser tests in the harness, on Playwright's patched Firefox, decide keyboard behaviour, focus, accessible wiring, layout stability by comparing boxes, and what the user sees, never pinning CSS classes, computed styles, pixels or animation internals (O56); they no longer decide the Create state machine, whose transitions are node tests (R100), and they decide nothing that depends on a real pointer sequence, the real toolbar popup or the real Esc, which stay with the real-popup e2e scripts (R163) and the owner's hand checks (P10, P15). No test may be named or commented as if it guards the funnel trigger's pointer sequence (R98), because the harness's click sends no mouse press, and if a later Playwright sends one, probe again before relaxing this rule; UI tests sit beside their component or hook and are named as browser tests, apart from the node tests.

## Step 4 simplification pass rulings (P16)

Plan: `docs/archive/plans/step-4-simplify.md`. Implemented on `simplify-step4`; merged into `main` on 2026-11-12 (b978d97).

#### R100 · Ruling · Step 4 simplification · Amended by R164

The Create bar's state is a pure core state machine with node tests that performs no effects: while a create runs it ignores option edits, the domain commit and clear, the panel toggle and starting an edit; a press starts a request only from idle and only when nothing disables Create; success moves to Copied or Created, resets the options to the tab origin seen at the press and closes the panel; a failure returns to idle with a single failure flag, and because the footer is hidden while creating, each new failure shows a fresh alert (R164); and an outcome that arrives outside its phase is ignored. The bar relies on those guards (R174), and the popup hook only runs the effects (the request, the copy, the 1.5 s timer back to idle and the unmount guard), keeps the state in a ref that every event updates at once so two presses in one tick start one request, and feeds a new tab origin to the machine during render, which is safe only while nothing can discard a render (the popup has no Suspense, transitions or error boundaries).

#### R101 · Ruling · Step 4 simplification · Amended by R172

The prefix limit (64 characters), the note limit (200) and the one prefix pattern are defined once, in a core module that imports nothing, and the Create panel uses them, as the row note editor uses the note limit; the prefix message is built from the limit, its text unchanged (R75). The background no longer checks the prefix or the note (R172).

## Step 5 decisions and rulings (row actions)

Plan: `docs/plans/step-5-actions.md` (written 2026-11-12). Built, reviewed and merged into `main` (2026-11-13, O40). Rulings R117 to R120 and open items P20 to P21 below came out of the build.

#### O32 · Owner

Row actions (switch, note, delete, undo, restore) are optimistic through records owned by the background. The background alone writes one `changes` record per alias (the desired patch, the kind of action, `pending` or `failed`, a time); the alias cache holds confirmed values only; the popup shows the cache, then pending records over it, then a short-lived popup overlay for the gap before the background has started the job. The request and its settle run in the background and must work with the popup closed. Kept simple: one record per alias, no sequence numbers, no per-alias worker. Owner: "A probably, but we want this to remain simple. But the request and logic needs to be handled if the extension popup is closed." (2026-11-12)

#### O33 · Owner

A `pending` record found when the background starts belongs to a dead page. After the startup sync it is cleared if the cache already holds the desired value (the change landed) and becomes `failed` otherwise, so the row shows the failure strip with Retry. Nothing is resent automatically. Claude recommended; the owner agreed. (2026-11-12)

#### O34 · Owner

In step 5 a `failed` record lives until the user dismisses it, retries it or changes that alias again, until a view change (filter, sort or search), or until `clearToken`; it also goes when a sync shows the server already holds the desired value. It does not go when the popup is reopened: handoff §7's "reopen" rule needs a seen-handshake and moves to step 6. Persisting failures moves the storage half of handoff step 6 into step 5. Claude recommended; the owner agreed. (2026-11-12) **The reopen part is superseded by O41 (built in step 6)** (a failed record is removed on reopen when a popup has already seen it).

#### O35 · Superseded

Every background request runs through one FIFO queue: sync, create, change and dismiss. At most one sync waits in the queue. `saveToken` and `clearToken` stay outside it; their existing `isCurrent` guards cover them. This gives one request in flight and latest-wins without a per-alias worker, and removes the sync-versus-create and sync-versus-change races. **Supersedes R79 and R92** (the merge code is deleted) and **amends R95 and O26**: Create waits behind whatever request is running, so on a black-holed network a second Create can wait behind a hung request. Accepted costs: a change waits behind a running request (usually under a second, at most one 12 s timeout), a failure can show up to about 24 s after the click, and a record is written when its job starts. The owner proposed serial requests; asked to choose between the queue and concurrency with a lock, the owner answered "can we keep concurrency simple?", which Claude reads as the queue. To confirm at plan review. (2026-11-12) **Superseded by O37 (2026-11-12):** the owner chose concurrent requests.

#### O36 · Superseded

Step 5 adds no reduced-motion handling: the undo window is 6 s for everyone and the new motion is not adapted to `prefers-reduced-motion`. Existing handling (`tokens.css`, `CreateBar.css`, `Footer.css`, R84) is left as it is. **Conflicts with handoff §10, §13 step 8 and §14**, which expect it; the designer and step 8 decide whether to extend or remove it. Owner: "this is complication we don't need, we don't need to adapt to a reduced motion setting." (2026-11-12) **Superseded by O38 (2026-11-12).**

#### O37 · Owner

Row-action requests run concurrently, not through one queue. Each alias has its own FIFO queue with at most one waiting job: a new change for an alias replaces the waiting job, merging the patches (latest wins per field, the kind is the latest). Different aliases are independent. Sync and create are independent of both. Consistency with sync: one short in-memory lock guards every read-modify-write of `aliases` and `changes` (record write, settle, dismiss, reconcile, create's write, sync's final write; no network inside it), and `mergeSyncResult` (R79) also keeps the current cached row of any alias whose cached row changed since the sync began. **Supersedes O35**; O26 and R95 stand as they were, and R79 and R92 stay. Owner: "concurrent requests seem to make more sense? each alias can have a fifo queue - we could even make queues smarter by overwriting existing requests? but aliases are independent. the only question is how to make sure the sync is consistent"; chose the generalised merge plus the lock over an exclusive sync gate. (2026-11-12)

#### O38 · Superseded

Reduced-motion handling is removed from the project, not just left out of step 5: an extra feature, and the design is settled. Remove the three `@media (prefers-reduced-motion)` blocks (`tokens.css`, `CreateBar.css`, `Footer.css`), the tokens only they use (`--t-create-failure-reduced`, `--t-create-failure-delay`) and the `--t-quick: 0s` override, and the reduced-motion comments. The undo window is 6 s for everyone. **Supersedes O36 and the reduced-motion clause of R84; conflicts with handoff §10, §11/§14 ("with reduced motion") and §13 step 8**, which the plan amends. Owner: "is reduced motion handling part of accessibility. feels like an extra feature that we should move [remove] entirely for simplicity at the moment. we have a settled design, we shouldn't need to adapt it". Claude's answer: it is an accessibility feature (WCAG animation from interactions, vestibular disorders); removing it is the owner's call. (2026-11-12) **Superseded by O39 (2026-11-12).**

#### O39 · Owner

Reduced-motion handling stays: the existing `@media (prefers-reduced-motion)` blocks, tokens and R84's reduced path are kept, and the new motion in step 5 follows them. The undo window is 6 s for everyone; under reduced motion only the shrinking line on the Undo bar is hidden (the animation still runs, so it still expires the bar), and pausing on hover and focus is unchanged. **Supersedes O38** (and O36). Owner: "seems like reduced motion doesn't add much code. keep it". The undo-line detail is Claude's reading of that, reusing the earlier recommendation. (2026-11-12)

#### O40 · Owner

The step 5 popup-open slowdown (P20: 500 aliases, median 110 ms against 94.7 ms, about 10 ms over the 100 ms target) is accepted for now and kept as a future consideration; it is not slow enough to matter yet. Step 5 is merged into `main` with it. Owner: "merge and add to future considerations. it's not slow enough to matter right now." (2026-11-13)

### Step 5 rulings

#### R102 · Ruling

The popup does not use React's `useOptimistic` (handoff §2, §16 name it). The optimistic state is a plain pure reducer in `src/core/changes/rows.ts`.

- **Why:** `useOptimistic` reverts when its async action ends, but the truth arrives through `storage.onChanged`, not the action's promise, so it would flash the old value between the ack and the stored record.
- **Cost if wrong:** A reducer to write and test; the handoff line is amended.

#### R103 · Amended by R176

The key `changes` is `Record<aliasId, { kind, patch, status, at }>` with `patch` limited to `state` (`enabled`, `disabled` or `deleted`) and `description`. Only the background writes it, always while holding the state lock (O37). A change job writes its record when it starts, sends the update, then writes the confirmed row and removes the record (success), or sets `status: 'failed'` and leaves the cache unchanged (failure), in one `store.set`, after checking the token is still the one it started with. A change still waiting behind its alias's running job has no record. `SCHEMA_VERSION` stays 1; `clearToken` removes the key.

- **Why:** One writer and the lock mean no read-modify-write race (O37). One `set` means a popup never sees the cache and the record disagree.
- **Cost if wrong:** A change queued behind a long request shows only in the popup overlay: a popup reopened in that wait shows the old value until the job starts.

#### R104 · Amended by R178

What the popup shows for an alias: the overlay patch if there is one, else the patch of its `pending` record, else the cache row; a `failed` record changes nothing in the row (the cache already holds the last confirmed value) and drives the strip. Counts, groups, filter and search all use this effective list. A new request for an alias merges its patch into the alias's overlay entry per field, the newest value winning, and takes a new token (like the background's merge, R116), so a switch followed by a note on the same row shows both until the replies are in, and the older job's reply leaves the entry alone. The overlay entry is dropped when the background replies that the job with the entry's newest token has ended, or when the message cannot be delivered (the row then simply reverts, with no strip).

- **Why:** One rule for every surface.
- **Cost if wrong:** A reply that outruns the storage events can show the old value for one frame.

#### R105 · Ruling

Messages: `alias/change { id, kind, patch }` (reply when the job ends) and `changes/dismiss { ids }` (removes only records that are `failed`). Strict guards: the patch must fit the kind (`enable`, `restore`: state enabled; `disable`: disabled; `delete`: deleted; `undo`: enabled or disabled; `note`: description, 0 to 200 characters), no other keys, a non-empty id. Retry sends the recorded kind and patch as a new `alias/change`. After a failed change the background starts the ordinary sync (R80, not awaited) and then the reconcile.

- **Why:** The background sends these on to Fastmail, so anything unexpected is dropped, as for create.
- **Cost if wrong:** Two more message types.

#### R106 · Ruling

`reconcile(records, aliases, { deadPage })` is pure. A `failed` record whose patch the cached row already holds is removed. With `deadPage` (background start only) a `pending` record is removed if the cache holds its patch and becomes `failed` otherwise. It runs after the startup sync, after every sync and after a failed change, under the lock.

- **Why:** One rule covers a timeout that did land (R80's case), a dead page (O33) and a change made in Fastmail's web app.
- **Cost if wrong:** A dead-page change that landed after a failed sync shows a strip until Retry.

#### R107 · Ruling

Undo (O6). Delete sends `delete`; the row shows the Undo bar and remembers the state it had (`enabled` or `disabled`) in the popup only. Undo sends `undo` with that state, even while the delete is still queued (FIFO keeps the order). The bar goes away at once. If the delete fails, the row is a normal card again with "Couldn’t delete". If the undo fails, the row is a Deleted card with "Couldn’t undo". Restore from the Deleted filter sends `restore` (enabled). The bar lives only in the popup that deleted (handoff §19): after a reopen the alias is simply Deleted.

- **Why:** O6 and handoff §19.
- **Cost if wrong:** None significant.

#### R108 · Ruling

Held rows. Each row the user acts on is held: it stays in the list although it no longer matches the filter or search, until the view changes (filter, sort or search) or the popup closes. Counts in the funnel menu and in the group headers are computed without held-only rows, so they update at once (handoff §6). The fade and its timers are step 6; step 5 holds without fading. An expired undo bar releases its row at once.

- **Why:** Handoff §6 forbids the list jumping; O16 puts the fade in step 6.
- **Cost if wrong:** Between steps 5 and 6 a disabled row stays visible under the Active filter until the view changes.

#### R109 · Ruling

Focus. After Delete on a quiet alias focus goes to the Undo button. After Undo it goes to the row's copy target. When the bar expires while focus is inside it, focus moves to the next row's copy target, else the previous row's, else the search field. Cancel in the confirm returns focus to the Delete button; Delete anyway goes to the Undo button. After Restore it goes to the row's copy target. A note edit ends as in the Create panel: Enter and Esc return focus to the note button, blur does not.

- **Why:** A control that unmounts must not strand focus on the page.
- **Cost if wrong:** Covered by the UI tests.

#### R110 · Ruling

"Mail in the last 7 days" (handoff §8) is `now - lastMessageAt <= 7 * 24 h`. A `lastMessageAt` in the future or that does not parse counts as recent; no mail is quiet.

- **Why:** The confirm is the safe side; the prototype rounds to whole days.
- **Cost if wrong:** An unparseable date asks once more than needed.

#### R111 · Ruling

The row note editor is a new small component, not `EditableLine`. Enter and blur save, Esc cancels, the value is trimmed, an unchanged note sends nothing, and the input has `maxLength` 200 with a counter from 180. Deleted rows show the note as text (as the prototype does). The text button's accessible name follows R90 ("Edit note: <text>").

- **Why:** `EditableLine` cannot tell Esc (cancel) from Enter (save), and its box is the Create panel's 34 px line (R86) where the row field is 30 px (handoff §5.1).
- **Cost if wrong:** Two editors with the same Enter/Esc/blur/IME guards.

#### R112 · Ruling

The undo window is a CSS animation of the `--t-undo` token (6 s) on the bar's 2 px line. `animation-play-state` pauses while the bar is hovered or has focus inside; `animationend` expires it. UI tests override the token with a few milliseconds. Under `prefers-reduced-motion` the line is hidden but the animation and the 6 s window stay (O39). **Amended by R118:** the pause is for hover and for keyboard focus (`:focus-visible`), not for any focus inside the bar.

- **Why:** One timer in one place, correct pause behaviour for free (O39).
- **Cost if wrong:** The window is not available to a screen reader that never focuses the bar; Restore still works afterwards.

#### R113 · Ruling

Strips: the texts are "Couldn’t enable", "Couldn’t disable", "Couldn’t delete", "Couldn’t save note", "Couldn’t restore", "Couldn’t undo"; a quiet red Retry and an × named "Dismiss message"; `role="alert"`. Using the row (switch, chevron, copy, note, delete) replaces or dismisses the strip. A dismiss hides the strip at once in the popup and removes the record through `changes/dismiss`.

- **Why:** Handoff §7 and the prototype; "enable" is not in §7 but needs a text.
- **Cost if wrong:** None significant.

#### R114 · Ruling

Step 5's e2e is a new script, `spikes/e2e_popup_actions.py` (Marionette port 2855), against the existing fake Fastmail extended with a `MaskedEmail/set` `update` branch. It covers what the harness cannot: real pointer clicks, the update bodies the fake receives, a change made and the popup closed before the reply, and a failure with Retry, and a burst of clicks on one alias (the waiting request is replaced). The dead-page wake and a sync overlapping a change are node tests only. The helpers are copied a third time (P16 candidate 7 stays parked). Measured at 7838176 (2026-11-12): `e2e_popup_actions.py` 83 PASS, 0 FAIL, 0 SKIP; `e2e_popup_create.py` 149 PASS, 0 FAIL, 1 SKIP (its own Esc skip); `e2e_popup_list.py` 71 PASS, 1 FAIL (the 500-alias timing, R120), 2 SKIP (its own). Two limits: it checks Esc in the note editor in a tab, because a real Esc closes the real popup first (R99, P15), and its "last click wins" burst check does not discriminate with three alternating clicks (deferred, minor).

- **Why:** Owner: keep it uncomplicated; the logic is in core.
- **Cost if wrong:** Two paths are not exercised in a real extension.

#### R115 · Ruling

The state lock is `createLock()` in `src/core/lock.ts`: `run(fn)` runs `fn` after every earlier call has finished, one at a time, and a rejection reaches only its own caller. It is created once in the background and injected into the change service, the create service and the connection service. Held only around storage reads and writes, never around a network request. `startup` does not take it: it runs before any request. `saveToken` and `clearToken` take it around their store writes only (the `remove` and `set` calls of the token, session, aliases, unseen marker and change records, and the connection record), never around the token check's requests; so a settle in flight finishes first, and a settle that comes later finds the token changed (its token check is inside the lock) and writes nothing. Nothing that holds the lock calls either of them, so they cannot deadlock.

- **Why:** Concurrent jobs interleave at every `await`; without it two read-modify-writes of `aliases` can lose an update (P13 is one such window).
- **Cost if wrong:** Three services take one more dependency.

#### R116 · Amended by R176

Per-alias queue (`createAliasQueues()` in `src/core/changes/queues.ts`): an alias has at most one running and one waiting job. A new request for an alias with a waiting job merges into it (`description` and `state` each replaced by the newer value, the kind taken from the newer request) and its caller gets the merged job's completion; with no waiting job it becomes the waiting job (or runs at once if none is running). A running job is never cancelled. A request that merges away a whole earlier intent is still correct: Delete then Undo before the delete started sends only the Undo.

- **Why:** Latest-wins without sending requests that would be overwritten at once.
- **Cost if wrong:** A failure strip names the latest kind even if the failed request also carried an earlier field.

#### R117 · Ruling

The delete confirm question ("Still getting mail. Delete anyway?") is a visually hidden `role="alert"` in the expanded footer. The visible signal is the yellow Last mail line (handoff §5.1); there is no extra warning text.

- **Why:** Handoff §5.1 forbids visible extra warning text; handoff §11 requires the alert. The prototype does the same.
- **Cost if wrong:** A sighted user who misses the highlight has no text explaining why Delete asked. One CSS and test change makes it visible.

#### R118 · Ruling

**Amends R112.** The Undo line pauses while the bar is hovered, or while a `:focus-visible` element is inside it (`:has(:focus-visible)`), not on `:focus-within`. A pointer user's bar expires 6 s after the click unless hovered; a keyboard user's bar stays until focus leaves it. Firefox 140 is the minimum, so `:has` is available. Handoff §5.1 ("The line pauses while the pointer or focus is on it") is kept for keyboard focus.

- **Why:** R109 moves focus to Undo after Delete. With `:focus-within` that focus paused the line, so after a pointer Delete the bar never expired (found by the real-popup e2e).
- **Cost if wrong:** A screen-reader or switch user who never gets `:focus-visible` on the bar sees it expire after 6 s; Restore still works afterwards.

#### R119 · Amended by R178

Row behaviours the build chose. (1) A retried delete shows the Undo bar again while the reducer's `undo[id]` entry survives (a failed delete does not clear it; the bar renders only while the displayed alias is `deleted`); after a popup reopen, Retry of a persisted failed delete gives a plain Deleted card with no bar (handoff §19). (2) A request in flight hides that row's failure strip (`hidden`, cleared by the next send); a rejected send brings the old strip back. (3) Using a row (switch, restore, retry, note edit) closes an open delete confirm, a Delete on another row included (`deleteNow` clears `confirmId`); an Undo bar expiring on another row does not. (4) After Undo an expanded row comes back expanded; a row whose bar expired un-undone is an expanded Deleted card under the All filter. (5) The Undo bar is as tall as the collapsed card (the row height less the borders), not the prototype's about 40 px, so the list does not jump when a row turns into the bar (handoff §6); its colours use the nearest tokens, not the prototype's one-off greys.

- **Why:** The handoff and the plan are silent on these; each is the smallest rule that keeps the row consistent with R104, R107 and R113.
- **Cost if wrong:** Small visual differences from a designer's expectation; none loses data. Known limits are in P21.

#### R120 · Ruling

Step 5 makes the popup open slower, and the plan reports it instead of fixing it (O23). Measured with `spikes/e2e_popup_list.py`, 500 aliases, median open-to-first-paint, interleaved, step 4 merge `b978d97` against step 5 HEAD, three pairs: 92/109, 96/112, 96/109 ms (means 94.7 and 110.0 ms). Every pair is 13 to 17 ms slower, so it is not machine load. The popup chunk grew from 491.20 to 502.06 kB and the `storage` chunk from 6.71 to 8.68 kB. The cause is not profiled (probably per-row render work). Owner decision in P20.

- **Why:** O23 says report rather than optimise; an optimisation without a profile would be a guess.
- **Cost if wrong:** The popup misses the 100 ms target by about 10 ms until the owner decides.

### Step 5 known gaps

#### P18

Known limits of step 5 as designed: (1) the failure bar for a row that is not on screen, its 9 s timer, "Show", the fade and the "reopen" rule are step 6, so a failed Restore is invisible until the Deleted filter is chosen; (2) a failure strip persists across reopens until dismissed (O34); (3) a record is written when its job starts, so a change queued behind a long request is invisible to a reopened popup (R103); (4) sync consistency rests on the rule "a cached row that changed during the sync was touched by a change" (O37): a change whose patch equals the cached value is a harmless no-op, and a timed-out change that did land after the sync read is repaired by the failure sync and R106. **Items 1 and 2 are closed by step 6 (O41, R121 to R125, R128); item 3 is closed by R176; item 4 stays.**

- **Status:** Parked (the owner accepted items 1 to 3 as first listed; the first plan's items 4 and 5 were superseded by O37 and O39, and item 4 above comes from O37)

#### P19

The live account has confirmed only deleted to enabled and the rejection of enabled to pending (`spikes/REPORT.md` §3). Enable, disable, delete and clearing a description through `MaskedEmail/set` update are unverified against live Fastmail.

- **Status:** Open: the owner's live check should include one switch, one note edit (including clearing it), one delete and one restore

#### P20

Popup open time with 500 aliases is about 15 ms slower than before step 5: median 110.0 ms against 94.7 ms (R120), over the 100 ms target by about 10 ms; popup chunk 502.06 kB (P8). The cause is not profiled.

- **Status:** Parked: future consideration (O40): profile the row render when the open time starts to matter, or virtualise (O23 ruled that out for now); re-measured after step 6 in R134

#### P21 · Parked

Known limits of the row wiring (R119): (a) focus is stranded on `body` if a delete fails while focus is on the Undo button (a short effect in `AliasRow` would restore it to the copy target; a candidate for step 8, the accessibility pass); (b) a stale `undo[id]` shows an unexpected Undo bar if a failed delete (for example a timeout) actually landed later. **Item (a) is closed by step 6 (O42, R127, R132); (b) and (c) stay parked.**

## Step 6 decisions and rulings (failure bar, row fade, seen-handshake)

Plan: `docs/plans/step-6-failure-bar.md` (written 2026-11-13). Built and reviewed on `step-6-failure-bar`; merged into `main` on 2026-11-13 (e2f158d). Rulings R129 to R134 and open items P22 and P23 below came out of the build. Owner decisions O41 to O45 (O41 and O42 asked one at a time; O43 to O45 are the owner's review of the plan); the rulings follow from them, the handoff and the prototype.

#### O41 · Superseded by O60

The seen-handshake (handoff §7's reopen rule, O34) is a `seen` flag on the failed `changes` record. The popup sets it through a new `changes/seen { ids }` message; the background stays the only writer of `changes`. A reopened popup removes the `failed` + `seen` records (the existing `changes/dismiss`); a view change removes the failed records except those the bar owes (**amended by O43 and R128**: it first removed only `seen` ones). Rejected: a popup-written `failuresSeen` key (a second writer, cleanup of stale ids, a race with reconcile) and no handshake at all (it drops handoff §7's "failure while the popup is closed" rule, so a failed Restore with the popup closed would be lost). Claude recommended A; the owner chose it. **Supersedes O34's reopen part.** (2026-11-13)

#### O42 · Owner

Of the three P21 limits step 6 fixes only (a): the focus stranded on `body` after a delete fails while focus is on Undo. (b) a stale Undo bar when a failed delete lands later and (c) a failed change's strip lost when a later change for the same alias succeeds stay parked: (b) conflicts with R119 (1), where Retry of a failed delete shows the Undo bar again, and (c) needs several records per alias, against O32. Claude recommended it; the owner chose it. (2026-11-13)

#### O43 · Superseded by O60

A failure strip counts as seen only after a timeout (9 s on screen), not the moment it appears, so a popup closed early shows it again on the next open. The 9 s is Claude's (the bar's own `--t-failure-bar`). A view change then dismisses every failed record except those the bar owes (R128), so it no longer reads `seen`. Owner: "strips should only count as seen after timeout (not immediately)". Amends O41's view-change rule and the immediate seen mark of Claude's first plan. (2026-11-13)

#### O44 · Owner

The step 6 e2e has no check that waits for a timer (the fade, the 9 s bar, the 9 s dwell): those are UI tests with shortened tokens. Owner: "we can't make test take excessive amounts of time". Claude read "face checks" as the fade checks and dropped every timed check. (2026-11-13)

#### O45 · Superseded by O60

"Not on screen" includes a rendered row that is scrolled out of view, so the popup keeps the IntersectionObserver (R122). Claude recommended it over deriving "on screen" from the view alone, which would let a scrolled-out failure be marked seen unseen; the owner agreed. (2026-11-13)

### Step 6 rulings

#### R121 · Superseded by O60

Seen rules (revised after review, O43). A record is unseen when it has no `seen` field (a step 5 record is unseen). `changes/seen` and `changes/dismiss` touch only `failed` records; a new change for the alias writes a fresh record without `seen`. A strip counts as seen after it has been on screen (R122) for 9 s (`SEEN_AFTER_MS`, the bar's own 9 s): an on-screen unseen id has a timer that leaving the screen, unmounting or closing the popup cancels, and when it fires the popup sends `changes/seen`; a bar counts as seen when it ends (9 s) or is closed with × (~~or is followed with Show~~; **amended by R130**: Show marks nothing, the target's strip counts through its own 9 s). A seen record stays `failed` until a reopen, a view change, Retry, dismissal or a change to the alias. On open, the rows reducer hides the `failed` + `seen` records at once and dismisses them (event `popupOpened`, in a layout effect, so a seen strip never paints).

- **Why:** Handoff §7: the strip goes on reopen; the bar returns only if the popup closed before the bar had run its time. The owner wanted the strip to count only after a timeout.
- **Cost if wrong:** A strip can outlive what the user has read; the handoff's reopen rule applies only to a strip that has had its 9 s.

#### R122 · Superseded by O60

"On screen" is the strip's own box intersecting the list's scroll viewport by at least half (`IntersectionObserver`, root = the list). A row that is not rendered (filtered out, search, a Deleted row under All), in a collapsed group (`display: none`) or scrolled away is off screen. A rendered strip whose observer has not answered is neither: no bar, no seen mark, so a visible failure never flashes a bar. **Amended by R131:** the answers for strips that stay in the DOM survive the observer's re-creation, so another strip appearing or going does not reset the bar or the dwell timers.

- **Why:** Handoff §7 names filtered out, collapsed and scrolled away; one rule covers all three and the prototype's per-view check does not cover scrolling.
- **Cost if wrong:** A row half covered by the bar counts as on screen only at 50 %.

#### R123 · Amended by R177

The failure bar. Owed = `failed`, unseen, alias still cached, no request in flight, strip not dismissed here, off screen. Text: one failure "<failure text> <local part of the address>" (for example "Couldn’t disable github.x7p2q"), several "N changes didn’t save"; oldest `at` first. The whole line is one button ("Show", eye icon); × named "Dismiss message". A `role="alert"` container above the footer, 30 px minimum, danger tokens, list view only (none in Settings; it shows when the list is back, with a fresh timer). 9 s CSS animation (`--t-failure-bar`, hold 88 %), pointer movement restarts it, `:has(:focus-visible)` holds it, reduced motion is `0.01s` after the same delay (O39). A changed set of failures (key = ordered `id@at`) shows the bar again and restarts the timer. Hover title: "Fastmail didn’t accept the change. Show it to try again."

- **Why:** Handoff §7 and the prototype's Popup footer.
- **Cost if wrong:** The hover wording is mine.

#### R124 · Amended by R177

Show acts on the first owed failure. It sets filter All, clears the search, opens both groups, collapses the expanded row, releases Just created, undo bars and an open confirm, holds only the target row, outlines it (the prototype's 45 % accent ring, as a token) until the view changes or the row is used, scrolls it into view (`block: nearest`, instant), and focuses its strip's Retry (the copy target if it has none). It is not a view change in the O41 sense: no failed record is dismissed. The failures still owed give a new bar. Show sends no seen mark for its target (**amended by R130**).

- **Why:** The bar unmounts under a keyboard user's focus, so focus must move; Retry is the next action.
- **Cost if wrong:** A pointer user sees no focus ring after Show; that is the usual `:focus-visible` rule.

#### R125 · Ruling

The row fade (supersedes the "no fade" part of R108). The list view reports `leavingIds` (held rows that match neither the filter nor, in results, the query; the pinned Just created row never, **amended by R129** for results mode, where a held Just created row is an ordinary row). A row fades if it is leaving and has no strip, no Undo bar and no open confirm: it starts when it stops matching (a request in flight included), holds full strength 40 % of `--t-row-fade` then fades; pointer movement over it restarts it (a resting pointer does not), `:has(:focus-visible)` holds it; `animationend` releases it from `held`, after moving focus to a neighbour if focus is inside it. A failure cancels the fade (the strip shows). Reduced motion is `0.01s` after 1.5 s. An expired Undo bar still releases its row at once (R108, handoff §5.1). Dismissing the strip of a row that no longer matches lets it fade.

- **Why:** Handoff §6 and the prototype's `.ar.fade`.
- **Cost if wrong:** A user who dismisses "Couldn’t undo" on a Deleted card under All loses the card after 2.4 s.

#### R126 · Ruling

Step 6's e2e adds groups to `spikes/e2e_popup_actions.py` (fade, bar after a closed popup, bar timer and reopen, strip reopen) instead of a new script. This supersedes R114's "new script" for this step only. **Amended by O44:** only fast checks (the bar after a closed popup with Show and Retry, × and its `seen` flag, a seeded `seen` record removed on open, an unseen one kept); no check waits for a timer. Built as four groups, `bar-closed`, `bar-close`, `seen-reopen` and `unseen-reopen`, with 17 new checks (the actions e2e went from 83 to 100 PASS).

- **Why:** A fourth copy of the helpers is the P16 candidate 7 cost.
- **Cost if wrong:** A longer single script.

#### R127 · Ruling

P21 (a) mechanism: when a row stops showing the Undo bar while it stays in the list, and focus is on `body` or nothing, focus goes to the row's copy target; focus on another element is left alone. The popup open time and sizes are measured and reported at the end of the step, not fixed (O40); the figures are in R134.

- **Why:** The smallest rule that keeps focus on the page; O40.
- **Cost if wrong:** A user whose focus was on `body` before the failure gets focus on the copy target.

#### R128 · Superseded by O60

A view change (filter, sort, search) dismisses every `failed` record except the ones the bar currently owes; the rows reducer's `viewChanged` event carries them as `keep`, and the popup keeps the bar's ids in a ref the event reads. Show is not a view change (R124). As built, the event also skips a record whose strip is already hidden here (its dismissal is already sent).

- **Why:** O43 made `seen` a 9 s fact, so a view change must not depend on it, and an off-screen failure the user has not been told about must survive typing in the search.
- **Cost if wrong:** A failure the bar owes can still be removed by a view change in two windows: before the list's observer has answered for a strip that has just been rendered (the bar is down until it does), and after the user closed the bar (`closedKey`), when the bar no longer keeps its ids. The view cannot change in Settings, so that is not a window.

#### R129 · Ruling

In results mode (a search is set) a held Just created row is an ordinary row: `buildResults` makes no Just created group, so a held row that matches neither the filter nor the query is in `leavingIds` and may fade like any other. R125's "Just created never" holds for the groups view, where the pinned row is never held-leaving. **Amends R125.**

- **Why:** The groups view pins the row; the results view has no such group, and a special case there would exist only for this alias (Task 4).
- **Cost if wrong:** A just-created alias held under a search that does not match it fades after 2.4 s like any other row.

#### R130 · Superseded by O60

Show sends no `changes/seen` for its target. The target's row is rendered and on screen after Show, so its strip counts as seen through the normal 9 s dwell (O43). **Amends R121** (a bar counts as seen when followed with Show) and R124.

- **Why:** Marking the record seen at once would let a popup closed a second after Show drop a failure the user has not yet read; the dwell is the one place a strip becomes seen.
- **Cost if wrong:** A popup closed within 9 s of Show shows the failure again on the next open (the strip, or the bar if it left the screen). It fails safe: nothing is lost.

#### R131 · Superseded by O60

The IntersectionObserver's answers for strips that stay in the DOM survive the observer's re-creation. `AliasList` keeps the answer per strip element; when the set of strips changes the observer is re-created, answers of removed strips are dropped, the kept ones are published at once and new strips are answered as the observer reports them; unmounting publishes an empty map. **Amends R122** and the plan's Task 7 ("reports a fresh empty map first").

- **Why:** A fresh empty map made every strip unanswered for a moment, so a showing bar dropped and its 9 s restarted, and the dwell timers reset, whenever another strip appeared or went (R123, O43). The first plan's literal brief broke them (found in Task 7's review).
- **Cost if wrong:** A kept strip can show a stale answer until the observer reports again; it reports every observed strip once when it starts observing, so the span is short.

#### R132 · Ruling

The R127 focus rule has an edge it does not handle and that cannot be reached: a bar that expires while the row stays in the list and focus is on `body`. A row can only be deleted from a view that does not show deleted rows, so a row whose Undo bar expired always leaves the list (R108); the rule is only exercised by a failed delete. No code for it (Task 10's review).

- **Why:** An unreachable case is not worth code.
- **Cost if wrong:** If a view ever shows a deleted row beside a live Undo bar, focus is pulled to that row's copy button when the bar goes.

#### R133 · Ruling

Tokens added to `src/ui/styles/tokens.css` (the plan named a bar height and an outline): `--failure-bar-height` 30px (the bar's least height, handoff §7); `--row-outline` `0 0 0 2px rgb(36 80 211 / 0.45)` (the prototype's ring for the row Show brought into view, R124); and for reduced motion (O39), mirroring `--t-create-failure-reduced` and `-delay`: `--t-row-fade-reduced` 0.01s, `--t-row-fade-delay` 1.5s and `--t-failure-bar-reduced` 0.01s (the bar's own delay is `--t-failure-bar`).

- **Why:** CLAUDE.md: tokens, not magic numbers.
- **Cost if wrong:** None; five tokens instead of two.

#### R134 · Ruling

Step 6's sizes and popup open time are reported, not fixed (O40, R127). `pnpm build`: popup chunk 508.09 kB, `storage` chunk 8.97 kB, `background.js` 10.44 kB, lazy `platform` chunk 6.03 kB, popup CSS 32.83 kB; the popup loads 517.06 kB (popup plus `storage`). Against step 5 (502.06 / 8.68 / 10.02 / 5.81 kB, loads 510.74 kB) that is +6.03 / +0.29 / +0.42 / +0.22 kB, loads +6.32 kB; a build of the step 5 merge `458543c` made the same day gave 502.09 / 8.70 / 10.12 / 5.81 kB. Open time: `spikes/e2e_popup_list.py`, 500 aliases, median first paint of the real popup, interleaved in a separate worktree, `458543c` against step 6 HEAD `d2f6778`, three pairs: 107/105, 100/110 and 107/110 ms (means 104.7 and 108.3 ms; step 6 minus `458543c`: -2, +10, +3 ms). The pairs do not agree in sign and the spread is as wide as the difference, so step 6 adds about 4 ms on average over three pairs (one pair +10 ms), indistinguishable from noise; the 500-alias open time is at or over the 100 ms target in all six runs (P20, O40). The machine ran `458543c` about 5 ms faster than R120's 110.0 ms.

- **Why:** O40 says report rather than optimise; step 6 adds one pass over `records` and a strip lookup per row.
- **Cost if wrong:** The open time may be a few ms worse than measured; the three pairs cannot separate it from noise.

### Step 6 open items

#### P22

`spikes/e2e_popup_token.py` aborted once, in Task 11, at its line 48 with "Unable to locate element: .settings__status output"; the cause was not found. The selector is not stale: `Settings.tsx` still renders an `<output>` inside `.settings__status`. At the end of step 6 the script was run twice on the final build and passed both times (it ends after its step 5, "Invalid token" after Enter), so the abort did not reproduce and is not shown to be a step 6 regression. It was not run against `458543c`, because nothing failed to compare. A guess, not verified: it reads the status after a fixed 2 s sleep, so a slow first open could miss the element. Not fixed.

- **Status:** Open: rerun it a few times; if it aborts again, keep the error text

#### P23

The row fade, the 9 s failure bar and the 9 s dwell have no test in the real popup (O44): only UI tests with shortened tokens. The e2e also infers "failed in storage" while the popup is closed (the fake answered, plus 0.6 s), because storage cannot be read then; a real pointer's effect on the fade restart is unchecked in the real popup.

- **Status:** Parked: a timed e2e check if the owner wants one (O44 ruled the cost out for step 6)

#### P24

Known limits of the step 6 failure bar found in the final review: (a) × on the failure bar leaves keyboard focus on the page body (the bar cannot expire under keyboard focus, so × is a keyboard user's way to close it); (b) after the open sweep a quick view change can repaint a seen strip for a frame or two until the background removes the record, so R121's "a seen strip never paints" holds only until the first view change; (c) `changes/seen` identifies a record by alias id, not `id@at`, so a `markSeen` sent just before a retry fails again could mark the fresh record seen (a window of milliseconds; the dwell timers are cancelled on retry).

- **Status:** (b) and (c) are closed by R177, since the seen-handshake is gone; (a) stays open as a step 8 item

## Step 7 decisions and rulings (saved site icons)

Plan: `docs/plans/step-7-site-icons.md` (written 2026-11-16, branch `step-7-plan`). Built and reviewed on `step-7-site-icons`; merged into `main` on 2026-11-16 (b15597c). Owner decisions O46 to O52 were asked one at a time on 2026-11-16; rulings R135 to R143 are Claude's, made while planning. R144 to R155 came out of the build and its reviews; O53 and R156 to R161 came out of the final whole-branch review and its fix wave; where one amends a planning ruling, the old row says "Amended by" in its Status.

#### O46 · Owner

The background rasterises and writes saved icons. The popup sends `icons/save { key, favIconUrl }` (it computes the site key, because tldts is popup-only, R94); the background validates, rasterises with a DOM canvas in the event page and writes under the lock that `clearToken` also takes. Claude recommended it over the popup doing the work (canvas work on the popup thread, an unlocked race with `clearToken`). (2026-11-16)

#### O47 · Owner

An icon is saved only for a site the user has an alias for: on open, when the cached list has a non-`pending` alias whose site key equals the tab's; after a create in the open popup, when the new alias's site key equals the tab's. Departs from handoff §18 ("when the user opens the popup on a site … save"), which would save an icon for every site the popup is opened on. Claude recommended it: storage is bounded by the alias list and no record of visited sites builds up. (2026-11-16)

#### O48 · Owner

A saved icon fills the tile: 28 px in a row and 18 px in the site header, clipped to the tile radius (7 / 5 px), on white. Claude recommended a 16 px icon centred on a white bordered tile (crisp from a 32 px source at 2×); the owner chose the fill. The prototype has no icon state, so this is a departure for the designer. (2026-11-16)

#### O49 · Owner

Stored resolution: the source's natural size, never upscaled, capped at 64 × 64; an SVG source is drawn at 64. Claude recommended it over always 32 (soft SVG in a filled tile) and always 64 (upscaled raster bytes for no detail). (2026-11-16)

#### O50 · Owner

A saved icon on a disabled or deleted row is drawn at `grayscale(1)` and 45 % opacity on the R39 grey surface: the prototype's own tile treatment (`row.tpl`). R39's contrast reason applies to the letter (text), not to a decorative icon. (2026-11-16)

#### O51 · Owner

Clearing the token keeps saved icons. They are wiped when a token for a different Fastmail account is accepted (the stored icons record the account they belong to). Claude recommended wiping them in `clearToken`, because the icon keys are the sites the user has aliases on (O47), the same private list §18 has `clearToken` wipe; the owner chose "keep them - potentially clear on different token/account? or manual option to clear icon cache?" and then the account-change wipe, with no manual control. Cost carried: after a clear, `storage.local` still names the sites the account had aliases on. (2026-11-16)

#### O52 · Owner

A `favIconUrl` that is not a `data:` URL is ignored: nothing is fetched, shown or stored, and the letter tile stays. Departs from handoff §18's fallback (show it in an `<img>` for the current site, unpersisted), which Firefox 159 never reached (spike §2) and which would make the popup request the site. (2026-11-16)

#### O53 · Owner

First seen wins: an icon is saved only for a site that has no saved icon. Opening the popup on a site that already has one sends nothing (no background wake, no write, no re-render), and a create there sends nothing; the background also writes nothing when the stored icons belong to the same account and already hold a usable icon for the key. Asked after the final review found that a site whose favicon changes between visits (GitHub's CI status on pull request pages, Slack, Gmail) was re-saved on nearly every open. Claude recommended it over "overwrite on change" (as built until then) and "first seen, refreshed after 30 days". Cost carried: a variant or an old logo captured first stays until a different account connects. (2026-11-16)

### Step 7 rulings

#### R135 · Ruling

Storage: one key `icons` = `{ account: string; sites: Record<siteKey, string> }`, each value a `data:image/png;base64,…` URL. Only the background writes it, under the shared lock. Absent means no icons. No timestamps and no eviction.

- **Why:** One read at popup open; one atomic write; the bound comes from O47.
- **Cost if wrong:** Icons for a site whose aliases are all gone stay until the account changes.

#### R136 · Ruling

`icons/save` is strict. `key` matches `^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$` and is at most 253 characters (an IPv6 key never matches: no icon). `favIconUrl` is a string of at most 262 144 characters that starts `data:` with a MIME type in `image/png`, `image/jpeg`, `image/gif`, `image/webp`, `image/bmp`, `image/x-icon`, `image/vnd.microsoft.icon`, `image/svg+xml` (case-insensitive, parameters allowed). Anything else is dropped before any decode.

- **Why:** The source comes from a web page; the cheapest checks run first.
- **Cost if wrong:** A real icon of over 256 KB or an odd MIME type gets no icon.

#### R137 · Amended by R148

Rasterise: an `Image` decodes the data URL in the event page (never parsed or inserted as markup; an SVG loaded as an image runs no script and loads no resource), with a 2 s timeout. Size: SVG gives 64; a raster gives `min(64, max(naturalWidth, naturalHeight))`, drawn centred and contained in a square canvas. A decode failure, timeout, zero size, all-transparent output, an output that does not start `data:image/png;base64,` or one longer than 16 384 characters gives no icon, and nothing is written.

- **Why:** Re-encoding to PNG flattens SVG and ICO and strips anything odd (spike §2); the caps bound storage.
- **Cost if wrong:** A legitimate large or complex icon is refused and keeps the letter.

#### R138 · Amended by R153 and R156

Write rule, under the lock: no `connection.account` means nothing is written; `icons.account` different from it means the map is replaced by this one site; the same PNG already stored means no write (so reopening on the same site causes no `storage.onChanged` and no re-render); otherwise the site's entry is set. A failed rasterise keeps the stored icon.

- **Why:** Every icon belongs to a known account (O51); P20 forbids work on every open.
- **Cost if wrong:** None known.

#### R139 · Amended by R153

Account wipe: the locked success writes of `saveToken` and `sync` remove `icons` when `icons.account` differs from `session.username`. `clearToken` and the invalid-token path keep `icons`. A schema change removes `icons` with the cache.

- **Why:** O51; the wipe is atomic with the new account's alias list, so a frame with the old account's icons over the new list never exists.
- **Cost if wrong:** None known.

#### R140 · Amended by R150, R154 and R156

Popup trigger: once per open, in an effect after the first paint, when the tab has a site, `favIconUrl` starts `data:` and a non-`pending` cached alias has the tab's site key (O47): send `icons/save` (fire and forget). After a successful create in the open popup, send it if the new alias's site key equals the tab's and none was sent this open. The site key is always the tab's, never the create's edited domain.

- **Why:** O46, O47; after paint so it never delays the list.
- **Cost if wrong:** A popup closed before a first create on a new site finishes saves no icon until the next open there.

#### R141 · Amended by R154 and R158

Popup render: `icons` is read with `useStored` and is part of the first-paint gate, so a row never paints a letter and then swaps to the icon. The map is filtered once per change (only `data:image/png;base64,` values are used); rows and the site header look it up by site key, and nothing is looked up when it is empty. One shared `SiteTile` component draws the row and header tiles: the icon is an `<img alt="" draggable="false">` with `object-fit: cover` on `--surface`; an `error` event falls back to the letter tile. Tokens: `--tile-icon-surface`, `--tile-icon-muted-opacity` (0.45).

- **Why:** §5.1 and §5.4 tiles; P20 (no per-row work with no icons).
- **Cost if wrong:** An icon that decodes late shows an empty white tile for a frame.

#### R142 · Ruling

The no-site "@" tile never shows an icon (its key is null).

- **Why:** Nothing to look up.
- **Cost if wrong:** None.

#### R143 · Amended by R154; superseded by O57

Preview platform: `icons.save` does nothing; `?icons=1` seeds generated icons for the sample sites, for screenshots.

- **Why:** The preview holds sample data only.
- **Cost if wrong:** None.

#### R144 · Ruling

Task 1 also exports `iconMime(source)` from `src/core/icons/validate.ts`: the lower-cased MIME type of a `data:` URL, from `^data:([^;,]+)[;,]`, or null. `isIconSource` and the rasteriser's SVG check both use it. (Controller ruling P1.)

- **Why:** Task 3 had to know whether a source is `image/svg+xml` and Task 1 exported no MIME parser; one parser, not two.
- **Cost if wrong:** One more function in Task 1's interface.

#### R145 · Ruling

In Task 5, `AliasList` passes a module-level empty `ReadonlyMap` to every `AliasRow` and `icon: null` to the site header. Task 6 replaced both with the stored icons and the lookup. (Controller ruling P2.)

- **Why:** It keeps Task 5 compiling and its tests independent of Task 6.
- **Cost if wrong:** None; Task 6 rewired it.

#### R146 · Ruling

Every subagent of step 7 ran on Sonnet, including the final whole-branch review and the fix wave that followed it, as the owner asked ("using Sonnet subagents ... as in steps 5 and 6"). Fix rounds 4 and 5 would have moved to Opus; none went past round 2. The final review (2f22244..378709b) found no Critical issue and three Important ones, which, with O53 and the minors, made one fix wave (R156 to R161). (Controller ruling P3.)

- **Why:** The owner's instruction overrides the skill's advice to use the most capable model for the final review.
- **Cost if wrong:** A weaker final review than a larger model would give.

#### R147 · Ruling

Task 3's review found that the SVG `<script>` test could not fail whatever the rasteriser did. It was rated Important and fixed: the test observes `document` with a `MutationObserver` during the rasterise and expects no added node, and a global set by the script stays unset on `globalThis` and `window.parent`. The input is still the `<script>` SVG.

- **Why:** R137 says an SVG runs as an image only and is never inserted as markup; a test that cannot fail proves nothing about that.
- **Cost if wrong:** One more fix round.

#### R148 · Ruling

Task 3's other review minors were folded into the same round: a test with a non-square `viewBox` SVG (drawn contained and centred, 64 × 64, transparent bands above and below); the ICO test also checks the PNG prefix; the decode timer and the `decode()` call sit inside the `try`; and `rasteriseIcon` returns null for a source that fails `isIconSource` before it touches `image.src`, so the rasteriser itself never loads a non-`data:` source. **Amends R137.**

- **Why:** A global constraint says only `data:` sources are used; the rasteriser is the sink, so it checks too, whatever its callers did.
- **Cost if wrong:** A slightly larger diff; one more check per rasterise.

#### R149 · Ruling

Test PNGs for the tile tests must decode. `makePng` (in `src/ui/testing/makePng.ts`, used by `SiteTile`, `AliasRow` and `App` tests) draws a 1 px or 2 px PNG on a canvas, and the tests poll until the `img` is `complete` before they read it. Task 5's first fixtures were truncated PNGs, and the re-reviewer's note that the new `AliasRow` test still read one while an `error` could land was rated Important, not Minor.

- **Why:** A fixture that fails to decode makes the tile fall back to the letter at a random moment: the same flake class that round 1 removed.
- **Cost if wrong:** Two more fix rounds.

#### R150 · Ruling

The open-time save check is not one-shot. `useSaveSiteIcon`'s effect re-runs when `ready`, `origin`, `favIconUrl` or the cached `aliases` change, until one `icons.save` has been sent in this mount; then it returns at once (`sent` ref). A first open on a site whose alias arrives with the first sync therefore saves its icon, and nothing is sent twice. A first build made the check one-shot; the review reverted it to the brief. **Amends R140** ("once per open").

- **Why:** R140 and O47: the first open after an empty cache must still save. The re-run is cheap: it returns at once with no `data:` icon, and the list changes only on a sync.
- **Cost if wrong:** One cheap effect re-run per sync until a save is sent.

#### R151 · Ruling

Task 6's other review minors were folded into the same round: the effect's `sent` guard; settle points in the negative tests instead of timers (typing in the search field and polling for its value) and an exact count of 1 sends; and a test that a create after an open-time send sends nothing.

- **Why:** They pin "at most once per mount" and stop the negative tests from passing before the effect ran.
- **Cost if wrong:** A slightly larger round.

#### R152 · Ruling

The 14-alias popup in `spikes/e2e_popup_list.py` runs on a site with aliases and saves a github icon, which stayed in storage for the 500-alias open-time check. Task 8 removes `icons` from storage before the 500-alias seed (its own commit), so the 500-alias baseline has no icons and compares with step 6. Task 7's 500-alias first-paint figures carried that icon and are not comparable with step 6.

- **Why:** Without it the step 7 baseline drew one tile icon that step 6 never had.
- **Cost if wrong:** A two-line e2e edit in a documentation task.

#### R153 · Ruling

The service and the wipe share one shape check, `parseSiteIcons` in `validate.ts`: a non-empty string `account` and an object `sites` (entries are checked where used). The icon service writes nothing when `connection.account` is missing or an empty string, rasterises outside the lock, and replaces a malformed or other-account value by the one site. `saveToken` and `sync` remove `icons` when it is stored and does not belong to the new account, a malformed value included (`iconsAreStale`); `clearToken` and the invalid-token path keep it; a schema change removes it. **Amends R138 and R139.**

- **Why:** One rule for "belongs to this account" in both services; a value no code can read is as good as another account's.
- **Cost if wrong:** A malformed `icons` value is wiped at the next account check instead of being kept.

#### R154 · Ruling

Popup differences from R140, R141 and R143. `usableIcons` keeps an entry only when its key passes `isSiteKeyShape` and its value passes `isStoredIcon` (PNG prefix and at most 16 384 characters), in a `useMemo` on the stored value, not just the prefix. The shared tile's root class is `site-tile`; `alias-row__tile` and `section-header__tile` are gone, and tile tests select `.site-tile`. `SiteTile` resets a failed icon when a different icon arrives. `useCurrentSite` returns `{ origin, favIconUrl, loaded }`, and `useSaveSiteIcon` is ready when the list is rendered (`loaded && view !== null`). The preview platform takes an injectable PNG generator; `?icons=1` seeds one icon per registrable-domain key of the sample sites, only for connected-like states, and the very long host has none so its letter tile stays. **Amends R140, R141 and R143.**

- **Why:** The same rules as planned, with the checks at the one place the stored value is read; the injectable generator keeps the core preview tests in Node.
- **Cost if wrong:** None known.

#### R155 · Ruling

Step 7's sizes and open time are reported, not fixed (O40). `pnpm build` at the end of the fix wave: popup chunk 510.15 kB, `storage` 10.34 kB, `background.js` 12.22 kB, lazy `platform` 6.68 kB, popup CSS 33.14 kB; the popup loads 520.49 kB (popup plus `storage`). Against R134's step 6 figures that is +2.06 / +1.37 / +1.78 / +0.65 / +0.31 kB, loads +3.43 kB. A rebuild of the step 6 merge `2f22244` in a separate worktree the same day gave 508.31 / 8.97 / 10.44 / 6.03 / 32.83 kB (the popup chunk is 0.22 kB more than R134's 508.09; not explained); against it step 7 is +1.84 / +1.37 / +1.78 / +0.65 / +0.31 kB, loads +3.21 kB. No new dependency, no new permission. Open time, measured after the fix wave (R157): the step 6 merge `2f22244` and step 7 HEAD were built separately and run alternately on the same machine, 500 aliases, no icons, first paint of the real popup after the trigger. Each figure is the median of three popup opens in one run of a scratch copy of `spikes/e2e_popup_list.py` that keeps only the open-time groups; the copy is outside the repo and was not kept. Twelve pairs, step 6 / step 7 in ms: 112/116, 114/117, 113/119, 111/127, 117/112, 113/111, 112/117, 114/115, 113/111, 114/111, 112/108, 113/121. Means 113.2 and 115.4 ms, medians 113 and 115.5 ms; step 7 minus step 6 is +4, +3, +6, +16, -5, -2, +5, +1, -2, -3, -4, +8 ms (mean +2.3, median +2); seven pairs are slower and five faster. With no icons, step 7 is about 2 ms slower than step 6, which is inside the run-to-run spread, so no difference can be claimed. With 300 saved icons (about 2.6 kB each; the 500 rows share the key `example.com`, so 400 of 450 rows draw an `img`, a worst case), nine pairs over three runs of the same copy, no icons / 300 icons in ms: 129/152, 127/127, 136/151, 123/151, 120/144, 122/135, 128/147, 125/148, 155/145. Medians 127 and 147 ms (means 129.4 and 144.4); seven pairs are slower with icons, one equal, one faster (differences from -10 to +28, median +19 ms). With 300 icons the popup is about 19 ms slower again. Every run was over the 100 ms target (P20, O40). The three-pair figure of the build (step 7 about 10 ms slower with no icons: 110/128, 116/122, 119/127) was taken before the fix wave. Why the gap closed is not established: the clip is now only on icon tiles and the icons read is issued first (R157), and the two were applied together and not measured separately; the final review had benchmarked the stateful `SiteTile` at about 0.1 to 0.2 ms per 500 rows, so it is not the cause. The machine ran step 6 at 111 to 117 ms today, so compare the pairs, not R134's figures.

- **Why:** O40 says report rather than optimise; step 7 adds one stored key to the first paint and an `img` per row that has an icon.
- **Cost if wrong:** The three pairs cannot give the cost to better than a few ms; the icon cost has an outlier at every run.

#### R156 · Ruling

First seen wins (O53), as built. `shouldSaveIcon` takes `stored` (the popup's usable icons, any `has(key)`) and returns null for a site that has one before it looks at any alias; the create path in `useSaveSiteIcon` (`afterCreate`) checks the same set. `createIconService.save`, under the lock, writes nothing when `icons.account` equals `connection.account` and the entry for the key passes `isStoredIcon`; an entry that is not a usable PNG, another account's map and a malformed value are still replaced. The rasterise still runs before that check, so a save for a stored site spends one decode (the popup no longer sends one). **Amends R138 (the same PNG already stored is now any usable icon already stored) and R140.**

- **Why:** The common repeat case (a site that changes its favicon between visits) now causes no background wake, no write and no re-render; the popup and the background agree, so a popup with a stale map is harmless.
- **Cost if wrong:** A first icon that is a variant or an old logo stays until a different account connects (O53).

#### R157 · Ruling

Open-time fixes of the fix wave. `.site-tile` clips (`overflow: hidden`) only when it shows an icon (`[data-icon='true']`); letter tiles carry no clip, as at step 6. `useSiteIcons()` is the first stored read in `App`, so the largest read starts first. `<img loading="lazy" decoding="async">` was tried and left out: lazy loading works for `data:` URLs in Firefox (an off-screen image stays incomplete and loads when scrolled into view) and no UI test broke, but a build with it gave no open-time gain (twelve pairs, no icons: mean 115.7 ms against 115.4 ms without it; nine pairs with 300 icons: median 149 ms against 147 ms) and a row scrolling into view could paint a blank tile first. The measurement is R155's. **Amends R141** (tile CSS and read order).

- **Why:** The final review could not show which part of step 7 cost the 10 ms; these were the cheap candidates, and the re-measurement shows no difference beyond noise.
- **Cost if wrong:** Which of the two changes closed the gap is not known (R155).

#### R158 · Ruling

A write for one site re-renders only that site's rows. `AliasList` computes the row's site key once and passes `siteKey` and `icon: string | null` to `AliasRow`, which no longer takes the icon map or computes the key; the header tile still gets its icon from the map. A UI test counts the renders of four rows through an instrumented alias and shows a write for github.com re-renders the two github.com rows and not the two example.org rows. **Amends R141** (where the row looks the icon up) **and R145.**

- **Why:** `useSiteIcons` makes a new `Map` on every `storage.onChanged`; passing it whole defeated `AliasRow`'s `memo` for every row on every icon write.
- **Cost if wrong:** `AliasRow` has two more props.

#### R159 · Ruling

`iconsAreStale` (`saveToken`, `sync`) first reads the stored `connection`, under the lock, and returns false without reading `icons` when `connection.account` already equals the session's account: icons are written only for the connected account, so they cannot belong to another. When the account differs, is null (after `clearToken` or an unverifiable token) or the connection is missing, `icons` is read and compared as before, so a different account's icons and a malformed value are still removed, and `clearToken` keeps icons. **Amends R153.**

- **Why:** A sync no longer reads the largest stored value (about 780 kB with 300 icons) to compare one string.
- **Cost if wrong:** An `icons` value that is malformed under the connected account is kept until the account changes; the icon service replaces it at the next save.

#### R160 · Ruling

The first-paint test ("the first paint already has the icon") now waits for all six gating reads before it releases the icons read: connection, aliases, changes, address domain, sort preference and the unseen-create marker. A new test pins that the stored icons are the first key the popup reads.

- **Why:** The test said it left only the icons gate holding the paint, but it waited for three of the six other reads.
- **Cost if wrong:** None known.

#### R161 · Ruling

The final review's fix wave (controller ruling, 2026-11-16): F1 open time, F2 per-row icon, F3 first seen wins, the `iconsAreStale` shortcut, the first-paint test and the Task 8 minors are fixed. Two findings are not: there is no pixel-dimension guard before a decode (a 256 KB PNG can declare about 7 000 × 7 000 px; the size caps bound the bytes, not the decoded area), and `shouldSaveIcon` still scans up to 500 aliases' site keys on a site with a `data:` icon and no alias, and again on each cached-list change until a match. Both stay as documented limitations.

- **Why:** The first is low risk because Firefox re-encodes a tab's favicon before `favIconUrl`; the second matters less now that a site with a saved icon is skipped first (R156).
- **Cost if wrong:** Costs a later fix if either proves wrong.

### Step 7 open items

#### P25

Popup open time with 500 aliases: with no icons, step 7 is about 2 ms slower than step 6, inside the run-to-run spread, so no difference can be claimed (twelve interleaved pairs, mean +2.3 ms, median +2 ms; seven pairs slower, five faster; R155). With 300 saved icons that 400 rows draw it is about 19 ms slower again (nine pairs, median 127 ms against 147 ms; seven pairs slower, one equal, one faster; differences -10 to +28 ms). All runs are over the 100 ms target. The cause of the earlier +10 ms (three pairs, before the fix wave) is not established.

- **Status:** Open: reported, not fixed (O40, P20); the plan's remedies if it matters are a smaller cap or a key per site, and virtualising the list (O23 ruled it out; it is the known-risk fallback)

#### P26

That Firefox returns a `data:` URL as a tab's `favIconUrl` is observed, not documented (spike §2; Firefox 159 in the e2e, for a `/favicon.ico` page and an SVG `<link>` page). If a future Firefox returns `https:` URLs, every tile stays a letter (O52) with no error.

- **Status:** Open: rerun the icon e2e after a Firefox update

#### P27

`privacy.resistFingerprinting` may randomise canvas readback in an extension page. If it does, a stored icon is noise. Not verified: the e2e checks the stored PNG's prefix and size, not its pixels.

- **Status:** Open: check with the setting on if anyone reports noisy icons

#### P28

Two step 6 UI tests that wait on the wall clock failed once each under load while step 7 was built, and passed on rerun: "a record that is unseen and off screen gives the bar on open with a fresh timer" (390 against a 400 ms floor) and the `markedAt >= 40` assertion near `App.browser.test.tsx:531`. Step 7 did not touch them.

- **Status:** Closed: batch 12 deleted both tests with the seen-handshake (R177)

#### P29 · Partly closed by R170

The e2e limits of step 7: the groups `icons-create`, `icons-clear`, `icons-same-account` and `icons-account` in `spikes/e2e_popup_create.py` are order-coupled (`icons-same-account` reads the state `icons-clear` leaves, so the `ONLY` filter gives a false FAIL); `icons-no-alias` proves absence with an awaited witness save for another key, which orders the popup's own save before the check in practice but not strictly; `icons-create`'s "nothing saved on open" is a read at one moment; and `make_png`, `png_url` and the favicon PNG are copied into both scripts (`python3 -I` cannot import a shared module). Storage is read from the popup's own page, not an extension-page tab.

- **Status:** Partly closed by R170: each icons group writes its own state and the PNG helpers are shared; the witness ordering in icons-no-alias and the one-moment read in icons-create remain.

## Simplification analysis decisions (2026-11-16)

Analysis: `docs/plans/simplification-analysis.md` (branch `simplify-analysis`). No code changes until the owner approves a batch.

#### O54 · Owner

The simplification pass keeps user-visible behaviour. A candidate that changes behaviour is listed separately for discussion and enters the work order only if the owner picks it. Abstractions stay where they pay their way (for example `Platform` for a future PWA shell); maintainability, meaning the owner can read and understand the code, is the goal. Owner: "behaviour changes only with discussion". (2026-11-16)

#### O55 · Owner

A rewrite of the steps 5–6 row-action pipeline is allowed, provided the guarantees stay tested (token isolation, host check, first-paint gate, decode races, lock ordering, write-pending-before-send, reconcile on wake). Owner: "open to a rewrite if the guarantees stay tested". (2026-11-16)

#### O56 · Owner

Test rule: each behaviour is tested once, at the cheapest layer that can see it. Core logic in node tests as tables; browser tests for wiring and what the user sees, never re-driving a core reducer or pinning CSS classes, computed styles, pixels or animation internals; e2e only for what needs the real browser (real popup, real pointer, real request bodies, storage across close, clipboard, lock ordering under real clicks). Guarantee tests are tagged and listed. Target: tests no larger than production. Claude proposed it; owner: "sounds right". (2026-11-16)

#### O57 · Owner

The preview platform (`src/shell/preview/`, the sample-data page used when the popup opens as a plain page) is not used and is deleted, with its tests, the plain-page branch in `main.tsx` and App's preview-only props. Screenshots for visual checks come from the e2e popup. Supersedes the step 2 plan's preview page. Claude recommended slimming it while the designer might still use it; owner: "Not used". (2026-11-16)

#### R162 · Ruling

`docs/decisions.md` holds one block per ID instead of tables (simplification D1). No word changed: a checker compared every ID's cells against the previous commit. 376 KB → 133 KB.

#### R163 · Ruling

Spike code deleted and the e2e scripts moved to `e2e/` (simplification A1, A2). `spikes/REPORT.md` stays as the evidence the rulings cite. The raw logs in `spikes/results/` were git-ignored, so deleting them lost the only copy; this report's results are the record. R99's real-popup checks now live in `e2e/e2e_popup_*.py`.

#### R164 · Ruling

The create failure is a boolean; `errorSeq` and `error.seq` are gone (simplification A4). The footer unmounts while creating, so a new failure always mounts a fresh alert and its fade restarts without a key. Amends R100's state shape.

#### R165 · Ruling

The preview platform is deleted (O57, simplification A5): `src/shell/preview/`, the plain-page branch in `main.tsx` and App's preview-only props. The popup opened as a plain page now fails on `browser.*`; nothing ships that opens it.

#### O58 · Owner

Rulings are short: at most three sentences of behaviour, with implementation detail in the commit message or the plan. A step plan stays under about 150 lines and moves to `docs/archive/plans/` on merge. Applies from batch 4 of the simplification; older blocks are condensed in batch 14 (simplification D5, 2026-11-16).

#### O59 · Owner

Simplification batches 4 to 11 go ahead without a stop between them: each is planned, built on its own branch, reviewed, and merged to `main` once its review is clean and the suites pass. Work stops before batch 12, the row-action rewrite, for the owner (2026-11-16).

#### O60 · Owner

A failed change counts as seen once it is shown: a failure recorded while the popup was closed shows on the next open, as its row's strip, or as the bar when the row is not rendered in the current view (a rendered row scrolled out of sight counts as shown), and does not come back after that. There is no on-screen dwell time and no separate seen message. Supersedes O41's seen flag, O43, O45 and the rulings that implement them (R121, R122, R128, R130); built with the row-action rewrite in batches 12 and 13 (simplification B1(a), 2026-11-16).

#### P30 · Parked

The small behaviour changes B2 (drop `pressOrigin`), B3 (one done phase), B4 (pin from the unseen marker only, P16 candidate 1) and B6 (drop the current-site timeout) from the simplification analysis are parked by the owner for a later decision; none is in the work order (2026-11-16).

#### R166 · Ruling

Browser tests that repeated a core test, or pinned CSS classes, computed styles, pixels or animation internals, are deleted (simplification §5.2, O56, O61). Tests of hook logic no core test reaches stay: the confirm question and Undo bar wiring, the same-tick press guard, the domain gate, the edited-domain icon guard and CreateBar's hidden panel when the chevron is disabled.

#### O61 · Owner

A test stays only if it checks something the user notices or a named guarantee, no other layer checks it, a likely change could break it, and it is cheap and not timing-sensitive. O56 has no exceptions: the fade restart, the yellow Last mail line and the create line height lose their pinned tests, and the batch 10 screenshot check covers the create line in both modes (2026-11-16).

#### R167 · Ruling

The three deleted confirm tests (recent mail asks first, Delete anyway and Cancel, a switch closes the question) are covered by rows.test and by kept list and focus tests in useRowActions. The useRowActions test named "closes the question when the row is used or its note is edited" exercises only the use path; the note-save, restore and retry paths have no test until batch 12.

- **Status:** Gap closed by batch 12: the rows reducer's tests cover every event that closes the question

#### P31 · Closed: test deleted in batch 12

The App test "Show scrolls the row into view and focuses its Retry" fails under load about one run in five and passes on rerun, like the P28 tests (2026-11-16).

#### R168 · Ruling

Node tests share one set of fixtures and use tables for repeated cases; constant wording tables, a wall-clock performance test and read-count pins are deleted (simplification §5.2, O61). The change, rows, notice and queue tests wait for the batch 12 rewrite.

#### P32 · Open

On startup with a token but no stored connection, the background shows the sync error but asks for no sync; the stuck checking state with a token asks for one. The test pins the current behaviour; whether startup should sync here is the owner's call (2026-11-16).

#### R169 · Ruling

Two gaps are accepted until batch 12: the strip texts for enable, note, undo and delete have no test of `failureText`, and no core test pins the create machine's start state (an initial error would show a red footer on open, visible at once in use). Batch 12 moves the row display into core with tests.

- **Status:** The strip-text gap is closed by batch 12 (every failure text has a core test); the create machine's start state is still not pinned

#### R170 · Ruling

The e2e scripts share `e2e/lib.py`, keep only the groups that need a real browser, and wait for conditions instead of fixed sleeps; the timing measurements run with `--timing` (simplification §5.3, O61). The icons groups no longer depend on their order, which closes that part of P29.

#### R171 · Ruling

Three e2e checks are gone with no end-to-end replacement: the note-edit request body (the client and change-service tests assert its shape), a real Esc in a tab (it reaches the same handler the browser tests drive) and the token's real 401 from Fastmail (the fake answers it, so no e2e run contacts Fastmail); the seen and unseen reopen checks went too, because O60 replaces the seen-handshake in batch 13. A typed domain reaching the request is covered in parts by the options and useCreate tests.

#### P33 · Open

The e2e `create` group once raised a 30 s WebDriver timeout and passed on rerun (2026-11-16). It was seen again once in the actions bar-close group during a probe run.

#### R172 · Ruling

Messages are checked only for their type and the fields each handler reads, because only this extension's pages can send them; the create message keeps its domain check (O62) and the icon message its strict check, because its data comes from a web page (R136). Contents are otherwise trusted from core and the UI (the note's 200-character limit is the field's maxLength). Amends R105's strict guards, R81's reply parsing, R94's and R101's import notes.

#### O62 · Owner

A create whose linked domain is the tab's own host but not a legal host name (R89) still fails locally with no request; the background keeps that one check. Claude recommended sending it to Fastmail; owner: keep failing locally (2026-11-16).

#### R173 · Ruling

The session fetch and 401 retry, the JMAP POST plumbing (which also checks the method name) and the connection status texts each live in one place, with the requests sent unchanged (simplification A9 to A11). `useSortPrefs` and `useSiteIcons` stay separate hooks and `failure-sync` keeps the only test of R95; A12 moves to batch 9, and A13's `quiet()` shipped with R172.

#### R174 · Ruling

CreateBar takes the create model as one prop and relies on the machine's guards (simplification A12). A15 is dropped: moving AliasRow's wording to core and listing its footer buttons both made the code longer.

#### R175 · Ruling

Repeated CSS for the quiet icon button, the quiet text button, truncation and icon cells lives once in base.css as utility classes; the 15 screenshot views in e2e/shots.py are byte-identical before and after (simplification A14). Tokens used in one file stay in tokens.css (tokens, not magic numbers), so A14's token move is dropped, and the footer spinner keeps 0.9 s while the create spinner keeps --t-spin.

#### O63 · Owner

The row-action rewrite keeps a minimal popup overlay: each alias holds the patch of its latest click until the background replies, so every click toggles from what the row shows, however fast the clicks come. The latency gate passed (a click reaches the stored record in a median 7 ms, 18 ms with the background asleep), but without the overlay a second click before the record arrives would ask for the same state again. Claude recommended keeping it; the owner agreed (2026-11-17).

#### R176 · Ruling

An alias's change record holds its newest desired state, including a change waiting behind the one in flight, and it is written before anything is sent; only a change already sent under an earlier token is left out of it. When the running change ends, only the waiting change is sent next, with the token stored at that moment, and it is dropped with its record when there is no token or its alias left the cache. A failure with a change waiting leaves the waiting one pending without the failed field.

#### R177 · Amended by R179

The popup keeps its own copy of each failure it shows while the list is up and asks the background to remove the stored record at once; the same failure is never shown twice in one popup. The strip, the bar and Retry read the copy, which goes when the row is used or its strip dismissed, the view changes (except what the bar shows), the change lands, or a newer change for the alias is pending; a failure whose bar was closed or ran out does not return to the bar. A row that is not rendered (in a collapsed group, filtered or searched out, or Deleted under All) gets the bar, a row scrolled out of view counts as shown, and nothing counts as shown in Settings.

#### R178 · Ruling

The minimal overlay holds per alias the merged patch of the latest clicks and is cleared when the reply to the newest of them arrives, so a click that cannot be delivered leaves no change shown and brings back any strip the row had.

#### R179 · Ruling

A failure whose alias still has a click waiting for its reply in the popup is not shown (the row shows the click), so it is neither copied nor removed from storage until that reply arrives; it then shows as its strip or the bar. A popup closed in that window shows the failure on the next open.
