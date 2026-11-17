# Plan: Step 4: the create flow

> **Status: Implemented on `step-4-create` (2026-11-11). Merged into `main` on 2026-11-11 (3f422ad).** Owner decisions are O24–O26 and rulings R72–R95 in `docs/decisions.md`; known gaps P13–P15.

Spec: `design/handoff.md` §4, §5.2, §6, §7, §10–§12 (item 5), §13 step 4, §14, §16, §19, §20. Owner decisions O1–O26 and rulings R1–R93. Repo rules: `CLAUDE.md`. Prototype reference: the Create bar component (unpacked for reading only; nothing is copied).

## Goal

On any tab the popup shows a 40 px split button above the search field. On a site it reads "Create github.xxxxx@fastmail.com"; with no site (or an empty prefix) it reads "New alias". One click creates a Masked Email for the site, copies the address, shows "Copied" for 1.5 s and pins the new row under Just created, scrolled into view. The chevron opens an attached panel with three editable lines: address prefix, note and linked domain. A token problem greys the button with a reason. A failure shows a red footer and keeps the options.

## Out of scope

- Row actions (switch, note edit, delete, restore, failure strips): step 5. Failure bar and fade: step 6. Saved site icons: step 7.
- Saving the tab's favicon at create time (§18): step 7 owns icon storage.
- A "Connect Fastmail" first-run empty state (R2 opens Settings instead).
- Looking for a matching alias after a timeout (O26 removed it).
- The UI test harness (P4/O18): due before step 5, not here. UI is verified in the real extension by the e2e script. (Now built: see `docs/plans/ui-harness.md`.)

## Architecture

Requests run only in the background. The popup sends one message, gets the new alias back as the reply, and copies it.

```
popup (CreateBar)  --alias/create {options}-->  background
                                                 createAlias(): MaskedEmail/set → merge → storage.local.aliases
popup  <--{ ok, alias } | { ok: false }--------  (reply carries the row only; never the token)
popup: copy(alias) → pin Just created → "Copied"
```

### New and changed core modules (pure; each with a colocated `*.test.ts`)

| Module                               | Exports                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core/create/domain.ts`          | `normaliseDomain(raw): { host: string; trimmed: boolean }` (R73), `isValidDomain(host, tabHost)`, `defaultDomain(origin \| null): string` (O24: `siteHost`), `autoPrefix(host): string` (R72, via `siteKey`).                                                                                                                                                                                                                                                   |
| `src/core/create/options.ts`         | `CreateOptions { domain, prefix, prefixEdited, note }`, `initialOptions(origin)`, `editDomain`, `editPrefix` (lower-cases, drops whitespace, sets `prefixEdited`; O5), `editNote`, `prefixProblem(prefix)`, `domainProblem(domain, tabHost)`, `createView(options, status, addressDomain, tabHost)` (the connection status, not the connection) → `{ label, disabledReason, chevronDisabled, prefixProblem, domainProblem }`, `buildCreateArgs(options)` (R74). |
| `src/core/create/wording.ts`         | Every string: "New alias", "Creating…", "Copied", "Created", the problem lines, the disabled reasons (R76), "Add a note", "Fastmail picks the address", "No site · type a domain", "Couldn’t create the alias. Try again.".                                                                                                                                                                                                                                     |
| `src/core/jmap/client.ts` (extend)   | `JmapClient.createMaskedEmail(session, token, args): Promise<CreateOutcome>`; `CreateOutcome = { kind: 'created'; fields } \| { kind: 'rejected' }`. Transport, HTTP and shape errors throw `JmapError` as for `getMaskedEmails`; a method-level `forbidden`-type error is `no-permission`.                                                                                                                                                                     |
| `src/core/create/service.ts`         | `createCreateService({ store, client })` → `create(args): Promise<{ ok: true; alias } \| { ok: false }>`. Never throws. Reads token and session from the store; on a 401 fetches one fresh session and retries once (a 401 means nothing was created); on success merges and stores (R82); on any failure runs `onFailure` (R80). `mergeCreated(args, fields)`.                                                                                                 |
| `src/core/connection/merge.ts` (new) | `mergeSyncResult(fetched, cachedAtStart, cachedNow)` (R79): the fetched list plus every cached alias that was not in `cachedAtStart` and is not in `fetched`. Used by `sync()` only (R92).                                                                                                                                                                                                                                                                      |

`MASKED_EMAIL_CAPABILITY`, `CORE_CAPABILITY` and `isFastmailApiHost` already exist; the create request goes through the same `request()` with the same 12 s timeout and the same host check. Storage gains no key and `SCHEMA_VERSION` stays 1 (nothing new is persisted: O26). `clearToken` already removes the aliases.

### Shell

- `src/shell/extension/messages.ts`: `CreateMessage { type: 'alias/create'; options: CreateArgs }`, a strict guard `isCreateMessage` (prefix `^[a-z0-9_]{1,64}$`, note ≤ 200 characters, `forDomain` an `https://` origin with a valid host, no other keys), `CreateResult`, and `sendCreateMessage()`, which unlike `sendConnectionMessage` returns the reply and turns any rejection into `{ ok: false }`.
- `src/entrypoints/background.ts`: the `onMessage` listener gets a second branch. The handler awaits `ready` (startup) like the connection branch. The create service is built beside the connection service and shares the store and client.
- `Platform` gains `aliases: { create(args): Promise<CreateResult> }`. The preview platform implements it with a 900 ms fake and `?createFail=1` / `?site=` fixtures (R51 style), so screenshots and design review work in a plain page.

### UI (`src/ui/`)

- `components/CreateBar.tsx` + `CreateBar.css`: the split button, the panel, the failure footer. `EditableLine` (text line ↔ 34 px field, R85, R86) is a private component of this file until step 5 needs it for the row note.
- `hooks/useCreate.ts`: the state machine `idle → creating → copied | created | failed`, the 1.5 s and 6 s timers, and the single in-flight guard (a second press while creating is ignored). Keeps options in React state (they reset on every open, §19).
- `useListView` gains `showCreated(alias)`: clears the query (O25), sets `justCreatedId`, scrolls the list to the top (R88). `copy` returns `Promise<boolean>` so the button knows whether to say "Copied" or "Created" (R83).
- `App.tsx` renders the bar above the header (`.popup__create`, padding 12 / 16 / 0, §4), reads `addressDomain` with `useStored`, and passes the current tab's origin and `connection.status`. Hidden regions get the "Creating alias…" status (R87).
- Icons in the style of `icons.tsx` (R47): `PlusIcon`, `SpinnerIcon`, `LinkIcon`, `WarningIcon`. Existing: `ChevronDownIcon`, `CheckIcon`, `MailIcon`, `NoteIcon`, `CloseIcon`.
- Tokens only (CLAUDE.md): `--field-height` for the 34 px lines, `--faint` for dashed underlines and field borders (non-text, 3.15:1), `--text-faint` for placeholder text, `--warning-*` for the amber field, `--danger-*` for the footer, `--accent`, `--ink` for the button's focus ring. New tokens only where none fits (button height 40, panel padding), each named in the task.

## Owner decisions (settled)

- **D1. Linked domain. Decided (O24):** the tab's full host, `www.` stripped; stored as `https://<host>`; prefix from `siteKey`.
- **D2. Search on create. Decided (O25):** clear the search, keep the filter, then pin.
- **D3. Timeouts. Decided (O26):** decide by the response alone; no refetch-and-match, no stored pending record, no lock. Overrides handoff §16. Cost: a possible duplicate after a timeout (P13).

## Rulings

R72–R88 in `docs/decisions.md` (not repeated here). The ones with the most visible effect: R72/R73 fix two prototype bugs (the prefix for subdomains; default domains that fail validation), R77 changes when the chevron greys, R78 raises the suffix contrast, R79 closes a real sync-versus-create race, R81 says what happens if the popup closes mid-create.

## Tasks

Each task is one commit (or a few small ones) on branch `step-4-create`. The pre-commit hook runs `pnpm check`; it must pass. Subagents are Sonnet (as for step 3, R49); stage by path only; leave `.vscode/settings.json` alone. Tasks 1, 3 and 8 were independent, but they ran strictly in sequence with the rest.

0. **Done by the controller:** branch, O24–O26, R72–R88, P13–P14, this plan.
1. **`domain.ts`** and tests: `www.` strip; URL reduction with the "trimmed" flag (`https://x.com/a?b`, `x.com:8080`, `user@x.com`); lower-casing; valid hosts (`github.com`, `login.github.com`, `bbc.co.uk`, `localhost`, `127.0.0.1`, `[::1]`, `xn--p1ai` TLD, a tab-own single-label host); invalid (`github`, `a b.com`, `-a.com`, a 64-character label, a trailing dot); `autoPrefix` for `login.github.com` → `github`, `bbc.co.uk` → `bbc`, `my-site.com` → `mysite`, `1password.com`, `127.0.0.1` → `''`, `localhost` → `localhost`, a 70-character label → 64.
2. **`options.ts`, `wording.ts`** and tests: the prefix follows the domain until edited and stays after the domain is cleared; clearing the prefix keeps it empty; upper case and spaces; the invalid-prefix line; `createView` for every connection status (R76); `chevronDisabled` only for token reasons (R77); label "Create github.xxxxx@fastmail.com" versus "New alias"; `buildCreateArgs` omits empty fields and sends `https://login.github.com`.
3. **JMAP client:** `createMaskedEmail` and tests with a fake `fetch`: the exact request body (`using`, `accountId`, `create.c1` with `state: 'enabled'`), `created`, `notCreated` → `rejected`, a method-level `forbidden` → `no-permission`, 401 → `unauthorized`, timeout, network error, 5xx, a response that lacks `id` or `email` → `bad-response`, an untrusted host is refused before any request, and no error message contains the token.
4. **Create service and sync merge** and tests (with `memoryStore`): success stores the merged row and returns it; a duplicate id replaces rather than repeats; no token → `{ ok: false }`; the 401 retry with a fresh session happens once; every failure calls `onFailure` and returns `{ ok: false }`; nothing throws; `mergeSyncResult` keeps an alias added during a sync, drops one the server no longer has, and deduplicates by id. Wire `mergeSyncResult` into `sync()` only (R92; their existing tests must still pass).
5. **Shell:** `messages.ts` guard and reply with tests (accepts a well-formed message; rejects extra keys, an upper-case prefix, a 201-character note, an `http:` or path-bearing `forDomain`), background branch, `Platform.aliases`, preview implementation.
6. **UI:** icons, `EditableLine`, `CreateBar`, `useCreate`, `useListView` changes, `App` integration, CSS. Checks done by hand against the prototype board (all states: idle, panel open, each field in edit, amber prefix, amber domain, trimmed line, Creating…, Copied, Created, failure footer, token-greyed) at 380 px and in the preview platform.
7. **E2E** (`spikes/e2e_popup_create.py`). **First a half-day spike:** can headless Firefox reach a fake Fastmail? Plan: `network.dns.localDomains` for `api.fastmail.com`, `network.socket.forcePort` (443 → local port), and a throwaway CA added from chrome context with `nsIX509CertDB.addCertFromBase64`. The session's `apiUrl` is then served by the same fake. If this works, the script checks, in the real popup on a github.com tab: the label; panel height identical before and after editing each line (§12.5); the prefix follows the domain, then sticks; upper case is lower-cased; a pasted URL is trimmed; an invalid prefix greys Create with the reason; the request body the fake received (`state`, `forDomain`, `emailPrefix`, `description`); Creating… then Copied; the clipboard holds the address; the row is under Just created and scrolled into view; the site group's count includes it (R69); the options reset; a typed search is cleared and the filter kept (O25); `notCreated` and a 500 show the footer, keep the options and fade; a 13 s hang shows the footer and Create works again at once (O26); a seeded `invalid-token` greys the button with the §5.2 tooltip. **If the spike fails** (no way to trust a local CA), we stop and report; the fallback is the preview platform for UI checks plus the owner running a live check (task 9). No test hook goes into the shipped extension.
8. **Docs:** handoff §5.2 and §16 amended for O26 and R86; §12 item 5 marked fixed; §12 "Open conflicts" gains R72, R73, R75, R77, R78; §20 "Open questions" refreshed; this plan's status line set to Implemented.
9. **Live check by the owner, once** (needs a real token; the spike already did this for the client): create one alias on a real site from the built extension, confirm the address copied, the `forDomain` stored in Fastmail, and that the row groups. This also covers P6 if the token is Masked-Email-only. The alias is described by the note the owner types; delete it afterwards.
10. **Review and wrap-up:** `/code-review` on the diff, popup chunk size before and after (`chunks/popup-*.js`; the JavaScript the popup loads was 480.59 kB at step 3 (popup 476.52 kB plus `storage` 4.07 kB) and measures 496.13 kB at the end (popup 488.56 kB plus `storage` 7.57 kB), up 15.5 kB with no new dependency; see P8), open-to-paint re-measured with the 500-alias fixture (the bar adds nodes above the list), final report. No merge until the owner says so.

## Verification

- `pnpm check` on every commit (typecheck, lint, format, tests).
- Core tests for everything in the module table; `purity.test.ts` covers the new files.
- `spikes/e2e_popup_create.py` and the existing `spikes/e2e_popup_list.py` (it must still pass; it overlaps no new code except the bar's height above the header, which changes its layout assumptions).
- The event-page limit: a create is one request of at most 12 s, started by a message that resets the 30 s idle timer, and the failure path adds one sync, which runs after the reply (R95). Known: the create request is capped at 12 s and every storage write in the sequence resets the idle timer. Not known: whether a worst-case sequence (a 401 retry with a fresh session, then the failure sync) can exceed 30 s; that was not tested, and spikes S2–S4 only cover a single request.

## Flaws in the brief and the design that I am carrying, not hiding

- **O26 is a step backwards from the handoff.** The duplicate-after-timeout risk is real; it is the owner's call and it is recorded.
- **The popup does the copy.** If the popup closes during the request, the alias exists but is not copied (P13); since O27 it is pinned under Just created on the next open. Copying it needs a `clipboardWrite` permission.
- **"New alias" and the empty-prefix case are inconsistent in the prototype**: the bar says "New alias" but the panel's address line says "Fastmail picks the address". Kept as designed.
- **The prototype's chevron greys when the options are invalid and still works** (R77). Changed.
- **The domain regex and the `split('.')[0]` prefix are prototype bugs** (R72, R73). Changed.
- **The e2e fake-Fastmail approach is unproven.** Task 7's spike may fail, and then create is verified only through core tests, the preview platform and one manual live check.
- **No UI unit tests** (P4). The create panel's focus and keyboard logic, which is the fiddliest part of this step, is covered only by the e2e script.
- **The `.xxxxx` suffix is a guess** (P14).

## Open items carried (not for this step)

P8 (popup size and cold open), R70 (Esc by hand in the real popup), P6 (real Masked-Email-only token; task 9 can close it), P4/O18 (UI test harness before step 5), O8/O9 (data-collection declaration and extension ID before AMO), designer sign-off on the §12 "Open conflicts".

## As built

The tasks were run by subagents, strictly in sequence, in this order: 1 domain helpers, 2 options and wording, 3 JMAP create, 4 service and sync merge, 5 shell wiring, 6 CreateBar, 7 useCreate and App, 8 e2e, 9 docs. The original plan's task 6 (UI) was split into 6 (presentational) and 7 (hook and integration) for reviewability, so the remaining plan items shifted by one.

The e2e result: `spikes/e2e_popup_create.py` 149 PASS, 0 FAIL, 1 SKIP (the real Esc, P15) after task 10; `spikes/e2e_popup_list.py` 66 PASS, 1 FAIL, 2 SKIP after task 10 (the 500-alias first-paint median, 105 ms against the 100 ms target, P8: borderline, deferred by the owner).

The owner's live check (original task 9) is still to do, as is the by-hand Esc check in a headed Firefox (P15). Rulings added during the build are R89–R93; the fix wave added R94–R95; task 10 added O27, R96 and R97.

Renames against the plan: `CreateReply` became `CreateResult` (`core/create/service.ts`); the host-shape helpers, including `isLegalHost`, live in `core/create/host.ts` (not `domain.ts`, which imports them); `CreateArgs` is in `core/types.ts`.

The final fix wave (after the whole-branch review) did the following. The host helpers moved to `host.ts` so the background no longer reaches `tldts` (R94, guarded by `src/shell/background-imports.test.ts`); the failed-create sync runs after the reply and Create waits only for startup (R95, `shell/extension/failure-sync.ts`); the JMAP create request lets `state: 'enabled'` win over a stray `state`; the note cut no longer leaves a lone surrogate or trailing whitespace; the popup waits for the address domain before its first paint; and the `[::1]` guard case, the `copy` JSDoc and the decisions and plan text were corrected. Measured popup size: P8.

Task 10 (owner follow-ups, 2026-11-11): O27. An alias created while no popup was waiting is pinned under Just created on the next open (the background writes `unseenCreateId` with the aliases, R96; `useUnseenCreate` pins and removes it; R97: no expiry), and edits to the Create panel are blocked while a create runs (R84 amended; `disabled` on `EditableLine`, no-op handlers in `useCreate`). The e2e now covers both; the create e2e reads storage through the popup in the closed-popup group, because `popup.html` opened as a tab is a full popup and would consume the marker itself.

### Known limitations

- A create that timed out but reached Fastmail can leave a duplicate; there is no refetch-and-match (O26, P13, handoff §16). The owner accepted this.
- If the popup closed before the create finished, the alias is pinned under Just created on the next open, not copied (O27, supersedes R81 in part).
- Whether the clipboard write still has user activation after a slow create is unverified (R81, R83); the e2e fake answers instantly or within a few seconds.
