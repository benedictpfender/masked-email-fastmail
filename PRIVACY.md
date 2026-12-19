# Privacy policy: Masked Email for Fastmail

This extension talks to Fastmail and to nobody else. It has no analytics, no telemetry, no third-party requests and no remote code. It has no server of its own.

## What leaves your browser

Requests go only to `api.fastmail.com` and its regional subdomains (for example `ams.api.fastmail.com`), over HTTPS. The address Fastmail returns for your account is checked first, and the token is never sent anywhere else. Each request carries your API token. Beyond that:

- Creating an alias sends the domain of the site you are on, the prefix you chose (if any) and the note you typed (if any).
- Changing an alias (disable, enable, delete, restore, edit its note) sends that alias's new state or note.
- Syncing fetches your session and your list of Masked Email aliases.

Fastmail's own privacy policy governs what Fastmail does with this data. Firefox shows the same two items as the add-on's required data: the API token (authentication information) and the current site's domain (browsing activity).

## What is stored

Everything is kept in this browser's extension storage (`storage.local`) and nowhere else, never in `storage.sync`:

- your API token, used only by the extension's background script, never shown, and never sent anywhere but Fastmail
- the Fastmail session, your account's address and your alias list, so the popup opens at once
- pending changes that have not reached Fastmail yet
- your settings: the list sort and the address domain
- the icons of sites you have an alias for, read from the current tab (permission `activeTab`), kept with your account's address, and never sent anywhere

## Removing your data

Choose Clear token in the extension's Settings to delete the token. Removing the extension deletes everything it stored. To stop it working at Fastmail, delete the API token in Fastmail's settings too.

## Contact

Questions and reports: `https://github.com/benedictpfender/masked-email-fastmail/issues`.

Rules: O72
