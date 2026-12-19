# Design

How the popup looks: its size, layout, type, colour, components, motion and focus. What it does is in `features.md`, how it is built in `architecture.md`. Values live only in `src/ui/styles/tokens.css`; this document names tokens and states a number only where the number itself is the rule. Known gaps are in `gaps.md`. The look is light only.

## Popup layout

The popup is 440 px wide on a white surface, so a typical address of about 33 characters shows in full (a longer one ends in an ellipsis), and has a fixed height (`--popup-height`). It is one column; only the list scrolls. Top to bottom:

1. Create bar: the split button, its options panel opening in flow below it and pushing the rest down.
2. Header: the search field, fixed above the list.
3. List: the groups of rows. Side gutter `--gutter`, rows `--row-gap` apart, groups `--group-gap` apart, `--list-pad` above the search field and below the last row.
4. Failure bar: directly above the footer, only while it has something to show.
5. Footer: one row with a top border.

The funnel menu and the command list are popovers above the header and list. Settings replaces the whole column.

Groups, in order: Just created (one pinned alias), the current site's group, then Other aliases (All aliases when the page has no site). While a search is set, one flat Results group replaces them. Site and Other collapse. A group with nothing to show has an empty text in `--text-small` and `--text-faint`.

## Typography

Inter is the UI face and JetBrains Mono the address face (`--font-ui`, `--font-mono`). Both are bundled, latin subset, variable weight, with no network request.

- Addresses, domains, the Create button's address and command names: mono, medium weight, `--text-address` (`--text-small` in detail lines).
- Body, inputs, menu items, notes: `--text-body`. Buttons: `--text-button`, semibold.
- Secondary lines, section titles, counts, helper text: `--text-small`. Badges, counters, menu headings: `--text-badge`.
- Tile letters: bold, `--text-body` in a row and `--text-tile-small` in a section header.
- A search match is highlighted with `--warning-match`, in the note only. Every occurrence is marked; when lower-casing changes the text's length nothing is, because no highlight beats a wrong one.

## Colour and spacing

- Text: `--ink` primary and addresses, `--ink-2` secondary and notes, `--muted` icons, counts and helper text, `--text-faint` placeholders and empty-value text on white. On grey cards faint text uses `--muted`.
- Non-text marks: `--faint` for dashed underlines, decorative icons and the Undo line.
- Lines and surfaces: `--border` cards and dividers, `--border-strong` popovers and the expanded card, `--surface` white, `--surface-grey` disabled and deleted rows, `--surface-grey-2` the Settings page and the Undo bar.
- Accent: `--accent` for the Create button, focus rings, the filter chip (with `--accent-tint`), Undo and Restore text.
- Success: `--success-switch` for the switch, `--success-text` for Copied and the synced icon, `--success-surface` and `--success-border` for the Just created card.
- Danger: `--danger`, `--danger-surface`, `--danger-border`, `--danger-hover` for errors, Delete, the failure strip and bar.
- Warning: `--warning-text`, `--warning-icon`, `--warning-dot` for validation and sync error; `--warning-field-border` and `--warning-field-surface` for an invalid field; `--warning-highlight` for the delete question's Last mail line.
- Shape: `--radius-row` cards and popovers, `--radius-field` and `--radius-field-small` fields, `--radius-chip` round chips, `--radius-tile` and `--radius-tile-small` tiles, `--radius-quiet` quiet buttons.

A field's boundary reaches 3:1 on white (`--faint`): the Create panel fields and the search field on hover do. The search field at rest and the Settings inputs use `--border-strong` and do not yet (see `gaps.md`). Colour is never the only signal: states also differ by position, text or border. Icons are drawn in the style of the project's own set; there is no icon library.

## Row

A card of `--row-height` with `--radius-row` and a `--border` outline. Left to right:

- Site tile (see Site tile).
- Text block: the address in mono on one line (ellipsis), under it the note in `--text-small` and `--ink-2` (ellipsis). At the right end of the note line, a mail icon with the age of the last mail in short form; an alias with no mail shows an em dash.
- Switch: a track (`role="switch"`). On is `--success-switch` with a white knob at the right; off is an outlined track with a dark knob at the left. A tooltip names the action.
- Chevron of `--icon-button`; it rotates when the row expands.

The whole card copies the address; the age, switch and chevron sit above that target. Its tooltip is the full address and note.

States:

- Enabled: white card.
- Disabled: `--surface-grey` card, address and note in `--muted`, grey tile.
- Deleted: grey card, no switch; a grey Deleted badge (`--badge-surface`) takes its place and may be wider than the switch, so a deleted address truncates sooner; the copy target's tooltip holds the full address.
- Just created: `--success-surface` card with `--success-border`, kept when expanded.
- Copied: a green semibold "✓ Copied" replaces the note text on the second line; a red "Couldn’t copy" on failure.
- Pending: the change shows at once, with no spinner.
- Failed: `--danger-border` and a failure strip (see Failure strip and failure bar).
- Outlined: the row the failure bar's Show brought into view carries `--row-outline` until it is used or the view changes.
- Leaving: a row that no longer matches the view fades out (see Motion).

Expanded (a `--border` divider; the card border turns `--border-strong`): detail lines with small icons for the note, the site host or "No site", "Last mail …" or "No mail yet", and a Disabled or Deleted status line (Deleted in `--danger`). The note is dashed-underlined text that becomes a field of `--row-field-height` on a click, with a counter from 180 characters (`--warning-text` when full). Search matches highlight in the note. A footer row under a divider holds "Created …" on the left and a quiet red Delete (delete icon) on the right; a deleted row has a blue Restore.

Delete question: for an alias that has received mail, the "Last mail …" line takes `--warning-highlight` fill and `--warning-text` semibold, and the footer becomes a dark grey Cancel and a red Delete anyway (delete icon). No extra visible text appears.

## Site tile

A square of `--tile` in a row and `--tile-small` in a section header, with `--radius-tile` and `--radius-tile-small`. By default it shows the site's first letter in white on a colour picked by hashing the site key from a fixed eight-colour palette without red. Disabled, deleted and no-site aliases use `--tile-muted-surface` with a `--muted` letter; a no-site alias shows "@" and never an icon.

A saved site icon fills the whole tile, clipped to its radius, on `--tile-icon-surface`. On a disabled or deleted row it is greyscale at `--tile-icon-muted-opacity` on the grey surface. An icon that fails to decode falls back to the letter; a row never paints its letter and then swaps to the icon.

## Section header

A row of `--section-height`: the optional tile, the group name in semibold `--ink`, the count in `--muted` ("3 aliases", "3 matches" in Results), the sort chip on the first sorted group, and a chevron on collapsible groups (pointing sideways when collapsed). The title and chevron are one toggle covering the row; hover tints it `--hover-surface`.

The sort chip is a small `--chip-tint` chip of `--sort-chip-height` in a `--section-height` hit area, reading the sort and direction ("Last mail · newest", "Address · A–Z"). It sits on the first sorted group, never Just created, and opens the same funnel menu as the funnel button.

## Search and funnel menu

The search field is `--search-height` high with `--radius-field`, a `--border-strong` border that darkens on hover and turns `--accent` with `--focus-glow` on focus. Left to right: search icon, the filter chip (round, `--accent-tint` fill, `--accent` text; its word while the field is empty, then only icon and ×), the input, a clear × while typing, a `/` key hint while empty and unfocused, a thin divider and the funnel button. The funnel button tints `--accent-tint` while the filter or sort is not the default. The filter chip's × is drawn at `--search-chip-x` inside a `--quiet-height` hit area. Placeholders use `--text-faint`.

Typing `:` at the start opens the command list under the field: an icon, a mono command name, a `--muted` description and a count per row; the selected row takes `--accent-tint`.

The funnel menu is a popover of `--menu-width` with `--border-strong`, `--radius-row` and `--shadow-popover` (`--z-menu`). It has eight items in columns of check, icon, label and count: a Show heading with All, Active, Disabled; a divider; Deleted; a Sort by heading with Last mail, Created, Address; a divider; and a Reverse order item showing the current direction. Items are `--menu-item-height`; the highlighted item takes `--hover-surface`; the check is `--accent`. No filter is explained.

## Create bar and panel

The create bar is a split button of `--create-height` in `--accent` with white text and `--radius-field` outer corners: the main part ("Create github.xxxxx@fastmail.com", prefix in mono, suffix at `--on-accent-address`; "New alias" with no prefix) and a square chevron part behind a `--on-accent-divider` line, which rotates 180° while the panel is open. Hover brightens it. Its focus ring is `--ink`, outside the button.

- Busy: a spinner and "Creating…", then a check and "Copied" (or "Created" if the copy failed); presses are ignored meanwhile.
- Disabled: `--disabled-surface`, `--muted` text, a `--disabled-divider` line. Only token problems grey the chevron; an invalid option greys the main part only.

The panel hangs from the button (squared top corners, `--border-strong`, `--create-panel-padding`) with three lines, each an icon and dashed-underlined text: the address (prefix in mono, then the `--text-faint` suffix), the note, the linked domain with a × to clear it. A line becomes a bordered field of `--field-height` (the same height as the text line) with all text selected; both modes share one box, and a validation line adds height under its own line. A field's border is `--faint`, `--muted` on hover, `--accent` with `--focus-glow` on focus. While a create runs the lines and the × ignore presses.

Validation turns the field amber with one `--warning-text` line under it; a trimmed URL gets a `--muted` line. Placeholders read "Add a note" and "Fastmail picks the address".

A failed create adds a red footer attached under the button (`--danger-surface`, `--danger-border`, least height `--create-failure-height`): "Couldn’t create the alias. Try again." It has no button and fades out.

## Failure strip and failure bar

Failure strip: the bottom edge of a failed row's card in `--danger-surface` with `--danger-border` above it, `--danger` medium `--text-small` text: the failure ("Couldn’t enable", "Couldn’t save note" and so on), a quiet red Retry and a × ("Dismiss message"). It takes the card's corners when the row is collapsed.

Failure bar: a row of least height `--failure-bar-height` in the same danger colours with a `--danger-border` top line. One line button holds a warning icon, the failure text ("Couldn’t disable github.x7p2q" or "N changes didn’t save") and a quiet "Show" button with an eye icon; a separate × button sits beside it. Hover tints with `--danger-hover`.

## Undo bar

The Undo bar replaces the content of a deleted row's card, in `--surface-grey-2` with a `--border-strong` border, as tall as the collapsed card less its borders, so the list does not jump. It shows an icon, "`address` deleted" (address in mono) and a blue Undo button with an undo icon that tints `--accent-tint`. A line of `--undo-line-height` along the bottom in `--faint` shrinks over the undo window and pauses while the bar is hovered or keyboard focus is inside it.

## Footer

One row of `--footer-height` with a top `--border`, in `--muted` at `--text-small`. Left: the sync button, a circular-arrow icon and text. Right: the Settings gear. Both are quiet buttons (`.quiet-button` and `.icon-button` utilities in `base.css`) of `--icon-button` height that tint `--surface-grey` on hover.

- Synced: grey icon, "Synced 1 minute ago".
- Syncing: the icon spins, "Syncing…"; it finishes its turn before stopping.
- Just synced: the icon is `--success-text` and the text stays `--muted`, "Synced just now", for 2.5 s.
- Sync error: `--warning-icon` icon, `--warning-text` medium text, "Sync error · last synced 2 hours ago".
- Token error: the row turns `--danger-surface` with a `--danger-border` top line; the icon button and a red "Token error" link are `--danger`.

## Settings

Settings replaces the list on `--surface-grey-2`. A header of `--settings-header-height` holds a back arrow and the title; below it one `--surface` card of four rows (Account, Token, Status, Domain) of `--settings-row-height` with a label column of `--settings-label-width`. Under the card a four-step "How to set up" list; at the bottom a footer of `--footer-height` with the same sync button as the list footer (it spins and turns green likewise), in neutral grey text whatever went wrong because the status row names the problem. It does nothing while no token is set up or one is being checked.

- Token: an open field with show or hide and clear controls; once submitted, dots with a ×. A rejected token's dots are `--danger`; the field border stays.

Settings takes colours, radii and the gutter from tokens; its gaps, paddings, margins and borders are literal pixels.

- Status: a dot of `--status-dot` and text: Connected (`--success-switch`), Checking token… and Not set up (`--faint`), Couldn’t sync (`--warning-dot`, with a Retry that tints `--warning-highlight`), Invalid token and No Masked Email permissions (`--danger`).
- Domain: dashed-underlined text that becomes a field with all text selected.

## Motion

Transitions of the switch, borders, chevrons and chips take `--t-quick`. Animations:

- Row fade (`--t-row-fade`): a row that no longer matches the view holds, then fades, and the end removes it. Pointer movement restarts it, keyboard focus holds it; a row with a strip, Undo bar or open question does not fade.
- Undo line (`--t-undo`, linear): the 6 s undo window.
- Failure bar (`--t-failure-bar`, linear): holds, then fades and closes. Pointer movement or any key press restarts it, keyboard focus inside holds it.
- Create failure footer (`--t-create-failure`): holds, then fades.
- Sync icon (a turn) and Create spinner (`--t-spin`): continuous.

Under `prefers-reduced-motion` transitions are instant, the sync icon does not spin, and each fade becomes a short delay and a blink at the same end (`--t-row-fade-reduced` after `--t-row-fade-delay`, `--t-failure-bar-reduced` after `--t-failure-bar`, `--t-create-failure-reduced` after `--t-create-failure-delay`). The Undo line is hidden but the 6 s window still expires the bar.

## Focus, contrast and targets

- Every interactive element shows `--focus-ring` at `--focus-offset`; the row's copy target draws it around the whole card, inset; fields show focus through an `--accent` border and `--focus-glow`; the Create button uses `--ink`.
- Hit sizes: `--icon-button` for icon buttons, `--quiet-height` for quiet text buttons, small × and the filter chip's ×, `--search-button` for the funnel and the search clear ×, `--section-height` around the sort chip, `--menu-item-height` and `--command-height` for list items.
- Contrast: `--ink`, `--ink-2`, `--muted` and `--text-faint` meet AA on white; on grey cards `--muted` replaces `--text-faint`. White text on the tile palette, on `--accent` and the suffix at `--on-accent-address` meet at least 4.5:1.
