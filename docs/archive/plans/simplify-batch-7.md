# Simplification batch 7: message checks

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop `src/shell/extension/messages.ts` from repeating validation that core has already done on messages that only this extension can send. Keep the one strict check whose input comes from a web page, the icon.

**Architecture:** One task on branch `simplify-b7`, branched from `main` and merged once the reviews are clean (O59).

**Tech Stack:** TypeScript, the WebExtension `runtime` messaging API, Vitest.

**Spec:** `docs/plans/simplification-analysis.md` §3.3 (A7); `docs/decisions.md` R81, R105, R136, O58 and O61.

## Global Constraints

- Prefix every `pnpm`, `node` or `git commit` with `env -u NODE_OPTIONS`. Never use `--no-verify`. Verify with `pnpm check`, `pnpm test:ui` and `pnpm build`, then `pnpm lint:ext`, which shows only the two known React DOM `innerHTML` warnings.
- `runtime.onMessage` receives messages only from this extension's own pages, because `externally_connectable` is not set. Every payload the popup sends is built by core functions that have already validated it.
- **No behaviour change for the user (O54).**
  - The token still travels only in `connection/saveToken`.
  - A reply still never carries the token.
  - A failed or missing reply still gives `{ ok: false }`.
  - Change, dismiss and seen still wait for the background's `ready`.
  - Create still waits for `started`.
- **`isIconMessage` stays exactly as strict as it is (R136).** `favIconUrl` comes from the page.
- The ruling follows O58 and is appended as `#### R172 · Ruling` at the end of `docs/decisions.md`.

## Review Focus

1. **Malformed input that reaches a service and throws.** Each service already swallows errors, so the risk is a message that reaches a service with a missing field and makes it act wrongly, not crash. The type check must still require the fields each handler reads: `token` as a string, `options` as an object, `request` with `id`, `kind` and `patch`, and `ids` as an array.
2. **A background reply that is `undefined`** because the event page died. The popup must still get `{ ok: false }` for a create.
3. **The token reaching a reply or a log.** The guarantee tests in `src/core/create/service.test.ts` stay green and unchanged.

---

### Task 1: One message type check, one sender

**Files:**

- Modify: `src/shell/extension/messages.ts`, `src/entrypoints/background.ts`, and `src/shell/extension/platform.ts` (if a sender name changes).
- Test: `src/shell/extension/messages.test.ts`.

**Interfaces:**

- Produces:
  - `type Message = ConnectionMessage | CreateMessage | ChangeMessage | DismissMessage | SeenMessage | IconMessage`, keeping the existing `type` strings;
  - `readMessage(value: unknown): Message | null`, which returns the message when `type` is known and the fields the handler reads have the right primitive types. For an icon message it applies the existing strict icon check. Otherwise it returns `null`;
  - `send(message: Message): Promise<unknown>`, which never throws and returns `undefined` on a rejected send;
  - `sendCreateMessage(options: CreateArgs): Promise<CreateResult>`, which returns the reply when it is `{ ok: true, alias: object }` or `{ ok: false }`, and `{ ok: false }` for anything else.
- Deleted: `parseAlias`, `isCreateDomain`, `CREATE_KEYS`, `CHANGE_KINDS`, `STATES_BY_KIND`, `fitsKind`, `hasOnlyKeys`, the six per-type `is…Message` guards apart from the icon check inside `readMessage`, and the separate `send…Message` wrappers. The platform calls `send({ type, … })` directly.

- [ ] **Step 1: Create the branch.** `git checkout -b simplify-b7`. Record the counts with `pnpm test` (1102) and `pnpm test:ui` (285).
- [ ] **Step 2: Rewrite `messages.test.ts` for the new contract.** Use tables:
  - `readMessage` accepts one valid message of each type. It returns `null` for a non-object, an unknown `type`, a missing or wrongly typed required field (one row per type), and any icon message the current icon tests reject. Keep those cases verbatim.
  - `send` passes the message to `browser.runtime.sendMessage` and resolves `undefined` when it rejects.
  - `sendCreateMessage` returns the alias reply, `{ ok: false }` for a failure reply, and `{ ok: false }` for `undefined`, `null`, `{}`, `{ ok: 'yes' }`, `{ ok: true }` with no alias, and a rejected send.

  Keep the shared `browser` stub once at the top. Run `pnpm test`; it should fail on the missing exports.

- [ ] **Step 3: Implement it in `messages.ts`.** Keep the "never log them" comments on the token and note types.
- [ ] **Step 4: Rewrite the background `onMessage` listener.** It becomes one `const message = readMessage(raw); if (message === null) return undefined; switch (message.type) { … }` with the same `started`/`ready` gating and reply shapes as today. Swallowing the errors is a single local helper (`quiet(promise)`) in place of the five `.then(() => undefined, () => undefined)` copies.
- [ ] **Step 5: Verify.** Run `pnpm check`, `pnpm test:ui` and `pnpm build && pnpm lint:ext`. Confirm that `src/shell/background-imports.test.ts` still passes (R94). Report the before and after line counts of `messages.ts`, `messages.test.ts` and `background.ts`.
- [ ] **Step 6: Record R172 and commit.** Append R172: "Messages are checked only for their type and the fields each handler reads, because only this extension's pages can send them and core has already validated their contents; the icon message keeps its strict check because its data comes from a web page (R136). Amends R105's strict guards and R81's reply parsing." Commit: "Check messages by type only (R172)".
