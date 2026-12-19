"""Screenshots of the real popup, one PNG per view, for visual checks before and after a change (headless Firefox
over Marionette, against a fake Fastmail). A hand-run tool, not a test: it checks nothing about behaviour.

It installs the built extension, connects it the real way (a token typed into Settings), then for each view seeds
the storage the way the e2e groups do, opens the real toolbar popup on a tab whose host is github.com and saves a
PNG of the popup panel (the popup's own <browser> draws itself, see lib.popup_png).

Views (file names in the output directory):
  01-list                 the list, connected, on a site with aliases (github.com has three)
  02-row-expanded         one row expanded
  03a-disabled-expanded   a disabled row, expanded, under the All filter
  03b-deleted             the Deleted filter (a deleted row is never listed under All; the handoff's filter rule)
  03c-deleted-expanded    a deleted row, expanded, with Restore
  04-create-text          the create panel open, every line in text mode
  05-create-field         the note line in field mode, with a typed note
  06-settings-connected   Settings, connected
  07-settings-rejected    Settings, token rejected
  08-failure-strip        a failure strip on a row
  09-failure-bar          the failure bar (the failed alias is not on screen under All)
  10-funnel-menu          the funnel menu open
  11-undo-bar             the Undo bar after a quiet delete
  12-delete-question      the delete question (the alias has had mail) with Delete anyway
  13-create-domain-field  the domain line in field mode, with its clear button (text mode shows it in 04-create-text)

Determinism (two runs of one build give byte-identical PNGs):
  - Times: a mail time is a whole number of days plus 12 hours before the run (or 6 hours), so the relative text
    ("3d", "3 days ago") cannot change during a run or between runs; created dates are fixed; the footer's
    "Synced just now" is seeded at the moment the view is built and read within a few seconds. Date-formatted text
    ("Created 11 Feb 2025") is fixed.
  - Motion: before a shot, a view waits until no CSS transition is running. The two long CSS animations (the Undo
    bar's line, 6 s; the failure bar's fade, 9 s) are paused at time 0 through the Web Animations API, so the shot
    shows their first frame and the bar cannot expire under the camera. The text caret is hidden.
  - The panel's size and the fonts must be settled (two equal polls of the panel rectangle) before the shot.
  - The tab's page has no favicon, so no site icon is saved and every tile is a letter.

Usage:
  pnpm build && python3 -I e2e/shots.py <work-dir> .output/firefox-mv3 <out-dir> [view ...]
(<work-dir> must be an empty directory; with view names such as 05-create-field, only those views are shot)

Uses its own profile (<work-dir>/profile) and Marionette port 2859; it never touches another Firefox. Side
effects: as the e2e scripts, a throwaway CA exists only in <work-dir> and is trusted only in this Firefox profile.
"""
import http.server, json, os, sys, time
from pathlib import Path
sys.dont_write_bytecode = True  # no __pycache__ next to the scripts
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib
from lib import (ENTER, FIND_POPUP, Fake, Popup, chrome, close_popup, connection_fresh, enter_token, ev, exists, iso, jsa,
                 open_popup, popup_keys, popup_open_now, popup_png, storage_get, storage_set, text_of, to_ext_page, wait_for)

PORT = 2859
HOUR = 3_600_000
DAY = 24 * HOUR

def mail(days):
    """A last-message time: `days` whole days and 12 hours before the run (text such as 3d / 3 days ago stays put for 12 h)."""
    return iso(lib.NOW - days * DAY - 12 * HOUR)
def mail_today(): return iso(lib.NOW - 6 * HOUR)

def make(key, email, state, domain, note, last, created):
    return {"id": key, "email": email, "state": state, "forDomain": domain, "description": note,
            "lastMessageAt": last, "createdAt": created, "createdBy": "shots", "url": None}

# github.com has three aliases (gh-work has had mail: a delete asks first, O67; gh-login never had mail: a quiet delete).
FIXTURE = [
    make("gh-work", "work.gh2041@fastmail.com", "enabled", "https://github.com", "GitHub work account", mail(3), "2025-02-11T09:30:00Z"),
    make("gh-login", "bold.fox8821@fastmail.com", "enabled", "https://login.github.com", "Login e-mails", None, "2024-06-03T14:05:00Z"),
    make("gh-old", "quiet.owl1175@fastmail.com", "disabled", "https://github.com", "Old personal account", None, "2023-04-20T08:00:00Z"),
    make("amazon", "calm.reef3390@fastmail.com", "enabled", "https://www.amazon.com", "Orders and delivery", mail(5), "2024-09-14T18:20:00Z"),
    make("netflix", "swift.pine7712@fastmail.com", "enabled", "https://www.netflix.com", "Family plan", mail(100), "2024-11-30T21:10:00Z"),
    make("news", "mint.lark6604@fastmail.com", "enabled", "", "Newsletter signups, birthday club", mail_today(), "2025-08-01T07:45:00Z"),
    make("forum", "pale.moth4467@fastmail.com", "disabled", "https://forum.example.org", "Forum spam after signup", mail(200), "2022-12-05T12:00:00Z"),
    make("bank", "dune.wren2290@fastmail.com", "enabled", "https://www.bank.example", "Statements", mail(20), "2025-01-09T10:15:00Z"),
    make("shop", "rose.kite5018@fastmail.com", "enabled", "https://shop.example.net", "Loyalty card", mail(45), "2024-03-22T16:40:00Z"),
    make("travel", "opal.stag7731@fastmail.com", "disabled", "https://travel.example.com", "Booking confirmations", mail(300), "2023-07-18T11:25:00Z"),
    make("del-a", "old.crow9001@fastmail.com", "deleted", "https://gone.example.com", "Deleted one", mail(20), "2022-02-14T09:00:00Z"),
    make("del-b", "old.crow9002@fastmail.com", "deleted", "https://gone2.example.com", "", None, "2021-10-01T09:00:00Z"),
    make("pending", "new.pond0001@fastmail.com", "pending", "https://github.com", "Pending hidden", None, "2025-10-01T09:00:00Z"),
]
FAKE = Fake(FIXTURE)

# A plain local server, so a tab can have a github.com host (network.dns.localDomains). No favicon: no site icon gets saved.
class Page(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/favicon.ico":
            self.send_response(404); self.end_headers(); return
        self.send_response(200); self.send_header("content-type", "text/html"); self.end_headers()
        self.wfile.write(b"<title>local</title><h1>local test page</h1>")
    def log_message(self, *a): pass

# ---------------------------------------------------------------- the popup
def R(aid): return f'.alias-row[data-alias-id="{aid}"]'
def click(css): ev(f"document.querySelector({json.dumps(css)}).click(); return 1;")
def popup_rect(): return chrome(FIND_POPUP + "const r = b.getBoundingClientRect(); return [r.left, r.top, r.width, r.height];")

# True when the fonts are loaded and no CSS transition is running (a CSS animation is not a transition: see snap()).
SETTLED = """return document.fonts.status === 'loaded'
    && document.getAnimations().every((a) => a.transitionProperty === undefined || a.playState !== 'running');"""
# The Undo bar's line and the failure bar's fade are held at their first frame. Returns the other CSS animations still running (transitions are settle()'s).
FREEZE = """const left = [];
    for (const a of document.getAnimations()) {
      if (a.animationName === 'undo-line' || a.animationName === 'failure-bar-fade') { a.pause(); a.currentTime = 0; }
      else if (a.transitionProperty === undefined && a.playState === 'running') left.push(a.animationName);
    }
    return left;"""
NO_CARET = """if (!document.getElementById('shots-style')) {
      const s = document.createElement('style'); s.id = 'shots-style'; s.textContent = '* { caret-color: transparent !important; }';
      document.head.appendChild(s);
    } return 1;"""

def settle():
    """Waits for the fonts and the transitions, then for the panel to stop changing size."""
    if not wait_for(lambda: ev(SETTLED), 5): raise RuntimeError("fonts or transitions did not settle")
    last = [None]
    def same():
        now = popup_rect(); was, last[0] = last[0], now
        return now == was
    if not wait_for(same, 5, 0.1): raise RuntimeError("the panel kept changing size")

def snap(name):
    """Freezes the two long animations, hides the caret, waits for the popup to settle and saves <out-dir>/<name>.png."""
    ev(NO_CARET)
    running = ev(FREEZE)
    if running: raise RuntimeError(f"animations still running: {running}")
    settle()
    popup_png("_shot")
    os.replace(lib.work / "_shot.png", OUT / f"{name}.png")

def reset_storage(connection, changes=None):
    """From the extension page opened as a tab: only the keys a view needs, everything else removed."""
    out = jsa("""const done = arguments[arguments.length - 1];
        window.browser.storage.local.remove(['listSort', 'unseenCreateId', 'icons', 'addressDomain', 'changes']).then(() => done('ok'), (e) => done('ERR ' + e));""")
    assert out == "ok", out
    storage_set({"aliases": FIXTURE, "connection": connection, "changes": {}})

# A frame script for the background page's own <browser>: it writes `changes` through the page's `browser.storage`.
SEED_FRAME = r"""
addMessageListener('e2e:seed', async (msg) => {
  let value = null, error = null;
  try {
    const st = content.wrappedJSObject.browser.storage.local;
    await st.set({ changes: Cu.cloneInto(msg.data.changes, content) });
    value = JSON.parse(JSON.stringify((await st.get('changes')).changes));
  } catch (e) { error = String(e); }
  sendAsyncMessage('e2e:seeded', {id: msg.data.id, value, error});
});
"""

def seed_changes(changes):
    """Writes `changes` from the background page's own context, not from an extension page: every extension page is
    an App, and an App that shows a failure marks it seen (O60), which would consume the seed before the real popup
    opens. (The parent process has no window of the background page, so a frame script on its browser does the write.)"""
    lib.m.cmd("Marionette:SetContext", {"value": "chrome"})
    try:
        r = lib.m.cmd("WebDriver:ExecuteAsyncScript", {"script": """const done = arguments[arguments.length - 1];
            const { ExtensionParent } = ChromeUtils.importESModule('resource://gre/modules/ExtensionParent.sys.mjs');
            const ext = ExtensionParent.GlobalManager.getExtension(arguments[0]);
            ext.wakeupBackground().then(() => {
              const mm = ext.backgroundContext.xulBrowser.messageManager;
              const id = Math.random();
              const l = (msg) => { if (msg.data.id !== id) return; mm.removeMessageListener('e2e:seeded', l); done(msg.data); };
              mm.addMessageListener('e2e:seeded', l);
              mm.loadFrameScript('data:,' + encodeURIComponent(arguments[2]), false);
              mm.sendAsyncMessage('e2e:seed', {id, changes: JSON.parse(arguments[1])});
            }, (e) => done({error: 'ERR ' + e}));""",
            "args": [lib.addon, json.dumps(changes), SEED_FRAME]})["value"]
    finally: lib.m.cmd("Marionette:SetContext", {"value": "content"})
    if r["error"] or r["value"] != changes: raise RuntimeError(f"seeding the changes failed: {r}")

def fresh(connection=None, changes=None):
    """Resets the fake and the storage, then opens the real popup on a github.com tab and waits for the list."""
    lib.T = Popup
    if popup_open_now(): close_popup()
    to_ext_page()
    FAKE.reset()
    reset_storage(connection or connection_fresh(), changes)
    lib.m.cmd("WebDriver:Navigate", {"url": f"http://github.com:{lib.page_port}/"})
    if changes: seed_changes(changes)
    if open_popup() is None: raise RuntimeError("the action popup did not open")
    if not wait_for(lambda: exists(".alias-row"), 8): raise RuntimeError("no rows in the popup")
    if not wait_for(lambda: exists(".footer .sync-button"), 5): raise RuntimeError("no footer")

def expand(aid):
    click(R(aid) + " .alias-row__chevron")
    if not wait_for(lambda: ev(f"return document.querySelector({json.dumps(R(aid))})?.dataset.expanded === 'true';"), 3):
        raise RuntimeError(f"{aid} did not expand")

def filter_by(command, chip):
    ev("document.querySelector('.search-field__input').focus(); return 1;")
    popup_keys(command, ENTER)
    if not wait_for(lambda: text_of(".search-field__chip") == chip, 3): raise RuntimeError(f"filter {command} not applied")

def open_settings():
    click(".footer__settings")
    if not wait_for(lambda: exists(".settings"), 3): raise RuntimeError("Settings did not open")
    if not wait_for(lambda: ev("return document.activeElement?.getAttribute('aria-label') === 'Back to aliases';"), 3):
        raise RuntimeError("focus did not reach Back")

def quiet(): return all(u["end"] is not None for u in FAKE.updates)

# ---------------------------------------------------------------- the views
def v_list(): fresh()
def v_row_expanded(): fresh(); expand("gh-work")
def v_disabled_expanded(): fresh(); expand("gh-old")
def v_deleted():
    fresh(); filter_by(":deleted", "Deleted")
    if not wait_for(lambda: exists(R("del-a")), 3): raise RuntimeError("no deleted row")
def v_deleted_expanded(): v_deleted(); expand("del-a")
def v_create_text():
    fresh(); click(".create__chevron")
    if not wait_for(lambda: exists(".create__panel"), 3): raise RuntimeError("no create panel")
def v_create_field():
    v_create_text()
    note = ".create__panel > .create-line"
    click(note + " .create-line__text")
    if not wait_for(lambda: exists(note + " .create-line__input") and ev("return (document.activeElement?.tagName || '') === 'INPUT';"), 3):
        raise RuntimeError("the note field did not open")
    popup_keys("Receipts")
    if not wait_for(lambda: ev(f"return document.querySelector({json.dumps(note + ' .create-line__input')})?.value === 'Receipts';"), 3):
        raise RuntimeError("the note was not typed")
def v_create_domain_field():
    v_create_text()
    line = ".create__panel > .create__group:last-child .create-line"
    click(line + " .create-line__text")
    if not wait_for(lambda: exists(line + " .create-line__input") and ev("return (document.activeElement?.tagName || '') === 'INPUT';"), 3):
        raise RuntimeError("the domain field did not open")
    if not exists(line + " .create-line__clear"): raise RuntimeError("no clear button")
def v_settings_connected(): fresh(); open_settings()
def v_settings_rejected():
    conn = {**connection_fresh("invalid-token"), "errorDetail": "Fastmail rejected the token."}
    fresh(connection=conn); open_settings()
    if not wait_for(lambda: text_of(".settings__status output") == "Invalid token", 3): raise RuntimeError("no rejected status")
def v_failure_strip():
    fresh(changes={"gh-work": {"kind": "disable", "patch": {"state": "disabled"}, "status": "failed", "at": lib.NOW}})
    if not wait_for(lambda: exists(R("gh-work") + " .failure-strip"), 5): raise RuntimeError("no failure strip")
def v_failure_bar():
    fresh(changes={"del-a": {"kind": "restore", "patch": {"state": "enabled"}, "status": "failed", "at": lib.NOW}})
    if not wait_for(lambda: exists(".failure-bar"), 5): raise RuntimeError("no failure bar")
    ev(FREEZE)  # at once: the bar's fade is 9 s
def v_funnel():
    fresh()
    ev("document.querySelector('.funnel-menu__trigger').focus(); return 1;")
    popup_keys(ENTER)
    if not wait_for(lambda: exists('[role="menu"]'), 3): raise RuntimeError("the funnel menu did not open")
    if not wait_for(lambda: ev("const m = document.querySelector('[role=\"menu\"]'); return !!m && m.contains(document.activeElement);"), 3):
        raise RuntimeError("focus did not reach the menu")
def v_undo():
    fresh(); expand("gh-login")
    click(R("gh-login") + ' [aria-label="Delete alias"]')
    if not wait_for(lambda: exists(R("gh-login") + " .undo-bar"), 3): raise RuntimeError("no Undo bar")
    ev(FREEZE)  # at once: the window is 6 s
    if not wait_for(lambda: len(FAKE.updates) == 1 and quiet(), 5): raise RuntimeError("the delete did not reach the fake")
    if not wait_for(lambda: not (ev("return window.browser.storage.local.get('changes').then((r) => JSON.stringify(r.changes ?? {}));") or "{}").strip("{}"), 5):
        raise RuntimeError("the change record did not clear")
def v_delete_question():
    fresh(); expand("gh-work")
    click(R("gh-work") + ' [aria-label="Delete alias"]')
    if not wait_for(lambda: exists(R("gh-work") + " .alias-row__action--cancel"), 3): raise RuntimeError("no delete question")
    if not wait_for(lambda: "Delete anyway" in (text_of(R("gh-work") + " .alias-row__footer") or ""), 3): raise RuntimeError("no Delete anyway")

VIEWS = [
    ("01-list", v_list), ("02-row-expanded", v_row_expanded), ("03a-disabled-expanded", v_disabled_expanded),
    ("03b-deleted", v_deleted), ("03c-deleted-expanded", v_deleted_expanded), ("04-create-text", v_create_text),
    ("05-create-field", v_create_field), ("06-settings-connected", v_settings_connected),
    ("07-settings-rejected", v_settings_rejected), ("08-failure-strip", v_failure_strip), ("09-failure-bar", v_failure_bar),
    ("10-funnel-menu", v_funnel), ("11-undo-bar", v_undo), ("12-delete-question", v_delete_question),
    ("13-create-domain-field", v_create_domain_field),
]

def main():
    # Connect the real way (a token typed into Settings), so the background holds a token and a session.
    to_ext_page()
    enter_token()
    ok = wait_for(lambda: (storage_get("connection") or {}).get("status") == "connected", 10)
    lib.check("setup: a token typed into Settings connects to the fake", bool(ok), (storage_get("connection") or {}).get("status"))
    only = {a for a in sys.argv[4:] if not a.startswith("--")}
    for name, build in VIEWS:
        if only and name not in only: continue
        try:
            build()
            snap(name)
        except Exception as exc:
            lib.record("FAIL", f"view {name}", f"{type(exc).__name__}: {exc}")
    lib.info("shots", str(OUT))

OUT = Path(sys.argv[3]) if len(sys.argv) > 3 and not sys.argv[3].startswith("--") else None
if OUT is None: sys.exit("usage: python3 -I e2e/shots.py <work-dir> <extension-dir> <out-dir> [view ...]")
OUT = OUT.resolve(); OUT.mkdir(parents=True, exist_ok=True)
lib.start(PORT, main, fake=FAKE, page=Page, dns=["github.com"])
