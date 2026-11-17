# Plan: Step 3: the list

> **Status: Implemented on `step-3-list` (2026-11-11). Merged into `main` on 2026-11-11 (e4a1330).** Owner decisions are O16–O23 and rulings R22–R68 in `docs/decisions.md`.

Spec: `design/handoff.md` §4, §5.1, §5.3, §5.4, §6, §8, §10–§12, §13 step 3, §20 ("Very large accounts", "Registrable-domain matching", "Pages with no domain", "Clipboard"). Owner decisions O1–O23 and rulings R1–R21 in `docs/decisions.md`. Repo rules: `CLAUDE.md`. Prototype reference: the Popup, Popup header, Section label and Alias row components (unpacked for reading only; nothing is copied).

## Goal

When the popup opens on a site, the list shows three groups: **Just created** (if any), **this site** (a letter tile plus the registrable domain, collapsible), and **Other aliases** (collapsible; called **All aliases** on a page with no site). The user can sort (persisted), filter (reset on each open), search (address, site, note) and type `:` commands, and open the funnel menu (Radix DropdownMenu). Rows show every state that step 3 can produce (see D1), copy their address on click, and expand to show read-only details. The §12 critique fixes that touch the list land here.

## Out of scope (later steps)

- Create bar and options panel, and anything that _sets_ Just created (step 4). Step 3 only renders the group from a `justCreatedId` input.
- Switch, note edit, delete with undo and the recent-mail confirm, restore, failure strips (step 5).
- Row fade, failure bar, persisted background failures (step 6).
- Saved site icons (step 7). Step 3 uses letter tiles only.
- Dark theme, i18n layer, `_execute_action` shortcut.

## Architecture

All list logic is pure core code, so it is unit-tested without a DOM. The UI only renders a view model and turns key and pointer events into calls.

New core modules (each with a colocated `*.test.ts`):

| Module                      | Exports                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core/site.ts` (extend) | `siteKey(forDomainOrOrigin): string \| null`: the registrable domain via `tldts.getDomain` (O17); full host for IP addresses and `localhost`; null for no site. `siteHost` stays for display.                                                                                                                                                           |
| `src/core/tile.ts`          | `tileColour(siteKey)`: FNV-1a hash into a fixed palette of 8 colours. A unit test checks that every colour gives at least 4.5:1 contrast with the white letter. Brought forward from step 7 because the site header needs the tile (ruling R28).                                                                                                        |
| `src/core/list/sort.ts`     | `SortKey`, `SortPrefs`, `DEFAULT_SORT`, `compareAliases(prefs)`, `parseSortPrefs(unknown)` (an unknown stored shape falls back to the default).                                                                                                                                                                                                         |
| `src/core/list/filter.ts`   | `Filter = 'all' \| 'active' \| 'disabled' \| 'deleted'`, `matchesFilter`, `countByFilter(aliases)` (pending excluded, O4).                                                                                                                                                                                                                              |
| `src/core/list/search.ts`   | `normaliseQuery`, `matchesQuery(alias, q)` over email, site host and note, `highlight(text, q)` returning segments.                                                                                                                                                                                                                                     |
| `src/core/list/view.ts`     | `buildListView({ aliases, currentSite, filter, sort, query, justCreatedId })` returns `{ mode: 'groups' \| 'results', groups: [{ id, label, tile?, count, collapsible, showsSortChip, rows, emptyText? }], counts, placeholder }`. Sorting, filtering, search, group membership, counts, empty-state copy and sort-chip placement are all decided here. |
| `src/core/list/commands.ts` | `commandMatches(input, filter, counts)` for `:` input; `commandKey(state, key)` is a small reducer for ArrowUp/Down, Enter/Tab and Esc, so the combobox keyboard rules are tested in core.                                                                                                                                                              |
| `src/core/list/wording.ts`  | The sort and direction words (one source for the chip, menu and reverse row; D4) and the filter and command labels (O22: no filter explanations).                                                                                                                                                                                                       |

Storage: one new non-secret key, `listSort` (`{ key, reversed }`), written by the popup and kept when the token is cleared. Filter, query, expanded row and collapsed groups live in React state and reset on each open (§19).

UI (in `src/ui/components/`): `SearchField` (chip, input, clear, `/` hint, divider, funnel trigger, command listbox), `FunnelMenu` (Radix), `SectionHeader`, `AliasList` (groups and empty states), and `AliasRow` (tile colour, disabled and deleted looks, expand, copy feedback). `App.tsx` gains `useCurrentSite()` (via `platform.currentSite`) and `useSortPrefs()`.

New runtime dependency: `@radix-ui/react-dropdown-menu@2.2.1` (released 2026-10-12; its peer range includes React 19) and `tldts@7.4.19` (released 2026-10-20; its `tldts-core` dependency must also resolve to a release at least 14 days old). No test dependencies (O18).

## Owner decisions (settled)

- **D1. Which row states step 3 builds. Decided (O16):** only the states step 3 can produce: enabled, disabled, deleted (through the Deleted filter), expanded (read-only details), Copied, and the Just created group (core and preview only). The switch stays visible but does nothing until step 5. The undo bar, failure strip and fade wait for steps 5 and 6.
- **D2. Registrable-domain matching. Decided (O17):** subdomains group under the registrable domain (`login.github.com` with `github.com`), and the expanded row shows the alias's full host. Matching uses `tldts` 7.4.19 (pinned) with its default `allowPrivateDomains: false`, so platform subdomains group too (`a.github.io` with `b.github.io`, under `github.io`). Cost: +130 KB minified (47 KB gzip) on the 238 KB popup chunk; about 45 KB of that is private-section data the default ignores (`tldts-icann` would drop it). Step 4's prefix ("github" from `login.github.com`) uses the same function.
- **D3. UI component tests. Decided (O18):** not in step 3. Step 3 keeps its logic in core reducers (node tests) and covers the UI wiring with the e2e script. The harness comes before step 5, as Vitest browser mode on Playwright Firefox.
- **D4. Sort wording. Decided (O19):** Last mail / Created / Address; direction words Newest first / Oldest first and A–Z / Z–A; the chip shows both ("Last mail · newest").
- **D5. Where "Copied" shows. Decided (O20):** "✓ Copied" replaces the note text for 1.5 s; the address, switch and mail age stay put.
- **D6. Funnel menu. Decided (O22, superseding O21):** all eight items, in the prototype's menu design (check, icon, label, count; "Reverse order" is a `menuitemcheckbox` showing the direction). No explanations on the filters. The `:` list keeps the prototype's descriptions. §12.6 Disabled vs Deleted is parked as P7.
- **D7. Large accounts. Decided (O23):** a few hundred aliases at most; render every row with no virtualisation, cap or `content-visibility`. The e2e script times a 500-alias fixture (under 100 ms).

## Rulings (approved with the plan; R38–R51, made while detailing the tasks, are in `docs/decisions.md`)

| #   | Ruling                                                                                                                                                                                                                                                                                                                                                                                                                                | Why                                                                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| R22 | The sort chip sits on the first **sorted** header: this site, else Other/All aliases, else Results. Just created never carries it. **Conflicts with handoff §4** ("the first list header always carries a sort chip"); the prototype puts it on the site header even when Just created is above. Proposed handoff edit: "the first sorted header".                                                                                    | Just created holds one alias and isn't sorted; a chip there would describe a sort it doesn't apply.                                   |
| R23 | Section headers are 28 px tall (the prototype uses 28; §5.4 says 26). The title and chevron are one toggle button with `aria-expanded` (§12.4). The sort chip is a 28 px tall button with a 20 px visual pill, so the first header has two tab stops.                                                                                                                                                                                 | §12.4 asks for a 28 px chip and fewer tab stops; a 28 px control can't fit in a 26 px row.                                            |
| R24 | Sort and direction persist in `storage.local` key `listSort`. Clearing the token keeps it. Filter, search, expanded row and collapsed groups reset on each open. "Collapse state is per session" (§5.4) means per popup open, as §19 says.                                                                                                                                                                                            | §5.3, §19.                                                                                                                            |
| R25 | Search: the query is trimmed and lower-cased, then matched as a substring of the email, the site **host** (not the raw `https://` origin, or "https" would match everything) and the note. It applies within the current filter, as in the prototype. Matches highlight in the note only (§5.1). Just created is hidden while searching, and its alias appears in Results if it matches.                                              | §5.3 "global" means across groups, not across filters. The prototype's no-results copy ("No disabled aliases match …") confirms this. |
| R26 | Ordering. Last mail (O19): by `lastMessageAt`, never-mailed aliases last in both directions, ties broken by newest created then by address. Created: by `createdAt`, ties by address. Address: the alias email, compared with `Intl.Collator('en', { numeric: true })`. Reverse flips only the primary key. Choosing a sort resets the direction to its default (§5.3).                                                               | §5.3 says never-mailed aliases always go last; ties must be stable or rows reshuffle on every sync.                                   |
| R27 | Group membership: an alias is in "this site" when its `siteKey` equals the current tab's. Aliases with no site are always in Other. The site group shows even with no matching aliases, with empty-state copy. IP addresses and `localhost` are sites keyed by the full host. Only `http:` and `https:` tabs have a site (already true in `currentSite`).                                                                             | §5.1, §20 "Pages with no domain".                                                                                                     |
| R28 | Letter tiles use `tileColour(siteKey)` now (step 7 keeps the saved-icon part). Disabled and deleted tiles use a grey surface with a `--muted` letter instead of white at 45% (§12.2: that is 2.9:1). The palette is my pick, flagged for the designer.                                                                                                                                                                                | The site header needs a tile; the current placeholder colour is a fake.                                                               |
| R29 | Counts all come from the cache, with pending excluded. Section headers count the group's aliases under the current filter (ignoring search); Results counts matches ("3 matches"). The placeholder reads "Search N aliases" with N = the All count, or "Search" when a filter chip is showing. This settles §12.6 item 2: the prototype's mismatch came from hard-coded sample counts.                                                | §3.5, §5.3.                                                                                                                           |
| R30 | Empty-state copy: "No aliases for github.com yet. Create makes one and copies it." / "No disabled aliases for github.com." / "No aliases yet" / "No aliases match “x”." / "No disabled aliases match “x”." The prototype says "New alias", which the button doesn't show on a site (§12.6). Until step 4 lands, the copy names a button that isn't built yet.                                                                         | §12.6.                                                                                                                                |
| R31 | The expanded row is read-only in step 3: the note as text, the alias's full host (O17) or "No site", "Last mail …" or "No mail yet" (hover shows the exact date), the Disabled or Deleted status line, and "Created …". No Delete or Restore button until step 5. One row is expanded at a time; changing the filter collapses it.                                                                                                    | Follows O16; the prototype's `expandedId` is single.                                                                                  |
| R32 | Truncation tooltips (§12.6, P5): the copy target's `title` is the full address, plus the full note on a second line. **This fixes a step 2 bug:** the existing `title` attributes on the address and note can never show, because `.alias-row__text` has `pointer-events: none`.                                                                                                                                                      | The text has to stay click-through so the whole card copies.                                                                          |
| R33 | Clipboard: `navigator.clipboard.writeText` only. If it rejects, a red "Couldn’t copy" replaces the note text for 3 s (the Copied slot, O20), announced as an alert. No `execCommand` fallback: it's deprecated and would need `clipboardWrite` to be reliable, which is a new permission.                                                                                                                                             | §20 "Clipboard"; CLAUDE.md permission rule.                                                                                           |
| R34 | Keyboard: `/` focuses search unless focus is in a field or a modifier is held. Esc in search blurs it. Backspace in an empty field clears the filter chip. `:` at the start opens a `role="listbox"` of `role="option"` items under an input with `role="combobox"`, `aria-expanded` and `aria-activedescendant`. ArrowUp/Down wrap; Enter or Tab accepts; Esc closes the list. Accepting clears the query.                           | §5.3, §11; matches the prototype.                                                                                                     |
| R35 | The funnel menu is controlled (`open` state) and always anchors to the funnel. The sort chip opens the same menu. On close, focus goes back to whichever control opened it (Radix `onCloseAutoFocus` is prevented and focus set by hand). Show and Sort are `DropdownMenu.RadioGroup`s with `menuitemradio`. "Reverse order" is a `DropdownMenu.CheckboxItem` (O22) whose `onSelect` calls `preventDefault()` so the menu stays open. | §5.3, §11, §15.                                                                                                                       |
| R36 | Changing filter, sort, direction or search releases Just created (§6). Only a filter change collapses the expanded row.                                                                                                                                                                                                                                                                                                               | §6; the prototype does the same.                                                                                                      |

## Tasks

Task 0 (plan, decisions and rulings) is done by the controller. Each task below is one commit (or a few small ones) on branch `step-3-list`. The pre-commit hook runs `pnpm check`; it must pass. Rulings R38–R51 referenced below are in `docs/decisions.md` and in the table above them in this plan.

### Task 1: `tldts` and `siteKey`

Files: `package.json`, `pnpm-lock.yaml`, `src/core/site.ts`, `src/core/site.test.ts`.

1. Add `tldts` as a runtime dependency pinned to exactly `7.4.19` (`pnpm add tldts@7.4.19 --save-exact`). The workspace refuses versions younger than 14 days; if `tldts-core` cannot resolve, report it, do not override the age limit. Confirm in the lockfile which `tldts-core` version was resolved and that it is at least 14 days old (released on or before 2026-10-27).
2. In `src/core/site.ts` add:

```ts
/**
 * Grouping key (O17): the registrable domain, so login.github.com and github.com share a key.
 * Private Public Suffix List entries are ignored (tldts default), so a.github.io and b.github.io
 * both give "github.io". IP addresses and "localhost" key on the full host. When tldts finds no
 * registrable domain (for example a bare public suffix such as "co.uk"), the lower-cased host is
 * the key (R40). Null for no site.
 */
export function siteKey(forDomain: string): string | null;
```

Implementation: parse the host exactly as `siteHost` does but keep `www.` (lower-case the host). Use `import { parse } from 'tldts'`: if `isIp` is true, or the host is `localhost`, return the host; else return `domain ?? host`. 3. Change `tileLetter` to take its letter from `siteKey` instead of `siteHost` (R40), so `https://login.github.com` gives `G`. Keep `@` for no site. 4. `siteHost` is unchanged (it stays the display host). 5. Tests in `src/core/site.test.ts` (add to the existing file, keep existing tests passing; update the tileLetter expectations that change): `https://login.github.com` → `github.com`; `github.com` (bare) → `github.com`; `https://www.example.co.uk` → `example.co.uk`; `https://news.bbc.co.uk` → `bbc.co.uk`; `https://a.github.io` and `https://b.github.io` → both `github.io`; `http://127.0.0.1:8080` → `127.0.0.1`; `http://[::1]:3000` → `[::1]` or `::1` (assert what `URL.hostname` gives, consistently); `http://localhost:3000` → `localhost`; `co.uk` → `co.uk`; `''` and `'   '` → null; `'not a url %%%'` → null; upper-case input `HTTPS://GitHub.COM` → `github.com`. `tileLetter('https://login.github.com')` → `G`.

### Task 2: tile colours

Files: `src/core/tile.ts`, `src/core/tile.test.ts`.

```ts
/** Letter-tile colours (R38): each gives at least 5:1 contrast with the white letter. */
export const TILE_PALETTE: readonly string[] = [
  '#4338CA',
  '#0E7490',
  '#0F766E',
  '#15803D',
  '#B45309',
  '#BE185D',
  '#A21CAF',
  '#6D28D9',
];
/** The tile colour for a site key (from siteKey); null for no site (the grey "@" tile). */
export function tileColour(key: string | null): string | null;
```

Hash: 32-bit FNV-1a over the key's UTF-16 code units (offset basis `0x811c9dc5`, prime `0x01000193`, using `Math.imul` and `>>> 0`), index `hash % TILE_PALETTE.length`.

Tests: every palette entry has WCAG contrast ≥ 4.5 against `#FFFFFF` (compute relative luminance in the test); the same key always gives the same colour; `null` gives `null`; across the 40 keys `site0.com` … `site39.com` at least 6 distinct colours appear; the function only ever returns palette entries.

### Task 3: filter and search

Files: `src/core/list/filter.ts`, `src/core/list/filter.test.ts`, `src/core/list/search.ts`, `src/core/list/search.test.ts`.

`filter.ts`:

```ts
export type Filter = 'all' | 'active' | 'disabled' | 'deleted';
export const FILTERS: readonly Filter[] = ['all', 'active', 'disabled', 'deleted'];
/** all = enabled and disabled; active = enabled. Pending never matches (O4). */
export function matchesFilter(alias: MaskedEmail, filter: Filter): boolean;
export interface FilterCounts {
  all: number;
  active: number;
  disabled: number;
  deleted: number;
}
/** Counts over the whole cached list, pending excluded; all = active + disabled. */
export function countByFilter(aliases: readonly MaskedEmail[]): FilterCounts;
```

`search.ts`:

```ts
/** Trimmed and lower-cased. */
export function normaliseQuery(raw: string): string;
/** q must already be normalised. '' matches everything. Substring match on the email, the display
 *  host (siteHost, so the "https://" of the stored origin never matches) and the note (R25). */
export function matchesQuery(alias: MaskedEmail, q: string): boolean;
export interface Segment {
  text: string;
  match: boolean;
}
/** Splits text into segments, marking every non-overlapping case-insensitive occurrence of q.
 *  q '' → one unmatched segment; text '' → []. If lower-casing changes the text's length
 *  (for example "İ"), returns one unmatched segment (R48). */
export function highlight(text: string, q: string): Segment[];
```

Tests: each filter against each state including `pending`; counts with a mixed list (pending excluded, all = active + disabled); query matches on email, host, note; `https` matches nothing when no address, host or note contains it; a `login.github.com` origin matches `login`; case-insensitivity; highlight with zero, one and several occurrences, a match at the start and the end, adjacent occurrences, the `İ` fallback, and empty inputs.

### Task 4: sort and wording

Files: `src/core/list/sort.ts`, `src/core/list/sort.test.ts`, `src/core/list/wording.ts`, `src/core/list/wording.test.ts`, `src/core/connection/state.ts` (add the key).

In `state.ts` add `listSort: 'listSort'` to `KEYS` (non-secret; `clearToken` must not remove it, and it does not today).

`sort.ts`:

```ts
export type SortKey = 'last-mail' | 'created' | 'address';
export interface SortPrefs {
  key: SortKey;
  reversed: boolean;
}
export const DEFAULT_SORT: SortPrefs = { key: 'last-mail', reversed: false };
/** Comparator for Array.prototype.toSorted. */
export function compareAliases(prefs: SortPrefs): (a: MaskedEmail, b: MaskedEmail) => number;
/** A stored value of unknown shape falls back to DEFAULT_SORT. */
export function parseSortPrefs(value: unknown): SortPrefs;
/** Choosing a sort resets the direction to its default (§5.3). */
export function chooseSort(key: SortKey): SortPrefs;
export function reverseSort(prefs: SortPrefs): SortPrefs;
```

Ordering (R26): default directions are last-mail newest first, created newest first, address A–Z. `reversed` flips only the primary key. Last mail: aliases with `lastMessageAt === null` (or an unparseable date) always sort after mailed ones in both directions; among equal last-mail times, and among never-mailed aliases, the tie-break is newest `createdAt` first, then address A–Z. Created: ties by address A–Z. Address: compare `email` with a module-level `new Intl.Collator('en', { numeric: true, sensitivity: 'base' })`; ties by `id`. Tie-breaks never flip with `reversed`.

`wording.ts` (O19, R43, O22):

```ts
export const SORT_LABEL: Record<SortKey, string> = {
  'last-mail': 'Last mail',
  created: 'Created',
  address: 'Address',
};
/** 'Newest first' | 'Oldest first' (last-mail, created) or 'A–Z' | 'Z–A' (address). */
export function directionLabel(prefs: SortPrefs): string;
/** 'Last mail · newest', 'Last mail · oldest', 'Created · newest', 'Created · oldest', 'Address · A–Z', 'Address · Z–A'. */
export function sortChipText(prefs: SortPrefs): string;
/** 'Sorted by last mail, newest first. Click to change.' / 'Sorted by date created, oldest first. Click to change.' / 'Sorted by address, Z–A. Click to change.' */
export function sortChipTooltip(prefs: SortPrefs): string;
export const FILTER_LABEL: Record<Filter, string> = {
  all: 'All',
  active: 'Active',
  disabled: 'Disabled',
  deleted: 'Deleted',
};
/** The `:` command list's descriptions, from the prototype (O22). */
export const COMMAND_DESCRIPTION: Record<Filter, string> = {
  active: 'Active aliases',
  disabled: 'Disabled aliases',
  deleted: 'Deleted aliases · mail bounces',
  all: 'Clear the filter',
};
```

Use the en dash `–` (U+2013) in A–Z and the middle dot `·` (U+00B7) with a space either side. Tests: every ordering rule above (including never-mailed last in both directions, tie-breaks unaffected by reverse, numeric collation `a2` before `a10`), `parseSortPrefs` with `undefined`, `null`, a string, an unknown key, a non-boolean `reversed` and a valid value; `chooseSort` resets `reversed`; all six chip texts and tooltips.

### Task 5: list view model

Files: `src/core/list/view.ts`, `src/core/list/view.test.ts`, `src/core/connection/presentation.ts` (remove `visibleAliases` and its tests once nothing uses it; `App.tsx` still uses it until Task 11, so leave it in place in this task).

```ts
export interface ListViewInput {
  aliases: readonly MaskedEmail[];
  /** The current tab's origin, or null when the page has no site. */
  currentSite: string | null;
  filter: Filter;
  sort: SortPrefs;
  /** Raw search text (normalised inside). */
  query: string;
  justCreatedId: string | null;
}
export type GroupId = 'just-created' | 'site' | 'other' | 'results';
export interface ListGroup {
  id: GroupId;
  label: string;
  /** Site group only. */
  tile: { letter: string; colour: string } | null;
  /** '3 aliases', '1 alias', '0 aliases', '3 matches', '1 match'; '' for Just created. */
  countText: string;
  collapsible: boolean;
  showsSortChip: boolean;
  rows: MaskedEmail[];
  /** Set only when rows is empty. */
  emptyText: string | null;
}
export interface ListView {
  mode: 'groups' | 'results';
  groups: ListGroup[];
  counts: FilterCounts;
  /** Search field placeholder (R29). */
  placeholder: string;
  /** Search field accessible name: 'Search aliases', 'Search active aliases', 'Search disabled aliases', 'Search deleted aliases'. */
  searchLabel: string;
}
export function buildListView(input: ListViewInput): ListView;
```

Rules:

- The pool is every alias whose state is not `pending`. Rows in every group are sorted with `compareAliases(sort)`. Compute each alias's `siteKey` once per call (cache by `forDomain`).
- **Results mode** when `normaliseQuery(query) !== ''`: exactly one group `{ id: 'results', label: 'Results', countText: '<n> matches' | '1 match', collapsible: false, showsSortChip: true }` with every pool alias matching the filter and the query, Just created included if it matches. Empty text: filter all → `No aliases match “<query trimmed>”.`; otherwise `No <word> aliases match “<query trimmed>”.` with word `active`, `disabled` or `deleted`. Curly quotes “ ” (U+201C, U+201D).
- **Groups mode** otherwise, in this order:
  - `just-created`: present only when `justCreatedId` names an alias in the pool (regardless of filter). Label `Just created`, the one alias, countText '', not collapsible, no sort chip. That alias is excluded from the other groups.
  - `site`: present only when `siteKey(currentSite)` is not null. Label = that key (for example `github.com`); tile = `{ letter: tileLetter(currentSite), colour: tileColour(key) }`; rows = pool aliases with the same `siteKey` that match the filter; collapsible; countText = `<n> aliases` / `1 alias`. Empty text: filter all → `No aliases for <key> yet. Create makes one and copies it.`; otherwise `No <word> aliases for <key>.`
  - `other`: always present. Label `Other aliases` when a site group exists, `All aliases` otherwise. Rows = the remaining pool aliases (including no-site aliases) that match the filter; collapsible; countText as above. Empty text: with a site group, filter all → `No other aliases.`, else `No other <word> aliases.` (R42); without a site group, filter all → `No aliases yet`, else `No <word> aliases.`
  - `showsSortChip` (R22): true on the site group when it exists, otherwise on the other group; never on Just created.
- `counts` = `countByFilter(input.aliases)`.
- `placeholder`: filter ≠ all → `Search`; else `counts.all === 0` → `Search aliases`; `1` → `Search 1 alias`; otherwise `Search <n> aliases`.

Tests: one test per rule above, including: subdomain aliases land in the site group; a no-site alias always lands in Other; Just created excluded from site and Other and hidden in results mode unless it matches; justCreatedId naming a pending or unknown alias gives no group; each empty text for each filter; chip placement with and without a site and with Just created present; placeholder variants; pending aliases never appear or count. Performance: building the view for 500 aliases (half on one site) completes in under 50 ms, measured as the median of 5 runs after one warm-up.

### Task 6: `:` commands

Files: `src/core/list/commands.ts`, `src/core/list/commands.test.ts`.

```ts
export type CommandId = Filter;
export interface CommandOption {
  id: CommandId;
  /** ':active' */ name: string;
  description: string;
  count: number;
}
/** True for ':' followed by letters only (case-insensitive): ':', ':act', ':DELETED'. */
export function isCommandInput(input: string): boolean;
/** Options whose name starts with the typed text, in the order active, disabled, deleted, then all
 *  (all only when filter !== 'all'). Counts: active → counts.active, disabled → counts.disabled,
 *  deleted → counts.deleted, all → counts.all. Descriptions from COMMAND_DESCRIPTION. [] when the input
 *  is not command input. */
export function commandOptions(
  input: string,
  filter: Filter,
  counts: FilterCounts,
): CommandOption[];
export type CommandKeyResult =
  | { type: 'move'; highlighted: number }
  | { type: 'accept'; id: CommandId }
  | { type: 'close' }
  | { type: 'none' };
/** ArrowDown/ArrowUp move with wrap-around; Enter or Tab accept the highlighted option (an
 *  out-of-range index is clamped); Escape closes; anything else, or an empty option list, is 'none'. */
export function commandKey(
  key: string,
  highlighted: number,
  options: readonly CommandOption[],
): CommandKeyResult;
```

Tests: `:` alone lists three (or four with a filter on); `:d` lists disabled and deleted; `:x` lists none; `:all` only with a filter on; upper case input; `:active ` (trailing space) and `a:` are not command input; every key result including wrap-around in both directions and clamping.

### Task 7: section header

Files: `src/ui/components/SectionHeader.tsx`, `src/ui/components/SectionHeader.css`, `src/ui/styles/tokens.css`, `src/ui/icons.tsx` (if a new icon is needed).

Read `.superpowers/sdd/step-3-list/design-ref.md` (Section label) for the visual values; map every value to a token (add tokens as needed, for example `--section-height: 28px`, `--sort-chip-height: 20px`, `--chip-tint: rgb(20 23 28 / 0.06)`, `--chip-tint-hover: rgb(20 23 28 / 0.11)`, `--hover-surface: #f1f3f6`).

```tsx
interface SectionHeaderProps {
  label: string;
  countText: string;
  tile: { letter: string; colour: string } | null;
  /** Present for collapsible groups. */
  collapse: { collapsed: boolean; onToggle(): void; controls: string } | null;
  /** Present on the header that carries the sort chip. */
  sortChip: {
    text: string;
    tooltip: string;
    onOpen(): void;
    buttonRef?: React.Ref<HTMLButtonElement>;
  } | null;
}
```

Layout (R23, R41): one row, `--section-height` (28 px) tall, inside an `<h2>` for the group name semantics. Visual order is the prototype's: [18 px tile] [label, 12 px semibold, ellipsis] [count, 12 px `--muted`] … [sort chip] [chevron]. For a collapsible header the toggle is one `<button aria-expanded aria-controls>` that covers the whole row (absolutely positioned, the same pattern as `.alias-row__copy`); its accessible name is `<label>, <countText>` (for example "github.com, 3 aliases"); the chevron is a decorative icon at the row's right end that rotates when collapsed; the row hover tint is the prototype's. The sort chip is a separate `<button>` above the toggle: a 28 px tall hit area containing the 20 px visual pill (radius 6 as in the prototype), with `title` = the tooltip and accessible name = the tooltip text. So the first header has two tab stops. A non-collapsible header (Just created, Results) has no toggle and no chevron. The tile is `aria-hidden`.

No unit tests (O18); the e2e script covers it in Task 12. Keep `pnpm check` and `pnpm build` passing.

### Task 8: alias row

Files: `src/ui/components/AliasRow.tsx`, `src/ui/components/AliasRow.css`, `src/ui/styles/tokens.css`, `src/ui/icons.tsx`, `src/core/relativeTime.ts`, `src/core/relativeTime.test.ts`.

Read `.superpowers/sdd/step-3-list/design-ref.md` (Alias row) for the visual values, and handoff §5.1 for the row states.

1. Core: add `formatDateTime(date: Date): string` to `src/core/relativeTime.ts`, giving `12 Mar 2025, 14:05` (en-GB, 24-hour, built from `formatToParts` like `formatDate`, so `Sep` not `Sept`) (R44). Tests including September, midnight `00:05`, and a single-digit day.
2. New props:

```tsx
interface AliasRowProps {
  alias: MaskedEmail;
  now: Date;
  /** Normalised search query; highlights matches in the note (R25). */
  query: string;
  expanded: boolean;
  onToggleExpand(): void;
  onCopy(): void;
  feedback: 'copied' | 'copy-failed' | null;
  justCreated: boolean;
}
```

3. Tile: background `tileColour(siteKey(alias.forDomain))`; no site → grey tile with `@`. Disabled and deleted rows: tile background `#E9ECEF` (new token `--tile-muted-surface`) with a `--muted` letter (R39, 5.06:1). Remove the `PLACEHOLDER` colour.
4. States (§5.1, O16): enabled (white), disabled (`--surface-grey`, address and note `--muted`), deleted (grey card, address and note `--text-faint`, no switch: a grey "Deleted" badge in the switch's place, 11.5 px), just created (`--success-surface` card, `--success-border` border). The switch stays rendered for enabled and disabled rows but has no click handler until step 5 (O16).
5. Note line: the note with search matches wrapped in `<mark>` using `--warning-match` (from `highlight`). With `feedback === 'copied'` the note text is replaced by "✓ Copied" in `--success-text` for as long as the prop is set (O20); with `'copy-failed'` by "Couldn’t copy" in `--danger` (R33). The address, switch and mail age never move.
6. Copy (R32, R46): the copy target button's `title` is the full address, plus a newline and the full note when there is one; its accessible name stays `Copy <address>`. Remove the `title` attributes from the address and note spans (they can never show: `.alias-row__text` has `pointer-events: none`). The mail-age span keeps its tooltip (`Last mail <relativeLong> · <formatDateTime>` or `No mail yet`) and its click also calls `onCopy`.
7. Expand (R31, O17): the chevron button has `aria-expanded`, `aria-controls` (the details id) and the label `Show details` / `Hide details`. The expanded card gets the `--border-strong` border. Below a 1 px `--border` divider, read-only lines: the note (or `No note` in `--text-faint`, R45), the full display host from `siteHost` in monospace (or `No site` in `--text-faint`), `Last mail <relativeLong>` (title = `formatDateTime`) or `No mail yet`, then for disabled rows `Disabled · mail goes to Trash` and for deleted rows `Deleted · mail bounces` in `--danger`, then a footer line `Created <relativeLong, first letter lower-case>` (title = `formatDateTime`). No Delete or Restore button (step 5).
8. Icons: draw any new icons in the style of `src/ui/icons.tsx` (R47); do not copy prototype SVG markup.

`App.tsx` still renders the old props until Task 11; update the call site minimally so the build passes (pass `query=""`, `expanded={false}`, no-op handlers, `feedback={null}`, `justCreated={false}`).

### Task 9: search field

Files: `src/ui/components/SearchField.tsx`, `src/ui/components/SearchField.css`, `src/ui/styles/tokens.css`, `src/ui/icons.tsx`.

Read `.superpowers/sdd/step-3-list/design-ref.md` (Popup header) and handoff §4 item 2, §5.3 and §11.

```tsx
interface SearchFieldProps {
  /** The query the list uses. Command input (':…') is never passed up as a query. */
  query: string;
  onQuery(query: string): void;
  filter: Filter;
  onFilter(filter: Filter): void;
  counts: FilterCounts;
  placeholder: string;
  label: string;
  /** Rendered after the divider: the funnel trigger and menu (Task 10). */
  funnel: React.ReactNode;
}
```

Behaviour (R33, §5.3):

- A 36 px field (8 px radius, 1 px `--border-strong`), containing in order: search icon, filter chip (only when filter ≠ all), the input, a clear × (only while the input has text; aria-label `Clear search`; clears and keeps focus), a `/` key hint (only when the input is empty and unfocused; `aria-hidden`), a 1 × 18 px divider, then `funnel`. Placeholder text in `--text-faint` (§12.2).
- Filter chip: round (`--radius-chip`), `--accent-tint` fill, `--accent` text, with the filter's icon; shows the filter word (`FILTER_LABEL`) while the input is empty and only the icon while typing; an × button with aria-label `Clear filter`. Backspace in an empty input also clears the filter.
- `/` anywhere in the popup focuses the input, unless focus is in an input, textarea, select or contenteditable, or Ctrl, Meta or Alt is held (listen on `document`; remove on unmount). Esc in the input blurs it (when the command list is closed).
- Command mode: when the input value satisfies `isCommandInput`, the query passed up is `''` and a `role="listbox"` opens under the field with the `commandOptions` as `role="option"` items (`aria-selected` on the highlighted one; each shows the name in monospace, the description in `--muted`, the count right-aligned). The input has `role="combobox"`, `aria-expanded`, `aria-controls` and `aria-activedescendant`. Keys go through `commandKey`: move, accept (call `onFilter(id)`, clear the input), close (clear command mode, keep the text). Mouse: an option's `mousedown` is `preventDefault`ed (keeps focus) and its click accepts. Blur closes the list.
- The input's accessible name is `label`.

No unit tests (O18). Not yet rendered by `App` (Task 11); keep `pnpm check` and `pnpm build` passing.

### Task 10: funnel menu and sort persistence

Files: `package.json`, `pnpm-lock.yaml`, `src/ui/components/FunnelMenu.tsx`, `src/ui/components/FunnelMenu.css`, `src/ui/styles/tokens.css`, `src/ui/icons.tsx`, `src/ui/hooks/useSortPrefs.ts`.

1. Add `@radix-ui/react-dropdown-menu` pinned to exactly `2.2.1`. Every `@radix-ui/*` package it pulls in must resolve to a release at least 14 days old (the workspace enforces this; report if it cannot resolve, never override). Radix is used only here (CLAUDE.md).
2. `useSortPrefs(): { prefs: SortPrefs; setPrefs(next: SortPrefs): void }` reads `KEYS.listSort` with `useStored`, passes it through `parseSortPrefs`, and writes with `platform.storage.set({ [KEYS.listSort]: next })` (R24).
3. `FunnelMenu`:

```tsx
interface FunnelMenuProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** Focus goes back here on close; null means the funnel trigger (R35). */
  returnFocusTo: React.RefObject<HTMLElement | null> | null;
  filter: Filter;
  onFilter(filter: Filter): void;
  counts: FilterCounts;
  sort: SortPrefs;
  onSort(key: SortKey): void;
  onReverse(): void;
}
```

The trigger is the 26 px funnel button (`DropdownMenu.Trigger asChild`), aria-label and title `Filter and sort`. The content is 256 px wide (token), anchored to the funnel, in the prototype's menu design (O22; see design-ref): a check column, an icon column, the label, and the count on the right. Sections in order: label `Show`; a `RadioGroup` with All (`counts.all`), Active, Disabled; a separator; Deleted (in the same radio group, with its count); a separator; label `Sort by`; a `RadioGroup` with Last mail, Created, Address (each with an icon; `SORT_LABEL`); a separator; `Reverse order` as a `CheckboxItem` (checked when `sort.reversed`) showing `directionLabel(sort)` on the right, whose `onSelect` calls `event.preventDefault()` so the menu stays open. No explanations on the filters (O22). Choosing a filter or a sort closes the menu (Radix default). `onCloseAutoFocus`: `preventDefault()`, then focus `returnFocusTo?.current` or the trigger. 4. Run `pnpm build` and `pnpm lint:ext`; report the popup chunk size before and after, and any new `web-ext lint` warnings.

No unit tests (O18). Not yet rendered by `App` (Task 11).

### Task 11: compose the list in the popup

Files: `src/ui/App.tsx`, `src/ui/App.css`, `src/ui/components/AliasList.tsx`, `src/ui/components/AliasList.css`, `src/ui/hooks/useCurrentSite.ts`, `src/core/connection/presentation.ts` and its test (remove `visibleAliases`), `src/shell/preview/platform.ts`, `src/entrypoints/popup/main.tsx`.

1. `useCurrentSite(): { origin: string | null; loaded: boolean }` calls `platform.currentSite.get()` once; a rejection counts as no site. The popup's load gate waits for it too, so the list never paints "All aliases" and then switches to the site groups (R50).
2. `App` list view, top to bottom: the `SearchField` (header, padding per §4: 12 px top, 16 px sides), the scrolling list (`AliasList`), the footer. State: `filter` (starts `all` each open), `query`, `expandedId`, `collapsed: { site: boolean; other: boolean }` (both false each open), `justCreatedId` (null; step 4 sets it), `menuOpen`, the control that opened the menu (funnel or sort chip, R35), `copyFeedback: { id: string; kind: 'copied' | 'copy-failed' } | null`.
3. `buildListView` (memoised) drives everything: `AliasList` renders each group's `SectionHeader` (sort chip from `sortChipText` / `sortChipTooltip` on the group with `showsSortChip`; collapse for collapsible groups; collapsed groups hide their rows; each group's rows container has the id the header's `aria-controls` names) and its rows, or the group's `emptyText` in `--text-faint`. The sort chip opens the funnel menu with focus returning to the chip.
4. Handlers: filter change → set filter, collapse the expanded row, release Just created (R35, R36); query change, sort choice and reverse → release Just created; sort choice uses `chooseSort`, reverse uses `reverseSort`, both persist through `useSortPrefs`. Only one row is expanded at a time.
5. Copy: `platform.clipboard.writeText(alias.email)`; on success `copyFeedback = copied` for 1500 ms; on rejection `copy-failed` for 3000 ms (constants, not magic numbers; clear the timer on unmount and on a new copy). Announce through one visually hidden `role="status"` region ("Copied <address>") and one `role="alert"` region ("Couldn’t copy"), outside the rows.
6. Remove `visibleAliases` from `presentation.ts` and its tests (nothing else uses it).
7. Preview platform (R15, R51): `?site=<host>` makes `currentSite.get()` return `{ origin: 'https://<host>', favIconUrl: null }`; `?aliases=<n>` (max 2000) replaces the sample list with n generated aliases spread over about 30 sites, a few with no site, mixed states, some never mailed; the default sample list gains a `login.github.com` alias, a deleted alias, a no-site alias and one with a long address and a long note; `?justCreated=<id>` is passed to `App` as a new optional `initialJustCreatedId` prop (preview only, like `initialView`).
8. Run `pnpm build`, then check the preview path: serve `.output/firefox-mv3` with `python3 -m http.server` and open `popup.html?site=github.com`, `popup.html?aliases=500` and `popup.html?site=github.com&justCreated=<id>` in a browser (outside the extension `main.tsx` loads the preview platform). Report what you looked at.

No unit tests beyond the `presentation` test removal (O18); Task 12's e2e covers the behaviour.

### Task 12: real-extension e2e

Files: `spikes/e2e_popup_list.py` (new), optionally `spikes/REPORT.md` (a short section on the current-site spike's outcome).

Base it on `spikes/e2e_popup_token.py` (same Marionette client, headless Firefox at `/Applications/Firefox.app/Contents/MacOS/firefox`, temporary add-on install from `.output/firefox-mv3`). Usage line: `pnpm build && python3 -I spikes/e2e_popup_list.py <work-dir> .output/firefox-mv3`. Screenshots go to `<work-dir>`; run it with `<work-dir>` = `.superpowers/e2e/list`.

1. **Spike first, time-boxed to 30 minutes:** open the real action popup on a tab whose host is a site, and read the popup's DOM. Approach: `network.dns.localDomains` = `login.github.com,github.com` with a local HTTP server, load `http://login.github.com:<port>/`, trigger the browser action from chrome context as `spikes/marionette_favicon.py` does, then find the popup's `<browser>` and drive its document. If it works, use it for the site-group checks. If it does not, write down exactly what failed, cover the site group with the preview (`?site=github.com`) screenshots instead, and say so in the report; do not claim e2e coverage of the site group.
2. Seed `storage.local` from the extension page (no token): `connection` = connected with `lastSyncedAt` = now (so no sync fires), and a fixture alias list. Never add test hooks to product code.
3. Checks, printed one per line as `PASS`/`FAIL <what>`: group labels and counts; the sort chip text; choosing Created in the funnel menu by keyboard (open with Enter on the funnel, arrows, Enter) re-sorts and closes the menu; `Reverse order` keeps the menu open and flips the chip text; Esc closes the menu and focus returns to the funnel; opening the menu from the sort chip returns focus to the chip; sort persists across a popup reopen, filter does not; search filters to a Results group and highlights note matches; `:d` + ArrowDown + Enter sets the Deleted filter chip, and Backspace on the empty field clears it; `/` focuses the search; clicking a row shows "✓ Copied" in place of its note and the address text is unchanged; Esc in search blurs it; open-to-paint time with 500 aliases (target under 100 ms; report the number).
4. Take screenshots of: default list, funnel menu open, command list open, search results, a deleted row expanded, Copied state. Look at them and report anything that looks wrong against the handoff (for example truncated menu counts, overlap, or a misplaced chip).

### Task 13: close-out docs

Files: `docs/decisions.md`, `design/handoff.md` (only a short "Open conflicts from step 3" list near §12, not rewriting sections), `docs/plans/step-3-list.md` (status line).

1. In `docs/decisions.md`: mark P5 closed (status cell) with a pointer to this plan; add any parked gaps the tasks surfaced (from the ledger, provided by the controller).
2. In `design/handoff.md`: add "Open conflicts from step 3 (for the designer)" listing R22 (chip on the first sorted header), R23 (28 px headers, merged toggle), R38/R39 (tile palette and muted tile), O19 (sort wording), O20 (Copied replaces the note), O22 (menu kept to the prototype, no filter explanations), each one line with its decision number.
3. Plan status line: implemented on `step-3-list`, merged into `main` on 2026-11-11 (e4a1330).

## Verification

- Core: unit tests for every module above; `purity.test.ts` must still pass (`tldts` is pure, so it is allowed in core).
- UI: no component tests in this step (O18). Every UI behaviour listed below is checked by the e2e script instead.
- Real extension: `spikes/e2e_popup_list.py`, headless Firefox over Marionette, run against `.output/firefox-mv3`. It seeds `storage.local` from the popup page with a fixture list and a fresh `lastSyncedAt` (no token, so no sync fires and R16 can't reset the state). It then checks groups, counts, sort persistence across a reopen, filter reset across a reopen, search, `:` commands by keyboard, the funnel menu by keyboard (open, choose, Reverse stays open, focus return), copy feedback, and screenshots.
- **Known risk, the current site in e2e:** a popup opened as a tab sees itself as the active tab, so it has no site. To test the site group for real, the script has to open the real action popup (`triggerAction`, as in `spikes/marionette_favicon.py`) on a tab whose host is mapped to a local server (`network.dns.localDomains`), then reach the panel's document from chrome context. I haven't proven the last part. Task 12 starts with a 30-minute spike. If it fails, the site group is covered by unit tests, preview screenshots and a manual `pnpm start` check, and I'll say so rather than claim e2e coverage.
- Performance: popup open-to-paint with 500 cached aliases (O23), measured in the e2e script with `performance.now()` at first paint; target under 100 ms. If it misses, I report it rather than add virtualisation.

## Risks and weak spots in this plan

- The bundle grows by about 50% (`tldts` plus Radix) on a popup that "must open instantly". It loads from local disk, so this costs parse time, not network time; the e2e timing will show whether it matters.
- The e2e current-site spike may fail (above).
- R22 and R23 deviate from handoff wording and need the designer's agreement.
- The switch is visible but inert until step 5 (O16). This is acceptable only because nothing is released before step 5.
