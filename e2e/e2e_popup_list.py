"""Real-extension check of the alias list (headless Firefox over Marionette). Installs the built
extension, seeds storage.local from the extension page (no token, so nothing reaches Fastmail),
and drives the list UI: grouping, sorting, the funnel menu, search, the ':' commands, copy, expand
and the open-to-paint time (measured in the real popup, and for comparison on the extension page as a tab). The current-site group is checked in the real browser-action popup on
a tab whose host is github.com (served locally through network.dns.localDomains).

It prints one PASS / FAIL / SKIP line per check and exits non-zero if anything failed. Screenshots
land in <work-dir>.

Usage:
  pnpm build && python3 -I e2e/e2e_popup_list.py <work-dir> .output/firefox-mv3

Uses its own profile (<work-dir>/profile) and Marionette port 2851; it never touches another Firefox.
Side effect: the copy check really writes an address to the system clipboard (headless Firefox on
macOS shares the pasteboard).

How the real popup is driven (spike result, see spikes/REPORT.md section 5): the action is triggered
from chrome context as described in spikes/REPORT.md section 5, step 4; the popup's <browser> then gets a frame script that
evaluates code in a Sandbox over the popup window (eval and new Function are blocked by the page CSP).
"""
import base64, http.server, json, os, socket, statistics, struct, subprocess, sys, threading, time, traceback, zlib
from pathlib import Path

FIREFOX = "/Applications/Firefox.app/Contents/MacOS/firefox"
PORT = 2851
work = Path(sys.argv[1]); ext = Path(sys.argv[2]).resolve()
prof = work / "profile"; prof.mkdir(parents=True, exist_ok=True)

# Keys for WebDriver actions.
ENTER, ESC, DOWN, UP, BACKSPACE, TAB = "", "", "", "", "", ""

NOW = int(time.time() * 1000)
def iso(ms): return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ms / 1000))
def ago(hours): return None if hours is None else iso(NOW - int(hours * 3_600_000))

def alias(key, email, state, domain, note, mail_h, created_d):
    return {"id": key, "email": email, "state": state, "forDomain": domain, "description": note,
            "lastMessageAt": ago(mail_h), "createdAt": ago(created_d * 24), "createdBy": "e2e", "url": None}

# 14 aliases; 'pending' is hidden everywhere. Active 9, disabled 2, deleted 2, all 11.
FIXTURE = [
    alias("gh-work", "work.gh2041@fastmail.com", "enabled", "https://github.com", "GitHub work account", 2, 40),
    alias("gh-login", "bold.fox8821@fastmail.com", "enabled", "https://login.github.com", "Login e-mails", 30, 100),
    alias("gh-old", "quiet.owl1175@fastmail.com", "disabled", "https://github.com", "Old personal account", None, 400),
    alias("amazon", "calm.reef3390@fastmail.com", "enabled", "https://www.amazon.com", "Orders and delivery", 5 * 24, 200),
    alias("netflix", "swift.pine7712@fastmail.com", "enabled", "https://www.netflix.com", "Family plan", 3 * 24, 90),
    alias("spotify", "soft.dune5528@fastmail.com", "enabled", "https://open.spotify.com", "", 20 * 24, 300),
    alias("news", "mint.lark6604@fastmail.com", "enabled", "", "Newsletter signups, birthday club", 0.75, 10),
    alias("bank", "dark.tern9013@fastmail.com", "enabled", "https://www.example-bank.co.uk", "Bank statements", 9 * 24, 500),
    alias("forum", "pale.moth4467@fastmail.com", "disabled", "https://forum.example.org", "Forum – spam after signup", 60 * 24, 600),
    alias("shop", "warm.kiln2286@fastmail.com", "enabled", "https://shop.example.com", "Shop receipts", None, 5),
    alias("del-site", "gray.wren1839@fastmail.com", "deleted", "https://old-site.example", "Deleted test site", 200 * 24, 700),
    alias("del-gym", "lone.fern5051@fastmail.com", "deleted", "", "Closed gym membership", None, 800),
    alias("pending", "new.pond0001@fastmail.com", "pending", "https://github.com", "Pending hidden", None, 1),
    alias("travel", "bright.cove7740@fastmail.com", "enabled", "https://www.booking.com", "Trip to Lisbon: birthday", 15, 60),
]
BY_ID = {a["id"]: a for a in FIXTURE}

def expected_order(ids, key, reversed_):
    """An independent re-implementation of the sort rules, to compare the DOM against."""
    def t(s): return None if s is None else time.mktime(time.strptime(s, "%Y-%m-%dT%H:%M:%SZ"))
    rows = [BY_ID[i] for i in ids]
    if key == "last-mail":
        mailed = sorted([a for a in rows if a["lastMessageAt"]], key=lambda a: t(a["lastMessageAt"]), reverse=not reversed_)
        never = sorted([a for a in rows if not a["lastMessageAt"]], key=lambda a: t(a["createdAt"]), reverse=True)
        return [a["id"] for a in mailed + never]
    if key == "created":
        return [a["id"] for a in sorted(rows, key=lambda a: t(a["createdAt"]), reverse=not reversed_)]
    raise ValueError(key)

def big_fixture(n):
    hosts = [f"https://www.site{h}.example.com" for h in range(40)]
    states = ["enabled"] * 7 + ["disabled"] * 2 + ["deleted"]
    out = []
    for i in range(n):
        out.append(alias(f"b{i}", f"user.alias{i:04d}@fastmail.com", states[i % 10], hosts[i % 40] if i % 9 else "",
                         f"Note number {i} for testing", None if i % 5 == 0 else (i % 700) + 1, (i % 900) + 1))
    return out

# PNG icons, made here with zlib and struct (no dependency): the 32 x 32 favicon the local server serves,
# and about-2-KB noise icons for the open-time measurement.
def make_png(w, h, pixel, channels=4):
    def chunk(kind, data):
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))
    raw = b"".join(b"\x00" + b"".join(bytes(pixel(x, y)) for x in range(w)) for y in range(h))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6 if channels == 4 else 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))
def png_url(png): return "data:image/png;base64," + base64.b64encode(png).decode()
def png_dims(url):
    raw = base64.b64decode(url.split(",", 1)[1]); assert raw[:8] == b"\x89PNG\r\n\x1a\n", "not a PNG"
    return struct.unpack(">II", raw[16:24])
FAVICON_PNG = make_png(32, 32, lambda x, y: (0, 90, 200, 255) if 8 <= x < 24 and 8 <= y < 24 else (255, 120, 0, 255))
def noise_png(seed):
    state = [seed * 2654435761 % 2**32 or 1]
    def rnd():
        state[0] ^= (state[0] << 13) & 0xFFFFFFFF; state[0] ^= state[0] >> 17; state[0] ^= (state[0] << 5) & 0xFFFFFFFF
        return state[0] & 255
    return png_url(make_png(25, 25, lambda x, y: (rnd(), rnd(), rnd()), channels=3))

# Hosts of the icon checks. All resolve to the local server (network.dns.localDomains below); the server
# answers by Host header. SVG_HOST's page links an SVG data: icon; every other host gets /favicon.ico.
SVG_HOST, NOALIAS_HOST = "svgsite.example", "noalias.example"
SVG_ICON = ("data:image/svg+xml," + "%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E"
            "%3Crect width='16' height='16' fill='%23d33'/%3E%3Ccircle cx='8' cy='8' r='5' fill='%23fff'/%3E%3C/svg%3E")

# A tiny local server, so a tab can have a github.com host (see network.dns.localDomains below).
class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/favicon.ico":
            self.send_response(200); self.send_header("content-type", "image/png"); self.end_headers()
            self.wfile.write(FAVICON_PNG); return
        self.send_response(200); self.send_header("content-type", "text/html"); self.end_headers()
        icon = f'<link rel="icon" href="{SVG_ICON}">' if self.headers.get("Host", "").startswith(SVG_HOST) else ""
        self.wfile.write(f"<title>local</title>{icon}<h1>local test page</h1>".encode())
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
server_port = server.server_address[1]
threading.Thread(target=server.serve_forever, daemon=True).start()

(prof / "user.js").write_text(
    f'user_pref("marionette.port", {PORT});\n'
    'user_pref("browser.shell.checkDefaultBrowser", false);\n'
    f'user_pref("network.dns.localDomains", "login.github.com,github.com,{SVG_HOST},{NOALIAS_HOST}");\n'
    'user_pref("network.stricttransportsecurity.preloadlist", false);\n'
    'user_pref("dom.security.https_first", false);\n')
proc = subprocess.Popen([FIREFOX, "--marionette", "--headless", "--no-remote", "--profile", str(prof)],
    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env={**os.environ, "MOZ_REMOTE_ALLOW_SYSTEM_ACCESS": "1"})

class M:
    def __init__(s):
        for _ in range(60):
            try: s.sock = socket.create_connection(("127.0.0.1", PORT)); break
            except OSError: time.sleep(0.5)
        s.buf = b""; s.i = 0; s.read()
    def read(s):
        while b":" not in s.buf: s.buf += s.sock.recv(65536)
        n, rest = s.buf.split(b":", 1); n = int(n)
        while len(rest) < n: rest += s.sock.recv(1 << 20)
        s.buf = rest[n:]; return json.loads(rest[:n])
    def cmd(s, name, p=None):
        s.i += 1; d = json.dumps([0, s.i, name, p or {}]).encode()
        s.sock.sendall(str(len(d)).encode() + b":" + d)
        _, _, e, r = s.read()
        if e: raise RuntimeError(f"{name}: {e.get('message')}")
        return r

results = []  # (status, name, detail)
def record(status, name, detail=""):
    results.append((status, name, detail))
    print(f"{status} {name}" + (f"  [{detail}]" if detail else ""), flush=True)
def check(name, ok, detail=""): record("PASS" if ok else "FAIL", name, "" if ok and not detail else str(detail))
def skip(name, why): record("SKIP", name, why)

def run(name, fn):
    """Runs a group of checks; an exception is a FAIL of the group, not the end of the run."""
    try: fn()
    except Exception as exc:
        record("FAIL", f"{name}: raised", f"{type(exc).__name__}: {exc}")
        traceback.print_exc(limit=3)

m = None
host = None
addon = None

# ---------- content-context helpers (the extension page opened as a tab) ----------
def js(script, *args):
    return m.cmd("WebDriver:ExecuteScript", {"script": script, "args": list(args)})["value"]
def jsa(script, *args):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": script, "args": list(args)})["value"]
def find(css):
    el = m.cmd("WebDriver:FindElement", {"using": "css selector", "value": css})["value"]
    return list(el.values())[0]
def click(css):
    m.cmd("WebDriver:ElementClick", {"id": find(css)})
def keys(*seq):
    """Real key events to the focused element. Each item is one key or a string of characters."""
    actions = []
    for item in seq:
        for ch in item:
            actions += [{"type": "keyDown", "value": ch}, {"type": "keyUp", "value": ch}]
    m.cmd("WebDriver:PerformActions", {"actions": [{"type": "key", "id": "kb", "actions": actions}]})
    m.cmd("WebDriver:ReleaseActions")
def wait_for(fn, timeout=5.0, step=0.05):
    end = time.time() + timeout; last = None
    while time.time() < end:
        last = fn()
        if last: return last
        time.sleep(step)
    return last
def shot(name):
    data = m.cmd("WebDriver:TakeScreenshot", {"full": False})["value"]
    (work / f"{name}.png").write_bytes(base64.b64decode(data)); print("  shot", name, flush=True)

SNAPSHOT = """
const txt = (el) => el ? el.textContent.replace(/\\s+/g, ' ').trim() : null;
return {
  groups: [...document.querySelectorAll('.alias-list__group')].map(g => ({
    label: txt(g.querySelector('.section-header__label')),
    count: txt(g.querySelector('.section-header__count'))?.replace(/^·\\s*/, '') ?? null,
    chip: txt(g.querySelector('.section-header__chip')),
    empty: txt(g.querySelector('.alias-list__empty')),
    rows: [...g.querySelectorAll('.alias-row')].map(r => ({
      address: txt(r.querySelector('.alias-row__address')),
      note: txt(r.querySelector('.alias-row__note')),
      state: r.dataset.state, expanded: r.dataset.expanded,
    })),
  })),
  filterChip: txt(document.querySelector('.search-field__chip')),
  input: document.querySelector('.search-field__input')?.value ?? null,
  placeholder: document.querySelector('.search-field__input')?.placeholder ?? null,
  listbox: [...document.querySelectorAll('[role=listbox] [role=option]')].map(o => txt(o.querySelector('.command-list__name'))),
  menuOpen: !!document.querySelector('[role=menu]'),
  active: (() => { const a = document.activeElement; return a ? (a.tagName + '.' + (a.className || '') + '|' + (a.getAttribute('aria-label') || '') + '|' + txt(a).slice(0, 40)) : null; })(),
  footer: txt(document.querySelector('.footer')),
  marks: [...document.querySelectorAll('.alias-row__note mark')].map(x => x.textContent),
};
"""
def snap(): return js(SNAPSHOT)
def row_ids(group):
    by_email = {a["email"]: a["id"] for a in FIXTURE}
    return [by_email[r["address"]] for r in group["rows"]]

def seed(aliases, connected=True):
    data = {"aliases": aliases}
    if connected:
        data["connection"] = {"status": "connected", "account": "e2e@example.com", "lastSyncedAt": int(time.time() * 1000),
                              "syncingSince": None, "errorDetail": None}
    out = jsa("""
        const done = arguments[arguments.length - 1];
        const w = window;
        const data = JSON.parse(arguments[0]);
        w.browser.storage.local.set(data).then(() => done('ok'), (e) => done('ERR ' + e));
    """, json.dumps(data))
    assert out == "ok", out
def forget_sort():
    out = jsa("""
        const done = arguments[arguments.length - 1];
        const w = window;
        w.browser.storage.local.remove('listSort').then(() => done('ok'), (e) => done('ERR ' + e));
    """)
    assert out == "ok", out
def touch_connection():
    """Fresh lastSyncedAt, so the next open is not 'stale' (a stale list asks the background to sync)."""
    out = jsa("""
        const done = arguments[arguments.length - 1];
        const w = window;
        w.browser.storage.local.set({connection: JSON.parse(arguments[0])}).then(() => done('ok'), (e) => done('ERR ' + e));
    """, json.dumps({"status": "connected", "account": "e2e@example.com", "lastSyncedAt": int(time.time() * 1000),
                     "syncingSince": None, "errorDetail": None}))
    assert out == "ok", out

def open_popup_page(wait_rows=True):
    m.cmd("WebDriver:Navigate", {"url": f"moz-extension://{host}/popup.html"})
    if wait_rows: assert wait_for(lambda: js("return !!document.querySelector('.alias-row')"), 8), "no rows after open"
def reopen():
    touch_connection()
    m.cmd("WebDriver:Navigate", {"url": "about:blank"}); time.sleep(0.3)
    open_popup_page()

# ---------- chrome-context helpers (the real action popup) ----------
FRAME_SCRIPT = r"""
if (!this.__e2eLoaded) { this.__e2eLoaded = true;
addMessageListener('e2e:eval', async (msg) => {
  let value, error = null;
  try {
    const Cu = Components.utils;
    const sb = Cu.Sandbox(content, {sandboxPrototype: content, wantXrays: false});
    value = await Cu.evalInSandbox('(function(){' + msg.data.code + '})()', sb);
    if (value !== undefined && value !== null && typeof value === 'object') value = JSON.parse(JSON.stringify(value));
  } catch (e) { error = String(e); }
  sendAsyncMessage('e2e:result', {id: msg.data.id, value: value === undefined ? null : value, error});
});
}
"""
FIND_POPUP = "const b = [...document.querySelectorAll('browser')].find(b => b.currentURI && b.currentURI.spec.endsWith('popup.html'));"
def chrome(script, *args):
    m.cmd("Marionette:SetContext", {"value": "chrome"})
    try: return m.cmd("WebDriver:ExecuteScript", {"script": script, "args": list(args)})["value"]
    finally: m.cmd("Marionette:SetContext", {"value": "content"})
def popup_eval(code):
    """Runs code in the real action popup's document (a frame script plus a sandbox over its window)."""
    m.cmd("Marionette:SetContext", {"value": "chrome"})
    try:
        r = m.cmd("WebDriver:ExecuteAsyncScript", {"script": FIND_POPUP + """
            const done = arguments[arguments.length - 1];
            const id = Math.random(); const mm = b.messageManager;
            const l = (msg) => { if (msg.data.id !== id) return; mm.removeMessageListener('e2e:result', l); done(msg.data); };
            mm.addMessageListener('e2e:result', l);
            mm.sendAsyncMessage('e2e:eval', {id, code: arguments[0]});
        """, "args": [code]})["value"]
    finally: m.cmd("Marionette:SetContext", {"value": "content"})
    if r["error"]: raise RuntimeError(r["error"])
    return r["value"]

def open_popup():
    """Triggers the browser action on the current tab. Returns the epoch ms just before the trigger, or None."""
    t_epoch = chrome("""
        const { ExtensionParent } = ChromeUtils.importESModule('resource://gre/modules/ExtensionParent.sys.mjs');
        const ext = ExtensionParent.GlobalManager.getExtension(arguments[0]);
        const t = Date.now();
        ExtensionParent.apiManager.global.browserActionFor(ext).triggerAction(window);
        return t;
    """, addon)
    if not wait_for(lambda: chrome(FIND_POPUP + "return !!b;"), 8): return None
    chrome(FIND_POPUP + "b.messageManager.loadFrameScript('data:,' + encodeURIComponent(arguments[0]), false);", FRAME_SCRIPT)
    return t_epoch
def close_popup():
    chrome(FIND_POPUP + "if (b) b.closest('panel').hidePopup();")
    wait_for(lambda: not chrome(FIND_POPUP + "return !!b;"), 3)

def popup_screenshot(name):
    """Screenshot of the popup panel: WebDriver:TakeScreenshot would capture the tab behind it, so the popup's <browser> draws itself."""
    m.cmd("Marionette:SetContext", {"value": "chrome"})
    try:
        url = m.cmd("WebDriver:ExecuteAsyncScript", {"script": FIND_POPUP + """
            const done = arguments[arguments.length - 1];
            const r = b.getBoundingClientRect();
            b.drawSnapshot(0, 0, r.width, r.height, 1, 'white').then((bmp) => {
                const c = document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
                c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
                done(c.toDataURL('image/png'));
            }, (e) => done('ERR ' + e));
        """, "args": []})["value"]
    finally: m.cmd("Marionette:SetContext", {"value": "content"})
    if url.startswith("ERR"): raise RuntimeError(url)
    (work / f"{name}.png").write_bytes(base64.b64decode(url.split(",", 1)[1])); print("  shot", name, flush=True)

try:
    m = M(); m.cmd("WebDriver:NewSession", {"capabilities": {}})
    addon = m.cmd("Addon:Install", {"path": str(ext), "temporary": True})["value"]
    m.cmd("Marionette:SetContext", {"value": "chrome"})
    host = m.cmd("WebDriver:ExecuteScript", {"script": "return WebExtensionPolicy.getByID(arguments[0]).mozExtensionHostname;", "args": [addon]})["value"]
    m.cmd("Marionette:SetContext", {"value": "content"})
    m.cmd("WebDriver:SetWindowRect", {"width": 380, "height": 700})

    # The extension page is needed first, only to reach its storage.local.
    m.cmd("WebDriver:Navigate", {"url": f"moz-extension://{host}/popup.html"}); time.sleep(1)
    forget_sort(); seed(FIXTURE)

    # ================= 1. current-site group, in the real browser-action popup =================
    def site_group():
        m.cmd("WebDriver:Navigate", {"url": f"http://login.github.com:{server_port}/"}); time.sleep(0.5)
        url = m.cmd("WebDriver:GetCurrentURL")["value"]
        check("site tab: loaded a github.com page", url.startswith("http://login.github.com:"), url)
        ok = open_popup() is not None
        check("site popup: the real action popup opened on the tab", ok)
        if not ok: return
        wait_for(lambda: popup_eval("return !!document.querySelector('.alias-row')"), 8)
        state = popup_eval(SNAPSHOT)
        g = state["groups"]
        check("site popup: groups are 'github.com' then 'Other aliases'", [x["label"] for x in g] == ["github.com", "Other aliases"], [x["label"] for x in g])
        check("site popup: counts '3 aliases' and '8 aliases' (pending hidden)", [x["count"] for x in g] == ["3 aliases", "8 aliases"], [x["count"] for x in g])
        check("site popup: only the site group has the sort chip", [bool(x["chip"]) for x in g] == [True, False], [x["chip"] for x in g])
        check("site popup: chip reads 'Last mail · newest'", g[0]["chip"] == "Last mail · newest", g[0]["chip"])
        by_email = {a["email"]: a["id"] for a in FIXTURE}
        ids = [by_email[r["address"]] for r in g[0]["rows"]]
        check("site popup: github.com rows include login.github.com, newest mail first", ids == ["gh-work", "gh-login", "gh-old"], ids)
        # collapse the site group by clicking its header toggle, then restore it
        popup_eval("document.querySelector('.section-header__toggle').click(); return 1;"); time.sleep(0.3)
        hidden = popup_eval("return document.querySelector('.alias-list__body').hidden;")
        check("site popup: the toggle collapses the site group", hidden is True, hidden)
        popup_eval("document.querySelector('.section-header__toggle').click(); return 1;"); time.sleep(0.3)
        try: popup_screenshot("0-site-group-popup")
        except Exception as exc:
            skip("site popup: screenshot of the popup panel", f"{type(exc).__name__}: {str(exc)[:120]}")
        chrome(FIND_POPUP + "b.closest('panel').hidePopup();")
    run("site popup", site_group)

    # ================= back to the extension page as a tab (no site) =================
    open_popup_page(wait_rows=False); time.sleep(0.5)  # the tab was on github.com; storage is reachable again here
    reopen()
    time.sleep(0.4)

    def default_list():
        s = snap()
        g = s["groups"]
        check("list: one group 'All aliases' with '11 aliases' (pending and deleted excluded)",
              len(g) == 1 and g[0]["label"] == "All aliases" and g[0]["count"] == "11 aliases", [(x["label"], x["count"]) for x in g])
        check("list: sort chip reads 'Last mail · newest'", g[0]["chip"] == "Last mail · newest", g[0]["chip"])
        ids = row_ids(g[0])
        want = expected_order([a["id"] for a in FIXTURE if a["state"] in ("enabled", "disabled")], "last-mail", False)
        check("list: rows ordered by last mail, newest first, never-mailed last", ids == want, f"got {ids} want {want}")
        check("list: search placeholder 'Search 11 aliases'", s["placeholder"] == "Search 11 aliases", s["placeholder"])
        check("list: no filter chip, no menu open", s["filterChip"] is None and not s["menuOpen"])
        shot("1-default-list")
    run("default list", default_list)

    # ================= funnel menu by real mouse click =================
    # Radix opens the menu on pointerdown and calls preventDefault() so the trigger does not grab
    # focus. Firefox still dispatches mousedown, whose default moves focus back to the trigger; the
    # non-modal menu reads that as focus leaving and closes within a few ms. Real pointer actions
    # (not WebDriver:ElementClick) reproduce it. The keyboard path below never showed it.
    def pointer_click(css):
        el = find(css)
        m.cmd("WebDriver:PerformActions", {"actions": [{"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"},
            "actions": [{"type": "pointerMove", "duration": 0, "origin": {"element-6066-11e4-a52e-4f735466cecf": el}, "x": 0, "y": 0},
                        {"type": "pointerDown", "button": 0}, {"type": "pointerUp", "button": 0}]}]})
        m.cmd("WebDriver:ReleaseActions")
    def funnel_mouse():
        MENU_FOCUS = "const a = document.activeElement; return !!(a && a.closest('[role=menu]'))"
        pointer_click(".funnel-menu__trigger"); time.sleep(0.8)
        check("funnel (mouse): a real click opens the menu and it stays open", bool(snap()["menuOpen"]))
        check("funnel (mouse): focus is inside the open menu", bool(js(MENU_FOCUS)))
        shot("2a-funnel-menu-open-by-mouse")
        pointer_click(".funnel-menu__trigger"); time.sleep(0.6)
        check("funnel (mouse): a second click on the funnel closes the menu", not snap()["menuOpen"])
        check("funnel (mouse): focus returns to the funnel button", bool(js("return document.activeElement && document.activeElement.classList.contains('funnel-menu__trigger')")))
        # Reopen by mouse, then close with Esc, so the next group starts from a closed menu.
        pointer_click(".funnel-menu__trigger"); time.sleep(0.6)
        keys(ESC); time.sleep(0.4)
        check("funnel (mouse): Esc closes a menu opened by mouse", not snap()["menuOpen"])
    run("funnel (mouse)", funnel_mouse)

    # ================= funnel menu by keyboard =================
    def funnel():
        js("document.querySelector('.funnel-menu__trigger').focus()"); keys(ENTER)
        opened = wait_for(lambda: snap()["menuOpen"], 3)
        check("funnel: Enter on the funnel opens the menu", bool(opened))
        time.sleep(0.4); shot("2-funnel-menu-open")
        items = js("return [...document.querySelectorAll('[role=menu] [role^=menuitem]')].map(i => [i.querySelector('.funnel-menu__label').textContent, i.querySelector('.funnel-menu__end').textContent].filter(Boolean).join(' ') + '|' + i.getAttribute('aria-checked'))")
        check("funnel: items show counts and the current choices",
              items == ["All 11|true", "Active 9|false", "Disabled 2|false", "Deleted 2|false",
                        "Last mail|true", "Created|false", "Address|false", "Reverse order Newest first|false"], items)
        def focused_item(): return js("const a = document.activeElement; return a && a.getAttribute('role') ? a.textContent.replace(/\\s+/g,' ').trim() : null")
        steps = 0
        while not (focused_item() or "").startswith("Created") and steps < 12:
            keys(DOWN); steps += 1; time.sleep(0.05)
        check("funnel: arrow keys reach 'Created'", (focused_item() or "").startswith("Created"), f"{steps} steps, at {focused_item()}")
        keys(ENTER); time.sleep(0.4)
        s = snap()
        check("funnel: choosing Created closes the menu", not s["menuOpen"])
        check("funnel: chip reads 'Created · newest'", s["groups"][0]["chip"] == "Created · newest", s["groups"][0]["chip"])
        want = expected_order([a["id"] for a in FIXTURE if a["state"] in ("enabled", "disabled")], "created", False)
        check("funnel: rows re-sorted by creation date, newest first", row_ids(s["groups"][0]) == want, f"got {row_ids(s['groups'][0])} want {want}")
        # Reverse order keeps the menu open
        js("document.querySelector('.funnel-menu__trigger').focus()"); keys(ENTER)
        wait_for(lambda: snap()["menuOpen"], 3); time.sleep(0.2)
        steps = 0
        while not (focused_item() or "").startswith("Reverse") and steps < 12:
            keys(DOWN); steps += 1; time.sleep(0.05)
        keys(ENTER); time.sleep(0.4)
        s = snap()
        check("funnel: Reverse order keeps the menu open", s["menuOpen"])
        check("funnel: Reverse order flips the chip to 'Created · oldest'", s["groups"][0]["chip"] == "Created · oldest", s["groups"][0]["chip"])
        want = expected_order([a["id"] for a in FIXTURE if a["state"] in ("enabled", "disabled")], "created", True)
        check("funnel: rows reversed", row_ids(s["groups"][0]) == want, f"got {row_ids(s['groups'][0])} want {want}")
        rev = js("const i = document.querySelector('[role=menuitemcheckbox]'); return [i.querySelector('.funnel-menu__label').textContent, i.querySelector('.funnel-menu__end').textContent].join(' ') + '|' + i.getAttribute('aria-checked')")
        check("funnel: Reverse order item shows 'Oldest first' and is checked", rev == "Reverse order Oldest first|true", rev)
        keys(ESC); time.sleep(0.4)
        s = snap()
        check("funnel: Esc closes the menu", not s["menuOpen"])
        check("funnel: focus returns to the funnel button", s["active"] is not None and s["active"].startswith("BUTTON.funnel-menu__trigger"), s["active"])
        # opening from the chip returns focus to the chip
        click(".section-header__chip"); time.sleep(0.5)
        check("chip: clicking the sort chip opens the menu", snap()["menuOpen"])
        shot("2b-menu-from-chip")
        keys(ESC); time.sleep(0.4)
        s = snap()
        check("chip: Esc closes it and focus returns to the chip", (not s["menuOpen"]) and s["active"] is not None and s["active"].startswith("BUTTON.section-header__chip"), s["active"])
    run("funnel", funnel)

    # ================= command list and filter chip =================
    def commands():
        js("document.querySelector('.search-field__input').focus()"); keys(":d"); time.sleep(0.3)
        s = snap()
        check("command: ':d' lists :disabled then :deleted", s["listbox"] == [":disabled", ":deleted"], s["listbox"])
        shot("3-command-list")
        keys(DOWN, ENTER); time.sleep(0.4)
        s = snap()
        check("command: ArrowDown + Enter sets the Deleted filter chip", s["filterChip"] == "Deleted", s["filterChip"])
        check("command: list closes and the command text is gone", s["listbox"] == [] and s["input"] == "", (s["listbox"], s["input"]))
        check("command: only deleted rows are listed", [r["state"] for r in s["groups"][0]["rows"]] == ["deleted", "deleted"], s["groups"][0]["rows"])
        check("command: Deleted filter shows group count '2 aliases'", s["groups"][0]["count"] == "2 aliases", s["groups"][0]["count"])
        check("command: input keeps focus after accepting", s["active"].startswith("INPUT.search-field__input"), s["active"])
        keys(BACKSPACE); time.sleep(0.3)
        s = snap()
        check("command: Backspace on the empty field clears the filter", s["filterChip"] is None and s["groups"][0]["count"] == "11 aliases", (s["filterChip"], s["groups"][0]["count"]))
        # Esc clears command text
        keys(":d"); time.sleep(0.2)
        check("command: ':d' reopens the list", len(snap()["listbox"]) == 2)
        keys(ESC); time.sleep(0.3)
        s = snap()
        check("command: Esc clears the command text and closes the list", s["input"] == "" and s["listbox"] == [], (s["input"], s["listbox"]))
        check("command: Esc in the command list keeps focus in the field", s["active"].startswith("INPUT.search-field__input"), s["active"])
        # blur clears command text
        keys(":a"); time.sleep(0.2)
        js("document.activeElement.blur()"); time.sleep(0.3)
        s = snap()
        check("command: blur clears the command text", s["input"] == "" and s["listbox"] == [], (s["input"], s["listbox"]))
    run("commands", commands)

    # ================= Tab out of unmatched command text keeps focus =================
    def tab_out():
        js("document.querySelector('.search-field__input').focus()"); keys(":zzz"); time.sleep(0.3)
        s = snap()
        check("tab: ':zzz' has no options and the Clear search button is shown", s["listbox"] == [] and s["input"] == ":zzz" and js("return !!document.querySelector('.search-field__clear')"), (s["listbox"], s["input"]))
        keys(TAB); time.sleep(0.3)
        s = snap()
        check("tab: Tab from ':zzz' lands on the Clear search button, not the body", s["active"] is not None and "search-field__clear" in s["active"] and s["input"] == ":zzz", (s["active"], s["input"]))
        keys(TAB); time.sleep(0.3)
        s = snap()
        check("tab: Tab again drops the command text and focus is on a real control", s["input"] == "" and s["active"] is not None and not s["active"].startswith("BODY"), (s["active"], s["input"]))
    run("tab-out", tab_out)

    # ================= search =================
    def search():
        js("document.querySelector('.search-field__input').focus()"); keys("birthday"); time.sleep(0.4)
        s = snap()
        g = s["groups"]
        check("search: one 'Results' group with '2 matches'", len(g) == 1 and g[0]["label"] == "Results" and g[0]["count"] == "2 matches", [(x["label"], x["count"]) for x in g])
        check("search: matches are the two notes containing 'birthday'", sorted(row_ids(g[0])) == ["news", "travel"], row_ids(g[0]))
        check("search: the note match is highlighted", s["marks"] == ["birthday", "birthday"], s["marks"])
        check("search: Results group keeps the sort chip", g[0]["chip"] == "Created · oldest", g[0]["chip"])
        shot("4-search-results")
        keys(ESC); time.sleep(0.3)
        s = snap()
        check("search: Esc blurs the field", not s["active"].startswith("INPUT"), s["active"])
        check("search: Esc leaves the query and results in place", s["input"] == "birthday" and s["groups"][0]["label"] == "Results", (s["input"], s["groups"][0]["label"]))
        # '/' focuses the search from elsewhere
        js("document.activeElement.blur(); document.querySelector('.footer button').focus()")
        keys("/"); time.sleep(0.2)
        s = snap()
        check("search: '/' focuses the search field", s["active"].startswith("INPUT.search-field__input"), s["active"])
        check("search: '/' is not typed into the field", s["input"] == "birthday", s["input"])
        # no results text
        js("document.querySelector('.search-field__input').select()"); keys("zzzz"); time.sleep(0.3)
        s = snap()
        check("search: no match gives the quoted empty text", s["groups"][0]["empty"] == "No aliases match “zzzz”.", s["groups"][0]["empty"])
        click(".search-field__clear"); time.sleep(0.3)
        s = snap()
        check("search: Clear search restores the groups", s["input"] == "" and s["groups"][0]["label"] == "All aliases", (s["input"], s["groups"][0]["label"]))
    run("search", search)

    # ================= sort persists, filter does not =================
    def persistence():
        js("document.querySelector('.search-field__input').focus()"); keys(":d", DOWN, ENTER); time.sleep(0.3)
        check("reopen setup: Deleted filter is on", snap()["filterChip"] == "Deleted")
        reopen(); time.sleep(0.4)
        s = snap()
        check("reopen: the sort persists ('Created · oldest')", s["groups"][0]["chip"] == "Created · oldest", s["groups"][0]["chip"])
        check("reopen: the filter does not persist", s["filterChip"] is None and s["groups"][0]["count"] == "11 aliases", (s["filterChip"], s["groups"][0]["count"]))
    run("persistence", persistence)

    # ================= copy =================
    def copy():
        # The second row, scrolled to the top, so the screenshot shows the feedback.
        e = js("for (const el of document.querySelectorAll('.alias-list, .popup__main')) el.scrollTop = 0; return document.querySelectorAll('.alias-row')[1].querySelector('.alias-row__address').textContent;")
        # Both reads find the row by position, so the address comparison is not circular.
        read = ("const r = document.querySelectorAll('.alias-row')[1];"
                "return [r.querySelector('.alias-row__address').textContent, r.querySelector('.alias-row__note').textContent, r.querySelector('.alias-row__note').dataset.feedback || null];")
        before = js(read)
        check("copy: the second row's address is the one chosen", before[0] == e, (e, before[0]))
        click(f"[aria-label='Copy {e}']")
        t0 = time.time()
        seen = wait_for(lambda: (lambda v: v if v[2] else None)(js(read)), 2.0, 0.02)
        shot("6-copied")
        if not seen:
            check("copy: the row shows feedback after a click", False, "no feedback within 2 s")
            return
        outcome = seen[1]
        if seen[2] == "copied":
            check("copy: the note is replaced by '✓ Copied'", seen[1] == "✓ Copied", seen[1])
        else:
            record("FAIL", "copy: the note is replaced by '✓ Copied'", f"clipboard write was refused; the row showed {seen[1]!r} instead")
        check("copy: the address text is unchanged", seen[0] == before[0] == e, (e, before[0], seen[0]))
        gone = wait_for(lambda: js(read)[2] is None, 5.0, 0.02)
        elapsed = time.time() - t0
        back = js(read)
        check("copy: the note comes back", bool(gone) and back[1] == before[1], (before[1], back[1]))
        want = 1.5 if seen[2] == "copied" else 3.0
        check(f"copy: feedback lasts about {want} s", want - 0.35 < elapsed < want + 0.6, f"{elapsed:.2f} s from click")
        record("INFO", "copy outcome", f"feedback kind = {seen[2]}")
    run("copy", copy)

    # ================= deleted row expanded =================
    def expanded():
        js("document.querySelector('.search-field__input').focus()"); keys(":d", DOWN, ENTER); time.sleep(0.4)
        js("document.activeElement.blur()")
        click(".alias-row__chevron"); time.sleep(0.4)
        s = snap()
        row = s["groups"][0]["rows"][0]
        check("expand: the chevron expands the deleted row", row["expanded"] == "true", row)
        vis = js("""const el = document.querySelector('.alias-row[data-expanded=true] .alias-row__details');
            return {hidden: el.hidden, offsetParent: el.offsetParent !== null, height: el.getBoundingClientRect().height,
                    text: el.innerText.replace(/\\s+/g, ' ').trim()};""")
        check("expand: the details are actually visible", vis["hidden"] is False and vis["offsetParent"] and vis["height"] > 0, vis)
        check("expand: details say 'Deleted · mail bounces'", "Deleted · mail bounces" in vis["text"], vis["text"])
        badge = js("return document.querySelector('.alias-row[data-expanded=true] .alias-row__badge')?.textContent")
        check("expand: the row has a 'Deleted' badge instead of a switch", badge == "Deleted", badge)
        shot("5-deleted-expanded")
        click(".alias-row__chevron"); time.sleep(0.3)
        check("expand: the chevron collapses it again", snap()["groups"][0]["rows"][0]["expanded"] == "false")
        gone = js("""const el = document.querySelector('.alias-row .alias-row__details');
            return {hidden: el.hidden, offsetParent: el.offsetParent !== null, height: el.getBoundingClientRect().height};""")
        check("expand: the details are hidden again after collapsing", gone["hidden"] is True and not gone["offsetParent"] and gone["height"] == 0, gone)
    run("expand", expanded)

    # ================= saved site icons, in the real popup (step 7) =================
    # The popup sends icons/save after its first paint when the tab's site has a non-pending alias; the
    # background rasterises and writes storage.local.icons. Storage is polled through the popup's own
    # page (same extension storage), each poll ending as soon as the value appears. The background
    # writes nothing without a connection.account (R138), so the seed is a connected state with an
    # account and a fresh lastSyncedAt: the popup then starts no sync (a sync with no token would reset
    # the connection to Not set up and race the save), which the first check verifies.
    ICON_ALIASES = [BY_ID["gh-work"], BY_ID["gh-login"], BY_ID["gh-old"],
                    alias("other-1", "plain.ash1001@fastmail.com", "enabled", "https://other.example", "Other site one", 3, 20),
                    alias("other-2", "plain.elm1002@fastmail.com", "enabled", "https://www.other.example", "Other site two", 6, 30),
                    alias("svg-1", "vivid.sky1003@fastmail.com", "enabled", f"https://{SVG_HOST}", "SVG icon site", 9, 40)]
    def storage_get(key):
        out = jsa("""const done = arguments[arguments.length - 1];
            window.browser.storage.local.get(arguments[0]).then((r) => done(JSON.stringify(r[arguments[0]] ?? null)), (e) => done('ERR ' + e));""", key)
        assert not str(out).startswith("ERR"), out
        return json.loads(out)
    def storage_remove(key):
        out = jsa("""const done = arguments[arguments.length - 1];
            window.browser.storage.local.remove(arguments[0]).then(() => done('ok'), (e) => done('ERR ' + e));""", key)
        assert out == "ok", out
    def stored_icons():
        return popup_eval("return window.browser.storage.local.get('icons').then((r) => r.icons ?? null);")
    def stored_icon(key):
        return ((stored_icons() or {}).get("sites") or {}).get(key)
    def tab_icon():
        return chrome("return window.gBrowser.getIcon(window.gBrowser.selectedTab) || null;")
    def tab_favicon_url():
        """What the popup is told: tabs.query in the popup (the action grants activeTab)."""
        return popup_eval("return window.browser.tabs.query({active: true, currentWindow: true}).then((t) => (t[0] && t[0].favIconUrl) || null);")
    def popup_panel_open():
        """The real popup panel (FIND_POPUP also matches the extension page when it is open as a tab)."""
        return chrome(FIND_POPUP + "return !!(b && b.closest('panel'));")
    def open_site_popup(site_host):
        """Loads a page on a local host, waits for Firefox to have its icon, opens the real popup on it and waits for rows."""
        if popup_panel_open(): close_popup()
        m.cmd("WebDriver:Navigate", {"url": f"http://{site_host}:{server_port}/"})
        if not wait_for(tab_icon, 8): raise RuntimeError(f"Firefox reported no icon for {site_host} within 8 s")
        if open_popup() is None: raise RuntimeError("the action popup did not open")
        if not wait_for(lambda: popup_eval("return !!document.querySelector('.alias-row')"), 8): raise RuntimeError("no rows in the popup")

    ICON_ROWS = """
        const t = (el) => el ? el.textContent.replace(/\\s+/g, ' ').trim() : null;
        const loaded = (img) => !!img && img.complete && img.naturalWidth > 0;
        return {
          rows: [...document.querySelectorAll('.alias-row')].map(r => ({address: t(r.querySelector('.alias-row__address')),
            img: !!r.querySelector('.site-tile img'), loaded: loaded(r.querySelector('.site-tile img')),
            tile: t(r.querySelector('.site-tile')), src: (r.querySelector('.site-tile img') || {}).src || null})),
          headers: [...document.querySelectorAll('.alias-list__group')].map(g => ({label: t(g.querySelector('.section-header__label')),
            tile: !!g.querySelector('.section-header .site-tile'), img: !!g.querySelector('.section-header .site-tile img'),
            loaded: loaded(g.querySelector('.section-header .site-tile img'))})),
        };"""

    def icons_in_popup():
        open_popup_page(wait_rows=False)
        forget_sort(); seed(ICON_ALIASES); storage_remove("icons")
        seeded = storage_get("connection")
        check("icons setup: the seeded connection is connected, with an account and no token", seeded["status"] == "connected" and seeded["account"] == "e2e@example.com" and storage_get("token") is None, seeded["status"])

        # --- icons-saved
        open_site_popup("login.github.com")
        icon_url = tab_favicon_url()
        check("icons-saved: the tab's favIconUrl is a data: URL (Firefox reports the cached icon)", bool(icon_url) and icon_url.startswith("data:"), (icon_url or "none")[:60])
        got = wait_for(lambda: stored_icon("github.com"), 5, 0.1)
        ok = isinstance(got, str) and got.startswith("data:image/png;base64,") and all(d <= 64 for d in png_dims(got))
        check("icons-saved: icons.sites['github.com'] is a data:image/png;base64 URL of at most 64 x 64", ok, (got or "none")[:60])
        if ok: check("icons-saved: ... stored at the source's own size, 32 x 32 (O49: never upscaled)", png_dims(got) == (32, 32), png_dims(got))
        stored = stored_icons() or {}
        check("icons-saved: icons.account is the connection's account and only github.com is stored", stored.get("account") == "e2e@example.com" and list(stored.get("sites", {})) == ["github.com"], stored.get("account"))
        after = popup_eval("return window.browser.storage.local.get('connection').then((r) => r.connection);")
        check("icons-saved: the seeded state started no sync (connection unchanged: connected, same lastSyncedAt, not syncing)",
              after["status"] == "connected" and after["lastSyncedAt"] == seeded["lastSyncedAt"] and after["syncingSince"] is None, f"{after['status']}, lastSyncedAt {after['lastSyncedAt']}")

        # --- icons-shown (reopen)
        close_popup()
        if open_popup() is None: raise RuntimeError("the action popup did not open")
        wait_for(lambda: popup_eval("return !!document.querySelector('.alias-row')"), 8)
        by_email = {a["email"]: a for a in ICON_ALIASES}
        def shown():
            r = popup_eval(ICON_ROWS)
            gh = [x for x in r["rows"] if "github.com" in by_email[x["address"]]["forDomain"]]
            return r if gh and all(x["loaded"] for x in gh) and next((h for h in r["headers"] if h["label"] == "github.com"), {}).get("loaded") else None
        r = wait_for(shown, 5, 0.1) or popup_eval(ICON_ROWS)
        gh_rows = [x for x in r["rows"] if "github.com" in by_email[x["address"]]["forDomain"]]
        other_rows = [x for x in r["rows"] if "other.example" in by_email[x["address"]]["forDomain"]]
        check("icons-shown: all 3 github.com rows contain an img that has loaded", len(gh_rows) == 3 and all(x["img"] and x["loaded"] for x in gh_rows), [(x["address"], x["img"], x["loaded"]) for x in gh_rows])
        site_header = next((h for h in r["headers"] if h["label"] == "github.com"), None)
        check("icons-shown: the github.com site header contains an img that has loaded", bool(site_header and site_header["img"] and site_header["loaded"]), site_header)
        check("icons-shown: the 2 other.example rows contain no img (letter tile)", len(other_rows) == 2 and not any(x["img"] for x in other_rows), [(x["address"], x["tile"]) for x in other_rows])
        check("icons-shown: the img is the stored PNG (the only src used is icons.sites['github.com'])", {x["src"] for x in gh_rows} == {stored_icon("github.com")}, len({x["src"] for x in gh_rows}))
        try: popup_screenshot("8-icons-shown")
        except Exception as exc: skip("icons-shown: screenshot of the popup panel", f"{type(exc).__name__}: {str(exc)[:120]}")

        # --- icons-svg
        open_site_popup(SVG_HOST)
        svg_url = tab_favicon_url()
        check("icons-svg: the SVG page's favIconUrl is a data:image/svg+xml URL", bool(svg_url) and svg_url.startswith("data:image/svg+xml"), (svg_url or "none")[:60])
        got = wait_for(lambda: stored_icon(SVG_HOST), 5, 0.1)
        ok = isinstance(got, str) and got.startswith("data:image/png;base64,")
        check("icons-svg: the SVG host's icon is stored as a PNG of 64 x 64", ok and png_dims(got) == (64, 64), png_dims(got) if ok else (got or "none")[:60])
        check("icons-svg: the stored map holds github.com and the SVG host, nothing else", sorted((stored_icons() or {}).get("sites", {})) == sorted(["github.com", SVG_HOST]), sorted((stored_icons() or {}).get("sites", {})))

        # --- icons-no-alias
        # Absence cannot be polled for (it would run a timer out, O44). Instead a witness save for another key is
        # sent from the popup and awaited: the background answers once it has written, so the popup's own first-paint
        # save (if the code wrongly sent one) has gone through by then, and only the witness may be new.
        open_site_popup(NOALIAS_HOST)
        witness = popup_eval("""return window.browser.tabs.query({active: true, currentWindow: true}).then((t) =>
            window.browser.runtime.sendMessage({type: 'icons/save', key: 'witness.example', favIconUrl: t[0].favIconUrl}));""")
        sites = (stored_icons() or {}).get("sites", {})
        check("icons-no-alias: a host with no alias gets no icon key (the awaited witness save for another key is the only new entry)",
              NOALIAS_HOST not in sites and "witness.example" in sites, sorted(sites))
        close_popup()

        # --- icons-first-seen (O53): a site that already has a saved icon keeps it. The stored icon is replaced by a
        # 25 x 25 one the tab's own 32 x 32 favicon cannot be mistaken for; the popup opened on the site must send
        # nothing, which is shown the same way as above: an awaited witness save for another key orders the check after
        # any save the popup might wrongly have sent.
        open_popup_page(wait_rows=False)
        marker = noise_png(7)
        out = jsa("""const done = arguments[arguments.length - 1];
            window.browser.storage.local.set({icons: {account: 'e2e@example.com', sites: {'github.com': arguments[0]}}}).then(() => done('ok'), (e) => done('ERR ' + e));""", marker)
        assert out == "ok", out
        open_site_popup("login.github.com")
        popup_eval("""return window.browser.tabs.query({active: true, currentWindow: true}).then((t) =>
            window.browser.runtime.sendMessage({type: 'icons/save', key: 'witness2.example', favIconUrl: t[0].favIconUrl}));""")
        sites = (stored_icons() or {}).get("sites", {})
        check("icons-first-seen: opening on a site that has a saved icon leaves it as it was (the awaited witness save is the only new entry)",
              sites.get("github.com") == marker and "witness2.example" in sites and sorted(sites) == ["github.com", "witness2.example"], sorted(sites))
        close_popup()
        open_popup_page(wait_rows=False)
        storage_remove("icons"); seed(FIXTURE)
    run("icons", icons_in_popup)

    # ================= open-to-paint with 500 aliases =================
    # Two measures, both first-contentful-paint (the App renders nothing until storage is read, so the
    # first painted content is the list):
    #   popup: the real action popup. From just before the browser action is triggered to the popup
    #          document's first paint (includes panel creation); also its own navigation-start figure.
    #   tab:   the extension page opened as a tab. From navigation start; excludes panel creation.
    def measure_tab(label):
        runs = []
        for i in range(3):
            touch_connection()
            m.cmd("WebDriver:Navigate", {"url": "about:blank"}); time.sleep(0.3)
            m.cmd("WebDriver:Navigate", {"url": f"moz-extension://{host}/popup.html"})
            wait_for(lambda: js("return !!document.querySelector('.alias-row')"), 8)
            time.sleep(0.5)
            t = js("""
                const nav = performance.getEntriesByType('navigation')[0];
                const fcp = performance.getEntriesByType('paint').find(p => p.name === 'first-contentful-paint');
                return {fcp: fcp ? fcp.startTime : null, dcl: nav.domContentLoadedEventEnd, load: nav.loadEventEnd,
                        rows: document.querySelectorAll('.alias-row').length};
            """)
            runs.append(t)
            print(f"  tab {label} run {i+1}: FCP {t['fcp']} ms from navigation start, DOMContentLoaded {t['dcl']:.0f} ms, rows {t['rows']}", flush=True)
        return [r["fcp"] for r in runs if r["fcp"] is not None]
    def measure_popup(label, runs=3):
        touch_connection()
        m.cmd("WebDriver:Navigate", {"url": f"http://login.github.com:{server_port}/"}); time.sleep(0.5)
        from_trigger, from_nav = [], []
        for i in range(runs):
            t_epoch = open_popup()
            if t_epoch is None: raise RuntimeError("the action popup did not open")
            def ready():
                r = popup_eval("""const fcp = performance.getEntriesByType('paint').find(p => p.name === 'first-contentful-paint');
                    return {origin: performance.timeOrigin, fcp: fcp ? fcp.startTime : null, rows: document.querySelectorAll('.alias-row').length, imgs: document.querySelectorAll('.site-tile img').length};""")
                return r if r["rows"] > 0 and r["fcp"] is not None and r["origin"] >= t_epoch else None
            r = wait_for(ready, 10, 0.1)
            if not r: raise RuntimeError("the popup showed no first paint within 10 s")
            from_trigger.append(r["origin"] + r["fcp"] - t_epoch); from_nav.append(r["fcp"])
            print(f"  popup {label} run {i+1}: first paint {from_trigger[-1]:.0f} ms after the trigger ({r['fcp']:.0f} ms after the popup document's navigation start), rows {r['rows']}, tile icons {r['imgs']}", flush=True)
            if label.startswith("500") and i == 0:
                try: popup_screenshot("7b-timing-500-popup")
                except Exception as exc: print(f"  (no screenshot 7b-timing-500-popup: {type(exc).__name__}: {str(exc)[:100]})", flush=True)
            close_popup()
        return from_trigger, from_nav
    def timing():
        # Baseline first: the same page with 14 aliases, to separate the fixed cost of opening the
        # page (script load, storage reads) from the cost of rendering 500 rows.
        forget_sort(); seed(FIXTURE); reopen()
        base_tab = measure_tab("14 aliases")
        base_popup, base_popup_nav = measure_popup("14 aliases")
        record("INFO", "timing baseline, 14 aliases: median first paint in the real popup, after the trigger", f"{statistics.median(base_popup):.0f} ms, runs {[round(x) for x in base_popup]}; from the popup document's navigation start {statistics.median(base_popup_nav):.0f} ms")
        if base_tab: record("INFO", "timing baseline, 14 aliases: median FCP, extension page in a tab, from navigation start; excludes panel creation", f"{statistics.median(base_tab):.0f} ms, runs {base_tab}")
        open_popup_page(wait_rows=False); time.sleep(0.5)
        # The 14-alias popup above is on a site with aliases, so it saved an icon; the 500-alias baseline has none.
        storage_remove("icons")
        forget_sort(); seed(big_fixture(500))
        reopen(); time.sleep(0.3)
        n = js("return document.querySelectorAll('.alias-row').length")
        check("timing: 500 aliases seeded; 450 non-deleted rows listed", n == 450, n)
        tab = measure_tab("500 aliases")
        shot("7-timing-500")
        popup, popup_nav = measure_popup("500 aliases")
        med = statistics.median(popup)
        check(f"timing: median first paint of the real popup with 500 aliases is {med:.0f} ms after the browser action is triggered (target < 100 ms)", med < 100,
              f"runs {[round(x) for x in popup]}; from the popup document's navigation start {statistics.median(popup_nav):.0f} ms")
        if tab:
            record("INFO", "timing, 500 aliases: median FCP, extension page in a tab, from navigation start; excludes panel creation", f"{statistics.median(tab):.0f} ms, runs {tab}")
        else:
            skip("timing: extension page in a tab", "no first-contentful-paint entry")
    run("timing", timing)

    # ================= open time with 300 saved icons (measurement, not a check; O40) =================
    def icons_timing():
        sites = {f"site{i}.example": noise_png(i) for i in range(299)}
        sites["example.com"] = noise_png(299)   # the key the 500-alias fixture's rows all share (www.siteN.example.com)
        size = statistics.mean(len(v) for v in sites.values())
        without, with_icons = [], []
        for pair in range(3):
            for has_icons in (False, True):
                open_popup_page(wait_rows=False)
                wait_for(lambda: js("return !!(window.browser && window.browser.storage)"), 5)
                forget_sort(); seed(big_fixture(500))
                if has_icons:
                    out = jsa("""const done = arguments[arguments.length - 1];
                        window.browser.storage.local.set({icons: {account: 'e2e@example.com', sites: JSON.parse(arguments[0])}}).then(() => done('ok'), (e) => done('ERR ' + e));""", json.dumps(sites))
                    assert out == "ok", out
                else: storage_remove("icons")
                trig, nav = measure_popup(f"pair {pair + 1}, {'300 icons' if has_icons else 'no icons'}", runs=1)
                (with_icons if has_icons else without).append((trig[0], nav[0]))
        open_popup_page(wait_rows=False)   # the measured tab was on a site page; storage is reachable from the extension page
        wait_for(lambda: js("return !!(window.browser && window.browser.storage)"), 5)
        storage_remove("icons")
        rows = lambda xs, i: [round(x[i]) for x in xs]
        record("INFO", "icons timing, 500 aliases, three interleaved pairs: first paint after the trigger, no icons vs 300 icons",
               f"no icons {rows(without, 0)} median {statistics.median(rows(without, 0))} ms; 300 icons {rows(with_icons, 0)} median {statistics.median(rows(with_icons, 0))} ms; "
               f"from the popup document's navigation start: no icons {rows(without, 1)}, 300 icons {rows(with_icons, 1)}; icon of {size:.0f} characters on average; the 500-alias rows all share the key example.com, so their tiles show the icon")
    run("icons timing", icons_timing)

    skip("site group: keyboard and menu behaviour inside the real popup panel", "only DOM state and one toggle click were driven there; the keyboard checks ran in the extension page as a tab")
    skip("copy: system clipboard contents", "the copy check wrote to the real system pasteboard, but its contents are not read back")
except Exception:
    traceback.print_exc()
    record("FAIL", "script aborted", "see traceback")
finally:
    # Ask Firefox to quit, then make sure it is gone: nothing of this run may outlive it.
    try:
        if m is not None: m.cmd("Marionette:Quit", {"flags": ["eForceQuit"]})
    except Exception: pass
    try: proc.wait(timeout=10)
    except subprocess.TimeoutExpired:
        proc.kill(); proc.wait(timeout=10)
    server.shutdown(); server.server_close()

passed = sum(1 for r in results if r[0] == "PASS"); failed = sum(1 for r in results if r[0] == "FAIL"); skipped = sum(1 for r in results if r[0] == "SKIP")
print(f"\n{passed} PASS, {failed} FAIL, {skipped} SKIP")
sys.exit(1 if failed else 0)
