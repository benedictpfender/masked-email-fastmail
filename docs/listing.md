# Add-on store listing (addons.mozilla.org)

The text to paste into the AMO submission.

## Basics

- Name: Masked Email for Fastmail
- Add-on ID: `masked-email-fastmail@bljp`
- Licence: MIT (custom text not needed; pick MIT)
- Requires payment: yes (Masked Email needs a paid Fastmail account)
- Homepage and support site: `https://github.com/benedictpfender/masked-email-fastmail`; support via `https://github.com/benedictpfender/masked-email-fastmail/issues`; no support email
- Privacy policy: the text of `PRIVACY.md`, or `https://github.com/benedictpfender/masked-email-fastmail/blob/main/PRIVACY.md`
- Platforms: desktop Firefox 140 or later; not Firefox for Android
- Data collection (set in the manifest): authentication information (the API token) and browsing activity (the site's domain, on create), both required

## Summary (at most 250 characters)

Create and manage Fastmail Masked Email aliases for the site you are on, from the toolbar. Needs a paid Fastmail account and an API token. Not made by or affiliated with Fastmail.

## Description

Masked Email for Fastmail puts your Fastmail Masked Email aliases in the Firefox toolbar. Open it on any site to see the aliases you already made for that site, or create a new one in a click.

**Requirements**

- A paid Fastmail account with Masked Email.
- A Fastmail API token with Masked Email access only. In Fastmail, open Fastmail › Privacy & Security (https://app.fastmail.com/settings/security/tokens), create an API token with Masked Email access only, then paste it into the extension's Settings.

This extension is not made by or affiliated with Fastmail.

**What it does**

- Creates a Masked Email alias for the current site, with an optional prefix and note.
- Lists your aliases, with the current site's first, and searches and sorts them.
- Copies an address, disables or enables it, deletes it and restores it, and edits its note.
- Keeps your changes if you are offline or Fastmail fails, and shows what failed with a Retry.

**Privacy**

Your token is stored only in this browser and sent only to Fastmail. The extension has no analytics and makes no other requests. Creating an alias sends Fastmail the current site's domain. Full policy: see the privacy policy link. The source is open (MIT): `https://github.com/benedictpfender/masked-email-fastmail`.

## Categories

- Privacy & Security: it exists to keep your real address off the sites you sign up to.
- No second category. Nothing else fits clearly: it is not an email client, and "Other" adds nothing.

## Screenshots

Upload `docs/images/listing-1.png` to `listing-6.png` in that order (1280 × 800 px, fake data). `pnpm listing:images` makes them from the popup screenshots of `e2e/shots.py`: each shows one popup view on a dithered blue background with a headline and one line of text, which the script holds.

1. The aliases for the current site, first in the list.
2. A row opened to show its details and actions.
3. The Create panel with prefix, note and site.
4. A deleted alias with its Undo bar.
5. A change that failed, with its message and Retry.
6. Settings with the token saved and the setup steps.

## Notes to reviewers

- The extension needs a paid Fastmail account with Masked Email and an API token to exercise; no test account is provided. The add-on does nothing useful without one: the popup asks for the token, and every action talks to `api.fastmail.com`.
- The extension code in `.output/firefox-mv3` is minified output of WXT 0.21 (Vite) built from `src/`. It is not obfuscated; the sources zip holds everything needed.
- Rebuild, as tested on macOS 27.2 with Node 22 and pnpm 12.16.0:
  1. Unzip the sources zip into an empty folder and `cd` into it.
  2. `pnpm install --frozen-lockfile` (pnpm 12.16.0 is pinned in `packageManager`; `corepack enable` provides it).
  3. `pnpm build`
  4. The result is `.output/firefox-mv3/`, identical to the submitted extension.
- Permissions: `storage` (token, alias list, settings), `activeTab` (the current tab's host and icon when the popup opens), and `https://*.api.fastmail.com/*` (the Fastmail API; its address is regional).
- The `innerHTML` warnings from `web-ext lint` come from React DOM; the extension never assigns `innerHTML` itself.
