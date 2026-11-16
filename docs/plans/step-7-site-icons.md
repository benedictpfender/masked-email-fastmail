# Step 7: saved site icons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status: built and reviewed on `step-7-site-icons`; merged into `main` on 2026-11-16 (b15597c).** Owner decisions are O46–O53, rulings R135–R161, in `docs/decisions.md` (they win over this plan where they differ).

**Goal:** When the popup opens on a site the user has an alias for, or an alias is created there, the tab's own icon is saved for that registrable domain, and that domain's tiles (rows and the site group header) show it in place of the letter. Nothing is fetched from any site.

**Architecture:** The popup already reads the tab's `favIconUrl` (`currentSite.get()`). After the first paint it sends `icons/save { key, favIconUrl }` to the background (O46). The popup computes the site key, because tldts is popup-only (R94). The background validates the source, rasterises it with a DOM canvas in the event page to a PNG of at most 64 × 64 (O49), and writes one `icons` key under the shared lock (R135, R138). The connection service wipes `icons` when a different account's token is accepted (O51, R139). The popup reads `icons` as part of its first-paint gate and draws the icon filling the tile through one shared `SiteTile` component (O48, R141).

**Tech Stack:** unchanged (React 19, plain CSS tokens, Vitest, WXT). No new dependency, no new permission.

**Spec:** `design/handoff.md` §5.1 (the 28 px tile), §5.4 (the 18 px header tile), §13 step 7, §18 "Site icons are gathered progressively, with no fetching of other sites" (the whole paragraph; "Later options" are out of scope), §19 (icons persist in `storage.local`), §20. Spike: `spikes/REPORT.md` §2. Decisions: O46–O52, R135–R143, R28, R38–R40, R94, O23, O40, P20. Repo rules: `CLAUDE.md`. Prototype reference (read only, never copied): `row.tpl`'s tile (`tileFilter: grayscale(1)`, `tileOp: 0.45` for disabled and deleted); the prototype has no icon state.

## Global Constraints

- `src/core/` stays pure: no `browser.*`, `chrome.*`, WXT or React, and no DOM canvas (the rasteriser is injected). `src/core/purity.test.ts` enforces it. Every new core module has a colocated `*.test.ts`.
- R94: the background import graph must not reach `tldts`, `src/core/site.ts`, React or `src/ui` (`src/shell/background-imports.test.ts`). The icon service and the message validator must not import `site.ts`; only the popup-side trigger may.
- Nothing is fetched from any site. Only `data:` sources are used (O52); the popup never puts the raw `favIconUrl` in the DOM; only the background's re-encoded PNG is rendered.
- An SVG or other source is never parsed or inserted as markup: it is decoded only as an `Image`.
- Caps (R136, R137): source at most 262 144 characters; MIME types `image/png`, `image/jpeg`, `image/gif`, `image/webp`, `image/bmp`, `image/x-icon`, `image/vnd.microsoft.icon`, `image/svg+xml`; output at most 64 × 64 px and at most 16 384 characters, starting `data:image/png;base64,`; decode timeout 2 000 ms.
- Permissions stay `storage`, `activeTab`, `https://*.api.fastmail.com/*`. No new dependency. The token never appears in a message, log, error string, URL or the DOM.
- The background is the only writer of `icons`, under the lock shared with `aliases`, `changes` and `clearToken` (R115). The lock is never held across a network request (there is none here) or across the rasterise.
- P20 and O40: no per-row work when no icons are saved; no storage write when the stored PNG is unchanged; the save runs after the first paint.
- UI uses tokens from `src/ui/styles/tokens.css`, not magic numbers.
- Tests never wait for real timers (O44); the decode timeout is a parameter in tests.
- Inline `oxlint-disable` needs a reason after `--`. No `--no-verify`. Commits end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Small commits; the pre-commit hook runs `pnpm check`. If the hook fails with "Cannot find module …restore-node-options.cjs", run the commit with `NODE_OPTIONS` unset (an environment problem, not the repo).
- Mutation checks: only when needed, never committed, no notes about them anywhere (O31).
- Out of scope: the accessibility pass (step 8), P21 b/c, P22–P24, the §18 "Later options" (bundled brand icons, opt-in fetching). Do not merge or push.

## Review Focus

Failure modes the spec implies that no task's happy path covers. Each has a named test in the task that owns it.

1. A site whose only aliases are deleted or disabled still gets its icon saved on open (O47 says any non-`pending` state), but a site with only `pending` aliases does not (Task 6, `shouldSaveIcon`).
2. Reopening the popup on the same site with an unchanged icon writes nothing, so no `storage.onChanged` re-renders the list (Task 2, `save` with the same PNG). After the final review the rule is wider: a site that already has an icon is never saved again (O53, R156).
3. Accepting a token for a different account wipes `icons` in the same write as the new alias list. The same account keeps them; `clearToken` keeps them; a save with no known account writes nothing (Task 2).
4. A hostile or broken source (SVG with a `<script>`, a 300 000-character data URL, `data:text/html`, corrupt bytes, a fully transparent image) is never stored and never replaces a good stored icon (Tasks 1, 2 and 3).
5. A create whose domain was edited away from the tab's site does not store the tab's icon under either key (Task 6).

## Architecture notes

```
popup (has the activeTab grant, tldts)                background (event page, no tldts)
  currentSite.get() → { origin, favIconUrl }
  shouldSaveIcon({ origin, favIconUrl, aliases })
     → key | null           ── icons/save {key, favIconUrl} ──►  isIconMessage (strict, R136)
                                                                   rasteriseIcon(src) → png | null (R137, DOM canvas)
  useStored('icons') ◄── storage.onChanged ──────────────────────  lock: account check, same-PNG skip, write (R138)
  SiteTile (row 28 px, header 18 px)                               connection service: wipe on account change (R139)
```

## File structure

| File                                                                                        | Change                                                               |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `src/core/icons/types.ts`                                                                   | new: `SiteIcons`, the R136/R137 constants                            |
| `src/core/icons/validate.ts` (+ test)                                                       | new: `isIconSource`, `isSiteKeyShape`, `isStoredIcon`, `usableIcons` |
| `src/core/icons/size.ts` (+ test)                                                           | new: `rasterSize`                                                    |
| `src/core/icons/service.ts` (+ test)                                                        | new: `createIconService`                                             |
| `src/core/icons/trigger.ts` (+ test)                                                        | new, popup only: `shouldSaveIcon`                                    |
| `src/core/connection/state.ts`, `service.ts` (+ test)                                       | `KEYS.icons`; the account wipe; schema-change removal                |
| `src/core/platform.ts`                                                                      | `IconCommands`, `Platform.icons`                                     |
| `src/shell/extension/rasterise.ts` (+ `rasterise.browser.test.tsx`)                         | new: `rasteriseIcon` (DOM canvas)                                    |
| `src/shell/extension/messages.ts` (+ test), `platform.ts`, `src/entrypoints/background.ts`  | the `icons/save` message end to end                                  |
| `src/shell/preview/platform.ts` (+ test)                                                    | `icons.save` no-op, `?icons=1`                                       |
| `src/core/list/view.ts` (+ test)                                                            | `ListGroup.tile.key`                                                 |
| `src/ui/components/SiteTile.tsx`, `.css` (+ browser test)                                   | new: the shared tile                                                 |
| `src/ui/components/AliasRow.tsx`, `.css`, `SectionHeader.tsx`, `.css`, `AliasList.tsx`      | use `SiteTile`; pass the icon                                        |
| `src/ui/hooks/useSiteIcons.ts`, `useSaveSiteIcon.ts`, `useCurrentSite.ts`, `useListView.ts` | read icons; send saves; expose `favIconUrl`                          |
| `src/ui/App.tsx`, `App.browser.test.tsx`, `src/ui/styles/tokens.css`                        | wiring, gate, tokens                                                 |
| `spikes/e2e_popup_list.py`, `spikes/e2e_popup_create.py`                                    | real-popup icon checks                                               |
| `docs/decisions.md`, `design/handoff.md`, this plan                                         | records, "As built"                                                  |

## Tasks

### Task 1: Icon rules (pure)

**Files:** Create `src/core/icons/types.ts`, `validate.ts`, `validate.test.ts`, `size.ts`, `size.test.ts`; modify `src/core/connection/state.ts` (`KEYS.icons: 'icons'`).

**Interfaces (produces):**

```ts
// types.ts
export interface SiteIcons {
  account: string;
  sites: Record<string, string>;
}
export const MAX_SOURCE_CHARS = 262_144;
export const MAX_ICON_CHARS = 16_384;
export const MAX_ICON_PX = 64;
export const DECODE_TIMEOUT_MS = 2_000;
export const PNG_PREFIX = 'data:image/png;base64,';
// validate.ts
export function isIconSource(value: unknown): value is string; // R136 source rule
export function isSiteKeyShape(value: unknown): value is string; // R136 key rule
export function isStoredIcon(value: unknown): value is string; // starts PNG_PREFIX, ≤ MAX_ICON_CHARS
export function usableIcons(value: unknown): ReadonlyMap<string, string>; // a valid SiteIcons' sites, bad entries dropped; empty map otherwise
// size.ts
export function rasterSize(input: { svg: boolean; width: number; height: number }): number | null;
```

- [ ] **Step 1: Failing tests.** `validate.test.ts`: `isIconSource` accepts `data:image/png;base64,AAAA`, `data:image/svg+xml;base64,…`, `data:image/svg+xml;charset=utf-8,%3Csvg…`, `DATA:IMAGE/X-ICON;base64,…` and `data:image/vnd.microsoft.icon;base64,…`. It rejects `https://github.com/favicon.ico`, `data:text/html;base64,…`, `data:image/svg`, `data:,x`, a non-string, and a valid PNG source of `MAX_SOURCE_CHARS + 1` characters (Review Focus 4). `isSiteKeyShape` accepts `github.com`, `localhost`, `xn--bcher-kva.example` and `127.0.0.1`; it rejects `''`, `GitHub.com`, `-a.com`, `a..com`, `[::1]`, `a.com/`, a 254-character key and a number. `isStoredIcon` accepts a `PNG_PREFIX` value and rejects JPEG, SVG and a PNG of `MAX_ICON_CHARS + 1` characters. `usableIcons` returns an empty map for `undefined`, `null`, `[]`, `{ sites: {} }` with no `account`, and `{ account: 1, sites: {} }`; it keeps the valid entries of `{ account: 'a@b', sites: { 'github.com': png, 'Bad Key': png, 'x.com': 'data:image/svg+xml,…' } }` (only `github.com`). `size.test.ts`: SVG of any size gives 64; 16 × 16 gives 16; 32 × 16 gives 32; 128 × 128 gives 64; 0 × 16 gives null; `NaN` gives null.
- [ ] **Step 2: Run** `pnpm test -- src/core/icons` and see them fail.
- [ ] **Step 3: Implement.** The MIME check parses `^data:([^;,]+)[;,]` case-insensitively against the R136 list; no regex runs over the whole source before the length check.
- [ ] **Step 4: Run** `pnpm check`; green.
- [ ] **Step 5: Commit** "Add the site icon validation and size rules".

### Task 2: Icon service and the account wipe

**Files:** Create `src/core/icons/service.ts`, `service.test.ts`; modify `src/core/connection/service.ts`, `src/core/connection/service.test.ts`.

**Interfaces:**

- Consumes: Task 1; `KeyValueStore`, `Lock` (`src/core/lock.ts`), `ConnectionState`.
- Produces:

```ts
export type Rasterise = (source: string) => Promise<string | null>;
export interface IconService {
  save(key: string, source: string): Promise<void>;
} // never throws
export function createIconService(deps: {
  store: KeyValueStore;
  lock: Lock;
  rasterise: Rasterise;
}): IconService;
```

Rules (R138): drop the call if `isSiteKeyShape(key)` or `isIconSource(source)` fails (the rasteriser is not called). Call `rasterise` outside the lock; drop a result that fails `isStoredIcon`. Under the lock: read `KEYS.connection`; if there is no `account`, write nothing. Read `KEYS.icons`; if its `account` differs (or `icons` is absent or malformed), write `{ account, sites: { [key]: png } }`. If `sites[key] === png`, write nothing. Otherwise write the map with `key` set.

Account wipe (R139): in `saveToken`'s locked success section, and inside `sync`'s locked section after `isCurrent()`, read `KEYS.icons` and remove it when its `account` is not `session.username`. `startup`'s schema-change `remove` list gains `KEYS.icons`. `clearToken` and the invalid-token path are unchanged.

- [ ] **Step 1: Failing tests.** `service.test.ts` (memory store, real `createLock`, a fake `rasterise` that records calls): `saves the rasterised PNG under the key for the connected account`; `writes nothing when no account is connected`; `replaces the map when the stored icons belong to another account`; `writes nothing when the same PNG is already stored` (store `set` spy not called; Review Focus 2); `replaces a changed icon for the same site`; `keeps the stored icon when rasterise returns null` (Review Focus 4); `drops a result that is not a stored PNG (an SVG data URL, an oversized PNG)`; `never calls rasterise for an invalid key or a non-data source`; `does not throw when rasterise rejects or the store rejects`; `holds the lock only for the read and write` (a `rasterise` that never settles does not block a concurrent `lock.run`). `connection/service.test.ts`: `saveToken for a different account removes icons before the new aliases are written` (Review Focus 3: the memory store emits `remove` and `set` as separate change sets, so a subscriber records them and the test asserts the `icons: undefined` change set comes before the one that sets the new `aliases`, both inside the one locked section); `saveToken for the same account keeps icons`; `sync that finds a different account removes icons`; `clearToken keeps icons`; `an invalid token keeps icons`; `a schema change removes icons`.
- [ ] **Step 2: Run** `pnpm test -- src/core/icons src/core/connection` and see them fail.
- [ ] **Step 3: Implement.** In `saveToken`, add `KEYS.icons` to the existing `store.remove([KEYS.changes])` when the account differs; in `sync`, a `remove` before the `set` in its locked section.
- [ ] **Step 4: Run** `pnpm check`; green (includes the R94 import test).
- [ ] **Step 5: Commit** "Add the icon service and wipe icons when the account changes".

### Task 3: The rasteriser (DOM canvas)

**Files:** Create `src/shell/extension/rasterise.ts`, `src/shell/extension/rasterise.browser.test.tsx`. The `.tsx` matters: the Node `core` project collects `src/**/*.test.ts`, the browser `ui` project `src/**/*.browser.test.tsx`.

**Interfaces:** Produces `rasteriseIcon(source: string, options?: { timeoutMs?: number }): Promise<string | null>` (default `DECODE_TIMEOUT_MS`), matching Task 2's `Rasterise`.

Behaviour (R137): `new Image()`, `src = source`, `await image.decode()` raced against the timeout (the timer is cleared either way). `svg` = the source's MIME is `image/svg+xml`. `size = rasterSize({ svg, width: naturalWidth, height: naturalHeight })`; null gives null. A `size × size` `<canvas>`; draw the image contained and centred (`scale = size / max(w, h)`; for SVG with zero natural size, draw at `size × size`). Read `getImageData`; if every alpha is 0, return null. Otherwise return `canvas.toDataURL('image/png')`, or null if it fails `isStoredIcon`. Never throws: every error gives null.

- [ ] **Step 1: Failing tests** (real Firefox, sources built in the test with a canvas or as literal strings): `a 16 × 16 PNG gives a 16 × 16 PNG` (decode the output with an `Image` and check its natural size); `a 128 × 128 PNG gives 64 × 64`; `a 32 × 16 PNG gives a 32 × 32 PNG with transparent bands`; `an SVG with a viewBox and no size gives 64 × 64`; `an ICO holding a PNG frame gives a PNG` (build the 6-byte header and the 16-byte directory entry around a 16 × 16 PNG in the test); `an SVG with a <script> that sets a global rasterises and the global stays unset` (Review Focus 4); `corrupt base64 gives null`; `a fully transparent PNG gives null`; `a source that never decodes gives null after timeoutMs` (`timeoutMs: 20`, with an SVG whose decode is still pending, or a stubbed `decode` that never settles); `the output starts with data:image/png;base64,`.
- [ ] **Step 2: Run** `pnpm test:ui -- rasterise`; fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm check && pnpm test:ui`; green.
- [ ] **Step 5: Commit** "Rasterise a tab icon to a small PNG in the event page".

### Task 4: The `icons/save` message end to end

**Files:** Modify `src/core/platform.ts`, `src/shell/extension/messages.ts`, `messages.test.ts`, `src/shell/extension/platform.ts`, `src/entrypoints/background.ts`, `src/shell/preview/platform.ts`, `src/shell/preview/platform.test.ts`; fix every test platform that builds a `Platform` (`grep -rn "changes: {" src --include=*.tsx`), adding an `icons.save` spy.

**Interfaces:**

- Consumes: Tasks 1–3.
- Produces: `interface IconCommands { save(key: string, favIconUrl: string): Promise<void> }`; `Platform.icons: IconCommands`; `IconMessage = { type: 'icons/save'; key: string; favIconUrl: string }`; `isIconMessage(value: unknown): value is IconMessage` (exactly those keys, `isSiteKeyShape(key)`, `isIconSource(favIconUrl)`); `sendIconMessage(key, favIconUrl): Promise<void>` (swallows errors, like `sendSeenMessage`). Preview options gain `icons: boolean` (`?icons=1`).

Background: `const icons = createIconService({ store, lock, rasterise: rasteriseIcon })`. For `isIconMessage`, return `started.then(() => icons.save(message.key, message.favIconUrl)).then(() => undefined, () => undefined)`. It waits for `started`, not `ready`: an icon needs no reconcile. Preview: `icons.save` resolves and does nothing; with `?icons=1` the store is seeded with `{ account: <the preview account>, sites: { … } }`, using PNGs generated at load with a canvas (one per sample site key) (R143).

- [ ] **Step 1: Failing tests.** `messages.test.ts`: `isIconMessage` accepts a valid message, and rejects extra keys, a missing key, an uppercase key, an `https:` source, `data:text/html` and an oversized source. `sendIconMessage` sends exactly `{ type, key, favIconUrl }` and swallows a rejection. Preview `platform.test.ts`: `icons.save` resolves and leaves `icons` unset; `?icons=1` seeds an `icons` value that `usableIcons` accepts with the sample site keys. `background-imports.test.ts` stays green with no change (R94).
- [ ] **Step 2: Run** `pnpm test -- src/shell` and see them fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm check && pnpm test:ui`; green.
- [ ] **Step 5: Commit** "Send the tab icon to the background to be saved".

### Task 5: `SiteTile`, the shared tile

**Files:** Create `src/ui/components/SiteTile.tsx`, `SiteTile.css`, `SiteTile.browser.test.tsx`; modify `AliasRow.tsx`, `AliasRow.css`, `SectionHeader.tsx`, `SectionHeader.css`, `AliasList.tsx`, `src/core/list/view.ts`, `view.test.ts`, `src/ui/styles/tokens.css`.

**Interfaces:**

- Produces: `SiteTile({ size, letter, colour, icon, muted }: { size: 'row' | 'header'; letter: string; colour: string | null; icon: string | null; muted: boolean })`. `ListGroup.tile: { key: string; letter: string; colour: string } | null`. `AliasRow` prop `icons: ReadonlyMap<string, string>`; the row looks up its icon with the site key it already computes (`icons.size === 0 ? null : (icons.get(key) ?? null)`, so there is no lookup when nothing is saved), and tests pass an empty map. `SectionHeader`'s `tile` gains `icon: string | null`. Tokens: `--tile-icon-surface: var(--surface)` (white) and `--tile-icon-muted-opacity: 0.45`.

Behaviour (O48, O50, R141, R142): with `icon === null` (or after the `<img>` fires `error`) it renders exactly today's letter tile, with the same classes and the same R39 muted surface, so existing tests stay green. With an icon it renders `<span aria-hidden="true" data-icon="true">` with an `<img alt="" draggable="false" src={icon}>` that fills it (`width/height: 100%`, `object-fit: cover`, radius `--radius-tile` / `--radius-tile-small`, `overflow: hidden`), on `--tile-icon-surface`. Muted: the R39 surface `--tile-muted-surface`, and the `<img>` gets `filter: grayscale(1); opacity: var(--tile-icon-muted-opacity)`. Sizes come from `--tile` and `--tile-small`. The `error` fallback is local state keyed by `icon`, so a new icon tries again.

- [ ] **Step 1: Failing tests.** `SiteTile.browser.test.tsx`: `with no icon it shows the letter on the colour`; `with an icon it shows an img filling a 28 px row tile` (bounding box 28 × 28); `the header tile is 18 px`; `the img has an empty alt and the tile is aria-hidden`; `a muted icon is grayscale at 0.45 opacity on the muted surface` (computed style); `an img that fails to load falls back to the letter tile`; `a new icon after an error tries the img again`. `view.test.ts`: `the site group's tile carries the site key`. Existing `AliasRow` and `SectionHeader` tests still pass with `icon: null`.
- [ ] **Step 2: Run** `pnpm test:ui -- SiteTile` and `pnpm test -- src/core/list`; fail.
- [ ] **Step 3: Implement**, replacing the tile markup in `AliasRow` and `SectionHeader` with `SiteTile`. Move the tile CSS into `SiteTile.css` and keep the selectors the existing tests use (check `grep -rn "alias-row__tile\|section-header__tile" src`; keep those class names on the `SiteTile` root, or update the tests in the same commit).
- [ ] **Step 4: Run** `pnpm check && pnpm test:ui`; green.
- [ ] **Step 5: Commit** "Draw row and header tiles with one SiteTile that can show an icon".

### Task 6: Icons in the popup: read, show and save

**Files:** Create `src/core/icons/trigger.ts`, `trigger.test.ts`, `src/ui/hooks/useSiteIcons.ts`, `src/ui/hooks/useSaveSiteIcon.ts`; modify `src/ui/hooks/useCurrentSite.ts`, `useListView.ts`, `src/ui/App.tsx`, `src/ui/components/AliasList.tsx`, `src/ui/App.browser.test.tsx`.

**Interfaces:**

- Consumes: Tasks 1, 4 and 5.
- Produces:

```ts
// core/icons/trigger.ts (imports site.ts: popup only)
export function shouldSaveIcon(input: {
  origin: string | null;
  favIconUrl: string | null;
  aliases: readonly MaskedEmail[];
}): string | null; // the site key to save under, or null
export function createdOnSite(origin: string | null, alias: MaskedEmail): boolean;
// ui hooks
export function useSiteIcons(): { icons: ReadonlyMap<string, string>; loaded: boolean };
export function useSaveSiteIcon(input: {
  ready: boolean;
  origin: string | null;
  favIconUrl: string | null;
  aliases: readonly MaskedEmail[];
}): { afterCreate(alias: MaskedEmail): void };
```

`useCurrentSite` returns `{ origin, favIconUrl, loaded }`, and `ListViewModel` exposes `favIconUrl` next to `origin`. `shouldSaveIcon`: null unless `origin` has a site key, `favIconUrl` starts with `data:` (O52), and some alias in a non-`pending` state has the same site key (O47). The scan stops at the first match, and site keys are cached by `forDomain`, as in `view.ts`. `createdOnSite`: the alias's site key equals the origin's (R140, Review Focus 5). `useSiteIcons` = `useStored(KEYS.icons)` passed through `usableIcons` in a `useMemo` on the stored value. `useSaveSiteIcon` sends `platform.icons.save(key, favIconUrl)` at most once per mount. It sends from an effect once `ready` is true and `shouldSaveIcon` gives a key; `afterCreate` sends when nothing was sent yet, `createdOnSite` holds and `favIconUrl` starts with `data:`. `App` adds `icons.loaded` to `loaded` (R141), calls `useSaveSiteIcon({ ready: loaded, … })`, and calls `afterCreate(alias)` in `onCreated` after the copy has started. `AliasList` takes `icons` from `App`, passes the map to each `AliasRow` (Task 5), and gives the site header `icons.get(group.tile.key) ?? null`.

- [ ] **Step 1: Failing tests.** `trigger.test.ts`: `a site with an enabled alias gives its key`; `login.github.com with an alias for github.com gives github.com`; `a site whose only alias is deleted gives its key` and `one whose only alias is disabled gives its key` (Review Focus 1); `a site whose only alias is pending gives null`; `no alias for the site gives null`; `an https favIconUrl gives null` (O52); `a null favIconUrl or origin gives null`; `createdOnSite is false when the alias's domain was edited to another site` (Review Focus 5). `App.browser.test.tsx` (memory platform with an `icons.save` spy, seeded aliases for `github.com` and `example.org`, tab `https://login.github.com`, `favIconUrl: 'data:image/png;base64,…'`): `a saved icon shows in the github.com rows and the site header, and example.org keeps its letter`; `the first paint already has the icon` (a `MutationObserver` set up before render records that no `.alias-row` ever appears without its `img` while `icons` is seeded); `a disabled github.com row shows the icon greyed`; `opening on a site with an alias sends icons.save once with github.com and the favIconUrl`; `opening on a site with no alias sends nothing`; `opening with an https favIconUrl sends nothing`; `a create on a new site sends icons.save once for that site`; `a create whose domain was edited to another site sends nothing` (Review Focus 5); `an icons write arriving while open swaps the letter for the icon`; `with no icons stored, no row renders an img`.
- [ ] **Step 2: Run** `pnpm test -- src/core/icons/trigger` and `pnpm test:ui -- App`; fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm check && pnpm test:ui`; green.
- [ ] **Step 5: Commit** "Show saved site icons and save the tab's icon from the popup".

### Task 7: e2e in the real popup (fast checks only)

**Files:** Modify `spikes/e2e_popup_list.py` (a new `icons` group) and `spikes/e2e_popup_create.py` (one check); no new copy of the helpers.

The local page server in `e2e_popup_list.py` gains a `/favicon.ico` route that serves a 32 × 32 PNG (generated in the script with `zlib`/`struct`, no new Python dependency), plus a page `<link rel="icon">` to an SVG `data:` URL on a second host. Checks, with no timer waits (O44): `icons-saved`: open the popup on `login.github.com` with a seeded alias for `github.com`; poll `storage.local` from the extension page tab (at most 5 s, ending when the value appears) until `icons.sites['github.com']` is a `data:image/png;base64,` URL whose decoded size is at most 64 × 64. `icons-shown`: reopen; the `github.com` rows and the site header contain an `img`, and `other.example` rows do not; a `drawSnapshot` screenshot is kept in the work dir. `icons-svg`: the SVG host's icon is stored as a 64 × 64 PNG. `icons-no-alias`: opening on a host with no alias leaves `icons` without that key. In `e2e_popup_create.py`, which has the fake Fastmail (session `username: e2e@example.com`), with the same `/favicon.ico` route on its page server: `icons-create`: a create on a site with no alias stores that site's icon. `icons-account`: seed `icons` for `other@example.com`, accept a token; `icons` is gone. `icons-same-account`: seed `icons` for `e2e@example.com`, accept a token; `icons` is kept. `icons-clear`: clearing the token in Settings keeps `icons`. Then measure the popup open time with the 500-alias fixture, with and without 300 seeded icons (about 2 KB each), three interleaved pairs, and report it; fix nothing (O40).

- [ ] **Step 1: Add the checks** and run `pnpm build && python3 -I spikes/e2e_popup_list.py <empty-dir> .output/firefox-mv3` and the create script the same way.
- [ ] **Step 2:** Expected: every new check PASS; the scripts' earlier checks keep their step 6 counts (list 71 PASS, 1 FAIL for the open time, 2 SKIP; create 149 PASS, 0 FAIL, 1 SKIP). Run `e2e_popup_actions.py` and `e2e_popup_token.py` once and report their counts (P22: keep the error text if the token script aborts).
- [ ] **Step 3: Commit** "Add the site icon checks to the e2e".

### Task 8: Documentation, sizes and wrap-up

**Files:** Modify `docs/decisions.md`, `design/handoff.md`, this plan.

- [ ] **Step 1:** Re-read O46–O52 and R135–R143 against the built code and correct them where the build differed ("Amended by").
- [ ] **Step 2: Handoff.** §5.1: a saved icon fills the tile (O48) and is greyed on muted rows (O50). §18: saving is limited to alias sites (O47), non-`data:` sources are ignored (O52), and the icons survive `clearToken` and are wiped on an account change (O51). §12: a new "Open conflicts from step 7" list (O47, O48, O50, O51, O52, R141). §20: "Open questions after step 7" (open time with icons, the undocumented `data:` behaviour, `privacy.resistFingerprinting` canvas readback if seen, the designer sign-off).
- [ ] **Step 3: Sizes.** `pnpm build` (popup, `storage`, `background.js`, lazy chunks) against step 6's R134 figures; report and fix nothing.
- [ ] **Step 4:** Fill "As built" and "Known limitations" in this plan.
- [ ] **Step 5:** `pnpm check`, `pnpm test:ui` three times, `pnpm lint:ext`. Commit "Document step 7".

## Flaws in the brief and the design that I am carrying, not hiding

- **The `data:` behaviour is observed, not documented** (spike §2). If a future Firefox returns `https:` icon URLs, every tile stays a letter (O52), with no error.
- **The icon keys outlive `clearToken`** (O51): `storage.local` names the sites the last account had aliases on until another account connects. The owner accepted this.
- **No eviction** (R135): a site whose aliases are all gone keeps its icon until the account changes. With O47 the bound is the number of sites that ever had an alias.
- **Open time:** the popup reads one more key, and with icons it renders an `<img>` per row. With 300 icons of about 2 KB the read is about 600 KB, which may be four times the alias cache. Task 7 measures it and fixes nothing (O40). If it is too slow, the remedy is a smaller cap or a separate key per site, not this step's work.
- **An icon that decodes late** may paint an empty white tile for a frame (R141). The UI test checks that the `img` exists at first paint, not that it has decoded.
- **`privacy.resistFingerprinting`** may randomise canvas readback in extension pages. I have not verified this. If it does, a stored icon is noise.
- **The background decodes untrusted images**, with the same decoders the tab already used for that icon; SVG runs as an image (no script, no loads). The size caps limit what one source can cost.
- **The fill choice** (O48) upscales 16 px and 32 px raster icons in a 28 px tile on HiDPI screens, so they look soft. Only SVG sources are sharp.
- **Unverified against live Fastmail:** unchanged (P19, P6). The account wipe is tested only against the fake session.

## Open items carried (not for this step)

P15 (Esc in a headed Firefox), P19 and P6 (the owner's live check), P22 (rerun the token e2e), P20 (O40), P21 b and c, P23, P24, designer sign-off on §12 (steps 3 to 7), step 8 (accessibility), and the §18 "Later options".

## Execution

Subagent-driven development with Sonnet subagents, as in steps 5 and 6: a fresh implementer per task, a task reviewer, scoped re-reviews after fixes, and a whole-branch final review. The ledger lives in `.superpowers/sdd/step-7-site-icons/`. The implementation branch `step-7-site-icons` is cut from this plan branch after approval. Per task: `pnpm check && pnpm test:ui` before committing. The real-popup e2e runs once, at Task 7. If a subagent stops with a 429, resume it with SendMessage after the limit resets. Every ruling goes into `docs/decisions.md` before the ledger is cleaned up.

## As built

Everything in the Goal works. When the popup opens on a site the user has an alias for, or an alias is created there, the tab's icon is sent to the background, re-encoded as a PNG of at most 64 × 64 px and saved for that site; the site's row tiles and its group header then show the icon filling the tile. Nothing is fetched from any site. Where this section and the plan above differ, this section describes the code.

**Core (pure, each with a colocated test).** New `src/core/icons/`: `types.ts` (caps, `SiteIcons`), `validate.ts` (`iconMime`, `isIconSource`, `isSiteKeyShape`, `isStoredIcon`, `usableIcons`, `parseSiteIcons`), `size.ts` (`rasterSize`), `service.ts` (`createIconService`, `Rasterise`) and `trigger.ts` (`shouldSaveIcon`, `createdOnSite`; imports `site.ts`, so popup only). `src/core/connection/state.ts` has `KEYS.icons`; `src/core/connection/service.ts` removes `icons` in `saveToken` and `sync` when it belongs to another account or is malformed (R153; skipped without reading `icons` when the stored connection already has the session's account, R159), and always removes it with the cache on a schema change. `src/core/platform.ts` has `IconCommands` and `Platform.icons`. `src/core/list/view.ts`: `ListGroup.tile` carries the site `key`.

**Shell and background.** `src/shell/extension/rasterise.ts` (`rasteriseIcon`, DOM canvas, 2 s decode timeout, imports only `core/icons`), `messages.ts` (`IconMessage`, `isIconMessage`, `sendIconMessage`), `platform.ts`, `src/entrypoints/background.ts` (one `icons/save` listener; the service shares the store and lock) and the preview platform (`?icons=1`). The R94 import test still passes. No new permission, no new dependency.

**Popup.** New `SiteTile.tsx` and `.css` (one component for the 28 px row tile and the 18 px header tile, with the icon, the muted look and the letter fallback), `useSiteIcons.ts`, `useSaveSiteIcon.ts` and `src/ui/testing/makePng.ts`. Changed: `useCurrentSite.ts` (returns `favIconUrl`), `AliasRow`, `SectionHeader`, `AliasList`, `App.tsx` (the icons read is in the first-paint gate; `afterCreate` after a create), `useListView.ts` and `tokens.css` (`--tile-icon-surface`, `--tile-icon-muted-opacity`).

**e2e.** New groups in `spikes/e2e_popup_list.py` (`icons`, `icons timing`) and `spikes/e2e_popup_create.py` (`icons-create`, `icons-clear`, `icons-same-account`, `icons-account`), no new script.

**Commits** (`git log --oneline 8362c04..HEAD`):

| Task                                 | Commit(s)                                                                                                                                                                                                               |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Icon rules                        | 5d69495 Add the site icon validation and size rules                                                                                                                                                                     |
| 2. Icon service and the account wipe | a863db7 Add the icon service and wipe icons when the account changes                                                                                                                                                    |
| 3. The rasteriser                    | bdb3fb8 Rasterise a tab icon to a small PNG in the event page; 86bc793 Make the rasteriser tests able to fail and guard its input (the review's fix round)                                                              |
| 4. The `icons/save` message          | afdf37c Send the tab icon to the background to be saved                                                                                                                                                                 |
| 5. `SiteTile`                        | 92e140a Draw row and header tiles with one SiteTile that can show an icon; a202ba6 Use a decodable second icon in the SiteTile tests; d49c15b Use a decodable icon in the AliasRow icon tests (the review's fix rounds) |
| 6. Icons in the popup                | 6fd5336 Show saved site icons and save the tab's icon from the popup; d2e6915 Make the icon first-paint and send-once tests able to fail (the review's fix round)                                                       |
| 7. e2e                               | 414eb91 Add the site icon checks to the e2e                                                                                                                                                                             |
| 8. Documentation, sizes              | f21d2dc Remove saved icons before the 500-alias open-time baseline; Document step 7 (the decisions log, the handoff and this plan)                                                                                      |

**Differences from the plan.**

- `parseSiteIcons` (Task 2) is shared by the icon service and the account wipe, and a malformed `icons` value counts as another account's and is wiped; an empty account string counts as no account (R153).
- `rasteriseIcon` checks `isIconSource` itself and returns null before it touches `image.src` (R148). `iconMime` is one function shared by the validator and the rasteriser (R144).
- The open-time save check is not one-shot: it re-runs when the cached list changes until one save has been sent, so an alias that arrives with the first sync still saves the icon (R150). `useSaveSiteIcon` is ready when the list is rendered (`loaded && view !== null`).
- `usableIcons` keeps an entry only when its key and its value pass the stored-icon rules, not just the PNG prefix (R154).
- The shared tile's root class is `site-tile`; `alias-row__tile` and `section-header__tile` are gone and the tile tests select `.site-tile` (R154).
- In Task 5, `AliasList` passed an empty map and `icon: null` until Task 6 (R145).
- The preview platform takes an injectable PNG generator, and seeds icons only for connected-like states (R154).
- Test PNGs are drawn on a canvas by `makePng` and the tests wait for the image to be `complete` (R149).
- Task 8 removes saved icons before the 500-alias open-time baseline in `e2e_popup_list.py` (R152).

**Sizes** (`pnpm build`, no new dependency, no new permission). Popup chunk 510.10 kB, `storage` chunk 10.34 kB, `background.js` 12.19 kB, lazy `platform` chunk 6.68 kB, popup CSS 33.14 kB. Against step 6's figures in R134 (508.09 / 8.97 / 10.44 / 6.03 / 32.83 kB) that is +2.01 / +1.37 / +1.75 / +0.65 / +0.31 kB. The popup loads 520.44 kB (popup plus `storage`), against 517.06 kB at step 6 (+3.38 kB). A rebuild of the step 6 merge the same day gave a popup chunk of 508.31 kB and the other figures unchanged (R155). `pnpm lint:ext`: 0 errors, the two known React `innerHTML` warnings only.

**Open time** (R155, R157). Measured after the fix wave: the step 6 merge `2f22244` and step 7 built separately and run alternately, 500 aliases, no icons, median first paint of the real popup after the trigger, in a scratch copy of `spikes/e2e_popup_list.py` that is outside the repo and was not kept. Twelve pairs: step 6 mean 113.2 ms, step 7 mean 115.4 ms; step 7 minus step 6 is +4, +3, +6, +16, -5, -2, +5, +1, -2, -3, -4, +8 ms (mean +2.3, median +2; seven pairs slower, five faster). With no icons, step 7 is about 2 ms slower than step 6, which is inside the run-to-run spread, so no difference can be claimed. With 300 saved icons (400 of 450 rows draw one), nine interleaved pairs over three runs: median 127 ms with no icons, 147 ms with icons; seven pairs are slower with icons, one equal, one faster (differences -10 to +28, median +19 ms), so with 300 icons the popup is about 19 ms slower again. Every run is over the 100 ms target (P20, P25, O40). The earlier three-pair figure (about 10 ms slower with no icons: 110/128, 116/122, 119/127) was taken before the fix wave; why the gap closed is not established (the clip is now only on icon tiles and the icons read is issued first, applied together, not measured separately). Measured, not fixed.

**Checks at the end.** `pnpm check`: 1138 core tests (1009 at the end of step 6), typecheck, lint and format clean. `pnpm test:ui`: 325 tests (282 at the end of step 6), green three times (325, 325, 325). `pnpm lint:ext` as above. e2e at the Task 7 build: `e2e_popup_list.py` 85 PASS, 1 FAIL (the 500-alias open time, R120, R134, R155), 2 SKIP (71 / 1 / 2 before this step); `e2e_popup_create.py` 160 PASS, 0 FAIL, 1 SKIP (149 / 0 / 1 before); `e2e_popup_actions.py` 100 PASS, 0 FAIL, 0 SKIP (unchanged); `e2e_popup_token.py` ran to the end without aborting. The SKIPs are the scripts' own. The e2e saw Firefox 159 give a `data:` `favIconUrl` for a `/favicon.ico` page and for an SVG `<link>` page, and no sync start from the seeded state.

**Fix wave after the final review** (R156 to R161; base `378709b`). The final whole-branch review (`2f22244..378709b`, Sonnet) found no Critical issue and three Important ones; with the owner's O53 they became one fix wave:

- **O53, first seen wins (R156).** `shouldSaveIcon` takes the stored icons and returns null for a site that has one before it scans any alias; `afterCreate` checks the same set; the icon service writes nothing when the same account already holds a usable icon for the key. The "replaces a changed icon" service test now says the first icon stays.
- **Open time (R157).** `.site-tile` clips only an icon tile, and `useSiteIcons()` is the first stored read. `loading="lazy" decoding="async"` was tried and left out (works for `data:` URLs, no gain). Re-measured: see Open time above.
- **One row per site write (R158).** `AliasList` passes each row `siteKey` and `icon`, not the map; a UI test counts row renders.
- **`iconsAreStale` shortcut (R159)** and the **first-paint test** waiting for all six gating reads (R160).
- **Doc minors** (R146, P25, the Core paragraph above, R155's scratch copy, handoff §20's step 6 row label).
- **e2e.** `e2e_popup_list.py` has a new check, `icons-first-seen` (86 PASS, 1 FAIL, 2 SKIP; the FAIL is the 500-alias open time, 118 and 122 ms in the two runs); `e2e_popup_create.py` is unchanged and gives 160 PASS, 0 FAIL, 1 SKIP. `pnpm check`: 1147 core tests; `pnpm test:ui`: 331 tests.
- **Commits:** 11c99ec Save a site icon only when the site has none (O53); f35c904 Give each row only its own site icon; 4c46106 Skip reading icons when the connected account is unchanged; 9a52b8b Clip only icon tiles and read the icons first; 19a2b7e Check in the e2e that a saved site icon is kept (O53); then the documentation commit of the wave. The first-paint test change is in 11c99ec.

## Known limitations

Carried from the plan's "Flaws" list and still true:

- The `data:` favicon behaviour is observed, not documented (spike §2). If a future Firefox gives `https:` icon URLs, every tile stays a letter (O52), with no error (P26).
- The icon keys outlive `clearToken` (O51): `storage.local` names the sites the last account had aliases on until another account connects.
- No eviction (R135): a site whose aliases are all gone keeps its icon until the account changes. With O47 the bound is the number of sites that ever had an alias.
- The popup open time is over the 100 ms target and was measured, not fixed (O40, P20, P25, R155): with no icons about 2 ms more than step 6, inside the spread, so no difference can be claimed; about 19 ms more again with 300 icons that 400 rows draw.
- First seen wins (O53): a variant or an old logo captured first stays until a different account connects; there is no refresh and no manual control.
- An icon that decodes late may paint an empty white tile for a frame (R141). The UI tests check that the `img` exists at first paint, not that it has decoded.
- `privacy.resistFingerprinting` may randomise canvas readback in an extension page, which would make a stored icon noise. Not verified (P27).
- There is no pixel-dimension guard before a decode: a 256 KB PNG can declare about 7 000 × 7 000 px. Low risk, because Firefox re-encodes a tab's favicon before `favIconUrl`; kept (R161).
- `shouldSaveIcon` still scans up to 500 aliases' site keys on a site that has a `data:` icon and no alias, and again on each change of the cached list until a match. A site that already has an icon is skipped first (R156); kept (R161).
- The background decodes untrusted images with the decoders the tab already used for that icon; an SVG runs as an image (no script, no loads), and the size caps bound what one source costs.
- The fill (O48) upscales 16 px and 32 px raster icons in a 28 px tile on a high-density screen, so they look soft. Only SVG sources are sharp.
- Unverified against live Fastmail (P19, P6). The account wipe is tested only against the fake session.

New from the build:

- Two step 6 wall-clock UI tests failed once each under load and passed on rerun: "a record that is unseen and off screen gives the bar on open with a fresh timer" (390 against 400) and the `markedAt >= 40` assertion near `App.browser.test.tsx:531`. Step 7 did not touch them and did not fix them (P28).
- e2e: the create script's icon groups are order-coupled (`icons-same-account` reads the state `icons-clear` leaves, so the `ONLY` filter gives a false FAIL); `icons-no-alias` orders its check by an awaited witness save, which is practical, not strict; `icons-create`'s "nothing on open" is a read at one moment; the PNG helpers are copied into both scripts; the create script has two `wait_icon` helpers by name and the list script two storage-read paths (P29).
- The open-time save check re-runs on every change of the cached list until one save is sent; it returns at once when the tab's icon is not a `data:` URL (R150).
- Deferred review minors, none fixed: `SITE_KEY` does not enforce the 63-character DNS label limit (a lookup key, not a hostname check); `rasterSize` can return a non-integer for non-integer input (a natural width is an integer); `usableIcons` accepts an empty-string account and `isStoredIcon` checks the prefix and length, not base64 validity; `NO_ICONS` is a shared module-level `Map` behind `ReadonlyMap`; `parseSiteIcons` duplicates the object checks of `usableIcons` and its return type claims `Record<string, string>` without checking entries; a same-account save spreads the stored sites unfiltered, so junk entries are carried forward; there is no test for a rejecting `store.get` inside the lock; the preview's `canvasIcon` drops silently when `getContext` is null and hardcodes white, a font and 32 px; the preview platform test file has no JSX; no test pins that a muted row with a broken icon falls back to the grey letter tile; `SiteTile`'s `lastIcon` reset is redundant with `failedIcon !== icon`; the background's `icons/save` listener has no unit test (the e2e covers it); `make_png`, `png_url` and the favicon PNG are copied into both e2e scripts.
- `design/handoff.md` §12 "Open conflicts from step 7" awaits the designer.
