# Decisions index

This file is the index of the project's current rules: one block per decision ID, each stating the rule as it stands now with every later amendment folded in, so a reader never follows a chain. `docs/features.md`, `docs/design.md` and `docs/architecture.md` describe the add-on; this index holds the exact rules and their reasons. Where a block conflicts with one of those documents or with a plan, the block wins until the document is updated; a ruling that changes behaviour, looks or internals updates the matching document section in the same commit (O78).

Each block is a heading `#### <ID> · <Kind> · <Step> · <Status>` followed by the current rule in at most three sentences (O58); a superseded block is the heading alone. Blocks are never tables, because oxfmt pads table columns (R162).

- **Kind:** `Owner` (an O block, decided by the project owner), `Ruling` (an R block, decided by Claude while building) or `Gap` (a P block, a known gap).
- **Step:** the step whose build or review raised the entry: `Spike`, `Step N` for a numbered step (for example `Step 2`), `UI harness`, `Step 4 simplification`, `Simplification`, `Owner review` (the owner's feedback on the built popup) or `Ship review` (the owner's rulings on the review before the first AMO submission).
- **Status:**
  - `Active`: the rule holds as written.
  - `Amended by X`: the later block X changed the rule; X may be a list (for example "Amended by R153 and R156"), and the sentence here already states the amended rule.
  - `Superseded → X`: the block X replaced the rule; read X.
  - `Open`: a decision or an action is still needed.
  - `Parked`: a known gap, deliberately deferred.
  - `Closed`: a gap that is resolved.
  - `Partly closed`: a gap with several items, some resolved; the block says which items are still open.

The full text of every block as it stood before this index, the measurement logs and the merged step plans are in the git history (the `docs/archive/` folder before the docs restructure).

To change the log, never delete an ID:

- **Add** a block at the end of the relevant section, with the next free number: at most three sentences of behaviour, with no function or event names, file paths, sizes or hashes, which go in the commit message or the plan (O58).
- **Amend** a rule with a new block and, in the same commit, set the amended block's status to `Amended by <new ID>` and restate its sentence as the amended rule (O65).
- **Supersede** a rule with a new block and, in the same commit, change the old block's heading to `Superseded → <new ID>` and remove its body.
- **Close or answer** a gap or an open owner item with the block that decides it and, in the same commit, change the gap's or item's status and restate its sentence as it now stands (O65).

## Owner decisions (2026-11-10)

The full reasoning and evidence are in the git history (the spike report); the measured facts are in `docs/architecture.md`.

#### O1 · Owner · Spike · Active

The written spec (the handoff, now the three documents, O78) wins over the design-tool prototypes, and every conflict between them is flagged.

#### O2 · Owner · Spike · Active

The Domain setting stays, as a display-only value for the Create button's address preview, because the API cannot choose the domain of a new alias.

#### O3 · Owner · Spike · Active

Aliases are created enabled, with the site stored as an https origin whenever the create has a domain; a stored site is read in both origin and bare-host form, because Fastmail keeps whatever a client sends. Aliases made in Fastmail's own interface have no site, because it cannot set one.

#### O4 · Owner · Spike · Active

Aliases in the pending state (created by other clients) are hidden from the list and from the counts.

#### O5 · Owner · Spike · Active

Prefixes are lower case only, because Fastmail rejects upper case, so the prefix field lower-cases the input as the user types.

#### O6 · Owner · Spike · Active

Undo after a delete restores the state the alias had before (enabled or disabled), replacing the handoff's "back to enabled" (features.md, Delete and Undo); Restore from the Deleted filter sets enabled.

#### O7 · Owner · Spike · Active

Requests time out quickly (R1) and the background reconciles pending change records every time it wakes; there is no heartbeat.

#### O8 · Owner · Spike · Amended by O72

The manifest's data-collection declaration is settled by O72: the API token and the current site's domain, both required.

#### O9 · Owner · Spike · Amended by O73

The extension ID is `masked-email-fastmail@bljp` (O73), permanent from the first AMO submission.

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

A git pre-commit hook, switched on by the install step, runs the full check on every commit; there is no husky, lefthook or lint-staged, and lefthook is the fallback if the hook grows slow. It is numbered R37 because R22 to R36 were reserved by the step 3 plan.

## Step 2 rulings (Settings, JMAP client, cached list, footer)

Made while building step 2 (settings and sync); where a ruling changed the plan's text, the ruling wins.

#### R1 · Ruling · Step 2 · Active

Each request to Fastmail times out after 12 seconds, not the approved "about 15", so a token check's two sequential requests fit Firefox's 30-second idle window for the event page.

#### R2 · Ruling · Step 2 · Active

When nothing is set up, the popup opens on Settings instead of the list, because the first-run main popup is undesigned.

#### R3 · Ruling · Step 2 · Active

The footer uses the long relative-time form (features.md, Relative time; "Synced 2 hours ago", "Sync error · last synced 2 hours ago"), not "2 h ago".

#### R4 · Ruling · Step 2 · Active

While the popup is open and shows a sync error, it retries the sync every 30 seconds; nothing retries while it is closed, so the extension needs no alarms permission.

#### R5 · Ruling · Step 2 · Active

A submitted token that Fastmail rejects (unauthorised, or without Masked Email permission) is discarded with its session, and the cached list stays. A token that cannot be checked (Fastmail unreachable, slow or answering oddly) is stored, so a later sync can use it.

#### R6 · Ruling · Step 2 · Amended by R187

The cached list is stale 60 seconds after the last successful sync, and opening the popup on a stale list (or one never synced, or while any change is pending) starts a sync unless nothing is set up or a sync is already running.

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

The token field sets autocomplete off, as the handoff said (features.md, Settings), although Firefox ignores that on password fields and its password manager may offer to save the token.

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

Disabled versus Deleted is explained only in an expanded row and in the command list (Deleted only); the funnel menu has no explanation, by owner decision (O22; features.md, Funnel menu).

#### P8 · Gap · Step 3 · Open

The target is a popup open-to-first-paint under 100 ms with 500 aliases (O23): the warm median met it at step 3 but the first cold open did not, and the step 5 regression is P20. The popup bundle grew with the public-suffix library and Radix in step 3 and since then without a new dependency, and the background no longer loads the public-suffix library (R94); still open is the owner's choice to accept the bundle, switch to that library's smaller ICANN-only build or optimise, and the figures are in the git history, the current ones in architecture.md (Measurements).

#### P9 · Gap · Step 3 · Parked

Every e2e run writes alias addresses to the real system clipboard; each script says so.

#### P10 · Gap · Step 3 · Parked

Not e2e-tested: keyboard use of the list in the real toolbar popup (the browser tests cover it only in the harness, R99), a real mouse click on the funnel in the real toolbar popup (R98), a real Esc in the popup (P15), the Address sort, collapsing Other aliases and the "Couldn’t copy" path. The create flow and the create panel's keys in the real popup, the Just created group and the create footer's failure path are e2e-tested.

#### P11 · Gap · Step 3 · Parked

The open funnel menu covers the site group's sort chip, at 380 px and still at the 440 px of O70; left to the designer.

#### P12 · Gap · Step 3 · Parked

A search match late in a long note can be hidden by the note's ellipsis.

## Step 3 decisions and rulings (the list)

The owner approved the step 3 plan on 2026-11-10; its rulings are below.

#### O16 · Owner · Step 3 · Active

Step 3 built only the row states it could produce: enabled, disabled, deleted (through the Deleted filter), the expanded details, Copied and the Just created group. What it deferred has since been built: step 4 sets Just created, step 5 the working switch, the row actions, the undo bar and the failure strip, and step 6 the fade.

#### O17 · Owner · Step 3 · Active

Aliases group by registrable domain, so subdomains group with their parent (login.github.com with github.com), and private suffixes are ignored, so platform subdomains group too (a.github.io with b.github.io); the expanded row shows the alias's own host, less a leading www. The matching uses tldts, pinned and chosen by the owner over a vendored Public Suffix List, with its single-maintainer risk mitigated by the lockfile and the 14-day age gate; only the popup loads it (R94).

#### O18 · Owner · Step 3 · Amended by O56

Component tests run in Vitest browser mode on Playwright's Firefox, a patched build of the real Gecko engine, chosen over happy-dom and Storybook; step 3 had none and kept its list and keyboard logic in core reducers with node tests, and the harness came before step 5 (O28). Browser tests cover the wiring and what the user sees, and the e2e keeps only what needs the real browser, including what the harness cannot reproduce (O56, R99).

#### O19 · Owner · Step 3 · Active

The sorts are Last mail, Created and Address everywhere, with the directions "Newest first" and "Oldest first" for Last mail and Created and "A–Z" and "Z–A" for Address, replacing the handoff's "Recent mail", "Newest", "Name", "Newest mail" and "Newest mail first" (features.md, Sort). The sort chip shows the sort and the direction ("Last mail · newest", "Address · A–Z") with a tooltip such as "Sorted by last mail, newest first. Click to change." (R43), and the Reverse order item shows the current direction.

#### O20 · Owner · Step 3 · Active

For 1.5 seconds after a copy, a green "✓ Copied" replaces the note text on the row's second line, so the address keeps its full width and the switch and mail age stay in place; the note is hidden meanwhile, a cost the owner accepted over Claude's mail-age slot. A failed copy shows a red "Couldn’t copy" in the same place (R33), and both are announced from the popup's shared live regions (R56).

#### O21 · Owner · Step 3 · Superseded → O22

#### O22 · Owner · Step 3 · Active

The funnel menu keeps all eight items in the prototype's design (check, icon, label and count columns; Show and Sort by headings; dividers around Deleted and before Reverse order, a checkbox item showing the current direction in O19's words), and no explanations are added to the filters. The `:` command list keeps the prototype's descriptions ("Active aliases", "Disabled aliases", "Deleted aliases · mail bounces"), and Disabled versus Deleted stays unexplained in the menu (P7).

#### O23 · Owner · Step 3 · Amended by R170

Every row is rendered, with no virtualisation, no row cap and no deferred rendering, because the owner's account will never hold more than a few hundred aliases. The target is open-to-first-paint under 100 ms with 500 aliases, timed by an e2e check that runs only on request (R170) and fails above the target; a miss is reported, not fixed (O40, P8, P20, P25), and virtualising is the fallback if users with thousands of aliases report a slow popup.

### Step 3 rulings

#### R22 · Ruling · Step 3 · Active

The sort chip sits on the first sorted header: the site group, else Other or All aliases, else Results; Just created, which holds one unsorted alias, never carries it. This replaces the handoff's "the first list header always carries a sort chip" (features.md, Sections).

#### R23 · Ruling · Step 3 · Amended by R192

Section headers are 28 px tall, as in the prototype, against the handoff's 26 px (design.md, Section header); a collapsible header's title and chevron are one toggle button that reports whether its group is expanded (R41). The sort chip is a 28 px tall button around a 20 px chip, so the first header has two tab stops.

#### R24 · Ruling · Step 3 · Active

The sort and its direction persist in local storage and survive clearing the token. The filter, the search, the expanded row and the collapsed groups reset on every open, which is how the handoff's "per session" is read (features.md, What survives closing the popup).

#### R25 · Ruling · Step 3 · Active

The search query is trimmed and lower-cased, then matched as a substring of the address, the site's host (never the "https" of the stored origin) and the note, within the current filter, as in the prototype; matches are highlighted in the note only (R48). While a search is set, Just created is hidden and its alias appears in Results if it matches, and a successful create clears the search first (O25).

#### R26 · Ruling · Step 3 · Active

Last mail orders by the time of the last mail, with never-mailed aliases last in both directions and ties broken by newest created, then by address; Created orders by creation time, ties by address; Address orders by the address ignoring case and accents, with numbers in numeric order, ties by alias id. Reverse flips only the primary key, and choosing a sort resets the direction to its default (features.md, Sort; R66).

#### R27 · Ruling · Step 3 · Active

An alias is in the site group when its site key equals the current tab's; aliases with no site are always in Other, and the site group shows even with no matching aliases, with its empty text (R30). IP addresses and localhost are sites keyed by their full host, and only http and https tabs have a site.

#### R28 · Ruling · Step 3 · Active

Letter tiles take their colour from the site key (R38), and disabled, deleted and no-site tiles use a grey surface with a muted letter instead of white at 45 % opacity, which gave 2.9:1 (R39; design.md, Focus, contrast and targets); a saved site icon, where there is one, replaces the letter (O48, O50). The palette is Claude's pick, flagged for the designer.

#### R29 · Ruling · Step 3 · Amended by R104 and R108

Counts come from the list the popup shows (the cache with pending changes applied, R104), without aliases in Fastmail's pending state (O4): the funnel menu counts each filter, a section header counts its group's aliases under the current filter, ignoring the search and any held row that no longer matches (R108), and Results counts matches ("3 matches"). The search placeholder is "Search N aliases" with N the All count ("Search aliases" when there are none) under the All filter and "Search" under any other, which settled an open item of the handoff (features.md, Empty texts).

#### R30 · Ruling · Step 3 · Active

The empty texts are "No aliases for github.com yet. Create makes one and copies it.", "No disabled aliases for github.com.", "No aliases yet", "No disabled aliases.", "No aliases match “x”." and "No disabled aliases match “x”.", with the filter's own word in place of "disabled"; the Other group's text is R42's. They name Create, not the prototype's "New alias" (features.md, Empty texts).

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

Changing the filter, the sort, the direction or the search releases Just created (features.md, View changes), and only a filter change also collapses the expanded row. Choosing the filter that is already selected does neither (R71).

#### R38 · Ruling · Step 3 · Active

The tile colours are #4338CA, #0E7490, #0F766E, #15803D, #B45309, #BE185D, #A21CAF and #6D28D9, picked by a hash of the site key; each gives at least 5:1 with the white letter, and red is left out because it reads as an error.

#### R39 · Ruling · Step 3 · Active

Disabled, deleted and no-site letter tiles use a #E9ECEF surface with the muted letter colour (5.06:1), replacing white at 45 % opacity (2.9:1; design.md, Focus, contrast and targets). A saved icon on a disabled or deleted row sits on the same grey, in greyscale at 45 % opacity, because the contrast reason applies to the letter, not to a decorative icon (O50).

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

On the grey cards of disabled and deleted rows, the address, the note and the empty-value texts use the muted text colour, because the faint one is below AA on that grey (design.md, Focus, contrast and targets).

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

The step 4 plan was approved by the owner and is implemented.

#### O24 · Owner · Step 4 · Active

The Create panel's default linked domain is the tab's full host less a leading `www.` (login.github.com, not github.com), and the site sent to Fastmail is always `https://<host>`, never the tab's scheme or port. The expanded row can then show the real host (O17), the alias still groups under its registrable domain, and the automatic prefix comes from the grouping key (R72).

#### O25 · Owner · Step 4 · Active

When Create succeeds while a search is active, the search is cleared and the filter kept before the alias is pinned under Just created, because Just created is hidden while searching (R25) and clearing the query the usual way would release it (R36).

#### O26 · Owner · Step 4 · Active

A create's outcome is decided by its response alone: a created answer is success, and a not-created answer, an error status or a method error is a failure; after a timeout or a network error there is no check for a matching new alias and no stored pending record, so the user sees "Couldn’t create the alias. Try again." and can press Create at once, which replaces the handoff's refetch-and-match (architecture.md, Create service). The accepted cost is that a timed-out create that did reach Fastmail can leave a duplicate (P13).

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

The prefix message reads "Letters, numbers and \_ only (max 64)", not the spike's "Lowercase letters…", because capitals are lower-cased as they are typed (O5).

#### R76 · Ruling · Step 4 · Active

Create's disabled reason, given as its tooltip and its hidden description, is "Fix the Fastmail token in settings to create aliases" for a rejected token or missing permission (features.md, Disabled reasons), "Add a Fastmail token in settings to create aliases" when not set up, "Checking the Fastmail token…" while checking, "Fix the address prefix to create" for an invalid prefix and "Enter a valid domain to create" for an invalid domain, the first that applies in that order. A sync error, offline included, does not disable Create; an offline create is an ordinary failure.

#### R77 · Ruling · Step 4 · Active

Only the connection reasons (the token, not set up, checking) grey the chevron, which then ignores presses and hides the panel; an invalid prefix or domain greys only the main button, so the panel stays open to fix it, unlike the prototype. A press on the greyed main button sends nothing, but when the domain is the reason it shows the domain problem.

#### R78 · Ruling · Step 4 · Active

The button reads "Create <prefix>.xxxxx@<domain>" while the prefix is not empty, else "New alias"; the domain is the Domain setting's display value (O2), ".xxxxx" is illustrative (P14), the suffix is white at 85 % on the blue button (design.md, Focus, contrast and targets), and the button's focus ring is ink, because an accent ring on accent is invisible.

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

Panel lines are 34 px tall both as text and as fields, the note placeholder is "Add a note" in both modes, and a validation line adds height under its own line (settles a known issue of the handoff; design.md, Create bar and panel); no test pins the line height and the hand-run screenshots show it (O61).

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

Only a successful create writes the unseen marker (the new alias's id), in the same write as the alias, so a popup never sees one without the other; a failure, or a token cleared or replaced during the request, writes nothing, and the marker is removed by the popup that pins it or when the token is cleared (architecture.md, Storage). A popup pins whatever alias the marker names once it is cached, under Just created and without copying, whether the marker was stored at open or arrives later; the popup that started the create pins and copies from the reply and drops the marker if it still names that alias, and a second create finished while the first is unseen replaces the marker, so only the newest is pinned.

#### R97 · Ruling · Step 4 · Active

The unseen marker has no expiry: it is removed only when a popup pins its alias or when the token is cleared, and a marker naming an alias that is not cached stays and does nothing until the alias arrives.

#### R98 · Ruling · Step 4 · Active

The funnel button also cancels the mouse press that Firefox sends after the pointer press Radix already cancels, because its default moved focus out of the just-opened non-modal menu, which then closed at once, so a mouse click never opened the menu (present since step 3); a click therefore no longer focuses the button first, and focus still returns to it when the menu closes. The list e2e clicks the funnel with real pointer actions in the extension page opened as a tab; a mouse click in the real toolbar popup is not e2e-driven (P10), and the browser tests cannot see this bug (R99).

### Step 4 known gaps

#### P13 · Gap · Step 4 · Partly closed

A timed-out create that reached Fastmail can leave a duplicate, a risk the owner accepted (O26). Still parked: a create that finishes after the popup closed is pinned under Just created on the next open but not copied (O27, R96); under the Last mail sort a never-mailed new alias sits at the bottom of its group; and a create that succeeds at Fastmail while the token is cleared during the request reports failure and caches nothing, although the alias exists. Closed in step 5: the sync's non-atomic window that could drop a new alias from the cache, now covered by the state lock and the generalised merge (R115, O37).

#### P14 · Gap · Step 4 · Parked

The ".xxxxx" in the button label and the panel is illustrative, because the spike saw one address shape (the prefix, a dot and five letters); if Fastmail's suffix differs, the label is wrong by a few characters.

#### P15 · Gap · Step 4 · Open

A real Esc in a Create panel field may close the real toolbar popup before the page sees it, and by the same reasoning so may R70's first Esc in search and the row note editor's Esc (R114): in headless Firefox the key never reached the page and the popup closed, the create e2e reports that probe as a skip, and only a dispatched key event is verified. Open: the owner presses Esc in a panel field, in the search field and in the row note editor once in a headed Firefox, and if the popup closes, R70, R85 and R111 need a ruling.

#### P16 · Gap · Step 4 · Partly closed

Of the step 4 simplification candidates, the create state machine (R100), the shared limits (R101) and the panel line's single disabled state are done (the Create button keeps its separate inert state on purpose), the e2e helpers are shared since R170, and the preview's fake create went with the preview (O57). Still open, skipped for the reasons given: pinning from the unseen marker alone, parked by the owner (P30); the sort chip and the funnel opening one menu by two routes (R98's territory, which the harness cannot see, R99); the create's second session fetch after a 401 (it would change the requests sent); and the first paint waiting for the unseen marker's removal (it would change the first paint, P8).

#### P17 · Gap · UI harness · Open

The funnel menu's "Show" and "Sort by" headings are plain text, and its two radio groups have no accessible name.

## UI test harness decisions and rulings (P4, O18)

Implemented and merged into `main` on 2026-11-11.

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

Browser tests in the harness, on Playwright's patched Firefox, decide keyboard behaviour, focus, accessible wiring, layout stability and what the user sees, never pinning CSS classes, computed styles, pixels or animation internals (O56); they no longer decide the Create state machine, whose transitions are node tests (R100), and they decide nothing that depends on a real pointer sequence, the real toolbar popup or the real Esc, which stay with the real-popup e2e scripts (R163) and the owner's hand checks (P10, P15). No test may be named or commented as if it guards the funnel trigger's pointer sequence (R98), because the harness's click sends no mouse press, and if a later Playwright sends one, probe again before relaxing this rule; UI tests sit beside their component or hook and are named as browser tests, apart from the node tests.

## Step 4 simplification pass rulings (P16)

Implemented and merged into `main` on 2026-11-12.

#### R100 · Ruling · Step 4 simplification · Amended by R164

The Create bar's state is a pure core state machine with node tests that performs no effects: while a create runs it ignores option edits, the domain commit and clear, the panel toggle and starting an edit; a press starts a request only from idle and only when nothing disables Create; success moves to Copied or Created, resets the options to the tab origin seen at the press and closes the panel; a failure returns to idle with a single failure flag, and because the footer is hidden while creating, each new failure shows a fresh alert (R164); and an outcome that arrives outside its phase is ignored. The bar relies on those guards (R174), and the popup hook only runs the effects (the request, the copy, the 1.5 s timer back to idle and the unmount guard), keeps the state in a ref that every event updates at once so two presses in one tick start one request, and feeds a new tab origin to the machine during render, which is safe only while nothing can discard a render (the popup has no Suspense, transitions or error boundaries).

#### R101 · Ruling · Step 4 simplification · Amended by R172

The prefix limit (64 characters), the note limit (200) and the one prefix pattern are defined once, in a core module that imports nothing, and the Create panel uses them, as the row note editor uses the note limit; the prefix message is built from the limit, its text unchanged (R75). The background no longer checks the prefix or the note (R172).

## Step 5 decisions and rulings (row actions)

Planned on 2026-11-12; built, reviewed and merged into `main` on 2026-11-13 (O40). Rulings R117 to R120 and open items P20 and P21 came out of the build.

#### O32 · Owner · Step 5 · Amended by O63

Row actions (switch, note, delete, undo, restore) are optimistic through one change record per alias that only the background writes (the desired patch, the kind of action, pending or failed, and a time), while the alias cache holds confirmed values only. The popup shows each alias as its cached row with its overlay patch applied if it has one, else with its pending record's patch, else as cached (R104), and the overlay holds the merged patch of the alias's latest clicks until the reply to the newest of them arrives (O63, R178). The request and its outcome run in the background and complete with the popup closed, and the design stays simple: one record per alias and no sequence numbers.

#### O33 · Owner · Step 5 · Amended by O60

A pending record found when the background starts belongs to a page that died: after the startup sync it is removed if the cache already holds its desired value (the change landed) and becomes failed otherwise, so it shows as a failure with Retry, as its row's strip or as the failure bar (O60). Nothing is resent automatically.

#### O34 · Owner · Step 5 · Superseded → O60

#### O35 · Owner · Step 5 · Superseded → O37

#### O36 · Owner · Step 5 · Superseded → O39

#### O37 · Owner · Step 5 · Active

Row-action requests run concurrently: each alias has at most one change in flight and one waiting, a new change for an alias with one waiting merges into it (the newer value wins per field and the kind is the newer one's), and different aliases, syncs and creates are independent of one another. One short in-memory lock guards every read-modify-write of the cached aliases and the change records, with no request inside it (R115), and a sync's merge also keeps the current cached row of any alias whose row changed while the sync ran (R79).

#### O38 · Owner · Step 5 · Superseded → O39

#### O39 · Owner · Step 5 · Active

Reduced-motion handling stays, with the existing reduced-motion styles and the create failure's reduced path (R84), and the new motion follows it. The undo window is 6 s for everyone: under reduced motion only the Undo bar's shrinking line is hidden, while its animation still runs and expires the bar, and the pause on hover and keyboard focus is unchanged (R118).

#### O40 · Owner · Step 5 · Active

The step 5 popup-open slowdown (P20), a median of 110 ms with 500 aliases against the 100 ms target, is accepted for now and kept as a future consideration, because it is not slow enough to matter yet; step 5 was merged with it.

### Step 5 rulings

#### R102 · Ruling · Step 5 · Active

The popup does not use React's optimistic-update hook, although the handoff named it (architecture.md, Change service): the optimistic state is a plain pure reducer in core, because the truth arrives through storage changes rather than through the action's promise, and the hook would flash the old value between the reply and the stored record.

#### R103 · Ruling · Step 5 · Amended by R176

Each alias has at most one change record, which only the background writes and always under the state lock (its kind, its patch of the state enabled, disabled or deleted and of the note, pending or failed, and a time); it holds the alias's newest desired state, a change waiting behind the one in flight included, is written before anything is sent, and leaves out only a change already sent under an earlier token (R176). When a change ends and the token is still the one it was sent with, its outcome is one storage write: a success caches the confirmed row if the alias is still cached, a failure leaves the cache as it was, and the record becomes the waiting change's pending record when a change waits for an alias still cached (R116), is marked failed after a failure with nothing waiting, and is removed otherwise; with the token changed nothing of its own outcome is written (a waiting change follows R116), and clearing the token, or saving one that is then accepted or rejected, removes every record.

#### R104 · Ruling · Step 5 · Amended by R178

What the popup shows for an alias is its overlay patch if it has one, else the patch of its pending record, else the cached row; a failed record changes nothing in the row, and the counts, the groups, the filter and the search all use this effective list. The overlay holds per alias the merged patch of its latest clicks, the newest value winning per field, and is cleared only when the reply to the newest of them arrives, so an older click's reply leaves it alone, a switch followed by a note on the same row shows both, and a click that cannot be delivered leaves no change shown and brings back any strip the row had (R178).

#### R105 · Ruling · Step 5 · Amended by R172

A row action reaches the background as a change message (the alias, the kind and the patch), answered when the job that carries it ends, and failures are removed with a dismiss message that touches only failed records; the background checks only that the fields it reads have the right types (R172), and Retry sends the failure's recorded kind and patch as a new change. After a failed change the background starts the ordinary sync and then the reconcile without waiting for them, as after a failed create (R80), so the reply is not held up.

#### R106 · Ruling · Step 5 · Active

The reconcile is pure and runs under the lock at background start (after the startup sync) and after every sync the background runs, a failed change's sync included: it removes a failed record whose patch the cached row already holds and any record whose alias is no longer cached, and at background start only it also removes a pending record whose patch the cache holds and marks the other pending records failed (O33). One rule so covers a timed-out change that did land, a page that died and a change made in Fastmail's web app.

#### R107 · Ruling · Step 5 · Active

Undo (O6): Delete sends a delete and the row shows the Undo bar, remembering in the popup only the state it had (enabled or disabled); Undo sends that state as an undo even while the delete is still waiting or in flight, because an alias's changes keep their order (R116), and the bar goes at once. If the delete fails the row is a normal card again with "Couldn’t delete", if the undo fails it is a Deleted card with "Couldn’t undo", Restore from the Deleted filter sends a restore to enabled, and the bar lives only in the popup that deleted, so after a reopen the alias is simply Deleted (features.md, What survives closing the popup).

#### R108 · Ruling · Step 5 · Amended by R125

Each row the user acts on is held: it stays in the list although it no longer matches the filter or the search, until the view changes (filter, sort or search), the popup closes or its fade ends (R125), and the counts in the funnel menu and the group headers leave held-only rows out, so they update at once (features.md, Held rows and fading). An expired Undo bar releases its row at once.

#### R109 · Ruling · Step 5 · Active

Focus: after Delete on a quiet alias it goes to Undo, after Undo to the row's copy target, after Cancel in the delete question back to Delete, after Delete anyway to Undo and after Restore to the copy target; when an Undo bar expires with focus inside it, focus moves to the next shown row's copy target, else the previous one's, else the search field. A note edit ends as in the Create panel: Enter and Esc return focus to the note button, and blur leaves it where the user moved it.

#### R110 · Ruling · Step 5 · Amended by O67

An alias has received mail when it has a last-mail date, whatever its age: a date in the future or one that does not parse counts as mail, the safe side for the delete question, and only an alias with no last-mail date is quiet.

#### R111 · Ruling · Step 5 · Active

The row note editor is its own small component, not the Create panel's line editor, which cannot tell Esc (cancel) from Enter (save) and is that panel's 34 px line where the row field is 30 px: Enter and blur save, Esc cancels, the text is trimmed, an unchanged note sends nothing, and the field takes at most 200 characters with a counter from 180. Deleted rows show the note as plain text, the note button's accessible name follows R90 ("Edit note: <text>"), and whether a real Esc in the real toolbar popup reaches the field first is unverified (P15).

#### R112 · Ruling · Step 5 · Amended by R118

The undo window is a 6 s animation of the Undo bar's 2 px line whose end expires the bar, so there is one timer in one place; it pauses while the bar is hovered or keyboard focus is inside it (R118), UI tests shorten it, and under reduced motion the line is hidden while the animation and the 6 s window stay (O39).

#### R113 · Ruling · Step 5 · Amended by R177 and R179

A failed row shows a strip with the role of an alert, reading "Couldn’t enable", "Couldn’t disable", "Couldn’t delete", "Couldn’t save note", "Couldn’t restore" or "Couldn’t undo", with a quiet red Retry and an × named "Dismiss message". The strip reads the popup's copy of the failure, whose stored record was removed when it was first shown (R177): the copy is dropped by ×, by the chevron, the copy target or the start of a note edit, by a view change unless the failure bar shows it, by the change landing, by the alias leaving the cache, and by a new request for the row, which hides the strip at once and drops it once the new change is pending; a failure whose alias still has a click waiting for its reply shows only once that reply arrives (R179).

#### R114 · Ruling · Step 5 · Amended by R170 and R171

The row-action e2e is its own script against the fake Fastmail, sharing the e2e helpers (R170), and covers what the harness cannot: real pointer clicks, the update bodies of the switch, Delete, Undo and Restore that the fake receives, a change made with the popup closed before the reply, a failure with Retry, and a burst of clicks on one alias, whose "last click wins" check cannot tell with three alternating clicks; the dead-page wake and a sync overlapping a change are node tests only, and the note edit, its Esc included, is not e2e-driven, its request body being asserted by the client and change-service tests (R171, P15). At the end of step 5 the three e2e scripts failed only the list script's 500-alias timing (R120), every other check passing or being skipped by design, and the counts are in the git history, the current ones in architecture.md (Measurements).

#### R115 · Ruling · Step 5 · Amended by R176

The state lock runs each call after every earlier one has finished, one at a time, and a failure reaches only its own caller; it is created once in the background, shared by every service that writes the cached aliases, the change records or the saved icons (R135), and held only around storage reads and writes, never around a request, and startup does not take it because it runs before any request. Saving and clearing the token take it only around the storage writes of their outcome, never around the token check's requests, so a settle in flight finishes first and a later one finds the token changed and writes nothing of its own outcome, its alias's waiting change going on with the stored token only while a token is stored and the alias is cached, and being dropped with its record otherwise (R116, R176); nothing that holds the lock saves or clears the token, so they cannot deadlock.

#### R116 · Ruling · Step 5 · Amended by R176 and O71

An alias has at most one change in flight and one waiting: a new change for an alias with one waiting merges into it (the state and the note each replaced by the newer value, the kind taken from the newer change) and is answered when the merged change ends, a change in flight is never cancelled, and Delete then Undo before the delete was sent sends only the Undo. When the change in flight ends, the waiting change is sent next, with the token stored at that moment, and it is dropped with its record when there is no token or its alias left the cache; if the change in flight failed and the token is unchanged, the waiting change first takes in the failed change's fields wherever it sets none of its own, so the failed change is sent again with it (R176, O71).

#### R117 · Ruling · Step 5 · Amended by R183

The delete question "This alias has received mail. Delete anyway?" is a visually hidden alert in the expanded footer, because the handoff required the alert (features.md, Keyboard and accessibility) and forbade visible extra warning text (features.md, Delete and Undo): the visible signal is the yellow Last mail line, as in the prototype.

#### R118 · Ruling · Step 5 · Active

The Undo line pauses while the bar is hovered or while an element inside it shows keyboard focus, not for any focus inside it, so a pointer user's bar expires 6 s after the click unless hovered, although R109 moves focus to Undo, and a keyboard user's bar waits until focus leaves it. The handoff's "the line pauses while the pointer or focus is on it" is kept for keyboard focus, whose selector Firefox 140, the minimum, supports.

#### R119 · Ruling · Step 5 · Amended by R178

The build chose these row behaviours. (1) A retried delete shows the Undo bar again while the popup still remembers the state before the delete, because a failed delete does not forget it and the bar shows only while the row is shown as deleted, and after a reopen a Retry of the failed delete gives a plain Deleted card (features.md, What survives closing the popup); (2) a request in flight hides the row's strip, and one that cannot be delivered brings it back (R178); (3) an open delete question is closed by the switch, Restore, Retry, a note save, the chevron, the copy target or the start of a note edit on any row, and a Delete on another row closes it or, when that alias has recent mail, moves it there, while Undo, the strip's × and an Undo bar expiring leave it open; (4) the row keeps its expanded state through the Undo bar, so after Undo an expanded row comes back expanded and a row still shown after its bar expired un-undone is an expanded Deleted card; (5) the Undo bar is as tall as the collapsed card less its borders, not the prototype's about 40 px, so the list does not jump (features.md, Delete and Undo), and its colours use the nearest tokens rather than the prototype's one-off greys.

#### R120 · Ruling · Step 5 · Active

Step 5 made the popup open slower, and the plan reported it instead of fixing it (O23): with 500 aliases against the 100 ms target, step 5 was slower than step 4 in every interleaved pair and missed the target, the cause is not profiled, and the owner accepted it for now (O40, P20); the figures are in the git history, the current ones in architecture.md (Measurements).

### Step 5 known gaps

#### P18 · Gap · Step 5 · Partly closed

Of step 5's known limits as designed, the first three are closed: the failure bar for a row that is not shown, Show, the fade and the handoff's reopen rule (features.md, The failure bar) came with step 6 (R123, R124, R125), a failure is now shown once and does not come back after a reopen (O60, R177), and a change waiting behind a long request is in its alias's record from the start (R176). Still parked: sync consistency rests on the rule that a cached row that changed during a sync was touched by a change (O37), so a change whose patch equals the cached value is a harmless no-op, and a timed-out change that landed after the sync's read is repaired by the failure sync and the reconcile (R106).

#### P19 · Gap · Step 5 · Open

The live account has confirmed only deleted to enabled and the rejection of enabled to pending (architecture.md, Fastmail API); enable, disable, delete and clearing a note through Fastmail's update are unverified against live Fastmail. Open: the owner's live check should include one switch, one note edit (clearing it too), one delete and one restore.

#### P20 · Gap · Step 5 · Parked

Step 5 made the popup open with 500 aliases slower than step 4, for a cause that is not profiled, which took it over the 100 ms target (R120); the owner accepted it for now (O40), step 6 added no time that could be told from noise (R134), and step 7's open time is P25. Parked as a future consideration: profile the row render when the open time starts to matter, or virtualise the list, which O23 ruled out for now; the figures are in the git history, the current ones in architecture.md (Measurements).

#### P21 · Gap · Step 5 · Partly closed

Of the known limits of the row wiring (R119), (a), focus stranded on the page body when a delete fails while focus is on Undo, is closed by step 6 (O42, R127). Still parked (O42): (b) a remembered pre-delete state shows an unexpected Undo bar if a failed delete, a timeout for example, landed after all, parked because the fix would conflict with R119 (1); and (c) a failed change's strip is lost once a later change for the same alias is pending (R177), parked because the fix would need several records per alias, against O32.

## Step 6 decisions and rulings (failure bar, row fade, seen-handshake)

Planned on 2026-11-13; built, reviewed and merged into `main` on 2026-11-13. Rulings R129 to R134 and open items P22 and P23 came out of the build; the owner asked O41 and O42 one at a time, and O43 to O45 are the owner's review of the plan. The seen-handshake was replaced in simplification batches 12 and 13 (O60).

#### O41 · Owner · Step 6 · Superseded → O60

#### O42 · Owner · Step 6 · Active

Of the three row-wiring limits in P21, step 6 fixes only (a), the focus stranded on the page body after a delete fails while focus is on Undo; (b), a stale Undo bar when a failed delete lands later, and (c), a failed change's strip lost to a later change for the same alias, stay parked, because (b) conflicts with R119 (1), where Retry of a failed delete shows the Undo bar again, and (c) needs several records per alias, against O32.

#### O43 · Owner · Step 6 · Superseded → O60

#### O44 · Owner · Step 6 · Active

The e2e has no check that waits for a step 6 timer (the row fade and the failure bar's 9 s; the seen dwell went with O60): those are UI tests with shortened tokens, because tests must not take an excessive time.

#### O45 · Owner · Step 6 · Superseded → O60

### Step 6 rulings

#### R121 · Ruling · Step 6 · Superseded → O60

#### R122 · Ruling · Step 6 · Superseded → O60

#### R123 · Ruling · Step 6 · Amended by R177 and O76

The failure bar lists the popup's failure copies (R177) whose alias is still cached, with no request in flight, that were in no bar the user closed or that ran out, and whose row is not rendered (in a collapsed group, filtered or searched out, or Deleted under All; a row scrolled out of view shows its strip instead), oldest first: one reads "<failure text> <the address's local part>", for example "Couldn’t disable github.x7p2q", and several read "N changes didn’t save". It is an alert above the footer, in the list view only, at least 30 px tall in the danger colours, whose whole line is one Show button with an eye icon and the title "Fastmail didn’t accept the change. Show it to try again.", beside an × named "Dismiss message"; it fades over 9 s at full strength for 88 % of the time, pointer movement or any key press in the popup restarts the fade (O76), keyboard focus inside holds it, reduced motion turns the fade into a blink after the same 9 s (O39), and a changed set of failures, or a return from Settings, shows a new bar with a fresh timer.

#### R124 · Ruling · Step 6 · Amended by R177

Show acts on the oldest failure the bar lists: it sets the filter to All, clears the search, opens both groups, collapses the expanded row, releases Just created, the Undo bars and an open delete question, holds only the target row and outlines it with the prototype's 45 % accent ring until the row is used or the view changes, scrolls it the shortest way into view at once, and focuses its strip's Retry (its copy target if it has none), because the bar unmounts under a keyboard user's focus. It is not a view change, so no failure copy is dropped, and the failures still listed give a new bar.

#### R125 · Ruling · Step 6 · Amended by R129

A held row is leaving unless it matches both the filter and, while searching, the query (in the groups view the pinned Just created row never is, while in search results a held Just created row is an ordinary row, R129), and a leaving row with no strip, Undo bar or open delete question fades: from the moment it stops matching, a request in flight included, it holds full strength for 40 % of 2.4 s and then fades out, pointer movement over it restarts the fade but a resting pointer does not, keyboard focus inside holds it, and the end releases it from held, first moving focus to a neighbour if focus was inside it (R109). A failure stops the fade because the strip shows, dismissing the strip of a row that no longer matches lets it fade, reduced motion turns the fade into a blink after 1.5 s (O39), and an expired Undo bar still releases its row at once (R108).

#### R126 · Ruling · Step 6 · Amended by O44 and R171

Step 6's real-popup checks are groups added to the row-action e2e script instead of a new script, and only fast ones (O44): a failure made with the popup closed shows the bar on the next open, whose Show and the row's Retry work, and × closes the bar so that neither it nor the strip comes back after a reopen. The seen and unseen reopen checks went with the seen-handshake (R171); the checks passed at the end of step 6, and the counts are in the git history, the current ones in architecture.md (Measurements).

#### R127 · Ruling · Step 6 · Active

When a row stops showing its Undo bar while it stays in the list and focus is on the page body or nowhere, focus goes to the row's copy target, while focus on another element is left alone; this closes P21 (a). The popup open time and the sizes were measured and reported at the end of step 6, not fixed (O40), in R134.

#### R128 · Ruling · Step 6 · Superseded → O60

#### R129 · Ruling · Step 6 · Active

In search results a held Just created row is an ordinary row: the results have no Just created group, so a held row is leaving unless it matches both the filter and the query and may fade like any other, and R125's "Just created never" holds only for the groups view, where the pinned row is never leaving.

#### R130 · Ruling · Step 6 · Superseded → O60

#### R131 · Ruling · Step 6 · Superseded → O60

#### R132 · Ruling · Step 6 · Active

R127's rule also applies when an Undo bar expires while its row stays in the list and focus is on the page body, and then pulls focus to that row's copy target. Step 6 judged the case unreachable, since a row whose bar expired leaves the list (R108), and added no code for it, but a row can stay shown after its bar expires, the pinned Just created row for example.

#### R133 · Ruling · Step 6 · Active

Step 6 added design tokens for the failure bar's least height (30 px, design.md, Failure strip and failure bar), the ring of the row Show brought into view (the prototype's 2 px accent ring at 45 %, R124) and, for reduced motion (O39), the row fade's and the failure bar's 0.01 s blink and the row fade's 1.5 s delay, mirroring the create failure's reduced tokens, while the bar's reduced delay is its own 9 s.

#### R134 · Ruling · Step 6 · Active

Step 6's sizes and popup open time are reported, not fixed (O40, R127): the bundle grew slightly, and with 500 aliases the open time could not be told from step 5's within the run-to-run noise and was at or over the 100 ms target in every run (P20); the figures are in the git history, the current ones in architecture.md (Measurements).

### Step 6 open items

#### P22 · Gap · Step 6 · Open

The token e2e aborted once in step 6 without finding the Settings status element, for a cause not found: the selector was not stale, two later runs on the final build passed, so the abort was not shown to be a step 6 regression, and the guess was that a fixed 2 s sleep missed a slow first open. Those checks are now a group of the create e2e that waits for the status instead of sleeping (R170); still open: if the abort recurs, keep the error text.

#### P23 · Gap · Step 6 · Parked

The row fade and the failure bar's 9 s have no check in the real popup (O44), only UI tests with shortened tokens, and the row fade's restart on pointer movement has no test since O61; the e2e also infers a failure recorded while the popup is closed from the fake's answer plus a short wait, because storage cannot be read then. Parked: a timed e2e check if the owner wants one (O44 ruled the cost out for step 6).

#### P24 · Gap · Step 6 · Closed

Of the limits of the failure bar found in step 6's final review, all three are resolved: (b), a seen strip repainting for a frame after a quick view change, and (c), a seen mark landing on a retried record, by R177, since the seen-handshake is gone; and (a), × leaving keyboard focus on the page body, by R188.

## Step 7 decisions and rulings (saved site icons)

Planned on 2026-11-16; built, reviewed and merged into `main` on 2026-11-16. Owner decisions O46 to O52 were asked one at a time on 2026-11-16; rulings R135 to R143 are Claude's, made while planning. R144 to R155 came out of the build and its reviews; O53 and R156 to R161 came out of the final whole-branch review and its fix wave; where one amends a planning ruling, the planning ruling's status names it.

#### O46 · Owner · Step 7 · Active

The background rasterises and writes saved icons: the popup sends the tab's site key, which it computes because the public-suffix library is popup-only (R94), with the tab's icon, and the background checks both (R136), rasterises the icon on a canvas in the event page outside the lock and writes it under the state lock that clearing the token also takes (R115). Claude recommended this over the popup doing the work, which would put canvas work on the popup thread and race the token's clearing without the lock.

#### O47 · Owner · Step 7 · Active

An icon is saved only for a site the user has an alias for: on open only when the cached list has an alias that is not pending with the tab's site key, after a create in the open popup only when the new alias's site key is the tab's, and never for a site that already has a saved icon (O53). This departs from the handoff (architecture.md, Icon service), which would save an icon for every site the popup is opened on, so that storage stays bounded by the alias list and no record of visited sites builds up.

#### O48 · Owner · Step 7 · Active

A saved icon fills the tile, 28 px in a row and 18 px in the site header, clipped to the tile's rounded corners (7 and 5 px) on white; Claude had recommended a 16 px icon centred on a white bordered tile, and the owner chose the fill. The prototype has no icon state, so this is a departure for the designer.

#### O49 · Owner · Step 7 · Active

An icon is stored as a square whose side is its source's larger natural side, never upscaled and capped at 64 px, and an SVG source is drawn at 64 px (R137). Claude recommended this over always 32 px, which leaves an SVG soft in a filled tile, and always 64 px, which upscales raster bytes for no detail.

#### O50 · Owner · Step 7 · Active

A saved icon on a disabled or deleted row is drawn in greyscale at 45 % opacity on the grey surface of R39, the prototype's own tile treatment, because R39's contrast reason applies to the letter, not to a decorative icon.

#### O51 · Owner · Step 7 · Active

Clearing the token keeps the saved icons, which record the account they belong to and are removed when a token for a different Fastmail account is accepted, with no manual control (R139 has the whole wipe rule). Claude had recommended removing them with the token, because their keys are the sites the user has aliases on; the cost carried is that after a clear the extension's storage still names those sites.

#### O52 · Owner · Step 7 · Active

A tab icon that is not a `data:` URL is ignored: nothing is fetched, shown or stored, and the letter tile stays. This departs from the handoff's fallback of showing it unsaved for the current site (architecture.md, Tab icon under activeTab), which Firefox 159 never reached and which would make the popup request the site.

#### O53 · Owner · Step 7 · Active

First seen wins: an icon is saved only for a site that has no saved icon, so opening the popup or creating an alias on a site that has one sends nothing, and the background also writes nothing when the stored icons belong to the connected account and already hold a usable icon for the site (R156). It was asked after the final review found that sites whose favicon changes between visits were saved again on nearly every open; the cost carried is that a variant or an old logo captured first stays until the icons are wiped (R139).

### Step 7 rulings

#### R135 · Ruling · Step 7 · Active

The saved icons are one stored value, the account they belong to and a map from site key to a PNG `data:` URL, written only by the background under the shared state lock (R115); absent means no icons, and there are no timestamps and no eviction, so a site whose aliases are all gone keeps its icon until the icons are wiped (R139).

#### R136 · Ruling · Step 7 · Active

The icon message is checked strictly, because its data comes from a web page (R172): it has exactly its type, the site key and the icon; the key is at most 253 characters of dot-separated lower-case labels of letters, digits and inner hyphens, so an IPv6 key never matches and gets no icon; and the icon is a string of at most 262 144 characters that starts `data:` with one of these MIME types, matched case-insensitively and with parameters allowed: PNG, JPEG, GIF, WebP, BMP, `image/x-icon`, `image/vnd.microsoft.icon` or SVG. Anything else is dropped before any decode, and the icon service checks the key and the icon again.

#### R137 · Ruling · Step 7 · Amended by R148

The background decodes the icon as an image in the event page, never parsing or inserting it as markup, so an SVG runs no script and loads no resource, and the rasteriser itself refuses, before loading it, any source that fails R136's icon rule (R148). With a 2 s decode timeout, an SVG is drawn at 64 px and a raster at its larger natural side capped at 64 px, contained and centred on a square canvas, and a decode failure, a timeout, a raster with no usable size, a fully transparent result or a result that is not a PNG `data:` URL of at most 16 384 characters gives no icon, and nothing is written.

#### R138 · Ruling · Step 7 · Amended by R153 and R156

The icon service rasterises outside the lock and then, under it, writes nothing when the stored connection has no account or an empty one, replaces a stored value that is malformed or belongs to another account by a map of this one site, writes nothing when the site already has a usable icon (O53, R156), and otherwise adds the site's icon. A key or icon that fails its check, or a failed rasterise, writes nothing, so the stored icon stays.

#### R139 · Ruling · Step 7 · Amended by R153 and R159

When a token is accepted, or a sync's result is written, the same locked section first removes the saved icons if they are stored and do not belong to the session's account, a malformed value included, before it writes the new list; it does not read them when the stored connection already names that account (R159). Clearing the token and a token that is rejected or cannot be verified keep the icons, and a schema change removes them with the cache.

#### R140 · Ruling · Step 7 · Amended by R150, R154 and R156

Once the popup's first view has rendered, it sends the tab's site key and icon to the background, fire and forget and at most once per open, when the tab has a site with no saved icon (R156), its icon is a `data:` URL and the cached list has an alias that is not pending with the tab's site key, checking again whenever the tab, the cached list or the saved icons change until it has sent (R150). After a successful create in the open popup it sends when nothing was sent yet in this open, the tab's icon is a `data:` URL, the new alias's site key is the tab's and that site has no saved icon; the key sent is always the tab's, never the create's edited domain.

#### R141 · Ruling · Step 7 · Amended by R154, R157 and R158

The saved icons are the first stored value the popup reads (R157) and are part of the first-paint gate, so a row never paints its letter and then swaps to the icon; on each change the popup keeps only the entries whose key has the site-key shape and whose value is a PNG `data:` URL of at most 16 384 characters (R154), each row gets only its own site's icon (R158), and the site header looks its icon up by site key. One shared tile draws the row and header tiles: a decorative icon fills it on white and cannot be dragged, a muted one follows O50, only an icon tile clips (R157), and an icon that fails to decode falls back to the letter until a different icon arrives (R154).

#### R142 · Ruling · Step 7 · Active

The no-site "@" tile never shows an icon, because it has no site key to look up.

#### R143 · Ruling · Step 7 · Superseded → O57

#### R144 · Ruling · Step 7 · Active

One parser reads the lower-cased MIME type of a `data:` URL, or none, and both the icon source check (R136) and the rasteriser's SVG test use it, so there are not two parsers; it is a controller ruling made while step 7 was built.

#### R145 · Ruling · Step 7 · Amended by R158

While step 7 was built, the list first passed every row an empty icon map and the site header no icon, so that one task compiled and was tested apart from the next, which wired in the stored icons; each row now gets only its own site's icon (R158).

#### R146 · Ruling · Step 7 · Active

Every subagent of step 7 ran on Sonnet, the final whole-branch review and its fix wave included, as the owner asked, against the skill's advice to use the most capable model for the final review. No fix round went past round 2, and the final review's three Important findings, with O53 and the minors, made one fix wave (R156 to R161).

#### R147 · Ruling · Step 7 · Active

The test that an SVG's script never runs must be able to fail: it watches the page for any added node while the rasteriser decodes an SVG that carries a script, and checks that a global the script would set stays unset in the page and its parent. Step 7's review found that the first version could not fail whatever the rasteriser did, rated it Important and had it fixed.

#### R148 · Ruling · Step 7 · Active

Step 7's rasteriser review minors were folded into one round: tests of a non-square SVG, drawn contained and centred at 64 px with transparent bands, and of an ICO giving a PNG; the decode and its timer inside the error handling; and the rasteriser refusing a source that fails the icon rule before it loads it, whatever its callers checked, which amends R137.

#### R149 · Ruling · Step 7 · Active

Test icons for the tile tests are real PNGs drawn on a canvas, so they decode, and the row and tile tests that read the image wait until it has loaded, because an icon that fails to decode makes the tile fall back to its letter at a random moment. Step 7's first fixtures were truncated PNGs, and the review rated a test that still read one Important.

#### R150 · Ruling · Step 7 · Active

The open-time icon check is not one-shot: it runs again whenever the tab, the cached list or the saved icons change until one save has been sent in this open, so a first open on a site whose alias arrives with the first sync still saves the icon, and nothing is sent twice (R140). A first build made it one-shot, and the review restored the brief.

#### R151 · Ruling · Step 7 · Active

The icon trigger's review minors were folded into one round: the guard that sends at most once per open, negative tests that wait for a settle point in the popup instead of a timer and expect exactly one send, and a test that a create after an open-time send sends nothing more.

#### R152 · Ruling · Step 7 · Active

The list e2e's 14-alias open runs on a site with aliases and so saves an icon, which the timing group removes before it seeds 500 aliases, so the 500-alias open time is measured with no icons and compares with step 6. The step 7 build's 500-alias first-paint figures, taken before this, carried the icon and do not compare.

#### R153 · Ruling · Step 7 · Amended by R159

The icon service and the account wipe share one shape check of the stored icons, a non-empty account and an object of sites whose entries are checked where they are used. The icon service writes nothing without a connected account, rasterises outside the lock and replaces a malformed or other-account value by the one site, and an accepted token or a written sync result removes stored icons that are malformed or another account's unless the stored connection already names the session's account (R159); clearing the token and a token that is rejected or cannot be verified keep them, and a schema change removes them.

#### R154 · Ruling · Step 7 · Active

The popup checks the saved icons where it reads them, keeping an entry only when its key has the site-key shape and its value is a PNG `data:` URL of at most 16 384 characters, and works this out again only when the stored value changes; the row and header share one tile, which tries again when a different icon arrives after one failed to decode; and the open-time save waits until the popup's first view has rendered. The preview platform's icon seeding went with the preview (O57).

#### R155 · Ruling · Step 7 · Active

Step 7's sizes and popup open time are reported, not fixed (O40): with 500 aliases and no icons its open time could not be told from step 6's within the run-to-run spread, with 300 saved icons it was about 19 ms slower again, and every run was over the 100 ms target (P20, P25). It added no dependency and no permission, and the figures are in the git history, the current ones in architecture.md (Measurements).

#### R156 · Ruling · Step 7 · Active

First seen wins (O53): the popup sends no save for a site that already has a usable saved icon, before it looks at any alias, on open and after a create; the background, under the lock, writes nothing when the stored icons belong to the connected account and hold a usable icon for the site, while an unusable entry, another account's icons and a malformed value are still replaced. The background still rasterises before that check, so a save for a site with an icon would cost one decode, but the popup no longer sends one.

#### R157 · Ruling · Step 7 · Active

Two cheap open-time fixes of the step 7 fix wave stay: only a tile that shows an icon clips, and the saved icons are the first value the popup reads, because they are the largest. Lazy image loading was tried and left out, because it gave no open-time gain and a row scrolling into view could paint a blank tile first; which of the two fixes closed the earlier gap is not known, and the figures are in the git history, the current ones in architecture.md (Measurements).

#### R158 · Ruling · Step 7 · Active

A write of one site's icon re-renders only that site's rows: the list works out each row's site key once and passes the row only its own icon, while the site header's tile still takes its icon from the map, and a UI test counts row renders to show it.

#### R159 · Ruling · Step 7 · Active

The account wipe (R139) first reads the stored connection under the lock and reads nothing more when it already names the session's account, because icons are written only for the connected account; when the stored connection names another account or none (after a clear or an unverifiable token, or with no stored connection), it reads the icons and removes another account's or a malformed value as before. The cost carried is that a malformed value under the connected account stays until the account changes, while the icon service replaces it at the next save.

#### R160 · Ruling · Step 7 · Active

The first-paint icon test releases the saved icons' read only after the six other gating reads have finished (the connection, the aliases, the change records, the address domain, the sort preference and the unseen-create marker), so the icons alone hold the paint, and another test pins that the saved icons are the first value the popup reads.

#### R161 · Ruling · Step 7 · Active

Two findings of step 7's final review stay as documented limits. Nothing bounds an icon's pixel dimensions before the decode, since the size caps bound its bytes, not its decoded area, a low risk because Firefox re-encodes a tab's favicon before reporting it; and on a site with a `data:` icon, no saved icon and no alias, the open-time check scans the site keys of the cached aliases that are not pending, again whenever the tab, the cached list or the saved icons change, which matters less since a site with a saved icon is skipped first (R156).

### Step 7 open items

#### P25 · Gap · Step 7 · Open

With 500 aliases, step 7's popup open time could not be told from step 6's when no icons are saved and was about 19 ms slower with 300 saved icons, every run over the 100 ms target (R155); it is reported, not fixed (O40, P20). Open: if it starts to matter, the plan's remedies are a smaller cap or a key per site, and virtualising the list, which O23 ruled out for now; the figures are in the git history, the current ones in architecture.md (Measurements).

#### P26 · Gap · Step 7 · Open

That Firefox reports a tab's icon as a `data:` URL is observed, not documented (architecture.md, Tab icon under activeTab, and Firefox 159 in the e2e, for a page with a favicon file and one with an SVG icon link); if a later Firefox reports `https:` URLs, every tile stays a letter (O52) with no error. Open: rerun the icon e2e after a Firefox update.

#### P27 · Gap · Step 7 · Open

Firefox's resist-fingerprinting setting may randomise canvas readback in an extension page, which would store an icon of noise; this is not verified, because the e2e checks the stored PNG's prefix and size, not its pixels. Open: check with the setting on if anyone reports noisy icons.

#### P28 · Gap · Step 7 · Closed

Two step 6 UI tests that waited on the wall clock failed once each under load while step 7 was built and passed on rerun; batch 12 deleted both with the seen-handshake (R177).

#### P29 · Gap · Step 7 · Partly closed

Of step 7's e2e limits, the icons groups' dependence on their order and the PNG helpers copied into two scripts are closed by R170: each icons group writes its own starting state and the helpers are shared. Still open: the check that a site with no alias gets no icon proves the absence with an awaited save for another key, which orders the popup's own save before the check in practice but not strictly, and the create e2e's check that opening on a site with no alias saves nothing is a read at one moment.

## Simplification analysis decisions (2026-11-16)

The analysis and each batch's plan are in the git history. Batches 1 to 10 were merged into `main` on 2026-11-16, batch 11 was empty, and batches 12 and 13 were merged on 2026-11-17; batch 14's blocks are in the last section.

#### O54 · Owner · Simplification · Active

The simplification pass keeps user-visible behaviour: a candidate that changes behaviour is listed separately for discussion and enters the work order only if the owner picks it. Abstractions stay where they pay their way, for example the platform interface for a future PWA shell, and the goal is code the owner can read and understand.

#### O55 · Owner · Simplification · Active

The steps 5 and 6 row-action pipeline may be rewritten provided its guarantees stay tested: token isolation, the host check, the first-paint gate, decode races, lock ordering, writing a pending change before sending it and the reconcile on wake.

#### O56 · Owner · Simplification · Active

Each behaviour is tested once, at the cheapest layer that can see it: core logic in node tests as tables; browser tests for wiring and what the user sees, never re-driving a core reducer or pinning CSS classes, computed styles, pixels or animation internals; and e2e only for what needs the real browser (the real popup, real pointer input, real request bodies, storage across a close, the clipboard, lock ordering under real clicks). Guarantee tests are tagged and listed in the simplification analysis, and the target is tests no larger than production.

#### O57 · Owner · Simplification · Active

The preview platform, the sample-data page used when the popup opened as a plain page, was not used and is deleted with its tests, the plain-page branch of the popup's entry and the app's preview-only inputs; screenshots for visual checks come from the e2e popup. This supersedes the step 2 plan's preview page and R15, R51 and R143.

#### R162 · Ruling · Simplification · Active

The decisions log holds one block per ID, never a table, because the formatter pads table columns; the batch 1 conversion from tables changed no word, which a checker confirmed against the previous commit, and the index that later rewrote the text is R180.

#### R163 · Ruling · Simplification · Amended by O77

The spike code is deleted and the e2e scripts live in `e2e/`, where R99's real-popup checks now run, while the spike report, now in the git history with its facts in `docs/architecture.md`, stays as the evidence the rulings cite (O77). The spike's raw logs were git-ignored, so deleting them lost the only copy, and the report's results are the record.

#### R164 · Ruling · Simplification · Active

The create failure is a single flag with no sequence number, which amends R100's state shape: the failure footer is not rendered while a create runs, so each new failure mounts a fresh alert whose fade starts again without a key.

#### R165 · Ruling · Simplification · Active

The preview platform is deleted (O57) with the popup's plain-page branch and the app's preview-only inputs, so the popup opened as a plain page fails for want of the extension API; nothing that ships opens it.

#### O58 · Owner · Simplification · Amended by O65 and O77

A ruling is short, at most three sentences of behaviour, with implementation detail in the commit message or the plan, and an amending ruling also rewrites the amended block, its status and its sentence restated as the amended rule, in the same commit (O65). A step plan stays under about 150 lines and is deleted on merge, git history keeping it (O77); the rule applies from simplification batch 4, and batch 14 condensed the older blocks into this index (R180).

#### O59 · Owner · Simplification · Active

Simplification batches 4 to 11 were approved to go ahead without a stop between them, each planned, built on its own branch, reviewed and merged into `main` once its review was clean and the suites passed, and work stopped before batch 12, the row-action rewrite, for the owner.

#### O60 · Owner · Simplification · Active

A failed change counts as seen once it is shown: a failure of a cached alias, one recorded while the popup was closed included, shows while the list is up, never in Settings, as its row's strip or, when its row is not rendered in the current view, as the failure bar (a rendered row scrolled out of sight counts as shown), and a failure whose alias still has a click waiting for its reply waits for that reply (R179). Within one popup a failure is copied only once (R177), and the popup asks the background to remove the stored record as soon as it shows it, without waiting for an answer, so a later open does not show it again once that removal has reached the background; there is no on-screen dwell time and no separate seen message, and this replaced the seen-handshake of O41, O43, O45, R121, R122, R128, R130 and R131 in batches 12 and 13.

#### P30 · Gap · Simplification · Parked

Four small behaviour changes from the simplification analysis are parked by the owner for a later decision and are in no work order: dropping the tab origin a create remembers at the press (B2), one done phase for the create (B3), pinning a new alias from the unseen marker only (B4, P16's first candidate) and dropping the current tab query's 500 ms timeout (B6).

#### R166 · Ruling · Simplification · Active

Browser tests that repeated a core test, or pinned CSS classes, computed styles, pixels or animation internals, are deleted (O56, O61). Those kept for hook logic that no core test reaches include the delete question and Undo bar wiring, the guard against two presses in one tick, the domain gate, the guard that sends no icon for an edited domain and the Create bar's hidden panel when its chevron is disabled.

#### O61 · Owner · Simplification · Active

A test stays only if it checks something the user notices or a named guarantee, no other layer checks it, a likely change could break it, and it is cheap and not timing-sensitive. O56 has no exceptions, so the row fade's restart, the yellow Last mail line and the create line's height lost their pinned tests, and the e2e screenshots cover the create line in its text and field modes.

#### R167 · Ruling · Simplification · Active

The deleted browser tests of the delete question (recent mail asks first, Delete anyway and Cancel, a switch closes the question) are covered by the rows reducer's core tests, which since batch 12 cover every event that closes or keeps the question, and by the kept list and focus tests of the row actions hook.

#### P31 · Gap · Simplification · Closed

The App test that Show scrolls the row into view and focuses its Retry failed under load about one run in five and passed on rerun, like the P28 tests; batch 12 deleted it.

#### R168 · Ruling · Simplification · Active

Node tests share one set of fixtures and use tables for repeated cases, and the constant wording tables, a wall-clock performance test and the read-count pins are deleted (O61). The change, rows, notice and queue tests waited for the batch 12 rewrite, which deleted the notice and queue modules.

#### P32 · Gap · Simplification · Open

On startup with a token but no stored connection, the background records the sync error but asks for no sync of its own unless the schema changed or a pending change record needs one, whereas a stuck checking state with a token asks for one. A test pins the current behaviour; whether startup should sync here is the owner's call.

#### R169 · Ruling · Simplification · Active

Since batch 12 every row failure text has a core test, while no core test pins the create machine's start state, an accepted gap because a failure flag in the start state would show the red create failure on open, which use would reveal at once.

#### R170 · Ruling · Simplification · Active

The e2e scripts share one helper module, keep only the groups that need a real browser and wait for a condition wherever one can be polled, keeping fixed waits only for an absence, the real Undo window, a failure or a created alias that the background writes while the popup is closed, a short pause after each keystroke and short pauses around opening a page; the timing measurements run only on request (O61). Each icons group writes its own starting state, which closes that part of P29.

#### R171 · Ruling · Simplification · Active

Three e2e checks are gone with no e2e replacement: the note edit's request body, which the client and change-service tests assert; a real Esc in a tab, which reaches the same handler the browser tests drive; and the token's real 401 from Fastmail, which the fake answers, so no e2e run contacts Fastmail. The seen and unseen reopen checks went with the seen-handshake (O60), and a typed domain reaching the request is covered in parts by the create options and create hook tests.

#### P33 · Gap · Simplification · Open

The e2e create group once raised a 30 s WebDriver timeout and passed on rerun, and the same was seen once in the actions e2e's bar-close group during a probe run. Still open: the cause is not known.

#### R172 · Ruling · Simplification · Active

Messages are checked only for their type and the fields each handler reads, because only this extension's pages can send them, and the create reply only for a success carrying an alias; the two exceptions are the create message's domain check (O62) and the icon message's strict check, because its data comes from a web page (R136). Contents are otherwise trusted from core and the UI, so the background does not check the note's 200-character limit, which the note fields keep, and this amends R81, R94, R101 and R105.

#### O62 · Owner · Simplification · Active

A create whose linked domain is the tab's own host but not a legal host name still fails locally with no request, because the background keeps one check of every create's domain: it refuses any domain that is not exactly `https://` followed by an IP address or a host whose labels all have a legal shape, so an underscore or a trailing dot fails (R89). The check is on label shape only, so a single-label tab host such as "intranet" passes it and is sent to Fastmail; whether it should fail locally is P34.

#### R173 · Ruling · Simplification · Active

The session fetch with its retry after a 401, the JMAP request plumbing, which also checks that the reply answers the method called, and the connection status texts each live in one place, and the requests sent are unchanged. The sort-preference and saved-icons hooks stay separate, and the helper that starts the failure sync keeps the only test of R95.

#### R174 · Ruling · Simplification · Active

The Create bar takes the create hook's model as one input and relies on the state machine's guards (R100). Moving the row's wording to core and listing its footer buttons were dropped, because both made the code longer.

#### R175 · Ruling · Simplification · Active

Repeated CSS for the quiet icon button, the quiet text button, truncation and icon cells is shared once as utility classes, and the batch's popup screenshots were identical before and after. Tokens used in one file stay in the tokens file (tokens, not magic numbers), so the token move was dropped, and the footer's spinner keeps its own 0.9 s while the create spinner keeps its token.

#### O63 · Owner · Simplification · Active

The row-action rewrite keeps a minimal popup overlay: each alias holds the merged patch of its latest clicks until the reply to the newest of them arrives (R178), so every click toggles from what the row shows, however fast the clicks come. The latency gate passed, a click reaching the stored record in a median 7 ms, but without the overlay a second click before the record arrives would ask for the same state again, so Claude recommended keeping it and the owner agreed; the gate's figures are in the git history, the current ones in architecture.md (Measurements).

#### R176 · Ruling · Simplification · Amended by O71

An alias's change record holds its newest desired state, a change waiting behind the one in flight included, and is written before anything is sent; it leaves out only a change already sent under an earlier token. When the running change ends, the waiting change is sent next, with the token stored at that moment, and it is dropped with its record when no token is stored or its alias left the cache. If the running change failed and the token is unchanged, the waiting change first takes in the failed change's fields wherever it sets none of its own, and the record holds that merge, still pending, so nothing the failed change asked for drops out (O71).

#### R177 · Ruling · Simplification · Amended by R179

While the list is up, never in Settings, the popup copies each failed record of a cached alias once and asks the background at once to remove the stored record; the strip, the failure bar and Retry read the copy, which is dropped by the strip's ×, the chevron, the copy target or the start of a note edit on its row, by a view change unless the bar shows it, by the change landing, by the alias leaving the cache and once a newer change for the alias is pending, and a failure whose bar was closed or ran out does not return to the bar. A failure whose alias still has a click waiting for its reply is copied only once that reply arrives (R179), a failure whose row is not rendered (in a collapsed group, filtered or searched out, or Deleted under All) gets the bar, and a row scrolled out of view counts as shown.

#### R178 · Ruling · Simplification · Active

The minimal overlay holds per alias the merged patch of its latest clicks, the newest value winning per field, and is cleared only when the reply to the newest of them arrives, so a click that cannot be delivered leaves no change shown and brings back any strip the row had.

#### R179 · Ruling · Simplification · Active

A failure whose alias still has a click waiting for its reply in the popup is not copied, shown or removed from storage until that reply arrives, the row showing the click meanwhile; then the alias's failed record, if it still has one, shows as its strip or the bar, and a popup closed in that window shows it on the next open if it is still there.

## Simplification batch 14 (the index)

#### O64 · Owner · Simplification · Superseded → O77

#### O65 · Owner · Simplification · Active

An amending ruling also rewrites the amended block: its status, and its sentence restated as the amended rule, in the same commit. This amends O58's rule that an amendment changed only the amended block's heading (2026-11-17).

#### O66 · Owner · Simplification · Superseded → O77

#### R180 · Ruling · Simplification · Amended by O77

The decisions log is an index of current rules, one block per ID with kind, step and status and its amendments folded in; the full text as it stood before the index, and the measurement logs, are in the git history.

#### R181 · Ruling · Simplification · Active

Where the earlier full text and the code disagreed and no later block explained it, the index states what the code does; no behaviour changed. The IDs so corrected are O11, O17, O60, O62, R14, R26, R29, R30, R31, R34, R35, R39, R57, R61, R64, R72, R73, R76, R77, R80, R84, R85, R89, R91, R94, R95, R101, R103, R106, R113, R115, R119, R125, R129, R132, R141, R149, R150, R154, R161, R170, R176, R179, P22 and P32.

#### P34 · Gap · Simplification · Open

O62 keeps a local check for a tab host that is not a legal host name, but the background refuses only a malformed label shape, so a single-label tab host (for example "intranet") is sent to Fastmail. The owner decides between a dot rule in the background check (a code change) and restating O62.

#### P35 · Gap · Simplification · Closed

A running change that failed while another change waited for the same alias left no failed record, so it was dropped unseen; O71 sends it again merged into the waiting change, and a failed merge leaves a failed record with its strip. P21 (c), a failed change's strip replaced by a later change for the same alias, stays parked (O42).

#### P36 · Gap · Simplification · Open

A popup opened while an alias still has a pending change from an earlier popup puts only its own clicks in the alias's overlay, and the overlay wins over the pending record for the whole alias (R104). So while those clicks are in the overlay, a field that only the earlier change set shows its cached value: a note edit made while an earlier popup's switch is still running shows the switch as it was until the switch ends. Whether the row should show the earlier change's fields meanwhile: owner to decide.

#### R182 · Ruling · Simplification · Superseded → O77

## Owner review of the built popup (2026-11-18)

#### O67 · Owner · Owner review · Active

Delete asks first (the yellow Last mail line, then Cancel and Delete anyway) for every alias that has ever received mail, not only for mail in the last 7 days; an alias that never received mail goes straight to the Undo bar. This replaces the seven-day rule of the handoff (features.md, Delete and Undo).

#### R183 · Ruling · Owner review · Active

The delete question's hidden alert reads "This alias has received mail. Delete anyway?", because "Still getting mail" is untrue for an alias whose last mail is old (O67).

#### O68 · Owner · Owner review · Active

When a sync ends, the sync icon finishes its current turn instead of stopping at once.

#### R184 · Ruling · Owner review · Active

Until that turn ends the sync button still reads "Syncing…" and does nothing when clicked, and the green "Synced just now" of the handoff (features.md, The footer) starts when the spin stops and lasts 2.5 s (O68). Under reduced motion the icon does not spin, so the result shows at once.

#### O69 · Owner · Owner review · Active

The Settings footer's sync status is a working sync button, like the list footer's, instead of the prototype's static text.

#### R185 · Ruling · Owner review · Active

The Settings sync button keeps the neutral grey "Synced …", "Last synced …" or "Not synced yet" text whatever went wrong, because the status row above it names the problem, and it spins and turns green like the list footer's (R184). It does nothing while no token is set up or a token is being checked, because a sync does nothing then.

#### O70 · Owner · Owner review · Active

The popup is 440 px wide instead of the handoff's 380 px (design.md, Popup layout), so a typical Fastmail address (about 33 characters) shows in full on its row; a longer one still ends in an ellipsis with the full address in the tooltip (R32).

## Ship review (2026-12-19)

The owner's rulings on the 2026-12-02 review before the first AMO submission (in the git history), asked one at a time. The public listing of another Fastmail alias add-on served as a reference for AMO practice.

#### O71 · Owner · Ship review · Active

When an alias's running change fails while another change for the same alias waits, and the token has not changed, the failed change is merged into the waiting one (the waiting change's values win where both set a field) and the merge is sent, so the failed change's intent is never dropped unseen. If the merge fails as well, the alias's record is failed with the merge, so its strip and Retry carry both changes. This amends R176 and R116 and closes P35.

#### O72 · Owner · Ship review · Active

The manifest declares, as required data, exactly what leaves the browser for Fastmail: the API token (authentication information) and, on each create, the current site's domain (browsing activity). Personally identifying information is not declared, because the extension never sends the user's contact details; the account address only comes back from Fastmail.

#### O73 · Owner · Ship review · Active

The extension ID is `masked-email-fastmail@bljp`: the name-at-string form Mozilla recommends, with the brand last so it does not read as Fastmail's own, and with no domain or name of the owner's in it.

#### O74 · Owner · Ship review · Active

Version 1 is listed for desktop Firefox only, so the manifest declares no Firefox for Android support, because the popup has never run there and whether it gets the current site on Android is unverified. Android may follow in a later version after a run on a device; the extra lint warning about the Android minimum version is expected.

#### P37 · Gap · Ship review · Partly closed

The first AMO submission's listing material is written: privacy policy, summary, description, category, "requires payment" flag and reviewer notes. Still open are uploading the screenshots and the submission itself. The licence is decided (O75).

#### O75 · Owner · Ship review · Amended by O85

The add-on is licensed under MIT, with the copyright held under the owner's GitHub name, the same name as the git history's author.

#### O76 · Owner · Ship review · Active

Any key press in the popup restarts the failure bar's fade, as pointer movement does, so a keyboard user tabbing towards the bar keeps it until they reach it; keyboard focus inside it still holds it. This amends R123 and the handoff's fade rule (features.md, The failure bar), and answers the review's finding that the bar faded before a keyboard user could reach it.

#### O77 · Owner · Ship review · Active

The source is published as a public GitHub repo, which is the AMO listing's homepage and support link. Before it is published, redundant files leave the tree: the design tool's prototype export, the archive, the stale plans, the spike folder once its facts are moved, and locally installed agent skills.

#### O78 · Owner · Ship review · Active

The documentation is a short README (what the add-on is, install, build from source, development, licence) and three concise documents for design, features and architecture, the last holding the measured Fastmail API and event-page facts; this index stays as the exact rules and their reasons. Once written, these documents replace the handoff as the spec, and a ruling that changes behaviour updates the matching document in the same commit.

#### O79 · Owner · Ship review · Amended by O84

The history is rewritten just before the repo is published and after a backup: the prototype export leaves every commit, every author and committer becomes the owner's GitHub identity (name and noreply address), and the co-author trailers and local paths are stripped. The repo is published from the owner's own GitHub account, under the owner's name.

#### R186 · Ruling · Ship review · Active

A failed change merged into the waiting one (O71) keeps its own kind while any of its fields survive the merge, so a failed merge's strip names the change that failed first; when the waiting change replaces every field it set, the merge takes the waiting change's kind.

#### R187 · Ruling · Ship review · Active

Opening the popup also starts a sync when any change is still pending, however fresh the list, so a background that stopped mid-request wakes and settles it.

#### R188 · Ruling · Ship review · Active

When the failure bar closes while focus is inside it, focus moves to the Settings gear, the one footer control present in every footer state. Any key press in the popup also restarts the bar's fade, like pointer movement (O76).

#### R189 · Ruling · Ship review · Active

The footer's sync error tooltip names no cause, because Settings' status is the only place a problem is described (features.md, Settings); Settings words an HTTP error Fastmail returned as "Fastmail returned an error (HTTP n)". A sync refused because of an untrusted API address drops the stored session, so the next retry fetches a fresh one.

#### R190 · Ruling · Ship review · Active

The sources zip holds only an allowlist of the files a reviewer needs to rebuild the add-on, so untracked or local files can never ship.

#### R191 · Ruling · Ship review · Amended by R195

Each section of the three documents ends with a line naming the decision blocks that govern it, so a ruling finds its passage by ID. The line names an open or parked gap only where the section states that shortfall as one.

#### R192 · Ruling · Ship review · Active

The sort chip is the rounded chip the owner reviewed in the built popup, not a pill. This amends R23.

#### R193 · Ruling · Ship review · Active

A 403 from Fastmail, like a 401, counts as a rejected token, because a token without Masked Email access must be replaced.

#### R194 · Ruling · Ship review · Active

A request Fastmail redirects to another origin loses its token, because the browser's default redirect handling is kept.

#### P38 · Gap · Ship review · Parked

The search field's and Settings' input borders at rest fall short of the 3:1 contrast the design requires for field boundaries. The owner parked it until after the first release (O80).

#### P39 · Gap · Ship review · Closed

The filter chip's × was smaller than the small-target size; it now has a hit area of that size, resolved by O81.

#### P40 · Gap · Ship review · Parked

At a large minimum font size, text overflows the fixed-height rows and spills over their borders, and a site group's name can disappear from its header. Parked: not needed for v1 (ship review).

#### P41 · Gap · Ship review · Parked

The popup is blank until every row is in the page, about one and a half seconds (median) at 5,000 aliases, longer under load. Parked: not needed for v1 (ship review).

#### P42 · Gap · Ship review · Parked

A rate-limit answer's requested wait is never read, so the open popup retries every 30 s and each failed change starts a failure sync. Parked: not needed for v1 (ship review).

#### P43 · Gap · Ship review · Parked

Two UI tests race real timers and fail under load, against the rule that tests are not timing-sensitive. Parked: not needed for v1 (ship review).

#### P44 · Gap · Ship review · Parked

A sync's status write can overwrite Checking with a sync error while a token check runs, a sibling of P1. Parked: not needed for v1 (ship review).

#### P45 · Gap · Ship review · Parked

Two failed changes at once can start two failure syncs, because the check that no sync is running and the start of one are not atomic. Parked: not needed for v1 (ship review).

#### P46 · Gap · Ship review · Parked

After a schema change and a failed startup sync, pending change records outlive the page, because reconcile returns early when no list is cached. Parked: not needed for v1 (ship review).

#### P47 · Gap · Ship review · Parked

If storage fails when a change settles, the waiting change is never sent and its pending record stays for the page's life. Parked: not needed for v1 (ship review).

#### P48 · Gap · Ship review · Parked

The window that marks a sync as running is shorter than a sync of three requests in a row, so a second sync can start under the first. Parked: not needed for v1 (ship review).

#### P49 · Gap · Ship review · Parked

A sync started from the Token error footer shows a red "Syncing…" beside it for up to one spin turn. Parked: not needed for v1 (ship review).

#### P50 · Gap · Ship review · Parked

Settings keeps the previous account address beside Invalid token when a token is rejected. Parked: not needed for v1 (ship review).

#### O80 · Owner · Ship review · Active

The search field's and Settings' lighter resting borders ship in the first release. P38 is parked until after it.

#### O81 · Owner · Ship review · Active

The filter chip's × gets a hit area of the small-target size other small buttons use, with the visible × unchanged. This closes P39.

#### O82 · Owner · Ship review · Active

The first AMO upload is version 0.1.0, not 1.0, because the add-on has not yet been run against live Fastmail beyond the spike and known gaps are parked.

#### O83 · Owner · Ship review · Active

The public repository is named after the extension ID and lives on the owner's own GitHub account, as O79 decided; it is the listing's homepage and support site, and the privacy policy points to it.

#### R195 · Ruling · Ship review · Active

A section's Rules line names an open or parked gap only where the section states that shortfall as one, so the line stays a list of rules and a stated shortfall is still findable by its ID. This amends R191.

#### R196 · Ruling · Ship review · Active

The architecture document may state a fact the coding agent's instructions also state when a maintainer needs it, but never copies their process or policy text, because the documents are for people and the instructions are for the agent.

#### O84 · Owner · Ship review · Active

Every commit's author and committer is the owner's GitHub identity, the same as the owner's global git setting, and the repository sets no identity of its own; a second rewrite replaces the handle the first one kept. The extension ID keeps its handle (O73), because it carries no name of the owner's. This amends O79.

#### O85 · Owner · Ship review · Active

The licence's copyright holder is the owner's GitHub name, the same as the commit author, so the repository carries one identity. This amends O75.
