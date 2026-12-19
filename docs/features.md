# Features

This document describes what the add-on shows and does, view by view: the alias list, the row actions, the create flow, the failure states, sync, Settings, the keyboard and what survives closing the popup. It gives exact user-facing wording only where a rule fixes it. Looks are in `design.md` and internals in `architecture.md`. `docs/decisions.md` holds each rule's exact wording and its reason; the IDs at the end of each section name the rules that govern it.

## Overview

Masked Email for Fastmail is a Firefox toolbar popup, 440 px wide and 600 px tall. It creates Fastmail Masked Email aliases for the site in the current tab, copies the new address, and lists, searches, switches on and off, annotates and deletes the account's aliases. Aliases in Fastmail's pending state (made by other clients) are hidden from the list and from every count. Aliases made in Fastmail's own interface have no site.

The list view, top to bottom: the Create bar; the search field with the filter chip and the funnel menu; the scrolling list; the failure bar when there is one; the footer with the sync status on the left and the Settings gear on the right.

Rules: O3, O4, O70

## Opening the popup

- With no token set up, the popup opens on Settings with the token field open. Otherwise it opens on the list.
- The list paints from the stored data at once and waits only for what it needs to paint once, including the current tab's site (at most 500 ms). If the tab query fails or is slow, the page counts as having no site for that open.
- If the list has never been synced, is more than 60 seconds old, or any change is still pending, opening starts a sync. Nothing syncs when nothing is set up or a sync is already running.
- Failures recorded while the popup was closed and an alias created while it was closed appear as described under Failures and Creating an alias.
- Only `http` and `https` tabs have a site; IP addresses and `localhost` are sites keyed by their full host.

Rules: R2, R6, R27, R50, R68, R187

## The list

### Sections

- **Just created** holds the one alias created most recently in this open. It has no count and no sort chip.
- **The site group** is titled with the current site's registrable domain (`login.github.com` is `github.com`) and shows even with no aliases. Subdomains group with their parent, and platform subdomains such as `a.github.io` and `b.github.io` group together.
- **Other aliases** holds the rest, including every alias with no site. On a page with no site it is titled **All aliases**.
- **Results** replaces the groups while the search field has text, and counts matches ("3 matches").
- The site group and Other are collapsible; the whole title row is one toggle. Collapse state lasts for the current open.
- A group header counts for the current filter ("3 aliases", "1 alias"), ignoring the search and any held row (see Row actions). The sort chip sits on the first sorted header: the site group, else Other or All aliases, else Results.

### Empty texts

The site group with no aliases reads "No aliases for github.com yet. Create makes one and copies it." Under a filter it reads, for example, "No disabled aliases for github.com." Other reads "No other aliases." (with a site group) or "No aliases yet" (without), with the filter's word inserted ("No other disabled aliases."). Results read "No aliases match “x”." ("No disabled aliases match “x”." under a filter) When the Just created alias is on the current site, the site group counts it and shows no empty text.

### What a row shows

- A tile: the site's saved icon, else the first letter or digit of the site's registrable domain, upper-case (a host with no registrable domain uses itself). Aliases with no site show "@" and never an icon.
- The address on one line (an ellipsis when long). The row's tooltip is the full address, with the full note on a second line.
- Under it the note, and at the right of that line a mail icon with the age of the last mail in short form: `today`, `2d`, `3w`, `6mo`, `1y`, or `—` for an alias that never received mail (tooltip "No mail yet"). The age's tooltip reads "Last mail 3 days ago" and the exact date and time ("12 Mar 2025, 14:05").
- The switch, and a chevron that expands the row. A deleted row shows a "Deleted" badge instead of the switch.

An expanded row (one at a time) adds: the editable note, the alias's own host without a leading `www.` or "No site", "Last mail …" or "No mail yet", a status line ("Disabled · mail goes to Trash" or "Deleted · mail bounces"), and a footer with "Created …" and Delete (Restore on a deleted row). Hovering "Last mail …" or "Created …" shows the exact date and time. Search matches are highlighted in the note.

### Relative time

Words are used on expanded lines, tooltips and the footer, lower-cased after "Last mail", "Created" and "Synced": "Just now" under a minute, "12 min ago", "3 hours ago" ("1 hour ago"), "Yesterday" (1 day), "2 days ago", "3 weeks ago" (7 to 29 days), then the date, "12 Mar 2025", from 30 days. Boundaries are elapsed time, not calendar days, and a future time reads as now.

Rules: O3, O17, O19, O20, R22, R26, R27, R29, R30, R31, R32, R40, R42, R44, R45, R46, R57, R69, R142

## Search, filter and sort

### Search

- Search matches the address, the site's host and the note within the current filter, ignoring case; the query is trimmed. Matches highlight in the note only.
- The placeholder reads "Search N aliases" under All ("Search aliases" with none) and "Search" under any other filter.
- While a search is set, Just created is hidden and its alias shows in Results if it matches. A × clears the text; an empty, unfocused field shows a `/` hint.

### Filter

- Values: All (active and disabled, the default), Active, Disabled, Deleted. The filter resets to All on every open.
- A filter other than All shows as a chip at the start of the field (its word while the field is empty). × ("Clear <Filter> filter") or Backspace in the empty field clears it.
- Typing `:` at the start of the field lists the commands `:active`, `:disabled`, `:deleted` and, only while a filter is set, `:all`, each with its count and a description ("Active aliases", "Disabled aliases", "Deleted aliases · mail bounces"). Arrow keys move with wrap-around, Enter or Tab accepts, Esc closes. Accepting a command sets the filter and clears the field. Command text is never a search; leaving command mode drops it.

### Funnel menu

One menu with Show (All, Active, Disabled, each with a count), Deleted with its count, Sort by (Last mail, Created, Address) and a Reverse order item that shows the current direction and keeps the menu open. Choosing a filter or sort closes it. The sort chip opens and closes the same menu. The menu does not explain Disabled or Deleted; the expanded row and `:deleted` do.

### Sort

- Last mail orders by the last mail, never-mailed aliases always last in both directions; ties go to the newest created, then the address. Created orders by creation time (an unreadable time counts as the oldest), ties by address. Address orders by address, ignoring case and accents, numbers in numeric order. Reverse order flips only the main key.
- Directions are "Newest first"/"Oldest first" (Last mail, Created) and "A–Z"/"Z–A" (Address). The chip reads "Last mail · newest" or "Address · A–Z", with a tooltip such as "Sorted by last mail, newest first. Click to change." ("Sorted by date created, newest first. Click to change." for Created); the chip's accessible name is its visible text
- Choosing a sort, even the current one, resets the direction to its default. Sort and direction persist across opens; a stored sort with an invalid field falls back to the default as a whole.

### View changes

Changing the filter, sort, direction or search releases Just created, held rows and Undo bars and drops failure copies except those the failure bar shows. Only a filter change also collapses the expanded row. Choosing the filter already set changes nothing.

Rules: R24, R25, R26, R29, R34, R36, R43, R53, R54, R62, R66, R67, R71, O19, O22

## Row actions

Actions apply at once and revert in place if Fastmail rejects them. The background sends them, so they complete when the popup closes.

- **Switch.** Enables or disables; the tooltip reads "Active · click to disable" or "Disabled · click to enable".
- **Note.** The expanded row's note becomes a field on click. Enter or leaving saves, Esc cancels, the text is trimmed, an unchanged note sends nothing, and the field takes at most 200 characters with a counter from 180. An empty note reads "Add a note"; a deleted row shows its note as plain text ("No note").
- **Copy.** Clicking the row (address, note line or mail age) copies the address. For 1.5 seconds a green "✓ Copied" replaces the note, so the address keeps its width. A refused copy shows a red "Couldn’t copy" for 3 seconds; there is no fallback.
- **Restore.** On a deleted row (Deleted filter), Restore sets the alias to enabled. Mail to a deleted alias bounces.

### Delete and Undo

- An alias has received mail when it has a last-mail date, whatever its age; a date in the future or one that cannot be read counts as mail, so only an alias with no last-mail date is quiet.
- An alias that never received mail goes straight to the Undo bar: "<address> deleted" and an Undo button, with a line that shrinks over 6 seconds, after which the row leaves the list (under the Deleted filter it stays as a Deleted card). The line pauses while the pointer is on the bar or keyboard focus is inside it. Under reduced motion the line is hidden and the 6 seconds stay.
- An alias that has ever received mail asks first: the "Last mail …" line turns yellow and the footer becomes Cancel and Delete anyway. A screen reader hears "This alias has received mail. Delete anyway?". The question opens its row expanded. The switch, Restore, Retry, a note save, the chevron, the copy target or starting a note edit on any row closes it; Delete on another row moves it there or closes it; Undo, a strip’s × and an expiring Undo bar leave it open.
- Undo returns the alias to its state before the delete, enabled or disabled, even while the delete is in flight. The row keeps its expanded state through the Undo bar, and a row still shown after its bar expired (the pinned Just created row) is an expanded Deleted card.
- The Undo bar exists only in the popup that deleted; after a reopen the alias is in the Deleted filter. A failed delete gives a normal card with a strip; Retry shows the Undo bar again only in the same popup.

### Held rows and fading

A row you change stays in the list when it no longer matches the filter or search, and the counts update at once. Such a row holds for about 1 second, then fades out over about 1.4 seconds; pointer movement over it restarts the fade, keyboard focus inside holds it, and a row with a strip, an Undo bar or an open question does not fade (dismissing the strip lets it fade). Under reduced motion the fade is a blink after a short delay. When a held row's fade ends while focus is inside it, focus moves to a neighbouring row first. In search results a held Just created row is an ordinary row and may fade like any other. A held row is released when the view changes, the popup closes, the fade ends or its Undo bar expires.

### Quick successions

Each click toggles from what the row shows, however fast. An alias has at most one change in flight and one waiting; a newer change merges into the waiting one and the latest value wins, and a delete followed by Undo before the delete was sent sends only the Undo. A note edit made while an earlier popup's switch is still running shows the cached switch value until that switch ends (a known limitation, P36).

### Focus

After Delete on a quiet alias focus goes to Undo; after Undo or Restore, to the row's copy target; after Cancel, to Delete; after Delete anyway, to Undo. When an Undo bar expires with focus inside it, focus moves to the next row's copy target, else the previous one's, else the search field. Enter or Esc in a note edit returns focus to the note button.

Rules: O6, O20, O37, O39, O63, O67, R32, R33, R46, R104, R107, R108, R109, R110, R111, R112, R116, R117, R118, R119, R125, R127, R129, R132, R178, R183, P36

## Creating an alias

### The Create bar

A split button. The main part reads "Create github.xxxxx@fastmail.com" (the automatic prefix, an illustrative ".xxxxx@" and the Domain setting) or "New alias" when there is no prefix (an IP address gives none). The chevron opens the options panel. One press creates an enabled alias, copies its address and pins it under Just created.

- While the request runs the button shows "Creating…". On success it reads "Copied" with a check for 1.5 seconds, the options reset and the panel closes. If the copy fails the alias is still pinned, its row shows "Couldn’t copy" and the button reads "Created".
- The new alias is pinned at the top and the list scrolls to it. It stays until another is created, the view changes or the popup reopens. A successful create clears an active search and keeps the filter.
- A create is decided by Fastmail's answer alone. On failure a red footer on the bar reads "Couldn’t create the alias. Try again.", keeps the options and fades out after about 6 seconds (under reduced motion it does not fade and goes after 5 seconds); press Create again. A create that timed out but reached Fastmail can leave a duplicate. After a failed create the background also starts a sync, so a rejected token turns the footer to a token error and greys Create. A create refused locally (see below) sends no request and starts no sync.
- If the popup closes before the create finishes, the alias is pinned on the next open and not copied.

### Disabled reasons

Create is greyed, with a tooltip that is also its accessible description, for the first of:

1. "Fix the Fastmail token in settings to create aliases" (token rejected or no permission)
2. "Add a Fastmail token in settings to create aliases" (not set up)
3. "Checking the Fastmail token…"
4. "Fix the address prefix to create"
5. "Enter a valid domain to create"

Only the first three also grey the chevron and hide the panel; an invalid prefix or domain greys the main button only, so the panel stays open to fix it. Pressing the greyed button for a domain problem shows it. A sync error, offline included, does not disable Create on its own; a rejected token found by a sync does.

### The options panel

Three lines of plain text that become fields on click; Enter, Esc or leaving puts them back, and Enter or Esc returns focus to the line's button.

- **Address prefix.** Defaults to the registrable domain's first label with everything outside a–z, 0–9 and `_` removed (whitespace included), at most 64 characters (`login.github.com` gives `github`). It follows the domain until you edit it, then stays even if the domain is cleared. Empty reads "Fastmail picks the address". Capitals are lower-cased as you type. A bad prefix shows "Letters, numbers and _ only (max 64)".
- **Note.** Optional, at most 200 characters, placeholder "Add a note".
- **Linked domain.** Defaults to the tab's host without `www.`, with a × to clear it for no site ("No site · type a domain"). When the field ends, text is trimmed, lower-cased, stripped of `www.` and converted to punycode; text with `/ : ? # @` is reduced to its host and a grey line reads "Trimmed to the site’s domain" (hidden while typing). A bad domain, shown after the field ends or on a press of Create, reads "Enter a domain like example.com". Valid: empty, the tab's own host, a legal host with a dot, `localhost`, or an IP address.
- While a create runs the lines and the × are inert. Until you edit an option or commit the domain, the options follow the tab once it is read.

The alias is sent enabled, with the site as `https://<host>` only when a domain is set, and the note and prefix only when not empty. A tab host that is not a legal host name (an underscore, a trailing dot) fails locally with the failure footer. A single-label tab host is still sent to Fastmail; whether it should fail locally is undecided (P34).

Rules: O2, O3, O5, O24, O25, O26, O27, O62, R72, R73, R74, R75, R76, R77, R78, R80, R82, R83, R84, R85, R86, R87, R88, R89, R91, R96, R97, P34

## Failures

### The row's failure strip

A failed switch, delete, note edit, restore or undo reverts in place and gives the row a red strip reading "Couldn’t enable", "Couldn’t disable", "Couldn’t delete", "Couldn’t save note", "Couldn’t restore" or "Couldn’t undo", with Retry and a × named "Dismiss message". The strip goes when you dismiss it, retry, use the row (chevron, copy, start a note edit, change it again), change the view (unless the failure bar shows it), clear the token, or the alias leaves the list. A request in flight hides the strip; a click that cannot be delivered brings it back.

When a change fails while another waits for the same alias, the two are merged and sent again. If that fails too, one strip carries both; it names the first failed change while any of its fields survive the merge, otherwise the waiting change.

### The failure bar

When the failed row is not rendered (filtered or searched out, in a collapsed group, or Deleted under All), a red alert bar sits above the footer in the list view only: "Couldn’t disable github.x7p2q" (the address's local part), or "N changes didn’t save" for several. The whole line is a Show button (tooltip "Fastmail didn’t accept the change. Show it to try again."); a × closes it. A row scrolled out of view but rendered shows its strip and no bar.

- Show clears the search, sets the filter to All, opens both groups, collapses the expanded row, releases Just created, every Undo bar and any open delete question, outlines the oldest failed row until it is used or the view changes, scrolls it into view and focuses its Retry (its copy target if it has no strip). It is not a view change, so no failure is dropped.
- The bar fades over 9 seconds, at full strength for the first 88 %. Pointer movement over it or any key press in the popup restarts the fade; keyboard focus inside holds it; under reduced motion the fade is a blink after the same 9 seconds.
- A closed or faded bar does not return for the same failures. A changed set of failures, or a return from Settings, shows a new bar with a fresh timer. Closing the bar with focus inside it moves focus to the Settings gear.

### Shown once

A failure is shown once: the popup copies a failed record when the list shows it and asks the background to remove the stored record. A failure recorded while the popup was closed appears on the next open and does not return after that. Failures are never shown in Settings. A failure whose alias still has a click waiting for its reply waits for that reply. After a reopen, Retry of a failed delete gives a plain Deleted card.

Sync and token failures show in the footer and in Settings.

Rules: O33, O60, O71, O76, R103, R104, R106, R113, R119, R123, R124, R177, R178, R179, R186, R188

## Sync and connection

### The footer

A sync button (circular-arrow icon and text) and the Settings gear (tooltip "Settings").

| State              | Text                                                                    | Click                                     |
| ------------------ | ----------------------------------------------------------------------- | ----------------------------------------- |
| Connected          | "Synced 2 hours ago"                                                    | refresh from Fastmail                     |
| Syncing            | "Syncing…"                                                              | nothing                                   |
| Sync error         | "Sync error · last synced 2 hours ago" or "Sync error · not synced yet" | retry now                                 |
| Token error        | a red "Token error" link beside the icon                                | the icon retries; the link opens Settings |
| Checking the token | "Checking token…"                                                       | opens Settings                            |
| Not set up         | "Not synced yet"                                                        | opens Settings                            |

- After a sync the user started succeeds, the icon finishes its current turn, then turns green and the text reads "Synced just now" for 2.5 seconds. Until the turn ends the button reads "Syncing…" and ignores presses. Under reduced motion the icon does not spin and the result shows at once.
- The sync error tooltip names no cause: "Couldn’t sync with Fastmail. Showing the saved list from 2 hours ago. It retries by itself; click to retry now." (without the saved-list sentence when never synced). The saved list stays usable.
- The token error tooltip reads "Fastmail rejected the token or it can’t manage Masked Email. Click to open settings and see which."

### Syncing

- A sync runs on open when the list is stale and when the user presses a sync button. While the popup is open and shows a sync error, it retries every 30 seconds; nothing retries while it is closed.
- A sync with no token set up resets the status to Not set up only from Connected, Checking or Sync error; a rejected-token error stays until it is fixed.
- A sync does not flicker a changed row back: pending changes apply over the fresh list.

Rules: R3, R4, R5, R9, R10, R11, R16, R18, R106, R184, R187, R189, O68, O69

## Settings

Settings opens from the footer gear, the Token error link, a click on the Not set up or Checking footer, and automatically when nothing is set up. It has a back arrow ("Back to aliases") and a sync button in its footer. One card holds four rows.

1. **Account.** The Fastmail account address, or "Not verified" until a token is accepted.
2. **Token.** With nothing submitted the field is open, with a show or hide control and, once text is typed, "Clear typed token". Enter or leaving the field with text in it sends the token for checking, with no confirm button and no minimum length; moving to the field's own buttons does not submit. From then on, also after a reopen, the row shows fixed dots with a × ("Clear token"), whether the check is running, passed or failed; a rejected token's dots are red. Only × clears the token and any error, sets Status to "Not set up" and brings the open field back; there is no undo. Esc in the open field discards typed text. The saved token is never shown again. The field asks the browser not to autofill, but Firefox ignores that on password fields, so its password manager may offer to save the token.
3. **Status**, the only place a problem is described: Connected (green), Checking token… and Not set up (grey), Couldn’t sync (amber, with a Retry button), Invalid token and No Masked Email permissions (red). An error status’s tooltip names the cause in plain words, with the HTTP status when Fastmail returned one: "Fastmail returned HTTP 401", "Fastmail returned an error (HTTP 500)", "Couldn’t reach Fastmail", "Fastmail didn’t respond in time", "This token can’t manage Masked Email".
4. **Domain.** The domain in the Create button's address preview, `fastmail.com` by default; display only, because Fastmail chooses the domain of a new address. Enter or leaving saves, Esc cancels. An empty entry resets to `fastmail.com`; an invalid one is discarded.

A "How to set up" list follows: open Fastmail › Privacy & Security, create an API token with Masked Email access only, paste it into Token, and optionally choose your own domain in Fastmail › Users & Sharing › Team settings and enter it as Domain.

The Settings sync button shows neutral text ("Synced …", "Last synced …" or "Not synced yet") whatever went wrong, and does nothing while no token is set up or one is being checked.

A token Fastmail rejects is discarded and the cached list stays. A token that cannot be checked (Fastmail unreachable or slow) is kept so a later sync can use it. Clearing the token also clears the cached list and every stored failure; saved site icons stay until a token for a different account is accepted. The sort preference and Domain survive.

Rules: O2, O11, O12, O69, R2, R5, R8, R13, R16, R18, R19, R185, R189

## Keyboard and accessibility

- `/` focuses the search field from anywhere in the list view (not in Settings), unless a text field or open menu has focus or Ctrl, Alt or Meta is held. Esc in the search field leaves it; a second Esc closes the popup. Whether a real Esc reaches the page before the toolbar popup closes is not yet confirmed in a headed Firefox (P15).
- Esc ends an edit in the Create panel, the row note, the Domain field and the token field. In Settings a spare Esc goes back to the list and focus returns to the footer's gear. Entering Settings focuses its Back button.
- Enter commits a field. The funnel menu returns focus to the control that opened it on Esc or a choice, and leaves focus where you put it after a click elsewhere.
- Each row has one copy target covering the card ("Copy <address>"). The switch is a real switch ("Disable alias"/"Enable alias"); the chevron and collapsible headers report whether they are expanded ("github.com, 3 aliases"). Panel line buttons are named "<action>: <visible text>" ("Edit note: Receipts").
- A retry after a sync error keeps the sync error as the footer's announced state while it runs, so the alert is not announced again.
- Busy or inert buttons (sync, a creating Create button, panel lines) stay focusable and report as disabled to assistive technology.
- Announcements come from persistent hidden status and alert regions, so a changing relative time is never re-announced: the footer (fixed text per state), copy results ("Copied <address>", "Couldn’t copy") and Create ("Creating alias…"). Failure strips, the failure bar, the create failure footer and the delete question are alerts.
- Colour is never the only signal: the switch has position and border, sync states have text, the yellow line has the words "Last mail".
- Reduced motion replaces the row fade, failure bar fade, create failure fade and sync spin with short delays or none.

Rules: R10, R11, R18, R34, R35, R41, R55, R56, R62, R64, R70, R85, R87, R90, R109, R111, R118, R127, R188, O39, P15

## What survives closing the popup

Stored and shown again: the token (never echoed), the cached list and saved site icons, the last sync time and connection status, the sort and direction, the Domain setting, failed changes not yet shown, and the marker of an alias created while the popup was closed (pinned under Just created on the next open, not copied).

Reset on every open: the filter, search text, expanded row, collapsed groups, scroll position, Just created, held and fading rows, Undo bars and the failure bar's timer. After a reopen a deleted alias is in the Deleted filter and Restore works.

A failed change whose value the list already holds after a sync (for example set in Fastmail's own app) disappears. Changes in flight continue in the background after the popup closes. If the background stops mid-request, its next start settles each pending change: it is dropped if the list already holds its value, otherwise it becomes a failed change with Retry. Nothing is resent automatically and a create is never retried. After a browser restart or an update the stored data persists. When the stored data's version changes, the cached list, saved icons, session and connection status are discarded (never the token) and the list syncs again; with a token, the footer reads "Sync error · not synced yet" until that sync ends.

Rules: O7, O33, R6, R17, R24, R96, R97, R106, R177, R187

## Site icons

A tile shows a letter until the add-on has seen the site's icon. When the popup opens on a site the user has an alias for (or creates an alias there), the browser's own icon for that tab is saved for that site, once; the first icon seen is kept. Only icons the browser reports as `data:` images are used; nothing is fetched from any site and no icon service is contacted. A saved icon fills the tile and is greyed on disabled and deleted rows; an icon that fails to load falls back to the letter. Aliases for sites never visited keep their letter tile.

Rules: O46, O47, O49, O50, O51, O52, O53, R135, R140, R141, R142, R150, R154, R156, R157, R158
