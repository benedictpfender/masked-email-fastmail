# Masked Email for Fastmail (Firefox extension)

The spec is `design/handoff.md`; read it before changing behaviour. `design/prototypes/` is a design-tool export used as a visual and behavioural reference only: never copy its markup or script. Where the handoff and a prototype disagree, the handoff wins; flag the conflict. If reality contradicts the spec, report it and propose a change; do not silently deviate. Every decision (the owner's and Claude's rulings) is recorded in `docs/decisions.md`. It overrides the handoff and the plans where they conflict. Add new rulings there, never only in chat or in a scratch ledger. Spike evidence is in `spikes/REPORT.md`.

## Stack

WXT 0.21 (Vite), TypeScript, React 19, Radix primitives (the funnel menu only), plain CSS with variables, Manifest V3 with an event-page background (`background.scripts`), Firefox only. No UI kit, no Tailwind, no data-fetching library. Tests run on Vitest.

## Architecture rules

- `src/core/`: JMAP client, types, sorting, relative time, validation, optimistic-update logic. Pure TypeScript with no `browser.*`, `chrome.*`, WXT or React imports. It reaches the host only through the interfaces in `src/core/platform.ts`. `src/core/purity.test.ts` enforces this.
- `src/ui/`: React components, CSS tokens (`src/ui/styles/tokens.css`) and bundled fonts. Use tokens, not magic numbers.
- `src/shell/extension/`: the adapters that implement `Platform` with `browser.*`. A PWA shell may follow later.
- `src/entrypoints/`: WXT entrypoints (popup, background). Keep them thin.
- Requests to Fastmail run only in the background event page, never in popup code. The popup sends messages, renders from `storage.local` and listens to `storage.onChanged`.
- The background is stateless. Write pending changes to storage before sending them, and reconcile them on wake.
- The API token lives only in the background script and in `storage.local`. Never use `storage.sync`, never echo the token back to the popup or into the DOM, and never put it in a log, an error string or a URL. The popup only learns whether a token exists.
- Permissions stay at `storage`, `activeTab` and `https://*.api.fastmail.com/*`. The session's `apiUrl` is regional (for example `ams.api.fastmail.com`). Before sending the token, check that the host is `api.fastmail.com` or ends in `.api.fastmail.com`. Any new permission needs a reason.
- Keep dependencies minimal, pin exact versions, and use only versions at least two weeks old. Commit `package-lock.json`.

## Commands

npm 11 or later is required: npm 10.9 crashes resolving vitest's peer dependencies. If the global npm is older, use `npx -y npm@11.21.1 <cmd>`.

```sh
npm ci                # install (runs `wxt prepare`)
npm run dev           # WXT dev server; launches Firefox with hot reload
npm run build         # production build to .output/firefox-mv3
npm start             # web-ext run on the built extension
npm test              # Vitest (core unit tests)
npm run typecheck     # tsc --noEmit
npm run lint:ext      # web-ext lint on the build (two innerHTML warnings come from React DOM)
npm run zip           # extension zip plus sources zip for AMO review
```

Add unit tests for every core module. Work in small commits.
