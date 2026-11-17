# Fastmail Masked Email, Firefox extension: design handoff

Status: design is settled for the popup, create flow, row details, delete/undo, error handling, sort/filter and Settings. Three usability fixes from the design critique are not yet applied to the prototypes (see section 12). Nothing in the repo has been built yet.

Design canvas: https://claude.ai/code/artifact/e153ee48-fef6-4411-85c7-1d05110870b2

## 1. How to use this document

The canvas holds working prototypes written in the design tool's own component format (`*.dc.html`). They are a visual and behavioural reference, not production code: do not copy their markup or script into the extension. Rebuild the UI in the stack you choose, matching the layout, tokens, copy and behaviour below. Where this document and a prototype disagree, this document wins; flag the conflict so the prototype can be updated.

The canvas has five boards and five shared components:

| Board / component                                 | What it shows                                                                                                                                                                                                  |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Main (1 · Popup, interactive)                     | The whole popup, with Tweaks for page (github.com / site with no aliases / no site), Connection (OK / Sync failed / Token needs fixing) and Fastmail (Working / Changes fail). Best way to feel the behaviour. |
| Empty (2)                                         | The popup with no aliases for this site, and with no aliases at all.                                                                                                                                           |
| Connect (3 · Settings, interactive)               | Settings page with Tweaks for status and token-check result.                                                                                                                                                   |
| MainStates                                        | One frame per state: expanded row, filter menu, search results, delete confirm, undo bar, and so on.                                                                                                           |
| ErrorStates                                       | Every error state: row failure strip, footer failure bar, sync error, token error, create failure, Settings statuses.                                                                                          |
| Header, CreateBar, AliasRow, SectionLabel, Footer | The shared components, each with its own states.                                                                                                                                                               |

The notes pinned on the canvas (Creating an alias, Row, Delete/undo/restore, Errors, One list this site first, Settings, Data model, Site icons, Relative time wording) are the written behaviour spec. They are reproduced and extended below.

## 2. Product and constraints

A Firefox WebExtension with a browser-action popup, 380 px wide and 600 px tall. It creates and manages Fastmail Masked Email aliases for the site in the current tab: one click makes an alias for the current site, copies it to the clipboard, and the alias is then browsable, searchable, switchable on/off and deletable from the same popup.

Principles the owner has repeated, which should govern any decision the design does not cover: subtle, professional and compact; shared components and consistent layouts; switches must look obviously clickable; no UI that only appears on interaction; fewer clicks and nothing hidden; quiet text buttons (coloured text, light tint on hover, no borders).

Stack (decided; details in sections 15 to 17):

| Layer                  | Choice                                                                                        |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| Extension framework    | WXT (Vite-based: manifest, dev loop, Firefox build, source zip for add-on review)             |
| Language               | TypeScript                                                                                    |
| UI                     | React 19, with a plain reducer for instant UI feedback, not `useOptimistic` (R102)            |
| Behavioural primitives | Radix primitives (unstyled), used only where behaviour is hard to get right (the funnel menu) |
| Styling                | Plain CSS with variables for the tokens in section 10; no UI kit, no Tailwind                 |
| Manifest               | MV3, with an event-page background script                                                     |
| Requests and state     | A small background handler and storage, not a data-fetching library (section 16)              |

Keep the popup dependency-light: it must open instantly.

## 3. Fastmail API (JMAP Masked Email)

Authentication is an API token the user pastes into Settings. Requests go to the account's JMAP API URL obtained from the session resource. Masked Email is a Fastmail JMAP extension (capability `https://www.fastmail.com/dev/maskedemail`), so the token needs the Masked Email scope.

Data model used by the design (properties of a `MaskedEmail` object):

| Property                     | Used for                                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `email`                      | The alias address, shown in monospace on every row.                                                           |
| `forDomain`                  | The site the alias belongs to. Matched on registrable domain, so `login.github.com` groups with `github.com`. |
| `description`                | The note shown on every row (up to 200 characters).                                                           |
| `state`                      | `pending`, `enabled`, `disabled`, `deleted`.                                                                  |
| `emailPrefix`                | Optional custom prefix chosen at creation (letters, numbers, underscore, max 64).                             |
| `createdAt`, `lastMessageAt` | Row metadata: "Created …", "Last mail …", the mail-age on the collapsed row, and the Recent mail sort.        |

Operations: create, enable/disable, delete, restore and note edits are all `MaskedEmail/set`. The list and search come from `MaskedEmail/get`, cached locally and filtered client-side.

Things to verify against Fastmail's current documentation before relying on them, because the design assumes them:

1. `MaskedEmail/set` must accept `deleted` to `enabled` (Undo and Restore depend on it).
2. How `forDomain` is formatted on create (origin vs bare domain) and how existing aliases made by Fastmail's own tools store it, so grouping by registrable domain works.
3. Whether the address domain can be chosen. Settings has an "Address domain" field (default `fastmail.com`) that drives the label "Create github.xxxxx@fastmail.com". If the API cannot choose the domain, treat it as display-only or drop the setting. Settings step 4 tells users to choose a custom domain in Fastmail's own Team settings, which suggests the domain is an account-level choice.
4. Whether the `emailPrefix` rule accepts upper case, or only lower case. The prototype's validation accepts letters, numbers and `_`, 1 to 64 characters.
5. The counts the design shows for aliases not loaded on screen are placeholders in the prototype. In the extension all counts come from the cached list (Active, Disabled, Deleted, per-group counts).

## 4. Layout of the popup

Top to bottom, in a 380 x 600 column with a white background:

1. **Create bar** (padding 12 / 16 / 0). A 40 px high split button: the main part says "Create github.xxxxx@fastmail.com" (prefix in monospace; ".xxxxx@domain" at 70% white), with a 40 x 40 chevron button to its right that opens the options panel. With no site the main part reads "New alias". Primary colour `#2450D3`.
2. **Header**: a 36 px search field (8 px radius, 1 px `#C9CED6` border). Inside it, left to right: search icon, an optional filter chip (round, with × to clear), the text input, a clear × while typing, a `/` key hint when the field is empty and unfocused, a 1 x 18 px divider, and the 26 px funnel button that opens the Filter and sort menu.
3. **List** (padding 0 16 12, 6 px gap, scrolls): optional "Just created" group, then this site's group (collapsible, with a letter tile), then "Other aliases" (collapsible; titled "All aliases" on a page with no site). While searching, one flat "Results" group replaces them.
4. **Footer** (one row, top border): sync status on the left, Settings gear on the right. A failure bar can sit directly above it.

The first list header always carries a sort chip (small grey pill: icon plus the direction in words, for example "Newest mail" or "A–Z"). Clicking it opens the same Filter and sort menu as the funnel. Other headers do not show it.

## 5. Components in detail

### 5.1 Alias row

A card, 10 px radius, 1 px border `#E3E6EB`, 6 px gap between cards. Collapsed it is 50 px tall:

- A 28 x 28 tile (7 px radius): a coloured letter by default (colour from a hash of the domain), replaced by the site's icon once the extension has seen it (see section 18). A saved icon fills the whole tile, clipped to the radius, on white (O48); on a disabled or deleted row it is greyed and at 45 % opacity on the grey tile (O50). Aliases with no domain show "@" on a grey tile and never an icon.
- Address in JetBrains Mono 12.5 px medium, one line, ellipsis on overflow. Clicking it (the whole card is the hit area) copies the address.
- Under it the note (12 px, grey, ellipsis) and, at the right end of that line, a mail icon with the age of the last mail in short form (`2d`, `3w`, `6mo`, `1y`, `today`). An alias that never received mail shows `—`; its tooltip says "No mail yet".
- A switch (38 x 28 hit area; 26 x 16 track). On: green filled, white knob right. Off: outlined, dark knob left. Tooltip on hover or focus: "Active · click to disable" / "Disabled · click to enable". The switch is a real `role="switch"`.
- A 28 px chevron that expands the row.

Row states:

| State        | Appearance                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Enabled      | White card.                                                                                                               |
| Disabled     | Light grey card (`#F8F9FA`), address and note greyed, tile greyed. Mail still arrives but goes to Trash.                  |
| Deleted      | Grey card, no switch, a grey "Deleted" badge in place of it. Only reachable through the Deleted filter.                   |
| Just created | Pale green card and border (`#F3FAF6` / `#A9D6BB`), pinned under "Just created".                                          |
| Undo         | A single light grey bar: "`address` deleted" and an Undo button, with a 2 px line along the bottom that shrinks over 6 s. |
| Copied       | A "Copied" chip (green tint) shows for 1.5 s.                                                                             |
| Failed       | A red strip along the bottom of the card, see 8.                                                                          |
| Fading       | A row you changed so it no longer matches the view fades out, see 7.                                                      |

Expanded row (below a 1 px divider): the note (dashed-underline text that turns into a 30 px field on click: Enter or leaving saves, Esc cancels, 200 characters, the counter appears from 180), the linked domain (or "No site"), "Last mail …" (or "No mail yet"), a Disabled or Deleted status line ("Disabled · mail goes to Trash", red "Deleted · mail bounces"), then a footer row with "Created …" on the left and Delete on the right (Restore for deleted rows). Search matches highlight in the note (`#FFE7A3`).

Delete:

- Quiet aliases (no mail in the last 7 days): Delete turns the row into the Undo bar for 6 s, then it leaves the list. The line pauses while the pointer is on the bar or keyboard focus is inside it (R118).
- Aliases with mail in the last 7 days ask once: the "Last mail …" line gets a yellow highlight (`#FFF2C2`, text `#7A4E00`, semibold) and the footer becomes Cancel and Delete anyway (the same quiet buttons, no extra warning text; a screen reader hears the question, R117).
- Deleted is not final: Fastmail bounces mail to a deleted alias, and Restore sets it back to enabled.

### 5.2 Create bar and options panel

The chevron opens an attached panel below the button with three lines, each with an icon: the address (prefix in monospace with a dashed underline, then grey `.xxxxx@fastmail.com`), the note, and the linked domain (with a × to clear it for "no site"). Each line is plain text with a dashed underline. Clicking it swaps it for a 34 px bordered field with all text selected; Enter, Esc or leaving puts it back. There are no edit icons.

Behaviour:

- The prefix follows the domain (first label, letters and digits) until the user edits it; after that it stays, even if the domain is cleared. An empty prefix reads "Fastmail picks the address".
- Validation: an amber field and one line say what to fix ("Letters, numbers and \_ only (max 64)", "Enter a domain like example.com"). A pasted URL is trimmed to its domain and a grey line says so ("Trimmed to the site’s domain"). Create is greyed with a tooltip while anything is invalid. An empty domain is valid (no site).
- Creating is not optimistic, because the address is only known when Fastmail answers: the button shows a spinner and "Creating…", then "Copied" with a check for 1.5 s, and the options reset.
- On failure a red footer attached to the panel says "Couldn’t create the alias. Try again." (no codes, no Retry button: press Create again). It keeps the options and fades out after about 6 s.
- The new alias appears under "Just created" (only one at a time) and the list scrolls to it. It stays there with no timer until another is created, the view changes (filter, sort, order or search) or the popup reopens. Then it sits in its normal group.
- While a create is running the three lines and the × are inert: no field opens and nothing changes (O27, R84). If the popup closes before the create finishes, the new alias is pinned under "Just created" the next time the popup opens, and it is not copied (O27, R96).
- With a token problem the button is greyed and its tooltip says "Fix the Fastmail token in settings to create aliases".
- Defaults (step 4): the prefix is the first label of the site's registrable domain (R72); the linked domain is the tab's host without `www.` (O24); a successful create clears an active search (O25).

### 5.3 Header: search, filter, sort

- **Search** is global (address, domain, note). While the query is non-empty, results replace the groups.
- **Filter** values: All (active and disabled, the default), Active, Disabled, Deleted. A non-default filter shows as a round chip at the start of the field: its word while the field is empty, just its icon and × while typing. × or Backspace on an empty field clears it. The filter resets to All each time the popup opens.
- **Commands**: typing `:` at the start of the field lists `:active`, `:disabled`, `:deleted` (and `:all` when a filter is on). Arrow keys move, Enter or Tab accepts, Esc closes.
- **Keyboard**: `/` focuses search from anywhere in the popup unless another field has focus; Esc leaves the field.
- **Funnel menu** (256 px wide popover): Show (All, Active, Disabled, each with a count), a divider, Deleted with its count; then Sort by (Recent mail, Newest, Name, each with an icon); then a Reverse order row that shows the current direction ("Newest mail first") and keeps the menu open. Choosing a filter or sort closes the menu.
- **Sort** options: Recent mail (by last mail; never-mailed aliases always last), Newest (by creation), Name (A–Z). Sort and direction are remembered across popup opens. Choosing a sort resets the direction to its default.
- Group headers show only the alias count for the current view ("3 aliases", with Disabled on "1 alias"); the filter chip already names the filter.

### 5.4 Section header

A 26 px row: optional 18 px tile (site only; the letter, or the site's saved icon filling the tile, O48), the group name, the count, and the sort chip on the first header. Collapsible groups (site and Other) have a chevron; the whole title is a toggle. Collapse state is per session.

### 5.5 Footer

One 36 px row. Left: a sync button (circular-arrow icon plus text); right: the Settings gear.

| Status      | Icon colour | Text                                                        | Click                                                                                                                                                              |
| ----------- | ----------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| OK          | grey        | "Synced 1 min ago"                                          | Refresh from Fastmail. While syncing the icon spins and the text reads "Syncing…"; after success the icon is green for 2.5 s and the text reads "Synced just now". |
| Sync error  | amber       | "Sync error · last synced 2 h ago"                          | Retry now. It also retries by itself. Tooltip explains, with no codes.                                                                                             |
| Token error | red         | Icon button plus a red link "Token error" on a pale red row | The icon retries the sync; the rest of the row opens Settings.                                                                                                     |

The icon colour is the only mark; the text says what is wrong. Token errors take priority over sync errors.

## 6. State model for list behaviour

- A row you change (switch, delete, note, restore) never makes the list jump. If it no longer matches the filter or search (for example you enable an alias while filtering by Disabled) it stays at full strength for about 1 s, then fades out over about 1.4 s, while the counts update immediately. Any mouse movement over it (or keyboard focus inside it) restarts the fade, so a resting pointer does not keep it alive. With reduced motion the fade is replaced by a short delay and removal.
- Requests are optimistic for switch, delete, note and restore: apply the change at once; if Fastmail rejects it, revert in place.
- Create is not optimistic (see 5.2).
- Changing filter, sort, direction or search, or reopening the popup, releases "Just created", clears fades and lets the undo bar close.

## 7. Errors

A failed switch, delete, note, restore or undo reverts in place. The row gets a red strip: "Couldn’t disable" / "Couldn’t delete" / "Couldn’t save note" / "Couldn’t restore" / "Couldn’t undo", with a quiet red **Retry** button and a × to dismiss. The strip stays until you change the view, use the row (switch, chevron, copy, note, delete) or dismiss it. A failure is shown once: the popup removes the stored record as soon as it shows it, so a failure recorded while the popup was closed appears on the next open, as a strip or as the bar, and does not come back after that. A row that is not rendered (filtered or searched out, in a collapsed group, or Deleted under All) gets the bar; a row scrolled out of view counts as shown. A view change dismisses every failure except the ones the bar shows, and a failure also goes when you dismiss it, retry it, change that alias again or clear the token (O60, R177). "Couldn’t enable" is added to the list for a failed switch to enabled (R113).

If the failed row is not rendered (filtered or searched out, in a collapsed group, or Deleted under All), a red bar sits directly above the footer (the footer keeps the sync status and the gear): "Couldn’t disable github.x7p2q · Show", or "N changes didn’t save · Show". The whole line is one button that clears the filter and search, opens the groups and outlines the row with its strip. The × closes it, and it fades by itself after about 9 s (any pointer movement over it restarts that, and keyboard focus inside it pauses it).

In the extension the request runs in the background, so a failure that happens while the popup is closed must be stored (for example in `storage.session` or `storage.local`) and shown the next time the popup opens, with a fresh 9 s timer for the bar, unless the user already dismissed it. It is shown that once (O60, R177).

Create failures: see 5.2. Sync and token errors: see 5.5. Settings errors: see 9. Hovering any footer message shows a short plain-language explanation.

## 8. Relative time wording

Collapsed rows use the short form; expanded lines and tooltips use words, and hovering any of them shows the exact date and time.

- under 1 min: "Just now"
- 1 to 59 min: "12 min ago"
- 1 to 23 h: "3 hours ago" ("1 hour ago")
- 1 to 6 days: "2 days ago" ("Yesterday")
- 7 to 29 days: "3 weeks ago"
- 30 days or more: the date, "12 Mar 2025"
- short form: `2d`, `3w`, `6mo`, `1y`, `today`; no mail: `—`

"Recent" for the delete confirm means mail in the last 7 days, the same cut-off.

## 9. Settings page

One block of four rows, with a back arrow to the list and a footer showing the sync status:

1. **Account**: the Fastmail account address, or "Not verified" until a token is accepted. The account comes from Fastmail, so it needs a valid token.
2. **Token**: with nothing submitted, the field is open and empty with a show/hide control. Pasting or typing fills it and shows the token as dots. Enter, or leaving the field, accepts the token and sends it for checking; there is no confirm button. From then on the row shows dots with an × to clear them, whether the check is running, passed or failed; a rejected token's dots are red and Status names the problem. The only way back is the ×, which clears the token and any error (Status goes to "Not set up"; no undo). Esc and × inside the open field clear typed text. (Owner decision O11 in `docs/decisions.md`.)
3. **Status**: the only place a problem is described. "Connected" (green), "Checking token…" (grey), "Not set up" (grey), "Couldn’t sync" (amber, with a Retry button; tooltip names the HTTP problem), "Invalid token" (red) and "No Masked Email permissions" (red). There is no separate first-run layout: a new install is the Not set up state with the token field open.
4. **Domain** (renamed from "Address domain", owner decision O12): the default for new addresses, `fastmail.com`. Dashed-underline text that becomes a field with all text selected (see the verification note in section 3).

A four-step "How to set up" list explains: open Fastmail › Privacy & Security; create an API token with Masked Email access only; copy it and paste it into Token; optionally, to use your own domain, choose it in Fastmail › Users & Sharing › Team settings. Keep the "Masked Email access only" wording, which is also a security measure (see section 18).

## 10. Design tokens

All values are taken from the prototypes. Use them as tokens, not as magic numbers.

Colour:

| Token         | Value                                                                                                                                 | Used for                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| ink           | `#14171C`                                                                                                                             | Primary text, addresses                                                             |
| ink-2         | `#3A414A`                                                                                                                             | Secondary text, notes, last-mail lines                                              |
| muted         | `#5B6470`                                                                                                                             | Icons, counts, helper text, placeholders in the header                              |
| faint         | `#8A929C`                                                                                                                             | Dashed underlines, empty-state text, deleted addresses (see 12)                     |
| border        | `#E3E6EB`                                                                                                                             | Cards, dividers                                                                     |
| border-strong | `#C9CED6`                                                                                                                             | Fields, popovers, expanded card                                                     |
| surface-grey  | `#F8F9FA`, `#F5F6F8`                                                                                                                  | Disabled and deleted rows; Settings page background                                 |
| accent        | `#2450D3`                                                                                                                             | Primary button, focus rings, filter chip text and fill `#EEF2FD`, Undo/Restore text |
| success       | `#2F8F5B` (switch), `#146C43` (text), `#E3F3EA` (Copied chip), `#F3FAF6` and `#A9D6BB` (Just created)                                 |                                                                                     |
| danger        | `#B42318`, strip/footer fill `#FDF3F2`, border `#F1D0CC`, hover tint `rgba(180,35,24,0.08)`                                           | Errors, Delete                                                                      |
| warning       | `#7A4E00` text, `#B26A00` icon, `#C98A00` dot, `#FFF2C2` highlight, `#FFE7A3` search match, amber field border `#E0B14A` on `#FFFBF0` | Validation, sync error, delete confirm                                              |

Typography: Inter for UI, JetBrains Mono for addresses and domains. Sizes in use: 11.5 (badges, counters), 12 (secondary lines, headers), 12.5 (buttons, addresses), 13 (body, menu items, inputs). Weights 400, 500, 600 and 700 (tile letters). Bundle both fonts with the extension: the popup must not wait on a web font request.

Shape and spacing: row radius 10, field radius 6 to 8, chip radius 999, tile radius 7 (28 px) and 5 (18 px). Popup side gutter 16. Rows 6 px apart. Header 36 px; create button 40 px; menu item height 30; quiet buttons 24 px high with 8 px horizontal padding.

Quiet text button: transparent, coloured text (red for Delete and Retry, amber for sync retry, blue for Undo and Restore, dark grey for Cancel), 12.5 px semibold, 24 px high, 6 px radius, a light tint of its colour on hover, no border.

Focus: every interactive element has a visible focus ring, 2 px `#2450D3`, 1 px offset. The row's copy target draws its ring around the whole card.

Motion: switch and border transitions 0.12 s; row fade 2.4 s (hold 40%, then fade); undo bar 6 s linear; footer failure bar 9 s (hold 88%); create failure 6 s. All of them are replaced by short delays under `prefers-reduced-motion`.

## 11. Accessibility requirements

- Switches are `role="switch"` with `aria-checked` and a label that states the action ("Disable alias").
- The chevron is a button with `aria-expanded`; collapsible headers use `aria-expanded` too.
- Status changes are announced: `role="status"` for Copied, Creating and sync; `role="alert"` for failures, the failure bar and the delete confirm ("Still getting mail. Delete anyway?").
- The funnel menu is `role="menu"` with `menuitemradio` items; the search commands list is `role="option"`.
- Colour is never the only signal: switch state has position and border, sync states have text, the yellow highlight has the words "Last mail".
- Keyboard: `/` to search, `:` commands, Esc to leave or cancel, Enter to commit. Tab order follows reading order.

## 12. Known issues to fix while building (from the design critique, score 30/40)

These are not yet applied to the prototypes. Fix them in the implementation, and tell the designer so the prototypes can be updated.

1. **Copied chip hides the address.** The chip squeezes the address to about "github.k3m9x@fa…" at the moment the user wants to verify the copy. Keep the address at full width: show the confirmation in place of the mail-age or switch, or in the note line.
2. **Low-contrast greys.** `#8A929C` on white is 3.15:1 and fails for text. Use `#5B6470` (6.0:1) or at least `#6B7480` (about 4.6:1) for the `.xxxxx@domain` suffix, "Add a note", "No site", deleted-row addresses and placeholders. Keep `#8A929C` for non-text only, and darken the dashed underline and field borders to reach 3:1. The white suffix at 70% on the blue button is 4.08:1, so raise it to 80 to 85%. The disabled tile letter (white at 45% opacity) is 2.9:1.
3. **Sort wording is inconsistent.** The chip says "Newest mail", the menu says "Recent mail", and the hint says "Newest mail first". Use one name everywhere, and make clear what the chip changes.
4. **Header controls are small and numerous.** Title, sort chip (99 x 20) and chevron (24 x 24) are three tab stops for one header. Merge the title and chevron into one toggle and make the chip at least 28 px tall.
5. **Create panel lines shift on edit.** A 30 px text line becomes a 34 px field, so the panel jumps about 8 px, and the note placeholder differs between the line ("Add a note") and the field ("Add a note (optional)"). Fix the height and use one string. Fixed in step 4 (R86).
6. **Smaller items:** the funnel menu has eight options; the search placeholder says "128 aliases" while All is Active plus Disabled; notes and long addresses truncate with no full-text tooltip; the empty-state copy refers to "New alias", which the button does not show; Disabled versus Deleted is not explained until a row is expanded.

### Open conflicts from steps 3 and 4 (for the designer)

The step 3 and step 4 builds depart from the handoff or the prototype in these places. Each is a ruling in `docs/decisions.md`, awaiting the designer's agreement.

- R22: the sort chip sits on the first sorted header (this site, else Other), not on Just created; §4 says "the first list header".
- R23: section headers are 28 px tall (§5.4 says 26), the title and chevron are one toggle, and the chip is a 28 px target around a 20 px pill.
- R38, R39: the letter-tile palette (eight colours, no red) and the grey tile for disabled and deleted aliases.
- R60: on grey cards (disabled, deleted), faint text uses `--muted`, because `--text-faint` fails AA there.
- R58: the Deleted badge can be wider than the switch column, so deleted addresses truncate sooner.
- R65: the funnel button tints accent while the filter or sort is not the default.
- O19: one sort wording everywhere: Last mail, Created, Address.
- O20: "✓ Copied" replaces the note text on the row's second line.
- O22: the funnel menu keeps all eight items in the prototype's design, with no filter explanations (P7).
- R72: the automatic prefix comes from the registrable domain (`login.github.com` gives `github`), not the first label of the typed host as in the prototype.
- R73: valid domains include `localhost`, IP addresses and punycode TLDs, which the prototype's regex rejects.
- R75: the prefix message reads "Letters, numbers and _ only (max 64)", without "lowercase".
- R77: the chevron greys only for token problems; invalid options grey the main button only.
- R78: the button's suffix is white at 85%, and the focus ring on the blue button is `--ink`.
- R90: each panel line button's accessible name is "<action>: <visible text>" (for example "Edit note: Receipts").

### Open conflicts from step 5 (for the designer)

The step 5 build departs from the handoff or the prototype in these places. Each is a ruling or an owner decision in `docs/decisions.md`, awaiting the designer's agreement.

- R104, R108: a row you change stays in the list (held) when it no longer matches the filter or search, without the fade of §6, until the view changes. Step 6 adds the fade (R125), so this departure is closed.
- O34, R113: a failure strip survives a reopen until it is dismissed (§7 clears it on reopen), and "Couldn’t enable" is a new wording. Step 6 replaced the reopen part with the seen rule (O41, R121), which O60 and R177 supersede: a failure is shown once, on the next open; "Couldn’t enable" stays.
- O6, R107: Undo returns an alias to its previous state, enabled or disabled, not always enabled (§16).
- R110: "mail in the last 7 days" is exactly 7 x 24 hours, not whole days, and a last-mail time in the future or that does not parse counts as recent.
- R117: the delete confirm question is a hidden alert; the yellow Last mail line is the only visible signal (as in the prototype).
- R112, R118: the Undo line pauses for hover and for keyboard focus, not for a pointer Delete's focus on the Undo button; under reduced motion the line is hidden and the 6 s window stays (O39).
- R109: focus moves to Undo after Delete, to the copy target after Undo or Restore, and to a neighbouring row when the bar expires under focus.
- R119: the Undo bar is as tall as the collapsed card (the prototype's is about 40 px), and a retried delete shows the Undo bar again only while the popup that deleted is still open.

### Open conflicts from step 6 (for the designer)

The step 6 build departs from the handoff or the prototype in these places. Each is a ruling or an owner decision in `docs/decisions.md`, awaiting the designer's agreement.

- O45, R122, R131: whether a failed row is on screen is decided by an `IntersectionObserver` on its strip (at least half of the strip visible in the list), so a row that is rendered but scrolled away counts as not on screen, as well as one that is filtered out or in a collapsed group. The prototype decides this from the view alone and does not cover scrolling. Superseded by O60 and R177: there is no observer, and the view alone decides (see the O60 item below).
- O41, O43, R121, R130: a failed change record carries a `seen` flag, and a strip counts as seen only after 9 s on screen (§7 says the reopen dismisses the strip). A popup closed sooner shows the failure again. Show sends no seen mark; its target counts through the same 9 s. Superseded by O60 and R177: there is no seen flag and no dwell; a failure counts as seen once shown, and the popup removes the stored record at once (except while the alias still has a click waiting for its reply: the record then stays until that reply, R179).
- R124, R130: Show focuses the strip's Retry (the copy target if the row has no strip), because the bar unmounts under keyboard focus, and outlines the row with the prototype's ring until the row is used or the view changes. It is not a view change, so no failure is dropped (R177; R130's "no failed record is dismissed" is superseded by O60).
- R125, R129: a changed row that no longer matches fades as §6 says, but a row that has a strip, an Undo bar or an open confirm does not fade, and dismissing the strip of such a row lets it fade. In results mode a held Just created row fades like any other.
- R123: the bar's hover text, "Fastmail didn’t accept the change. Show it to try again.", is not in the handoff or the prototype.
- R123: the failure bar always gets a fresh 9 s, on every mount and every changed set of failures, where §19 says it works out how long it has already been shown from a timestamp.
- R128: a view change dismisses the failed records except those the bar still owes, where §7 says a view change ends the strip. Superseded by O60 and R177: the stored records are already gone once shown, and a view change drops the popup's copies except those the bar shows.
- O60, R177: a failure counts as shown once the list view that renders its row is up, so a row scrolled out of view counts as shown: a failure there gets its strip and no bar, and does not come back on the next open. The bar is only for a row that is not rendered (filtered or searched out, in a collapsed group, or Deleted under All). The prototype does not cover scrolling; a failure on a row scrolled out of view can go unnoticed. A failure that arrives while its own click is still waiting for a reply is shown only after that reply; a popup closed sooner shows it on the next open (R179).
- R133: five tokens are added: `--failure-bar-height`, `--row-outline`, `--t-row-fade-reduced`, `--t-row-fade-delay` and `--t-failure-bar-reduced`.

### Open conflicts from step 7 (for the designer)

The step 7 build departs from the handoff or the prototype in these places. Each is a ruling or an owner decision in `docs/decisions.md`, awaiting the designer's agreement. The prototype has no icon state.

- O47: an icon is saved only for a site the user has an alias for (on open, or after a create there). §18 says to save it whenever the popup is opened on a site.
- O48: a saved icon fills the 28 px row tile and the 18 px header tile, clipped to the tile radius, on white. A 16 px icon centred on a bordered tile was the alternative; it is crisper from a small source, but the owner chose the fill. Small raster icons look soft on a high-density screen; only SVG sources are sharp.
- O50: on a disabled or deleted row the icon is greyed and at 45 % opacity on the grey tile surface, the prototype's own tile treatment, not the R39 contrast rule that applies to the letter.
- O51: clearing the token keeps the saved icons; they are wiped when a token for a different account is accepted. §18 has clearing the token wipe the cached list and failure records. After a clear, `storage.local` still names the sites the last account had aliases on.
- O52: a `favIconUrl` that is not a `data:` URL is ignored. §18's fallback shows it in an `<img>` for the current site, unsaved.
- O53: only the first icon seen for a site is kept; a site with a saved icon is not saved again, even when its favicon changes. §18 does not say what happens on a repeat visit.
- R141: the popup waits for the stored icons before its first paint, so a row never paints a letter and then swaps to the icon, and an icon that fails to load falls back to the letter. Two tokens are added: `--tile-icon-surface` and `--tile-icon-muted-opacity`.

## 13. Suggested build order

1. Project scaffold with WXT: manifest, popup, background/event page, `web-ext run`, bundled fonts, tokens as CSS variables, and the core / UI / shell folder split from section 17.
2. Settings and the JMAP client (in the core layer): session, token check, `MaskedEmail/get`, cached list in `storage.local`, sync button and footer states.
3. List: row (all states), groups, sort, filter, search and commands.
4. Create flow: current-tab domain, prefix rules, validation, the options panel, Just created.
5. Row actions with optimistic updates: switch, note, delete with undo and the recent-mail confirm, restore, failure strips.
6. Failure bar and persisted background failures; the fade behaviour.
7. Site icons: hashed-colour letter tiles first, then saving the current tab's icon per domain as the user visits and creates (section 18); no fetching of other sites.
8. Accessibility pass, reduced motion, long-address and 200-character note edge cases, the fixes in section 12.

## 14. Acceptance checks

- One click on Create on a new site makes an alias, copies it, shows "Copied" for 1.5 s and pins the alias under Just created.
- With Fastmail failing, every action shows the in-place failure and Retry works; an off-screen failure shows the bar and Show reveals the row.
- Disabling an alias while filtering by Active fades it out after about 1 s without the list jumping, and the counts update at once.
- Deleting a quiet alias shows Undo for 6 s; deleting one with mail in the last 7 days shows Cancel and Delete anyway with the yellow line.
- A bad token shows the red Token error row and a greyed Create button with a reason; fixing the token in Settings returns to Connected.
- Everything above works with the keyboard alone, with reduced motion, and at 200% zoom.

## 15. Components: build or borrow

The design has about ten components and its styling is specific, so a styled component library would not help and would fight the design. Write the components, and borrow behaviour only where it is hard to get right.

| Part                                                                                                                           | Approach                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Alias row, section header, footer, create button, chips, quiet buttons, dashed-underline editable lines, failure strip and bar | Plain elements and CSS.                                                                         |
| Switch                                                                                                                         | A `<button role="switch">` with `aria-checked`.                                                 |
| Collapsible group headers, row expand                                                                                          | A button with `aria-expanded`.                                                                  |
| Funnel menu (Show, Sort by, Reverse order; radio items; closes on choice, except Reverse)                                      | Radix DropdownMenu (unstyled), for keyboard handling, focus return and screen-reader behaviour. |
| Tooltips (switch state, footer messages)                                                                                       | CSS tooltip, shown on hover and keyboard focus. Radix Tooltip is optional.                      |
| `/` shortcut, the `:` command list in the search field, the fade and undo timers, sync icon states                             | Custom. The command list is a one-off combobox with its own syntax; no library fits.            |

## 16. Requests, state and optimistic updates

The popup is destroyed when it closes, and its in-flight requests go with it. So the popup must not make the requests. The design needs a change to survive the popup closing, and a failure to be shown the next time it opens.

The minimum design:

1. The popup sends a message such as "set alias X to disabled" to the background script.
2. The background script makes the `MaskedEmail/set` call.
3. On success it updates the cached list in `storage.local`. On failure it writes a failure record (alias id, message such as "Couldn’t disable") to storage.
4. The popup renders from storage and listens to `storage.onChanged`.

For instant feedback, the popup shows the change immediately (a plain reducer over the stored list and records, not React's `useOptimistic`: R102) and drops back to the stored value if the background reports a failure. The failure record drives the red strip on the row and the footer bar from section 7.

Rules, kept deliberately small:

- One request in flight per alias, with at most one waiting behind it: if the user changes the same alias again, the newer change replaces the waiting one and the latest wins (R116). Different aliases, sync and create run concurrently; a short in-memory lock guards every read-modify-write of the cached list and the records, and never a network request (O37, R115). Setting a state is idempotent, so a duplicate or out-of-order retry does no harm.
- A sync that lands while a change is pending must not flicker the row back; apply pending changes over the fresh list, and keep any cached row that changed while the sync ran (R79, O37).
- Create is not optimistic. A create is decided by Fastmail's response alone (O26): a `created` answer is success, and a `notCreated` answer, a 4xx or a method error is a definite failure. After a timeout or network error there is no refetch-and-match; the user sees the failure footer and can press Create again, so a timed-out create that did reach Fastmail can leave a duplicate (O26, P13). After any failure the background runs the ordinary sync (R80).
- Undo returns the alias to the state it had before the delete (enabled or disabled, O6), and Restore sets it to enabled; delete is optimistic and may be sent straight away (see the verification note in section 3).
- The request batching and `ifInState` concurrency checks that JMAP offers are worth adding only if problems show up. After a failure, a resync covers the case where the list changed in the Fastmail web app.
- Do not add a data-fetching library such as TanStack Query: its persisted and paused mutations run in the popup, which is the part that dies, and its cache would duplicate the one the background script already holds.

The prototype fakes a 1.2 s delay before a failed change reverts. In the real extension the revert happens when the response or error arrives. The row-fade rules in section 6 apply unchanged on top.

## 17. Keep it portable (a phone PWA may follow)

WXT only builds the extension. A PWA would be a second app (Vite with a PWA plugin) sharing code with it. To keep that open at no cost now:

- **Core layer:** the JMAP client, alias types, sorting, relative-time wording, prefix and domain validation, and the optimistic-update logic. No `browser.*` calls.
- **UI layer:** the React components and CSS tokens.
- **Shell:** the extension now, a PWA later. Each provides a small adapter for storage, clipboard, "current site" and how requests are made (in the extension the adapter talks to the background script; in a PWA the page stays alive, so it can call the core directly).

Differences to expect on a phone, none of which need building now:

1. CORS: an extension with host permissions can call Fastmail from anywhere; a web page on another origin cannot, unless Fastmail's JMAP endpoints allow it. Verify before committing to a PWA; a proxy would mean a server sees the token.
2. The token would live in IndexedDB or localStorage, readable by scripts on that origin, so it needs a strict content security policy and no third-party scripts.
3. There is no "current site", so Create needs a typed or pasted domain, or the Web Share Target API on Android (not available on iOS).
4. A phone layout needs responsive widths, 44 px touch targets, no hover-only information, and no keyboard shortcuts.
5. On iOS, storage for sites that are not installed to the home screen can be evicted; test an installed PWA on a real device.
6. Firefox for Android supports extensions, so the extension itself may cover Android without a PWA (verify current support); it does nothing for iPhone.

## 18. Token and privacy

The API token is the only secret. The cached alias list is also private: it shows which sites the user has accounts with.

**Threat model.** Web pages and other extensions cannot read an extension's `storage.local`. What can: anyone or anything with access to the disk or the Firefox profile (local malware, a copied backup). Firefox offers extensions no OS-keychain API. Encrypting the token with a key stored next to it would only look like protection. Real hardening means encrypting it with a passphrase the user types each session, which breaks the one-click experience, so treat that as an optional later setting, not the default.

**Limit what a stolen token can do.**

- The Settings step says to create a token with **Masked Email access only**. Such a token can list, create, disable and delete aliases but cannot read or send mail. Keep this wording and never ask for a broader scope.
- Tokens are revocable in Fastmail. Settings has no "revoke" action; the user does that in Fastmail.

**Keep the token in one place.**

- Store it in `storage.local`. Do not use `storage.sync`, which would copy it to other devices through Firefox Sync. Do not use `storage.session` for the token unless the user opts in to a session-only mode, because it clears on browser close.
- Only the background script reads and uses the token. The popup sends it once to be saved and afterwards only needs to know whether one exists. Never put the saved value back into an input or the DOM; the dots in Settings are just dots.
- Send it only in an `Authorization` header over HTTPS, and only to the API URL from the Fastmail session response, after checking that its host is a Fastmail host. Never put it in a URL.
- Never log it, and never include it in error text. The "no codes" error copy already follows this.
- Clearing the token in Settings (Status goes to Not set up) must also wipe the cached alias list and any stored failure records. Saved site icons are kept (O51): they are wiped when a token for a different Fastmail account is accepted, and with the cache on a schema change. Until then `storage.local` still names the sites the last account had aliases on.
- Use `type="password"` and `autocomplete="off"` on the token field, with the show/hide control from section 9.

**Keep permissions narrow.**

- Host permission for the Fastmail API host only.
- `activeTab` to read the current page's domain when the popup opens, instead of broad site access or the `tabs` permission. No content scripts.
- Extensions are disabled in private windows by default; leave that default.

**Site icons are gathered progressively, with no fetching of other sites.** Fetching `/favicon.ico` for every alias would contact every site the user has an account with, and a third-party favicon service would hand the list of sites to a third party. So:

1. A new install has no icons. Every tile is the first letter on a colour derived from a hash of the domain, so a site always gets the same colour. This costs no requests. (The brand colours in the prototype, such as the Guardian's navy, are sample data.)
2. When the user opens the popup on a site they have an alias for, or creates an alias there, save the browser's own icon for that tab (`activeTab` gives access to the tab's `favIconUrl`) for that domain, and switch that domain's tiles from the letter to the icon. The browser has already loaded that icon and the user is already on that site, so there is no new exposure. Saving is limited to alias sites (O47): opening the popup on any other site saves nothing, so no record of visited sites builds up. Only the first icon seen for a site is kept (O53): a site that already has a saved icon is never saved again, so a site whose favicon changes between visits causes no work on later opens. The popup sends the icon to the background, which re-encodes it as a PNG of at most 64 x 64 px before it is stored (O46, O49).
3. Aliases for sites the user has not visited since installing keep their letter tile. Nothing is fetched from other sites, and no favicon service is used.
4. Cache icons per registrable domain in `storage.local` so search stays fast.

The spike (`spikes/REPORT.md` §2) found that Firefox gives `favIconUrl` as a `data:` URL. Only a `data:` source is used (O52): a `favIconUrl` that is not a `data:` URL is ignored, nothing is fetched, shown or stored, and the letter tile stays. The earlier idea of showing an `https` URL in an `<img>` for the current site is dropped, because it would make the popup request that site.

Later options, not part of the first build: a small bundled set of popular brand icons (offline; check each logo's licence), and an opt-in "Fetch site icons" setting, off by default, that asks for host permission and handles fetched icons as untrusted input (HTTPS only, no cookies or referrer, size cap, PNG/JPEG/WebP/ICO only, no SVG, re-encoded to a small PNG, private and local hosts refused, failures cached).

**Supply chain and CSP.** Keep the dependency list short, commit the lockfile, and audit dependencies in CI. Use the default extension content security policy: no remote scripts, no `eval`, no analytics or other third-party scripts, and bundled fonts.

## 19. Lifecycle: what survives, and when

Three different things can "close", and each behaves differently.

**The popup closes (every time the user clicks away).** The popup page is destroyed: its scripts, timers, in-flight requests and in-memory state are gone, and opening it starts from scratch.

- Paint the cached list from `storage.local` immediately, then update from the background script. Never wait on the network to show something.
- State that must survive lives in storage: sort and direction, the cached list and icons, stored failure records, the last-synced time. State that the design resets (filter, search text, expanded row, collapsed groups, scroll position) needs no storage.
- Timers that look like they "run" in the popup must be derived from timestamps: "Synced 1 min ago" comes from the stored last-synced time; the 9 s failure bar starts afresh each time it is shown (§7); the create-failure fade is local and simply restarts.
- The 6 s Undo bar is the one case where closing matters. The delete is already sent (section 16), so if the popup closes during the window, Undo is gone and the alias is in the Deleted filter, where Restore still works.
- Requests must never start from popup code, because they die with it (section 16).
- A create that finishes after the popup closed leaves its alias id in storage; the next popup pins it under Just created and removes the marker (O27, R96). It is not copied: the clipboard needs the popup's own user gesture.

**The background script goes idle.** In Firefox MV3 the background is an event page (not a service worker). It is suspended when idle, losing everything in memory, and woken by messages, alarms and other events. I believe the idle timeout is on the order of 30 seconds; verify in current Firefox documentation.

- Treat the background script as stateless. Keep the token, cache, pending changes and failure records in storage, and reload them whenever it wakes.
- Write a pending change to storage before sending its request. The record is written when the change's job starts, so a change still waiting behind the same alias's running request has no record yet (R103). If the page is suspended mid-request, the next wake finds the pending record, resyncs, and either clears it (the change landed) or turns it into a failed record with Retry (O33); nothing is resent automatically.
- Keep requests short, with a timeout. It is not certain that Firefox keeps an event page alive while a request is in flight, so do a short spike early: send a request, close the popup, and check that the change lands and the failure path works.
- Never retry a create automatically. A create is decided by the response alone, with no check for a matching alias (O26, section 16).
- Optional background refresh: use the `alarms` API at a low frequency (for example every 15 to 30 minutes), and always sync when the popup opens if the cache is stale.
- Cache the session resource (API URL, account id) in storage. Refetch it on a 401 or an unexpected state error.

**The browser closes or restarts.** `storage.local` persists: token, cache, icons, sort. `storage.session` and everything in memory do not. On startup, reconcile any pending changes left in storage, as above.

**The extension updates or is reloaded.** The background restarts and storage persists. Store a `schemaVersion` alongside the data and run migrations when it changes; if the stored shape is unrecognised, discard the cache (never the token) and resync.

**Offline.** This is just the sync-error state in the design: the saved list stays usable, the footer goes amber with "last synced …", and changes show their red strips with Retry.

## 20. Other considerations and open items

A checklist of things the design and the sections above do not fully settle. Items marked "verify" depend on facts to check against current Firefox or Fastmail documentation.

**Design gaps (decide with the designer before building)**

| Item                    | Note                                                                                                                                                                                                                                                                                                                                          |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First run with no token | A new install is described in Settings, but the main popup's first-run state is not designed: the create button is disabled and the footer reads Token error, which suggests an error rather than a welcome. Suggest an empty state with a "Connect Fastmail" action that opens Settings, or opening Settings automatically on first install. |
| Dark theme              | The design is light only. Firefox users with a dark theme will see a white popup unless a dark palette is designed. Decide, then drive the tokens from `prefers-color-scheme`.                                                                                                                                                                |
| Pages with no domain    | Tabs such as `about:` pages, a new tab, `file:` and extension pages have no site, so the create button reads "New alias" (designed). Confirm which URL schemes count as "no site" and that IP addresses and `localhost` are handled.                                                                                                          |
| Very large accounts     | The mock has 128 aliases. Real users may have thousands. Plan list virtualisation or rendering limits and make sure search stays fast on the cache.                                                                                                                                                                                           |
| Critique fixes          | Section 12 lists known issues not yet in the prototypes.                                                                                                                                                                                                                                                                                      |

**Technical decisions**

| Item                         | Note                                                                                                                                                                                                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Registrable-domain matching  | The design groups `login.github.com` with `github.com`. That needs the Public Suffix List (for example `co.uk`), via a small library such as `tldts`, not string splitting.                                                                                               |
| `forDomain` format           | Check how Fastmail stores it (origin vs bare domain) so aliases created elsewhere group correctly (verify).                                                                                                                                                               |
| Error mapping                | Map responses to the design's states: 401 to Invalid token; a missing Masked Email capability or permission to "No Masked Email permissions"; network failures and 5xx to Couldn't sync; per-object `notUpdated` results to the row failure strips. Never show raw codes. |
| Disabled and deleted copy    | The design says disabled aliases deliver mail to Trash and deleted ones bounce mail. Confirm both against Fastmail's documentation, since the copy is a promise to the user (verify).                                                                                     |
| Clipboard                    | `navigator.clipboard.writeText` from a click works in the popup. Add a fallback and an error state in case it is refused.                                                                                                                                                 |
| Dates and locale             | Use `Intl` for dates such as "12 Mar 2025", and for relative wording keep the table in section 8. Decide whether strings go through an i18n layer now or later; extracting strings early is cheap.                                                                        |
| Keyboard access to the popup | Offer a keyboard shortcut that opens it (the `commands` API with `_execute_action`).                                                                                                                                                                                      |
| Single account               | One Fastmail account only. Multiple accounts are out of scope.                                                                                                                                                                                                            |

**Firefox and distribution**

| Item                        | Note                                                                                                                                                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Extension ID                | Set `browser_specific_settings.gecko.id` in the manifest. Stable storage and add-on updates depend on a fixed ID.                                                                                                                                            |
| Data-collection declaration | Mozilla now asks new extensions to declare data collection in the manifest. The extension sends the token and aliases only to Fastmail, on the user's behalf, and has no analytics. Check the current required fields and declare them accordingly (verify). |
| Add-on review               | If the bundle is minified, reviewers need readable source and build instructions. WXT can produce the source zip.                                                                                                                                            |
| Popup size                  | Firefox popups are limited in size (about 800 x 600). 380 x 600 fits, and the toolbar overflow menu uses the same popup.                                                                                                                                     |
| Permissions                 | Final list: the Fastmail API host, `storage`, `activeTab`, and `alarms` only if background refresh is added. Anything more needs a reason in the review notes.                                                                                               |

**Quality**

| Item      | Note                                                                                                                                                                                    |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tests     | Unit tests for the core layer (sorting, relative time, prefix and domain validation, error mapping, the pending-change reconciliation), plus a manual checklist run with `web-ext run`. |
| Telemetry | None. No analytics, and no remote logging.                                                                                                                                              |
| Release   | Version with semantic versioning, keep a changelog, and sign through addons.mozilla.org (listed or self-distributed).                                                                   |

**Open questions after step 4**

Each item points to its record in `docs/decisions.md`.

| Item | Note | Record |
| --- | --- | --- |
| Popup size and first open | The popup's JavaScript grew from 238 KB to 476 KB in step 3 (tldts and Radix); measured at the end of step 4 the popup chunk is 488.56 kB and, with the preloaded `storage` chunk (7.57 kB), the popup loads 496.13 kB (480.59 kB at step 3). With 500 aliases the real popup paints in 93 ms (median), but the first open after a trigger took 116–125 ms, over the 100 ms target. Decide: accept, switch to `tldts-icann` (about −45 KB, same behaviour with private domains ignored), or optimise. | P8, O23, R63 |
| Esc in the real popup | The first Esc in the search field should only leave the field; the second closes the popup. The same applies to a panel field in the Create panel (Esc returns to the text line). This is reasoned from the code but not tested in the real toolbar popup: under headless Firefox 159 a real Esc closed the popup before the page saw it. Check both by hand in a headed Firefox. | P15, R70, R85 |
| Real Masked-Email-only token | The extension has not yet been run with a real token that has Masked Email access only (accepted-token path, account address, alias list). | P6 |
| Live create check | The owner runs one real create from the built extension against Fastmail with a real token: check the copied address, the stored `forDomain` and the grouping. It may also close P6. | P6, P14, O24 |
| Duplicate after a timed-out create | A create that timed out but reached Fastmail can leave a duplicate, because there is no refetch-and-match (the owner accepted this). | O26, P13 |
| UI test harness | Due before step 5 (optimistic updates): Vitest browser mode on Playwright's Firefox. | P4, O18 |
| Designer sign-off | The step 3 and step 4 departures from the handoff and the prototype, listed in §12 "Open conflicts from steps 3 and 4". | R22, R23, R38, R39, R58, R60, R65, R72, R73, R75, R77, R78, R90, O19, O20, O22 |
| Disabled vs Deleted | Only an expanded row and the `:deleted` command explain the difference; the funnel menu doesn't, by owner decision. Revisit if users confuse the two. | P7, O22 |
| Menu over the sort chip | At 380 px the open funnel menu covers the site group's sort chip. | P11 |
| Highlight under the ellipsis | A search match late in a long note can be hidden by the note's ellipsis. | P12 |
| e2e coverage | Keyboard behaviour inside the real toolbar popup (including a real Esc), the Address sort, collapsing Other aliases and the "Couldn’t copy" path are not e2e-tested. The create flow, the Just created group and the footer failure path are, by `e2e/e2e_popup_create.py` against a fake Fastmail. The scripts rely on Firefox internals (written against 159.0.1) and write an alias address to the system clipboard on every run. | P9, P10 |

**Open questions after step 5**

Each item points to its record in `docs/decisions.md`.

| Item                              | Note                                                                                                                                                                                                                                                                                                                                                                                                       | Record                                                        |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Popup open time                   | With 500 aliases the popup now opens in about 110 ms (median, against about 95 ms before step 5), over the 100 ms target. The popup chunk is 502.06 kB and, with the preloaded `storage` chunk (8.68 kB), the popup loads 510.74 kB. Step 5 reports it and does not fix it. The owner accepted it for now (O40): a future consideration, to profile the row render or virtualise when it starts to matter. | P20, P8, R120, O23                                            |
| Live row actions                  | Enable, disable, delete and clearing a note through `MaskedEmail/set` update have not been run against a live Fastmail account. One switch, one note edit (including clearing it), one delete and one restore with a real token would settle it, and the live create check above closes P6.                                                                                                                | P19, P6                                                       |
| Failure bar, fade and reopen rule | The bar above the footer, its 9 s timer and "Show", the row fade and the reopen rule are step 6. Until then a failed Restore is invisible until the Deleted filter is chosen, strips persist across reopens, and a disabled row stays under the Active filter until the view changes. Closed by step 6 (R125) and simplification batches 12–13 (O60, R177, R179).                                                                                                                      | P18, O60, R108                                                |
| Row focus and stale Undo          | Focus is stranded on the page if a delete fails while focus is on the Undo button (an accessibility pass item); a failed delete that actually landed later can show an unexpected Undo bar. The focus part is fixed in step 6 (R127).                                                                                                                                                                                                                | P21, R119                                                     |
| Esc in the note editor            | The e2e no longer checks Esc in the row note editor (R171).                                                                                                                                                                                                                                           | P15, R114                                                     |
| Designer sign-off                 | The step 5 departures from the handoff and the prototype, listed in §12 "Open conflicts from step 5".                                                                                                                                                                                                                                                                                                      | R104, R107, R108, R110, R112, R113, R117, R118, R119, O6, O60 |

**Open questions after step 6**

Each item points to its record in `docs/decisions.md`.

| Item                                      | Note                                                                                                                                                                                                                                                                                                                                                                                                                                       | Record                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Live row actions and the failure bar      | A failure that is a real `notUpdated` from Fastmail is still only simulated. One switch, one note edit (including clearing it), one delete and one restore with a real token would settle row actions, and would show the bar and the strips against a real failure. The live create check closes P6.                                                                                                                                      | P19, P6                                                                   |
| Popup open time (step 6)                  | With 500 aliases the popup opens in about 108 ms (median of three interleaved runs; the step 5 merge measured 105 ms the same day), still over the 100 ms target. Step 6 adds about 4 ms on average over three pairs (one pair +10 ms), indistinguishable from noise. The popup chunk is 508.09 kB and, with the preloaded `storage` chunk (8.97 kB), the popup loads 517.06 kB. Reported, not fixed; the owner accepted it for now (O40). | O40, P20, R134                                                            |
| Stale Undo bar and lost strip             | A failed delete that actually landed later can show an unexpected Undo bar (P21 b), and a later change for the same alias replaces a failed record, so its strip is lost (P21 c). Both stay parked: (b) conflicts with R119 (1) and (c) needs several records per alias (O32).                                                                                                                                                             | P21, O42, R119                                                            |
| Failure bar focus | × on the failure bar leaves keyboard focus on the page body (P24 (a), a step 8 item). P24 (b) and (c), the seen-strip repaint and the seen mark, are closed by R177: there is no seen mark any more. | P24, R177 |
| Esc in a headed Firefox                   | The Esc checks (search field, Create panel, row note editor) are still reasoned or dispatched, not run in the real toolbar popup.                                                                                                                                                                                                                                                                                                          | P15, R70, R85, R114                                                       |
| No real-popup test of the fade and timers | The row fade and the 9 s bar are tested in UI tests with shortened tokens only; the real-popup e2e has no check that waits for a timer. A real pointer's effect on the fade restart is unchecked in the real popup, and the e2e infers "failed in storage" with the popup closed (the fake answered, plus 0.6 s).                                                                                                           | P23, O44                                                                  |
| Stale token e2e                           | `e2e/e2e_popup_token.py` (now the `token-reopen` group of `e2e/e2e_popup_create.py`) aborted once in step 6 (at the old script's line 48: "Unable to locate element: .settings__status output"). Two reruns on the final build passed, so the cause is not found and it is not shown to be a step 6 regression.                                                                                                                                                                                                         | P22                                                                       |
| Designer sign-off                         | The step 6 departures from the handoff and the prototype, listed in §12 "Open conflicts from step 6".                                                                                                                                                                                                                                                                                                                                      | O60, R123, R124, R125, R129, R133, R177, R179 |

**Open questions after step 7**

Each item points to its record in `docs/decisions.md`.

| Item | Note | Record |
| --- | --- | --- |
| Popup open time with icons | With 500 aliases and no icons the popup opens about 2 ms slower than at step 6, which is inside the run-to-run spread, so no difference can be claimed (twelve interleaved pairs: means 115.4 ms against 113.2 ms; seven pairs slower, five faster). With 300 saved icons that 400 rows draw it is about 19 ms slower again (nine pairs, median 147 ms against 127 ms; seven pairs slower, one equal, one faster). The popup chunk is 510.15 kB and, with the preloaded `storage` chunk (10.34 kB), the popup loads 520.49 kB. Every run is over the 100 ms target. Reported, not fixed (O40); the measurement used a scratch copy of the e2e script that is not kept. | O40, P20, P25, R155, R157 |
| The `data:` favicon behaviour | That Firefox gives a tab's `favIconUrl` as a `data:` URL is observed (Firefox 159), not documented. If a future Firefox gives `https:` URLs, every tile stays a letter, with no error (O52). | P26 |
| Canvas readback | `privacy.resistFingerprinting` may randomise canvas readback in an extension page, which would make a stored icon noise. Not verified. | P27 |
| Designer sign-off | The step 7 departures from the handoff and the prototype, listed in §12 "Open conflicts from step 7". | O47, O48, O50, O51, O52, O53, R141 |
