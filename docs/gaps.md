# Known gaps

Known gaps: what is missing or wrong and deliberately not fixed yet. Add a line when you find one; delete it when it is fixed.

## Open

- The extension has not been run with a real token that has Masked Email access only. The owner's live check against Fastmail settles it.
- Enabling, disabling, deleting, restoring and clearing a note through Fastmail's update are unverified against live Fastmail; only deleted to enabled and the rejection of enabled to pending are confirmed. The owner's live check should include one switch, one note edit (clearing it too), one delete and one restore.
- With 500 aliases the popup's open-to-first-paint misses the 100 ms target: the warm median met it once, the first cold open did not, and later work (list wiring, saved icons, about 19 ms more with 300 saved icons) made it slower without a profile of the cause. The owner still has to choose between accepting the bundle, switching to the public-suffix library's smaller ICANN-only build, or optimising (smaller icon cap, a storage key per site, virtualising the list); figures are in the git history and in `docs/architecture.md` (Measurements).
- A real Esc in a Create panel field, in the search field or in the row note editor may close the real toolbar popup before the page sees it. In headless Firefox the key never reached the page, so the create e2e skips that probe and only a dispatched key event is verified. The owner should press Esc in each of the three once in a headed Firefox; if the popup closes, the Esc behaviour needs a design change.
- On startup with a token but no stored connection, the background records the sync error but asks for no sync unless the schema changed or a pending change needs one, whereas a stuck checking state with a token asks for one. A test pins this; whether startup should sync here is the owner's call.
- A single-label tab host (for example "intranet") is sent to Fastmail, because the background refuses only a malformed label shape while the local check rejects hosts that are not legal host names. The owner decides between adding a dot rule to the background check and restating the local rule.
- A popup opened while an alias still has a pending change from an earlier popup puts only its own clicks in the alias's overlay, and the overlay wins over the pending change for the whole alias. A note edit made while an earlier popup's switch is still running therefore shows the switch as it was until the switch ends. Whether the row should show the earlier change's fields meanwhile is the owner's call.
- The first AMO submission still needs the screenshots uploaded and the submission itself; the listing text (privacy policy, summary, description, category, "requires payment" flag, reviewer notes) is written.

## Parked

- The funnel menu's "Show" and "Sort by" headings are plain text, and its two radio groups have no accessible name.
- The token e2e once aborted without finding the Settings status element, for a cause not found; two later runs passed. If it recurs, keep the error text.
- Firefox reporting a tab's icon as a `data:` URL is observed, not documented. If a later Firefox reports `https:` URLs, every tile stays a letter with no error; rerun the icon e2e after a Firefox update.
- Firefox's resist-fingerprinting setting may randomise canvas readback in an extension page, which would store an icon of noise. Not verified, because the e2e checks the stored PNG's prefix and size, not its pixels; check with the setting on if anyone reports noisy icons.
- The create e2e group once raised a 30 s WebDriver timeout and passed on rerun, and the same was seen once in the actions e2e's bar-close group. The cause is not known.
- Reopening the popup while a first-run token check is running can briefly show Not set up, because a sync with no stored token resets the Checking state.
- A sync's status write can overwrite Checking with a sync error while a token check runs.
- The first-run opening of Settings focuses the Back button, not the token field.
- A manual retry from a sync error is silent to screen readers until it ends, because each error has one announced state.
- Component tests are missing for the Settings page, the sync footer, the search field and the command list, and the token field's lock to dots is checked only by the e2e.
- Disabled versus Deleted is explained only in an expanded row and in the command list; the funnel menu has no explanation.
- Every e2e run writes alias addresses to the real system clipboard; each script says so.
- Not e2e-tested in the real toolbar popup: keyboard use of the list, a real mouse click on the funnel, a real Esc, the Address sort, collapsing Other aliases and the "Couldn't copy" path.
- The open funnel menu covers the site group's sort chip, at 380 px and still at 440 px.
- A search match late in a long note can be hidden by the note's ellipsis.
- A timed-out create that reached Fastmail can leave a duplicate.
- A create that finishes after the popup closed is pinned under Just created on the next open but not copied.
- Under the Last mail sort a never-mailed new alias sits at the bottom of its group.
- A create that succeeds at Fastmail while the token is cleared during the request reports failure and caches nothing, although the alias exists.
- The ".xxxxx" in the Create button label and panel is illustrative, based on one observed address shape (prefix, a dot and five letters); if Fastmail's suffix differs, the label is wrong by a few characters.
- Simplifications skipped on purpose: the sort chip and the funnel open one menu by two routes, the create's second session fetch after a 401 stays, and the first paint waits for the unseen marker's removal.
- Four small behaviour changes are deferred: dropping the tab origin a create remembers at the press, one done phase for the create, pinning a new alias from the unseen marker only, and dropping the current tab query's 500 ms timeout.
- Sync consistency rests on the assumption that a cached row that changed during a sync was touched by a change, so a change whose patch equals the cached value is a harmless no-op; a timed-out change that landed after the sync's read is repaired only by the failure sync and the reconcile.
- If a failed delete (a timeout, for example) landed after all, a remembered pre-delete state shows an unexpected Undo bar.
- A failed change's strip is lost once a later change for the same alias is pending, because an alias holds one change record.
- The row fade and the failure bar's 9 s have no check in the real popup, only UI tests with shortened tokens; the row fade's restart on pointer movement has no test, and the e2e infers a failure recorded while the popup is closed from the fake's answer plus a short wait.
- Nothing bounds an icon's pixel dimensions before the decode, since the size caps bound bytes, not decoded area; low risk because Firefox re-encodes a tab's favicon before reporting it.
- On a site with a `data:` icon, no saved icon and no alias, the open-time check scans the site keys of the cached aliases that are not pending, again whenever the tab, the cached list or the saved icons change.
- The icon e2e's check that a site with no alias gets no icon proves the absence with an awaited save for another key, which orders the popup's save before the check in practice but not strictly; the create e2e's check that opening on a site with no alias saves nothing is a read at one moment.
- The search field's and Settings' input borders at rest fall short of the 3:1 contrast the design requires for field boundaries.
- At a large minimum font size, text overflows the fixed-height rows and spills over their borders, and a site group's name can disappear from its header.
- The popup is blank until every row is in the page, about one and a half seconds (median) at 5,000 aliases, longer under load.
- A rate-limit answer's requested wait is never read, so the open popup retries every 30 s and each failed change starts a failure sync.
- Two UI tests race real timers and fail under load.
- Two failed changes at once can start two failure syncs, because the check that no sync is running and the start of one are not atomic.
- After a schema change and a failed startup sync, pending change records outlive the page, because reconcile returns early when no list is cached.
- If storage fails when a change settles, the waiting change is never sent and its pending record stays for the page's life.
- The window that marks a sync as running is shorter than a sync of three requests in a row, so a second sync can start under the first.
- A sync started from the Token error footer shows a red "Syncing…" beside it for up to one spin turn.
- Settings keeps the previous account address beside Invalid token when a token is rejected.
