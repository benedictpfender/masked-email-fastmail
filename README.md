# Masked Email for Fastmail

A Firefox extension that creates and manages [Fastmail](https://www.fastmail.com) Masked Email aliases for the site you are on. Open the popup on a page and it lists the aliases for that site, creates a new one with a click, and lets you copy, disable, delete or annotate any alias. It is not made by or affiliated with Fastmail.

Desktop Firefox 140 or later only. It needs a paid Fastmail account with Masked Email, and an API token.

![The popup listing the aliases for github.com first, then the other aliases](docs/images/listing-1.png)

|                                                                                         |                                                                           |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| ![An expanded row with its note, site, last mail and Delete](docs/images/listing-2.png) | ![The Create panel with prefix, note and site](docs/images/listing-3.png) |
| ![A deleted alias with its Undo button](docs/images/listing-4.png)                      | ![A failed change with Retry](docs/images/listing-5.png)                  |
| ![Settings with the token saved and connected](docs/images/listing-6.png)               |                                                                           |

## Install

It will be installable from addons.mozilla.org once listed. Until then, build it from source (below) and load `.output/firefox-mv3` through `about:debugging` as a temporary add-on.

## The Fastmail API token

1. In Fastmail, open [Fastmail › Privacy & Security](https://app.fastmail.com/settings/security/tokens).
2. Create an API token with Masked Email access only.
3. Open the extension's Settings (the gear in the popup) and paste the token into Token.

The token stays in this browser's extension storage and is sent only to Fastmail. To remove it, choose Clear token in Settings. See [PRIVACY.md](PRIVACY.md).

## Build from source

Requires Node 22 or later and pnpm 12.16.0 (pinned in `packageManager`; `corepack enable` picks it up).

```sh
pnpm install --frozen-lockfile
pnpm build
```

The build is in `.output/firefox-mv3/`. `pnpm zip` also writes the extension zip and the sources zip that AMO reviewers get.

## Development

```sh
pnpm dev              # WXT dev server; launches Firefox with hot reload
pnpm check            # typecheck, lint, format check and unit tests (the pre-commit hook)
pnpm browsers:install # one-time download of Playwright's Firefox
pnpm test:ui          # UI tests in headless Firefox (the pre-push hook)
pnpm lint:ext         # web-ext lint on the build
pnpm listing:images   # the images in docs/images, from the e2e popup screenshots (run e2e/shots.py first)
```

The end-to-end scripts in `e2e/` drive the real built extension in a headless Firefox against a fake Fastmail. Each script's docstring has its usage line. Set `FIREFOX` to the Firefox binary to run them on, for example:

```sh
pnpm build
FIREFOX=/path/to/firefox python3 -I e2e/e2e_popup_list.py <work-dir> .output/firefox-mv3
```

## Documentation

- [docs/features.md](docs/features.md): what the add-on does, view by view
- [docs/design.md](docs/design.md): the visual and interaction design
- [docs/architecture.md](docs/architecture.md): how it is built, and the measured Fastmail API and event-page facts
- [docs/gaps.md](docs/gaps.md): known gaps, not yet fixed
- [docs/listing.md](docs/listing.md): the add-on store listing text and reviewer notes
- [PRIVACY.md](PRIVACY.md): the privacy policy

## Licence

MIT, copyright benedictpfender. See [LICENSE](LICENSE).
