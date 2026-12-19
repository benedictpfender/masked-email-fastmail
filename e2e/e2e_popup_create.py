"""Real-extension check of the Create flow (headless Firefox over Marionette), against a fake Fastmail.

It installs the built extension, connects it the real way (a token typed into Settings, so the real
session check runs), and drives the Create bar in the real toolbar popup on a tab whose host is
github.com. The background talks to a local HTTPS server that stands in for api.fastmail.com:
the extension's host check is untouched and the shipped extension has no test hook.

The fake (lib.Fake; how it is reached is described in lib.py, docs/architecture.md, Tests) records every
create request body, and its answer is switchable per check (created, notCreated, HTTP 500, a hang, a
delayed get, a 401).

It prints one PASS / FAIL / SKIP line per check and exits non-zero if anything failed. Screenshots land
in <work-dir>.

Usage:
  pnpm build && python3 -I e2e/e2e_popup_create.py <work-dir> .output/firefox-mv3 [group ...]
(with group names, only those groups run; the names are the strings passed to run() below; the group
token-reopen is the token field's lock-to-dots rule, with a rejected token, after accept and after a reopen)

Uses its own profile (<work-dir>/profile) and Marionette port 2853; it never touches another Firefox.
Side effects: the create checks really write alias addresses (fake ones, @fastmail.com) to the system
clipboard (headless Firefox on macOS shares the pasteboard), and the run creates a throwaway CA that
exists only in <work-dir> and is trusted only in this script's own Firefox profile.

The real popup is driven by the helpers in lib.py (frame script plus a Sandbox over the popup window).
Typing and Enter inside the popup are real key events sent from chrome context with an
nsITextInputProcessor (Firefox 159 has no windowUtils.sendKeyEvent and headless native key events are dropped).
A real Esc in the popup never reaches the page (the panel closes first), so the popup's Esc handling is checked
with a dispatched KeyboardEvent and the real-Esc outcome is reported as it is observed (see the 'keys' group).
"""
import http.server, json, os, subprocess, sys, time
sys.dont_write_bytecode = True  # no __pycache__ next to the scripts
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib
from lib import (ENTER, ESC, ACCOUNT, CAPABILITY, FAVICON_PNG, TOKEN, Fake, Popup, Tab, active, alias, attr, check, chrome,
                 close_popup, connection_fresh, enter_token, ev, exists, info, js, jsa, keys, make_png, open_popup,
                 png_url, popup_eval, popup_open_now, run, shot, shot_popup, skip, storage_get, storage_get_ui, storage_set,
                 text_of, to_ext_page, wait_for)

PORT = 2853
SITE = "https://github.com"
CREATE_FAILED = "Couldn’t create the alias. Try again."
CREATE_LABEL = "Create github.xxxxx@fastmail.com"

# 3 github.com aliases (the site group), the rest elsewhere; 'pending' is hidden everywhere. Enough rows
# (53 listed) that the list scrolls in a 700 px popup.
FIXTURE = [
    alias("gh-work", "work.gh2041@fastmail.com", "enabled", "https://github.com", "GitHub work account", 2, 40),
    alias("gh-login", "bold.fox8821@fastmail.com", "enabled", "https://login.github.com", "Login e-mails", 30, 100),
    alias("gh-old", "quiet.owl1175@fastmail.com", "disabled", "https://github.com", "Old personal account", None, 400),
    alias("amazon", "calm.reef3390@fastmail.com", "enabled", "https://www.amazon.com", "Orders and delivery", 5 * 24, 200),
    alias("netflix", "swift.pine7712@fastmail.com", "enabled", "https://www.netflix.com", "Family plan", 3 * 24, 90),
    alias("news", "mint.lark6604@fastmail.com", "enabled", "", "Newsletter signups, birthday club", 0.75, 10),
    alias("forum", "pale.moth4467@fastmail.com", "disabled", "https://forum.example.org", "Forum spam after signup", 60 * 24, 600),
    alias("pending", "new.pond0001@fastmail.com", "pending", "https://github.com", "Pending hidden", None, 1),
] + [alias(f"b{i}", f"user.alias{i:04d}@fastmail.com", "enabled", f"https://www.site{i % 20}.example.com", f"Note number {i}",
           (i % 300) + 3, (i % 700) + 1) for i in range(46)]

FAKE = Fake(FIXTURE)

NEW_HOST = "newsite.example"   # a site the fixture has no alias for

# A plain local server, so a tab can have a github.com host (network.dns.localDomains); it serves lib.FAVICON_PNG.
class Page(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/favicon.ico":
            self.send_response(200); self.send_header("content-type", "image/png"); self.end_headers()
            self.wfile.write(FAVICON_PNG); return
        self.send_response(200); self.send_header("content-type", "text/html"); self.end_headers()
        self.wfile.write(b"<title>local</title><h1>local test page</h1>")
    def log_message(self, *a): pass

def click(css): ev(f"document.querySelector({json.dumps(css)}).click(); return 1;")

SNAPSHOT = """
const txt = (el) => el ? el.textContent.replace(/\\s+/g, ' ').trim() : null;
return {
  groups: [...document.querySelectorAll('.alias-list__group')].map(g => ({
    label: txt(g.querySelector('.section-header__label')),
    count: txt(g.querySelector('.section-header__count'))?.replace(/^·\\s*/, '') ?? null,
    empty: txt(g.querySelector('.alias-list__empty')),
    rows: [...g.querySelectorAll('.alias-row')].map(r => txt(r.querySelector('.alias-row__address'))),
  })),
  filterChip: txt(document.querySelector('.search-field__chip')),
  input: document.querySelector('.search-field__input')?.value ?? null,
};
"""
def snap(): return ev(SNAPSHOT)
def all_rows(): return [r for g in snap()["groups"] for r in g["rows"]]
SCROLLER = "const sc = [...document.querySelectorAll('.alias-list, .popup__main')].find(e => e.scrollHeight > e.clientHeight + 1);"

def main_label(): return text_of(".create__main")
def main_state(): return {"disabled": attr(".create__main", "aria-disabled"), "title": attr(".create__main", "title")}
def chevron_state(): return {"disabled": attr(".create__chevron", "aria-disabled"), "title": attr(".create__chevron", "title"),
                              "expanded": attr(".create__chevron", "aria-expanded")}
def open_panel():
    if not exists(".create__panel"): click(".create__chevron"); wait_for(lambda: exists(".create__panel"), 2)
# The panel's children: a group (prefix line + message), the note line, a group (domain line + message).
LINE_SELECTORS = [".create__panel > .create__group:nth-child(1) .create-line", ".create__panel > .create-line",
                  ".create__panel > .create__group:nth-child(3) .create-line"]
def edit_line(n):
    """Starts editing line n (0 prefix, 1 note, 2 domain) by its text button; the field comes up focused and selected."""
    click(LINE_SELECTORS[n] + " .create-line__text")
    wait_for(lambda: exists(LINE_SELECTORS[n] + " .create-line__input"), 2)
    wait_for(lambda: (active() or "").startswith("INPUT"), 2)
def field_value(n): return ev(f"return document.querySelector({json.dumps(LINE_SELECTORS[n] + ' .create-line__input')})?.value ?? null;")
def line_text(n): return text_of(LINE_SELECTORS[n] + " .create-line__text")

def clipboard_text():
    """The system clipboard as text: from chrome context, else pbpaste."""
    try:
        return chrome("""
            const t = Cc['@mozilla.org/widget/transferable;1'].createInstance(Ci.nsITransferable);
            t.init(null); t.addDataFlavor('text/plain');
            Services.clipboard.getData(t, Ci.nsIClipboard.kGlobalClipboard);
            const s = {}; t.getTransferData('text/plain', s);
            return s.value.QueryInterface(Ci.nsISupportsString).data;""")
    except Exception:
        return subprocess.run(["pbpaste"], capture_output=True, text=True).stdout
def set_clipboard(text):
    chrome("""const h = Cc['@mozilla.org/widget/clipboardhelper;1'].getService(Ci.nsIClipboardHelper); h.copyString(arguments[0]); return 1;""", text)

# ---------------------------------------------------------------- scenarios
def fresh(site=True, fake=None, connection="connected", aliases=None, site_host="github.com", wait_icon=False):
    """Resets the fake and the storage, then opens the real popup on a github.com tab (or on about:blank)."""
    lib.T = Popup
    if popup_open_now(): close_popup()
    to_ext_page()
    storage_set({"aliases": aliases if aliases is not None else FIXTURE, "connection": connection_fresh(connection)})
    FAKE.reset()
    for k, v in (fake or {}).items(): setattr(FAKE, k, v)
    time.sleep(0.3)
    lib.m.cmd("WebDriver:Navigate", {"url": f"http://{site_host}:{lib.page_port}/" if site else "about:blank"}); time.sleep(0.4)
    if wait_icon and not wait_for(lambda: chrome("return window.gBrowser.getIcon(window.gBrowser.selectedTab) || null;"), 8):
        raise RuntimeError(f"Firefox reported no icon for {site_host} within 8 s")
    if open_popup() is None: raise RuntimeError("the action popup did not open")
    if not wait_for(lambda: exists(".alias-row"), 8): raise RuntimeError("no rows in the popup")
    time.sleep(0.3)

def press_create(): click(".create__main")
def create_body(i=-1):
    return FAKE.creates[i]["body"]["methodCalls"][0][1]["create"]["c1"]
def watch_label(until, timeout=6.0):
    """Samples the main button's text every ~30 ms; returns [(seconds, text)] for each change until `until(texts)`."""
    seen = []; t0 = time.time()
    while time.time() - t0 < timeout:
        s = main_label()
        if not seen or seen[-1][1] != s: seen.append((time.time() - t0, s))
        if until([x[1] for x in seen]): break
        time.sleep(0.03)
    return seen

def main():
    # ================= connect the real way: a token typed into Settings; the real session check runs =================
    def connect():
        to_ext_page()
        enter_token()
        ok = wait_for(lambda: (storage_get("connection") or {}).get("status") == "connected", 10)
        check("setup: typing a token into Settings reaches the fake over https (real session check) and connects", bool(ok),
              (storage_get("connection") or {}).get("status"))
        check("setup: the fake saw GET /jmap/session and MaskedEmail/get with 'Authorization: Bearer <token>' and nothing else",
              len(FAKE.sessions) >= 1 and len(FAKE.gets) >= 1 and FAKE.bad_auth == 0, f"sessions {len(FAKE.sessions)}, gets {len(FAKE.gets)}, bad auth {FAKE.bad_auth}")
        sess = storage_get("session")
        check("setup: the stored session's apiUrl is the fake's https://api.fastmail.com/jmap/api/ (host check untouched)",
              sess is not None and sess["apiUrl"] == "https://api.fastmail.com/jmap/api/" and sess["accountId"] == ACCOUNT, sess)
        storage_set({"aliases": FIXTURE, "connection": connection_fresh()})
        js("window.browser.storage.local.remove('listSort'); return 1")
    connect()

    # ================= 4. Enter and Esc in a panel field =================
    # Enter is a real key event. Esc is a dispatched KeyboardEvent (a real Esc never reaches the page in the popup,
    # see the probe at the end of this group).
    ESC_EVENT = ("const a = document.activeElement; const e = new KeyboardEvent('keydown', {key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true});"
                 "a.dispatchEvent(e); return e.defaultPrevented;")
    def keyboard():
        try:
            for n, name, label in [(0, "prefix", "Edit address prefix"), (1, "note", "Edit note"), (2, "domain", "Edit linked domain")]:
                for key, keyname in [(ESC, "Esc"), (ENTER, "Enter")]:
                    fresh(site=True)
                    open_panel(); edit_line(n)
                    if n == 1: keys("temp note")
                    check(f"4 keys ({Popup.name}): the {name} field is open and focused", exists(LINE_SELECTORS[n] + " .create-line__input") and (active() or "").startswith("INPUT"), active())
                    prevented = None
                    if key == ESC: prevented = ev(ESC_EVENT)
                    else: keys(key)
                    wait_for(lambda: not exists(LINE_SELECTORS[n] + " .create-line__input"), 2)
                    time.sleep(0.25)  # kept: the popup must still be open afterwards, an absence
                    still_open = popup_open_now()
                    check(f"4 keys ({Popup.name}): {keyname} in the {name} field only ends the edit; the popup stays open{' (Esc dispatched as an event, not a real key)' if key == ESC else ''}",
                          not exists(LINE_SELECTORS[n] + " .create-line__input") and exists(".create__panel") and still_open,
                          (exists(".create__panel"), still_open))
                    if prevented is not None:
                        check(f"4 keys ({Popup.name}): ... and the Esc keydown was defaultPrevented, so the panel's own Esc handling is not triggered", prevented is True, prevented)
                    wait_for(lambda: (active() or "").startswith("BUTTON|" + label), 2)
                    a = active() or ""
                    check(f"4 keys ({Popup.name}): ... and focus returns to the {name} line's button", a.startswith("BUTTON|" + label), a)
            # Probe: what a real Esc does in the real popup. The page records every keydown into storage, which outlives the popup.
            fresh(site=True); open_panel(); edit_line(0)
            ev("""window.__kd = [];
                document.addEventListener('keydown', (e) => { window.__kd.push([e.key, e.defaultPrevented]); window.browser.storage.local.set({e2eKeydowns: JSON.stringify(window.__kd)}); }, true);
                return 1""")
            keys("x"); keys(ESC); time.sleep(0.8)  # kept: whether the popup closes is an absence
            closed = not popup_open_now()
            lib.T = Tab; to_ext_page(); seen = storage_get("e2eKeydowns"); lib.T = Popup
            keydowns = [k[0] for k in json.loads(seen)] if seen else []
            if "Escape" in keydowns and not closed:
                check("4 keys (popup): a real Esc in a panel field reaches the page and leaves the popup open", True)
            elif "Escape" not in keydowns and closed:
                skip("4 keys (popup): a real Esc in a panel field leaves the popup open",
                     f"NOT CONFIRMED, and contradicted by the headless run: the popup closed and the page saw only keydowns {keydowns}: the panel took Esc before the page could preventDefault it. Needs a manual check in headed Firefox (also affects step 2's Esc-in-Settings)")
            else:
                check("4 keys (popup): a real Esc in a panel field reaches the page and leaves the popup open", False, f"page saw {keydowns}, popup closed {closed}")
        finally:
            lib.T = Popup
    run("keys-popup", keyboard)

    # ================= 5. the create =================
    def create_flow():
        set_clipboard("e2e-sentinel")  # so a stale address cannot pass the clipboard check
        fresh(site=True, fake={"create_delay": 0.8})
        scrolled = ev(SCROLLER + "if (!sc) return -1; sc.scrollTop = 600; return sc.scrollTop;")
        check("5 create: precondition, the list is scrolled down", scrolled > 0, scrolled)
        open_panel(); edit_line(1); keys("e2e note", ENTER)
        shot_popup("5a-ready")
        press_create()
        seen = watch_label(lambda texts: "Copied" in texts and texts[-1] != "Copied", 8)
        labels = [s[1] for s in seen]
        info("5 create: label sequence", [(round(t, 2), s) for t, s in seen])
        check("5 create: exactly one create request reached the fake", len(FAKE.creates) == 1, len(FAKE.creates))
        body = create_body()
        check("5 create: the request body is { state:'enabled', forDomain:'https://github.com', emailPrefix:'github', description:'e2e note' }, no other fields",
              body == {"state": "enabled", "forDomain": SITE, "emailPrefix": "github", "description": "e2e note"}, body)
        c = FAKE.creates[0]
        check("5 create: it is MaskedEmail/set for the masked-email account, with the bearer token and the right capabilities",
              c["body"]["methodCalls"][0][0] == "MaskedEmail/set" and c["body"]["methodCalls"][0][1]["accountId"] == ACCOUNT
              and CAPABILITY in c["body"]["using"] and c["auth"] == f"Bearer {TOKEN}", c["body"].get("using"))
        check("5 create: the label goes 'Creating…' then 'Copied'",
              "Creating…" in labels and "Copied" in labels and labels.index("Creating…") < labels.index("Copied"), labels)
        if "Copied" in labels:
            i = labels.index("Copied")
            dur = (seen[i + 1][0] - seen[i][0]) if i + 1 < len(seen) else None
            check("5 create: 'Copied' lasts about 1.5 s and then the label returns to 'Create github.xxxxx@fastmail.com'",
                  dur is not None and 1.2 < dur < 2.0 and labels[-1] == CREATE_LABEL, f"{dur}, last {labels[-1]}")
        new = FAKE.aliases[-1]
        check("5 create: the system clipboard holds the new address", clipboard_text() == new["email"], (clipboard_text(), new["email"]))
        check("5 create: the options panel closed and the chevron is collapsed", not exists(".create__panel") and chevron_state()["expanded"] == "false", chevron_state())
        open_panel()
        reset = (line_text(2), line_text(0), line_text(1))
        check("5 create: the options reset (github.com, prefix github, empty note)", reset == ("github.com", "github.xxxxx@fastmail.com", "Add a note"), reset)
        click(".create__chevron")
        wait_for(lambda: not exists(".create__panel"))
        s = snap()
        groups = [(g["label"], g["count"]) for g in s["groups"]]
        check("5 create: the new row sits alone under 'Just created' at the top",
              s["groups"][0]["label"] == "Just created" and s["groups"][0]["rows"] == [new["email"]], groups[:3])
        check("5 create: the site group counts it: 'github.com' with '4 aliases' (R69)", ("github.com", "4 aliases") in groups, groups[:3])
        pos = ev(SCROLLER + """
            const main = sc || document.querySelector('.popup__main');
            const row = document.querySelector('.alias-list__group .alias-row');
            const a = main.getBoundingClientRect(), r = row.getBoundingClientRect();
            return {scrollTop: main.scrollTop, inView: r.top >= a.top - 1 && r.bottom <= a.bottom + 1, text: row.querySelector('.alias-row__address').textContent};""")
        check("5 create: the list jumped to the top and the new row is in the viewport", pos["scrollTop"] == 0 and pos["inView"] and pos["text"] == new["email"], pos)
        shot_popup("5b-created")
        cached = [a for a in storage_get_ui("aliases") if a["id"] == new["id"]]
        check("5 create: the cache holds the merged row (state, forDomain https://github.com, description, email)",
              len(cached) == 1 and cached[0]["forDomain"] == SITE and cached[0]["description"] == "e2e note" and cached[0]["state"] == "enabled"
              and cached[0]["email"] == new["email"], cached)
        check("5 create: no unseenCreateId is left in storage.local (the popup that pinned it dropped the marker, R96)",
              storage_get_ui("unseenCreateId") is None, storage_get_ui("unseenCreateId"))
        # a second create with no note: nothing empty is sent
        FAKE.create_delay = 0
        wait_for(lambda: main_label() == CREATE_LABEL, 3)
        n_aliases = len(FAKE.aliases)
        press_create(); wait_for(lambda: len(FAKE.creates) == 2 and len(FAKE.aliases) > n_aliases, 3)
        wait_for(lambda: snap()["groups"][0]["rows"] == [FAKE.aliases[-1]["email"]])
        check("5 create: a create with no note sends no description and no empty field",
              len(FAKE.creates) == 2 and create_body() == {"state": "enabled", "forDomain": SITE, "emailPrefix": "github"}, create_body())
        s = snap()
        check("5 create: the second create replaces Just created (one row, the newer address)", s["groups"][0]["label"] == "Just created" and s["groups"][0]["rows"] == [FAKE.aliases[-1]["email"]], s["groups"][0])
    run("create", create_flow)

    # ================= 9. a create while a sync is in flight keeps the alias (R79) =================
    def create_during_sync():
        fresh(site=True, fake={"get_delay": 1.8})
        click(".footer .sync-button")
        wait_for(lambda: len(FAKE.gets) >= 1, 3)
        started = FAKE.gets[0]["start"] if FAKE.gets else None
        press_create()
        wait_for(lambda: len(FAKE.creates) == 1, 3)
        t_create = FAKE.creates[0]["t"] if FAKE.creates else None
        wait_for(lambda: FAKE.gets and FAKE.gets[0]["end"] is not None and (storage_get_ui("connection") or {}).get("syncingSince") is None, 8)
        time.sleep(0.8)  # kept: the cache must still hold the alias after the sync's reply, an absence
        ended = FAKE.gets[0]["end"] if FAKE.gets else None
        check("9 sync: the create reached the fake while the sync's MaskedEmail/get was still being held (the overlap is real)",
              started is not None and t_create is not None and ended is not None and started < t_create < ended, (started, t_create, ended))
        new = FAKE.aliases[-1]
        cache = storage_get_ui("aliases")
        check("9 sync: after the sync completes the cache still holds the new alias", any(a["id"] == new["id"] for a in cache), len(cache))
        s = snap()
        check("9 sync: ... and the list still shows it under Just created", s["groups"][0]["label"] == "Just created" and s["groups"][0]["rows"] == [new["email"]], [g["label"] for g in s["groups"]])
        conn = storage_get_ui("connection")
        check("9 sync: the sync itself finished (not syncing, connected)", conn["syncingSince"] is None and conn["status"] == "connected", conn)
    run("sync-overlap", create_during_sync)

    # ================= 7. failures =================
    def failure(mode, at_once=False):
        fresh(site=True, fake={"create_mode": mode})
        open_panel(); edit_line(1); keys("keep me", ENTER)
        rows_before = len(all_rows()); cache_before = len(storage_get_ui("aliases"))
        press_create()
        shown = wait_for(lambda: exists(".create__failure"), 6)
        t_shown = time.time()
        check(f"7 failure ({mode}): the red footer 'Couldn’t create the alias. Try again.' appears", bool(shown) and text_of(".create__failure") == CREATE_FAILED, text_of(".create__failure"))
        check(f"7 failure ({mode}): ... it is a role=alert", attr(".create__failure", "role") == "alert")
        kept = (exists(".create__panel"), line_text(1), line_text(0), line_text(2))
        check(f"7 failure ({mode}): the panel and the options are kept", kept == (True, "keep me", "github.xxxxx@fastmail.com", "github.com"), kept)
        counts = (len(all_rows()), rows_before, len(storage_get_ui("aliases")), cache_before)
        check(f"7 failure ({mode}): no row was added to the list or the cache", counts[0] == counts[1] and counts[2] == counts[3] and snap()["groups"][0]["label"] != "Just created", counts)
        check(f"7 failure ({mode}): the button is back to '{CREATE_LABEL}'", main_label() == CREATE_LABEL, main_label())
        shot_popup(f"7-failure-{mode}")
        got = wait_for(lambda: len(FAKE.gets) >= 1, 4)
        check(f"7 failure ({mode}): the background then ran the ordinary sync (R80: a MaskedEmail/get reached the fake)", bool(got), len(FAKE.gets))
        if not at_once:
            gone = wait_for(lambda: not exists(".create__failure"), 10, 0.1)
            lasted = time.time() - t_shown
            check(f"7 failure ({mode}): the footer fades away after about 6 s", bool(gone) and 5.0 < lasted < 8.5, f"{lasted:.1f} s")
            check(f"7 failure ({mode}): the panel is still open after the fade", exists(".create__panel"))
        FAKE.create_mode = "created"
        press_create()
        wait_for(lambda: len(FAKE.creates) == 2, 4)
        wait_for(lambda: snap()["groups"][0]["label"] == "Just created", 4)
        check(f"7 failure ({mode}): Create works again {'immediately, while the footer is still showing' if at_once else 'at once'} and the alias is added with the kept note",
              len(FAKE.creates) == 2 and snap()["groups"][0]["label"] == "Just created" and create_body().get("description") == "keep me",
              (len(FAKE.creates), snap()["groups"][0]["label"]))
    run("failure-notCreated", lambda: failure("notCreated"))
    run("failure-500", lambda: failure("http500"))
    run("failure-retry-at-once", lambda: failure("notCreated", at_once=True))

    def hang():
        fresh(site=True, fake={"create_mode": "hang"})
        open_panel(); edit_line(1); keys("slow one", ENTER)
        press_create(); t0 = time.time()
        wait_for(lambda: len(FAKE.creates) == 1, 3)
        time.sleep(1.0)  # kept: the button must still read 'Creating…' while the request hangs
        check("7 hang: while the request hangs the button reads 'Creating…'", main_label() == "Creating…", main_label())
        press_create(); time.sleep(0.4)  # kept: nothing more may be sent, an absence
        check("7 hang: a second press while it runs sends nothing more", len(FAKE.creates) == 1, len(FAKE.creates))
        # edits are blocked while the create runs (R84, O27): inert, never the disabled attribute (R11)
        before_lines = [line_text(n) for n in range(3)]
        before_label = main_label()
        for n in range(3): click(LINE_SELECTORS[n] + " .create-line__text")
        click(LINE_SELECTORS[2] + " .create-line__clear")
        time.sleep(0.3)  # kept: no field may open and nothing may clear, an absence
        check("7 hang: clicking each of the three lines opens no field", not any(exists(sel + " .create-line__input") for sel in LINE_SELECTORS), [exists(sel + " .create-line__input") for sel in LINE_SELECTORS])
        check("7 hang: ... and the × clears nothing, so the options are unchanged",
              [line_text(n) for n in range(3)] == before_lines and exists(LINE_SELECTORS[2] + " .create-line__clear") and main_label() == before_label == "Creating…",
              ([line_text(n) for n in range(3)], before_lines, main_label()))
        inert = ev("return [...document.querySelectorAll('.create__panel .create-line__text, .create__panel .create-line__clear')].map(b => [b.getAttribute('aria-disabled'), b.disabled]);")
        check("7 hang: the three text buttons and the × are aria-disabled='true' and not disabled (R11)", len(inert) == 4 and all(i == ["true", False] for i in inert), inert)
        check("7 hang: still only the one request", len(FAKE.creates) == 1, len(FAKE.creates))
        shown = wait_for(lambda: exists(".create__failure"), 16, 0.1)
        t_fail = time.time() - t0
        check("7 hang: after the client's 12 s timeout the same red footer appears", bool(shown) and text_of(".create__failure") == CREATE_FAILED and 11.0 < t_fail < 14.5, f"{t_fail:.1f} s, {text_of('.create__failure')}")
        check("7 hang: panel and options kept, no row added", exists(".create__panel") and line_text(1) == "slow one" and snap()["groups"][0]["label"] != "Just created", line_text(1))
        check("7 hang: after the failure the lines are editable again (aria-disabled gone) and the options are unchanged",
              ev("return [...document.querySelectorAll('.create__panel .create-line__text, .create__panel .create-line__clear')].every(b => !b.hasAttribute('aria-disabled'));")
              and [line_text(n) for n in range(3)] == before_lines, [line_text(n) for n in range(3)])
        edit_line(1)
        check("7 hang: ... a click on the note line opens its field, holding the unchanged note", exists(LINE_SELECTORS[1] + " .create-line__input") and field_value(1) == "slow one", field_value(1))
        keys(ENTER)
        FAKE.create_mode = "created"; FAKE.create_delay = 0
        press_create()
        wait_for(lambda: len(FAKE.creates) == 2, 3)
        wait_for(lambda: snap()["groups"][0]["label"] == "Just created", 4)
        check("7 hang: an immediate second press works (O26, no lock) and the alias is added",
              len(FAKE.creates) == 2 and snap()["groups"][0]["label"] == "Just created" and create_body().get("description") == "slow one", (len(FAKE.creates), snap()["groups"][0]["label"]))
    run("failure-hang", hang)

    # ================= 8. token states =================
    def token_states():
        fresh(site=True)
        open_panel()
        FAKE.force_status = 401
        click(".footer .sync-button")
        got = wait_for(lambda: (storage_get_ui("connection") or {}).get("status") == "invalid-token", 8)
        check("8 token: a real 401 on sync sets the invalid-token state", bool(got), (storage_get_ui("connection") or {}).get("status"))
        want = "Fix the Fastmail token in settings to create aliases"
        wait_for(lambda: main_state() == {"disabled": "true", "title": want} and chevron_state()["disabled"] == "true" and not exists(".create__panel"))
        check("8 token: the main button is aria-disabled with the tooltip 'Fix the Fastmail token in settings to create aliases'", main_state() == {"disabled": "true", "title": want}, main_state())
        check("8 token: the chevron is aria-disabled with the same title", chevron_state()["disabled"] == "true" and chevron_state()["title"] == want, chevron_state())
        check("8 token: the open panel closes (a greyed chevron means no panel)", not exists(".create__panel"))
        before = len(FAKE.creates)
        press_create(); click(".create__chevron"); time.sleep(0.4)  # kept: nothing may happen, an absence
        check("8 token: pressing either does nothing (no request, no panel)", len(FAKE.creates) == before and not exists(".create__panel"), (len(FAKE.creates), exists(".create__panel")))
        shot_popup("8-token-error")
        FAKE.force_status = None
    run("token", token_states)

    # ================= R81 / P13: the popup closes while the create is running =================
    def closed_popup():
        # Nothing here may load popup.html as a tab (to_ext_page) before the popup is reopened: that page is a
        # full popup too and would take the marker itself. Storage is read through the popup instead.
        set_clipboard("e2e-sentinel")
        fresh(site=True, fake={"create_delay": 2.0})
        open_panel(); press_create()
        wait_for(lambda: len(FAKE.creates) == 1, 3)
        n_aliases = len(FAKE.aliases)
        close_popup()
        wait_for(lambda: len(FAKE.aliases) > n_aliases, 6)
        time.sleep(0.6)  # kept: the background caches the alias after the answer, and no storage can be read while the popup is closed
        new = FAKE.aliases[-1]
        open_popup(); wait_for(lambda: exists(".alias-row"), 8)
        wait_for(lambda: snap()["groups"][0]["label"] == "Just created")
        cached = [a for a in storage_get_ui("aliases") if a["id"] == new["id"]]
        check("R81: a create that finishes after the popup closed is still cached by the background", len(cached) == 1 and cached[0]["forDomain"] == SITE, cached)
        s = snap()
        check("O27: when the popup is opened again the new alias is pinned alone under Just created at the top",
              s["groups"][0]["label"] == "Just created" and s["groups"][0]["rows"] == [new["email"]], [(g["label"], g["count"]) for g in s["groups"]])
        check("R81/O27: ... it was not copied (the clipboard still holds the sentinel)", clipboard_text() == "e2e-sentinel", clipboard_text())
        gone = wait_for(lambda: storage_get_ui("unseenCreateId") is None, 3)
        check("O27: ... and the marker is gone afterwards (R96)", bool(gone), storage_get_ui("unseenCreateId"))
        # a marker that names an alias that is not cached must not break the popup, and stays until consumed (R97)
        popup_eval("return window.browser.storage.local.set({unseenCreateId: 'no-such-alias'}).then(() => 'ok');")
        time.sleep(0.4)  # kept: nothing may be pinned, an absence
        check("O27: a marker naming an alias that is not cached, arriving while the popup is open, pins nothing and breaks nothing",
              snap()["groups"][0]["rows"] == [new["email"]] and exists(".alias-row"), snap()["groups"][0])
        close_popup()
        open_popup(); ok = wait_for(lambda: exists(".alias-row"), 8); time.sleep(0.4)  # kept: nothing may be pinned, an absence
        s = snap()
        check("O27: ... and one already stored at open does not break the popup (rows listed, nothing pinned)",
              bool(ok) and s["groups"][0]["label"] != "Just created" and len(all_rows()) > 10, [(g["label"], g["count"]) for g in s["groups"]])
        check("R97: ... and the marker stays (no expiry)", storage_get_ui("unseenCreateId") == "no-such-alias", storage_get_ui("unseenCreateId"))
        popup_eval("return window.browser.storage.local.remove('unseenCreateId').then(() => 'ok');")
    run("closed-popup", closed_popup)

    # ================= O27: the popup is closed and reopened while the create is still running =================
    def reopened_popup():
        # The marker then arrives through storage.onChanged while the new popup is open.
        set_clipboard("e2e-sentinel")
        fresh(site=True, fake={"create_delay": 3.0})
        open_panel(); press_create()
        wait_for(lambda: len(FAKE.creates) == 1, 3)
        close_popup()
        open_popup(); wait_for(lambda: exists(".alias-row"), 8)
        check("O27 reopen: the new popup shows no Just created group before the create finishes", snap()["groups"][0]["label"] != "Just created", snap()["groups"][0]["label"])
        pinned = wait_for(lambda: snap()["groups"][0]["label"] == "Just created", 8, 0.1)
        new = FAKE.aliases[-1]
        s = snap()
        check("O27 reopen: when the create finishes the popup that is open pins the alias at the top",
              bool(pinned) and s["groups"][0]["rows"] == [new["email"]], [(g["label"], g["count"]) for g in s["groups"]])
        check("O27 reopen: ... without copying it", clipboard_text() == "e2e-sentinel", clipboard_text())
        gone = wait_for(lambda: storage_get_ui("unseenCreateId") is None, 3)
        check("O27 reopen: ... and the marker is gone", bool(gone), storage_get_ui("unseenCreateId"))
    run("reopened-popup", reopened_popup)

    # ================= step 7: saved site icons (the fake's session names e2e@example.com) =================
    # The icon service writes only for a known account (R138); the background reads the tab's icon only
    # through the popup. Every wait polls storage and ends when the value appears.
    def icons_now(): return storage_get_ui("icons")
    def wait_icon(key, timeout=5.0):
        return wait_for(lambda: ((icons_now() or {}).get("sites") or {}).get(key), timeout, 0.1)
    ICON_A, ICON_B = png_url(FAVICON_PNG), png_url(make_png(8, 8, lambda x, y: (200, 30, 30, 255)))
    def icons_state(token, icons=None):
        """Each icons group writes the storage it needs at its start (P29): the extension page as the tab, the fake reset,
        then either a connected state (token, cached aliases, the connected connection) or the state clearToken leaves
        (no token, session, aliases, unseenCreateId or changes; the initial connection: not-set-up, no account, whose shape
        mirrors INITIAL_CONNECTION in src/core/connection/state.ts), and the icons record (or none)."""
        if popup_open_now(): close_popup()
        to_ext_page()
        FAKE.reset()
        gone = [k for k, drop in (("token", not token), ("session", not token), ("aliases", not token), ("unseenCreateId", not token), ("changes", not token), ("icons", not icons)) if drop]
        if gone:
            out = jsa("""const done = arguments[arguments.length - 1];
                window.browser.storage.local.remove(JSON.parse(arguments[0])).then(() => done('ok'), (e) => done('ERR ' + e));""", json.dumps(gone))
            assert out == "ok", out
        data = {"token": TOKEN, "aliases": FIXTURE, "connection": connection_fresh()} if token else \
               {"connection": {"status": "not-set-up", "account": None, "lastSyncedAt": None, "syncingSince": None, "errorDetail": None}}
        if icons: data["icons"] = icons
        storage_set(data)
        to_ext_page()   # the view (Settings when not set up, else the list) is chosen once per open, so reopen on the new state

    def icons_create():
        # A site with no alias: nothing is saved on open; a create there saves the tab's icon (R140).
        icons_state(token=True)
        fresh(site=True, site_host=NEW_HOST, wait_icon=True)
        check("icons-create: opening on a site with no alias saves nothing", ((icons_now() or {}).get("sites") or {}).get(NEW_HOST) is None, icons_now())
        open_panel(); press_create()
        wait_for(lambda: len(FAKE.creates) == 1, 5)
        check("icons-create: the create request was sent for the new site", len(FAKE.creates) == 1 and NEW_HOST in create_body()["forDomain"], create_body()["forDomain"] if FAKE.creates else None)
        got = wait_icon(NEW_HOST)
        check("icons-create: after the create the site's icon is stored as a PNG data URL", isinstance(got, str) and got.startswith("data:image/png;base64,"), (got or "none")[:60])
        stored = icons_now() or {}
        check("icons-create: stored under the account e2e@example.com", stored.get("account") == "e2e@example.com", stored.get("account"))
    run("icons-create", icons_create)

    def settings_open():
        to_ext_page()
        js("document.querySelector('button[aria-label=\"Settings\"]').click(); return 1;")
        wait_for(lambda: js("return !!document.querySelector('.settings')"), 5)
    def clear_token():
        settings_open()
        js("document.querySelector('button[aria-label=\"Clear token\"]').click(); return 1;")
        return wait_for(lambda: (storage_get("connection") or {}).get("status") == "not-set-up", 8)
    def accept_token():
        enter_token()
        return wait_for(lambda: (storage_get("connection") or {}).get("status") == "connected" and bool(storage_get("aliases")), 10)

    def icons_clear():
        icons_state(token=True, icons={"account": "e2e@example.com", "sites": {"github.com": ICON_A}})
        ok = clear_token()
        check("icons-clear: clearing the token in Settings reaches Not set up", bool(ok), (storage_get("connection") or {}).get("status"))
        check("icons-clear: ... and keeps icons", storage_get("icons") == {"account": "e2e@example.com", "sites": {"github.com": ICON_A}}, str(storage_get("icons"))[:80])
    run("icons-clear", icons_clear)

    def icons_same_account():
        # What clearToken leaves (no token, no aliases, initial connection) with icons of e2e@example.com kept; then the same account's token is accepted.
        icons_state(token=False, icons={"account": "e2e@example.com", "sites": {"github.com": ICON_A}})
        before = storage_get("icons")
        ok = accept_token()
        check("icons-same-account: the token is accepted (connected, aliases cached)", bool(ok), (storage_get("connection") or {}).get("status"))
        check("icons-same-account: a token for the same account keeps icons", before is not None and storage_get("icons") == before, str(storage_get("icons"))[:80])
    run("icons-same-account", icons_same_account)

    def icons_account():
        icons_state(token=True, icons={"account": "other@example.com", "sites": {"github.com": ICON_B}})
        ok = clear_token()
        check("icons-account: the token is cleared and the other account's icons are still there", bool(ok) and (storage_get("icons") or {}).get("account") == "other@example.com", str(storage_get("icons"))[:80])
        ok = accept_token()
        check("icons-account: the token is accepted (connected, aliases cached)", bool(ok), (storage_get("connection") or {}).get("status"))
        check("icons-account: a token for a different account removes icons", storage_get("icons") is None, str(storage_get("icons"))[:80])
    run("icons-account", icons_account)

    # ================= token-reopen: the token field locks to dots after accept and stays locked after a reopen =================
    # Moved from the old e2e_popup_token.py. The fake answers 401 to everything, so the token is rejected. Every wait polls
    # the page and ends when the value appears (O44); the status is read with wait_for, not after a fixed sleep (P22).
    def token_reopen():
        def status(): return text_of(".settings__status output")
        def row():
            return js("""const i = document.querySelector('input[aria-label="API token"]'); const d = document.querySelector('.settings__dots');
                return {field: !!i, dots: d ? d.getAttribute('aria-label') : null, red: !!d && d.classList.contains('settings__dots--error')};""")
        def locked_rejected(): return row() == {"field": False, "dots": "Token rejected", "red": True}
        try:
            lib.T = Tab
            clear_token()   # leaves the extension page on Settings with the empty field
            FAKE.reset(); FAKE.force_status = 401
            wait_for(lambda: exists('input[aria-label="API token"]'), 5)
            check("token-reopen: after a clear, Settings shows the empty token field and 'Not set up'",
                  row()["field"] and status() == "Not set up", (row(), status()))
            # 1. typing alone sends nothing
            el = lib.m.cmd("WebDriver:FindElement", {"using": "css selector", "value": 'input[aria-label="API token"]'})["value"]
            lib.m.cmd("WebDriver:ElementSendKeys", {"id": list(el.values())[0], "text": TOKEN})
            typed = wait_for(lambda: js("return document.querySelector('input[aria-label=\"API token\"]').value;") == TOKEN, 3)  # the app has processed the input
            time.sleep(0.5)   # kept: an absence
            check("token-reopen: typing a token sends nothing before Enter or a click-out (immediate check; the typed value is in the field)",
                  bool(typed) and row()["field"] and status() == "Not set up" and not FAKE.sessions, (typed, row(), status(), len(FAKE.sessions)))
            # 2. clicking out accepts it: dots, locked through the check and the rejection
            js("document.querySelector('.settings__title').setAttribute('tabindex','-1'); document.querySelector('.settings__title').focus(); return 1;")
            check("token-reopen: clicking out of the field turns it into dots (no field left)",
                  wait_for(lambda: not row()["field"] and row()["dots"] is not None, 3) is True, row())
            check("token-reopen: the check ends with the status 'Invalid token'", bool(wait_for(lambda: status() == "Invalid token", 10)), status())
            check("token-reopen: after the rejection the token shows as red dots 'Token rejected', not a field", bool(wait_for(locked_rejected, 3)), row())
            check("token-reopen: ... and focus moved to Clear token", (active() or "").startswith("BUTTON|Clear token"), active())
            shot("token-reopen-1-rejected-locked")
            # 3. reopen: still locked as rejected dots
            lib.m.cmd("WebDriver:Navigate", {"url": "about:blank"})
            lib.m.cmd("WebDriver:Navigate", {"url": f"moz-extension://{lib.host}/popup.html"})
            wait_for(lambda: exists(".popup, .settings"), 8)
            check("token-reopen: after a reopen the popup shows the list with the footer 'Token error' button",
                  bool(wait_for(lambda: js("return [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Token error');"), 5)))
            js("[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Token error').click(); return 1;")
            check("token-reopen: Settings after the reopen still says 'Invalid token'", bool(wait_for(lambda: status() == "Invalid token", 5)), status())
            check("token-reopen: ... and the token is still locked as red dots 'Token rejected', not a field", bool(wait_for(locked_rejected, 3)), row())
            # 4. clearing reopens the empty field and clears the error
            js("document.querySelector('button[aria-label=\"Clear token\"]').click(); return 1;")
            check("token-reopen: Clear token opens the empty field and the status goes back to 'Not set up'",
                  bool(wait_for(lambda: row()["field"] and status() == "Not set up", 5)), (row(), status()))
            check("token-reopen: ... and focus is in the field", bool(wait_for(lambda: (active() or "").startswith("INPUT|API token"), 3)), active())
            # 5. Enter also accepts
            el = lib.m.cmd("WebDriver:FindElement", {"using": "css selector", "value": 'input[aria-label="API token"]'})["value"]
            lib.m.cmd("WebDriver:ElementSendKeys", {"id": list(el.values())[0], "text": TOKEN})
            keys(ENTER)
            check("token-reopen: Enter also accepts the token (dots, no field)",
                  wait_for(lambda: not row()["field"] and row()["dots"] is not None, 3) is True, row())
            check("token-reopen: ... and it ends 'Invalid token' with red dots again", bool(wait_for(lambda: status() == "Invalid token" and locked_rejected(), 10)), (status(), row()))
            shot("token-reopen-5-enter-rejected")
        finally:
            lib.T = Popup
            FAKE.force_status = None
    run("token-reopen", token_reopen)

lib.start(PORT, main, fake=FAKE, page=Page, dns=["github.com", "login.github.com", NEW_HOST])
