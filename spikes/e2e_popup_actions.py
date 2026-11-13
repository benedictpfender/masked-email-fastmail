"""Real-extension check of the row actions (headless Firefox over Marionette), against a fake Fastmail.

It installs the built extension, connects it the real way (a token typed into Settings, so the real
session check runs), and drives the rows of the real toolbar popup: the switch, Delete with its Undo bar
and its "Still getting mail" confirm, the note editor, Restore, the failure strip with Retry and dismiss,
a burst of clicks on one alias, two aliases changed together, and a change made while the popup is closed, and the failure bar (a failure that is not on screen, Show, ×
and the seen flag, a failure seen or unseen when the popup is reopened). No check waits for a timer (O44).
The background talks to a local HTTPS server that stands in for api.fastmail.com: the extension's host
check is untouched and the shipped extension has no test hook.

How the fake is reached (spike result, see spikes/REPORT.md section 6):
  - openssl (CLI) makes a throwaway CA and a leaf certificate for api.fastmail.com inside <work-dir>/certs;
  - the profile sets network.dns.localDomains=api.fastmail.com (resolves to 127.0.0.1) and
    network.socket.forcePort="443=<port>" (https://api.fastmail.com/ goes to the fake's port);
  - the CA is trusted from chrome context (nsIX509CertDB.addCertFromBase64) in this script's own profile only.
The fake serves GET /jmap/session and POST /jmap/api/ (MaskedEmail/get and MaskedEmail/set create + update).
It logs every update body with its start and end time, and its answer is switchable per check (updated,
notUpdated, HTTP 500, a hang) with a delay.

It prints one PASS / FAIL / SKIP line per check and exits non-zero if anything failed. Screenshots land
in <work-dir>.

Usage:
  pnpm build && python3 -I spikes/e2e_popup_actions.py <work-dir> .output/firefox-mv3 [group ...]
(<work-dir> must be an empty directory; with group names, only those groups run: the names are the
strings passed to run() below)

Uses its own profile (<work-dir>/profile) and Marionette port 2855; it never touches another Firefox.
Side effects: no check clicks a copy target, but a click that lands on one would write a fake alias address
(@fastmail.com) to the system clipboard, which headless Firefox on macOS shares with the host (P9). The run
creates a throwaway CA that exists only in <work-dir> and is trusted only in this script's own Firefox profile.

The real popup is driven as in e2e_popup_create.py (frame script plus a Sandbox over the popup window).
Every mouse path uses real pointer input (R98): Marionette pointer actions, in content context for a tab and
in chrome context (offset by the popup's browser element) for the popup; never element.click(). Typing and Enter inside the popup are real key events from an nsITextInputProcessor. A real Esc
in the popup never reaches the page (the panel closes first), so the note editor's Esc is checked in a tab
where Esc is a real key event.
"""
import base64, copy, http.server, json, os, socket, ssl, subprocess, sys, threading, time, traceback
from pathlib import Path

FIREFOX = "/Applications/Firefox.app/Contents/MacOS/firefox"
PORT = 2855
work = Path(sys.argv[1]); ext = Path(sys.argv[2]).resolve()
ONLY = set(sys.argv[3:])
prof = work / "profile"; prof.mkdir(parents=True, exist_ok=True)
certs = work / "certs"; certs.mkdir(parents=True, exist_ok=True)

# Keys for WebDriver actions (content keyboard) and their DOM key codes (popup keyboard).
ENTER, ESC, DOWN, UP, BACKSPACE, TAB = "", "", "", "", "", ""
KEYCODES = {ENTER: 13, ESC: 27, DOWN: 40, UP: 38, BACKSPACE: 8, TAB: 9}

TOKEN = "fmu1-e2e-fake-token-0000000000000000"
CAPABILITY = "https://www.fastmail.com/dev/maskedemail"
ACCOUNT = "u1"

NOW = int(time.time() * 1000)
def iso(ms): return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ms / 1000))
def ago(hours): return None if hours is None else iso(NOW - int(hours * 3_600_000))

def alias(key, email, state, domain, note, mail_h, created_d):
    return {"id": key, "email": email, "state": state, "forDomain": domain, "description": note,
            "lastMessageAt": ago(mail_h), "createdAt": ago(created_d * 24), "createdBy": "e2e", "url": None}

# gh-work has mail 2 h ago (a delete asks first), gh-old is disabled with no mail, q-on / q-none are enabled
# with no mail in the last 7 days (a quiet delete), amazon / netflix are the two aliases of the in-flight checks,
# del-a / del-b are deleted. 'pending' is hidden everywhere.
FIXTURE = [
    alias("gh-work", "work.gh2041@fastmail.com", "enabled", "https://github.com", "GitHub work account", 2, 40),
    alias("gh-login", "bold.fox8821@fastmail.com", "enabled", "https://login.github.com", "Login e-mails", 30, 100),
    alias("gh-old", "quiet.owl1175@fastmail.com", "disabled", "https://github.com", "Old personal account", None, 400),
    alias("amazon", "calm.reef3390@fastmail.com", "enabled", "https://www.amazon.com", "Orders and delivery", 5 * 24, 200),
    alias("netflix", "swift.pine7712@fastmail.com", "enabled", "https://www.netflix.com", "Family plan", 3 * 24, 90),
    alias("q-on", "dusk.heron5521@fastmail.com", "enabled", "https://quiet.example.com", "Quiet enabled", 30 * 24, 300),
    alias("q-none", "gentle.elk3309@fastmail.com", "enabled", "https://nomail.example.com", "Never got mail", None, 50),
    alias("forum", "pale.moth4467@fastmail.com", "disabled", "https://forum.example.org", "Forum spam after signup", 60 * 24, 600),
    alias("del-a", "old.crow9001@fastmail.com", "deleted", "https://gone.example.com", "Deleted one", 40 * 24, 700),
    alias("del-b", "old.crow9002@fastmail.com", "deleted", "https://gone2.example.com", "", None, 800),
    alias("pending", "new.pond0001@fastmail.com", "pending", "https://github.com", "Pending hidden", None, 1),
] + [alias(f"b{i}", f"user.alias{i:04d}@fastmail.com", "enabled", f"https://www.site{i % 20}.example.com", f"Note number {i}",
           (i % 300) + 3, (i % 700) + 1) for i in range(20)]

# ---------------------------------------------------------------- throwaway CA + leaf (openssl CLI)
def openssl(*args):
    subprocess.run(["openssl", *args], check=True, cwd=certs, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
for stale in certs.glob("*"): stale.unlink()
openssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "ca.key", "-out", "ca.pem", "-days", "2",
        "-subj", "/CN=masked-email e2e throwaway CA", "-addext", "basicConstraints=critical,CA:TRUE",
        "-addext", "keyUsage=critical,keyCertSign,cRLSign")
openssl("req", "-newkey", "rsa:2048", "-nodes", "-keyout", "leaf.key", "-out", "leaf.csr", "-subj", "/CN=api.fastmail.com")
(certs / "ext.cnf").write_text("subjectAltName=DNS:api.fastmail.com\nbasicConstraints=CA:FALSE\n"
                               "keyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n")
openssl("x509", "-req", "-in", "leaf.csr", "-CA", "ca.pem", "-CAkey", "ca.key", "-CAcreateserial", "-out", "leaf.pem",
        "-days", "2", "-extfile", "ext.cnf")
CA_DER_B64 = base64.b64encode(subprocess.run(["openssl", "x509", "-in", str(certs / "ca.pem"), "-outform", "DER"],
                                             capture_output=True, check=True).stdout).decode()

# ---------------------------------------------------------------- the fake Fastmail
class Fake:
    """State of the fake, mutated from the script thread and read by the request threads."""
    def __init__(s): s.reset()
    def reset(s):
        s.aliases = copy.deepcopy(FIXTURE)
        s.update_mode = "updated"      # updated | notUpdated | http500 | hang
        s.update_delay = 0.0           # seconds before an updated / notUpdated / 500 answer
        s.hang_s = 15.0
        s.get_delay = 0.0              # seconds a MaskedEmail/get is held (after it reads its list)
        s.force_status = None          # e.g. 401: every request answers it
        s.updates = []                 # {"t": start, "end": answered or None, "body": parsed JSON, "update": {id: patch}, "auth": header}
        s.gets = []                    # {"start": ..., "end": ...}
        s.sessions = []                # {"t": ..., "auth": header}
        s.others = []                  # any MaskedEmail/set that is not an update (there should be none)
        s.bad_auth = 0
FAKE = Fake()

class Handler(http.server.BaseHTTPRequestHandler):
    def send_json(s, code, obj):
        raw = json.dumps(obj).encode()
        try:
            s.send_response(code); s.send_header("content-type", "application/json"); s.send_header("content-length", str(len(raw)))
            s.end_headers(); s.wfile.write(raw)
        except (BrokenPipeError, ConnectionResetError): pass  # the client timed out and hung up
    def authed(s):
        if s.headers.get("Authorization") != f"Bearer {TOKEN}": FAKE.bad_auth += 1
        if FAKE.force_status:
            s.send_json(FAKE.force_status, {"type": "forced"}); return False
        return True
    def do_GET(s):
        if s.path != "/jmap/session": s.send_json(404, {}); return
        FAKE.sessions.append({"t": time.time(), "auth": s.headers.get("Authorization")})
        if not s.authed(): return
        s.send_json(200, {"apiUrl": "https://api.fastmail.com/jmap/api/", "username": "e2e@example.com",
                          "capabilities": {"urn:ietf:params:jmap:core": {}, CAPABILITY: {}},
                          "primaryAccounts": {CAPABILITY: ACCOUNT}})
    def do_POST(s):
        raw = s.rfile.read(int(s.headers.get("content-length", 0))).decode()
        if s.path != "/jmap/api/": s.send_json(404, {}); return
        body = json.loads(raw)
        method, args, _ = body["methodCalls"][0]
        if method == "MaskedEmail/get":
            record = {"start": time.time(), "end": None}; FAKE.gets.append(record)
            if not s.authed(): record["end"] = time.time(); return
            snapshot = copy.deepcopy(FAKE.aliases)  # read at the start, so a delay returns a stale list
            if FAKE.get_delay: time.sleep(FAKE.get_delay)
            s.send_json(200, {"methodResponses": [["MaskedEmail/get", {"accountId": ACCOUNT, "list": snapshot}, "0"]]})
            record["end"] = time.time(); return
        if method == "MaskedEmail/set" and "update" in args:
            record = {"t": time.time(), "end": None, "body": body, "update": args["update"], "auth": s.headers.get("Authorization")}
            FAKE.updates.append(record)
            try:
                if not s.authed(): return
                mode = FAKE.update_mode
                if mode == "hang":
                    time.sleep(FAKE.hang_s); s.send_json(500, {}); return
                if FAKE.update_delay: time.sleep(FAKE.update_delay)
                if mode == "http500": s.send_json(500, {"type": "serverFail"}); return
                updated, not_updated = {}, {}
                for uid, patch in args["update"].items():
                    target = next((a for a in FAKE.aliases if a["id"] == uid), None)
                    if mode == "notUpdated" or target is None:
                        not_updated[uid] = {"type": "notFound" if target is None else "invalidProperties", "description": "e2e says no"}
                    else:
                        target.update({k: v for k, v in patch.items() if k in ("state", "description")}); updated[uid] = None
                result = {"accountId": ACCOUNT}
                if updated: result["updated"] = updated
                if not_updated: result["notUpdated"] = not_updated
                s.send_json(200, {"methodResponses": [["MaskedEmail/set", result, "0"]]}); return
            finally:
                record["end"] = time.time()
        if method == "MaskedEmail/set":
            FAKE.others.append(body)
        s.send_json(200, {"methodResponses": [["error", {"type": "unknownMethod"}, "0"]]})
    def log_message(s, *a): pass

fake_server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
fake_server.daemon_threads = True
tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); tls.load_cert_chain(certs / "leaf.pem", certs / "leaf.key")
fake_server.socket = tls.wrap_socket(fake_server.socket, server_side=True)
fake_port = fake_server.server_address[1]
threading.Thread(target=fake_server.serve_forever, daemon=True).start()

(prof / "user.js").write_text(
    f'user_pref("marionette.port", {PORT});\n'
    'user_pref("browser.shell.checkDefaultBrowser", false);\n'
    'user_pref("network.dns.localDomains", "api.fastmail.com");\n'
    f'user_pref("network.socket.forcePort", "443={fake_port}");\n'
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
    shown = str(detail) if len(str(detail)) <= 240 else str(detail)[:240] + "..."
    print(f"{status} {name}" + (f"  [{shown}]" if detail else ""), flush=True)
def check(name, ok, detail=""): record("PASS" if ok else "FAIL", name, "" if ok and not detail else str(detail))
def skip(name, why): record("SKIP", name, why)
def info(name, detail): record("INFO", name, detail)

def run(name, fn):
    """Runs a group of checks; an exception is a FAIL of the group, not the end of the run."""
    if ONLY and name not in ONLY: return
    print(f"-- {name}", flush=True)
    try: fn()
    except Exception as exc:
        record("FAIL", f"{name}: raised", f"{type(exc).__name__}: {exc}")
        traceback.print_exc(limit=4)

m = None
host = None
addon = None

def wait_for(fn, timeout=5.0, step=0.05):
    end = time.time() + timeout; last = None
    while time.time() < end:
        last = fn()
        if last: return last
        time.sleep(step)
    return last

# ---------------------------------------------------------------- content context (extension page as a tab)
def js(script, *args):
    return m.cmd("WebDriver:ExecuteScript", {"script": script, "args": list(args)})["value"]
def jsa(script, *args):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": script, "args": list(args)})["value"]
def tab_keys(*seq):
    """Real key events to the focused element of the tab. Each item is one key or a string of characters."""
    actions = []
    for item in seq:
        for ch in item:
            actions += [{"type": "keyDown", "value": ch}, {"type": "keyUp", "value": ch}]
    m.cmd("WebDriver:PerformActions", {"actions": [{"type": "key", "id": "kb", "actions": actions}]})
    m.cmd("WebDriver:ReleaseActions")
def pointer_actions(steps, dx=0, dy=0):
    actions = []
    for kind, x, y in steps:
        if kind == "move": actions.append({"type": "pointerMove", "duration": 0, "origin": "viewport", "x": round(x + dx), "y": round(y + dy)})
        elif kind == "down": actions.append({"type": "pointerDown", "button": 0})
        else: actions.append({"type": "pointerUp", "button": 0})
    return {"actions": [{"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"}, "actions": actions}]}
def tab_mouse(steps):
    """Real pointer actions in the tab; steps are ('move' | 'down' | 'up', x, y) in viewport pixels."""
    m.cmd("WebDriver:PerformActions", pointer_actions(steps)); m.cmd("WebDriver:ReleaseActions")

def storage_set(data):
    out = jsa("""const done = arguments[arguments.length - 1];
        window.browser.storage.local.set(JSON.parse(arguments[0])).then(() => done('ok'), (e) => done('ERR ' + e));""", json.dumps(data))
    assert out == "ok", out
def storage_get(key):
    """From the extension page opened as a tab."""
    out = jsa("""const done = arguments[arguments.length - 1];
        window.browser.storage.local.get(arguments[0]).then((r) => done(JSON.stringify(r[arguments[0]] ?? null)), (e) => done('ERR ' + e));""", key)
    assert not str(out).startswith("ERR"), out
    return json.loads(out)
def connection_fresh(status="connected"):
    return {"status": status, "account": "e2e@example.com", "lastSyncedAt": int(time.time() * 1000),
            "syncingSince": None, "errorDetail": None}

# ---------------------------------------------------------------- chrome context (the real action popup)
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
FIND_POPUP = "const b = [...document.querySelectorAll('browser')].find(b => b.currentURI && b.currentURI.spec.endsWith('popup.html') && b.closest('panel'));"
def chrome(script, *args):
    m.cmd("Marionette:SetContext", {"value": "chrome"})
    try: return m.cmd("WebDriver:ExecuteScript", {"script": script, "args": list(args)})["value"]
    finally: m.cmd("Marionette:SetContext", {"value": "content"})
def popup_msg(name, done_name, payload):
    m.cmd("Marionette:SetContext", {"value": "chrome"})
    try:
        r = m.cmd("WebDriver:ExecuteAsyncScript", {"script": FIND_POPUP + """
            const done = arguments[arguments.length - 1];
            const id = Math.random(); const mm = b.messageManager;
            const doneName = arguments[2];
            const l = (msg) => { if (msg.data.id !== id) return; mm.removeMessageListener(doneName, l); done(msg.data); };
            mm.addMessageListener(doneName, l);
            mm.sendAsyncMessage(arguments[1], Object.assign({id}, arguments[0]));
        """, "args": [payload, name, done_name]})["value"]
    finally: m.cmd("Marionette:SetContext", {"value": "content"})
    if r["error"]: raise RuntimeError(r["error"])
    return r.get("value")
def popup_eval(code): return popup_msg("e2e:eval", "e2e:result", {"code": code})
def popup_mouse(steps):
    """Real pointer actions on the popup: Marionette's pointer actions in chrome context, with the popup's
    browser element as the offset in the chrome window (the popup's page coordinates are relative to it).
    The page sees trusted pointer/mouse/click events (checked by a probe that logs isTrusted)."""
    left, top = chrome(FIND_POPUP + "const r = b.getBoundingClientRect(); return [r.left, r.top];")
    m.cmd("Marionette:SetContext", {"value": "chrome"})
    try:
        m.cmd("WebDriver:PerformActions", pointer_actions(steps, left, top)); m.cmd("WebDriver:ReleaseActions")
    finally: m.cmd("Marionette:SetContext", {"value": "content"})
def popup_keys(*seq):
    """Real key events into the popup's focused element, through an nsITextInputProcessor on the browser window."""
    items = []
    for item in seq:
        for ch in item:
            if ch in KEYCODES:
                name = {ENTER: "Enter", ESC: "Escape", DOWN: "ArrowDown", UP: "ArrowUp", BACKSPACE: "Backspace", TAB: "Tab"}[ch]
                items.append([name, name, KEYCODES[ch]])
            elif ch.isalpha(): items.append([ch, "Key" + ch.upper(), 0])
            elif ch.isdigit(): items.append([ch, "Digit" + ch, 0])
            else: items.append([ch, "", 0])
    chrome(FIND_POPUP + """
        Services.focus.setFocus(b, Services.focus.FLAG_BYKEY);
        const tip = Cc['@mozilla.org/text-input-processor;1'].createInstance(Ci.nsITextInputProcessor);
        tip.beginInputTransactionForTests(window);
        for (const [key, code, keyCode] of arguments[0]) {
          const ev = new KeyboardEvent('', keyCode ? {key, code, keyCode} : {key, code});
          tip.keydown(ev); tip.keyup(ev);
        }
        return 1;""", items)

def popup_open_now():
    return bool(chrome(FIND_POPUP + "return !!b;"))
def open_popup():
    """Triggers the browser action on the current tab. Returns the epoch ms just before the trigger, or None."""
    t_epoch = chrome("""
        const { ExtensionParent } = ChromeUtils.importESModule('resource://gre/modules/ExtensionParent.sys.mjs');
        const ext = ExtensionParent.GlobalManager.getExtension(arguments[0]);
        const t = Date.now();
        ExtensionParent.apiManager.global.browserActionFor(ext).triggerAction(window);
        return t;
    """, addon)
    if not wait_for(popup_open_now, 8): return None
    chrome(FIND_POPUP + "b.messageManager.loadFrameScript('data:,' + encodeURIComponent(arguments[0]), false);", FRAME_SCRIPT)
    return t_epoch
def close_popup():
    chrome(FIND_POPUP + "if (b) b.closest('panel').hidePopup();")
    wait_for(lambda: not popup_open_now(), 3)

def shot_popup(name):
    """Screenshot of the popup panel (WebDriver:TakeScreenshot would capture the tab behind it)."""
    try:
        m.cmd("Marionette:SetContext", {"value": "chrome"})
        url = m.cmd("WebDriver:ExecuteAsyncScript", {"script": FIND_POPUP + """
            const done = arguments[arguments.length - 1];
            const r = b.getBoundingClientRect();
            b.drawSnapshot(0, 0, r.width, r.height, 1, 'white').then((bmp) => {
                const c = document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
                c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
                done(c.toDataURL('image/png'));
            }, (e) => done('ERR ' + e));
        """, "args": []})["value"]
        if url.startswith("ERR"): raise RuntimeError(url)
        (work / f"{name}.png").write_bytes(base64.b64decode(url.split(",", 1)[1])); print("  shot", name, flush=True)
    except Exception as exc:
        print(f"  (no screenshot {name}: {type(exc).__name__}: {str(exc)[:100]})", flush=True)
    finally: m.cmd("Marionette:SetContext", {"value": "content"})

# ---------------------------------------------------------------- the two places the UI is driven: the popup and a tab
class Popup:
    name = "popup"
    ev = staticmethod(popup_eval)
    keys = staticmethod(popup_keys)
    mouse = staticmethod(popup_mouse)
class Tab:
    name = "tab"
    ev = staticmethod(lambda code: js(code))
    keys = staticmethod(tab_keys)
    mouse = staticmethod(tab_mouse)
T = Popup  # the current target

def ev(code): return T.ev(code)
def exists(css): return ev(f"return !!document.querySelector({json.dumps(css)});")
def text_of(css): return ev(f"const e = document.querySelector({json.dumps(css)}); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : null;")
def attr(css, name): return ev(f"const e = document.querySelector({json.dumps(css)}); return e ? e.getAttribute({json.dumps(name)}) : null;")
def focus(css): ev(f"document.querySelector({json.dumps(css)}).focus(); return 1;")
def active(): return ev("const a = document.activeElement; return a ? (a.tagName + '|' + (a.getAttribute('aria-label') || '') + '|' + (a.className || '')) : null;")
def keys(*seq): T.keys(*seq); time.sleep(0.15)

def center(css):
    """Scrolls the element to the middle of the view and returns the viewport coordinates of its centre."""
    c = ev(f"""const e = document.querySelector({json.dumps(css)}); if (!e) return null;
        e.scrollIntoView({{block: 'center'}}); const r = e.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];""")
    if c is None: raise RuntimeError(f"no element for {css}")
    return c
def pclick(css, wait=0.15):
    """A real pointer click: move, press, release."""
    x, y = center(css); time.sleep(0.05); x, y = center(css)  # settle after the scroll
    T.mouse([("move", x, y), ("down", x, y), ("up", x, y)]); time.sleep(wait)
def phover(css, wait=0.2):
    x, y = center(css); T.mouse([("move", x, y)]); time.sleep(wait)
def away(wait=0.2):
    """The pointer to the top-left of the page: a spot on the Create bar's wrapper, which does nothing."""
    T.mouse([("move", 8, 8)]); time.sleep(wait)
def blur_click(wait=0.2):
    """A real click on the empty corner: it takes focus out of whatever had it."""
    T.mouse([("move", 8, 8), ("down", 8, 8), ("up", 8, 8)]); time.sleep(wait)

def storage_get_ui(key):
    """From whichever page is the current target (the popup or the extension page)."""
    return json.loads(ev(f"return window.browser.storage.local.get({json.dumps(key)}).then((r) => JSON.stringify(r[{json.dumps(key)}] ?? null));")
                      if T is Popup else json.dumps(storage_get(key)))

# ---------------------------------------------------------------- reading the rows
def R(aid): return f'.alias-row[data-alias-id="{aid}"]'
def row_exists(aid): return exists(R(aid))
def switch_state(aid):
    return ev(f"""const r = document.querySelector({json.dumps(R(aid))}); if (!r) return null;
        const s = r.querySelector('.alias-row__switch'); return s ? [s.getAttribute('aria-checked'), r.dataset.state] : [null, r.dataset.state];""")
def is_expanded(aid): return attr(R(aid), "data-expanded") == "true"
def expand(aid):
    if not is_expanded(aid): pclick(R(aid) + " .alias-row__chevron", 0.25)
def strip_text(aid): return text_of(R(aid) + " .failure-strip__text")
def has_undo_bar(aid): return exists(R(aid) + " .undo-bar")
def snap_filter_chip(): return text_of(".search-field__chip")

def fake_alias(aid): return next((a for a in FAKE.aliases if a["id"] == aid), None)
def cached(aid): return next((a for a in (storage_get_ui("aliases") or []) if a["id"] == aid), None)
def records(): return storage_get_ui("changes") or {}
def patches(): return [u["update"] for u in FAKE.updates]
def n_updates(): return len(FAKE.updates)
def quiet(): return all(u["end"] is not None for u in FAKE.updates)
def settled():
    """No request in flight at the fake and no change record left in storage."""
    return quiet() and not records()

# ---------------------------------------------------------------- scenarios
def to_ext_page():
    m.cmd("WebDriver:Navigate", {"url": f"moz-extension://{host}/popup.html"})
    wait_for(lambda: js("return !!document.querySelector('.popup, .settings')"), 8)
    time.sleep(0.2)
def fresh(fake=None, aliases=None, target=Popup, filter_text=None, changes=None):
    """Resets the fake and the storage (with `changes` seeded, if given), then opens the real popup (or the
    popup page as a tab) on about:blank."""
    global T
    T = Popup
    if popup_open_now(): close_popup()
    wait_for(quiet, 20)  # a request from the last scenario must not land in this one's fake
    to_ext_page()
    storage_set({"aliases": aliases if aliases is not None else FIXTURE, "connection": connection_fresh(), "changes": changes or {}})
    FAKE.reset()
    for k, v in (fake or {}).items(): setattr(FAKE, k, v)
    time.sleep(0.3)
    if target is Popup:
        m.cmd("WebDriver:Navigate", {"url": "about:blank"}); time.sleep(0.4)
        if open_popup() is None: raise RuntimeError("the action popup did not open")
    else:
        to_ext_page()
    T = target
    if not wait_for(lambda: exists(".alias-row"), 8): raise RuntimeError("no rows in the popup")
    time.sleep(0.3)
    if filter_text:
        focus(".search-field__input"); keys(filter_text, ENTER)
        wait_for(lambda: snap_filter_chip() is not None, 3)

def update_body_ok(u, aid, patch):
    call = u["body"]["methodCalls"][0]
    return (call[0] == "MaskedEmail/set" and call[1]["accountId"] == ACCOUNT and CAPABILITY in u["body"]["using"]
            and call[1]["update"] == {aid: patch} and set(call[1]) == {"accountId", "update"} and u["auth"] == f"Bearer {TOKEN}")

try:
    m = M(); m.cmd("WebDriver:NewSession", {"capabilities": {}})
    m.cmd("Marionette:SetContext", {"value": "chrome"})
    check("fake: the throwaway CA is added to the profile's certificate store",
          m.cmd("WebDriver:ExecuteScript", {"script": """
              const db = Cc['@mozilla.org/security/x509certdb;1'].getService(Ci.nsIX509CertDB);
              db.addCertFromBase64(arguments[0], 'C,,'); return 'added';""", "args": [CA_DER_B64]})["value"] == "added")
    m.cmd("Marionette:SetContext", {"value": "content"})
    addon = m.cmd("Addon:Install", {"path": str(ext), "temporary": True})["value"]
    m.cmd("Marionette:SetContext", {"value": "chrome"})
    host = m.cmd("WebDriver:ExecuteScript", {"script": "return WebExtensionPolicy.getByID(arguments[0]).mozExtensionHostname;", "args": [addon]})["value"]
    m.cmd("Marionette:SetContext", {"value": "content"})
    m.cmd("WebDriver:SetWindowRect", {"width": 380, "height": 700})

    # ================= connect the real way: a token typed into Settings; the real session check runs =================
    def connect():
        to_ext_page()
        wait_for(lambda: js("return !!document.querySelector('input[aria-label=\"API token\"]')"), 5)
        el = m.cmd("WebDriver:FindElement", {"using": "css selector", "value": 'input[aria-label="API token"]'})["value"]
        m.cmd("WebDriver:ElementSendKeys", {"id": list(el.values())[0], "text": TOKEN})
        js("document.querySelector('.settings__title').setAttribute('tabindex','-1'); document.querySelector('.settings__title').focus();")
        ok = wait_for(lambda: (storage_get("connection") or {}).get("status") == "connected", 10)
        check("setup: typing a token into Settings reaches the fake over https (real session check) and connects", bool(ok),
              (storage_get("connection") or {}).get("status"))
        check("setup: the fake saw GET /jmap/session and MaskedEmail/get with 'Authorization: Bearer <token>' and nothing else",
              len(FAKE.sessions) >= 1 and len(FAKE.gets) >= 1 and FAKE.bad_auth == 0, f"sessions {len(FAKE.sessions)}, gets {len(FAKE.gets)}, bad auth {FAKE.bad_auth}")
        storage_set({"aliases": FIXTURE, "connection": connection_fresh()})
        js("window.browser.storage.local.remove('listSort'); return 1")
    connect()

    # ================= 1. the switch =================
    def switch():
        fresh(fake={"update_delay": 1.5})
        check("1 switch: precondition, gh-work is on (aria-checked true)", switch_state("gh-work") == ["true", "enabled"], switch_state("gh-work"))
        pclick(R("gh-work") + " .alias-row__switch", 0.12)
        st = switch_state("gh-work")
        check("1 switch: a click turns the row off at once, before the fake has answered (the request is held 1.5 s)", st == ["false", "disabled"], (st, n_updates(), quiet()))
        got = wait_for(lambda: n_updates() >= 1, 3)
        check("1 switch: the fake received exactly { update: { 'gh-work': { state: 'disabled' } } } with the bearer token and the capabilities",
              bool(got) and n_updates() == 1 and update_body_ok(FAKE.updates[0], "gh-work", {"state": "disabled"}), FAKE.updates[0]["body"] if FAKE.updates else None)
        check("1 switch: the row is still off while the request is in flight and the cache still holds the old state",
              switch_state("gh-work") == ["false", "disabled"] and (cached("gh-work") or {}).get("state") == "enabled", (switch_state("gh-work"), (cached("gh-work") or {}).get("state")))
        shot_popup("1a-switch-pending")
        done = wait_for(settled, 5)
        check("1 switch: after the reply the cache holds 'disabled', the change record is gone and the row stays off",
              bool(done) and (cached("gh-work") or {}).get("state") == "disabled" and switch_state("gh-work") == ["false", "disabled"] and not exists(R("gh-work") + " .failure-strip"),
              (done, cached("gh-work"), records()))
        check("1 switch: the fake's own list now has gh-work disabled", fake_alias("gh-work")["state"] == "disabled", fake_alias("gh-work")["state"])
        FAKE.update_delay = 0
        pclick(R("gh-work") + " .alias-row__switch", 0.12)
        wait_for(lambda: n_updates() == 2 and settled(), 5)
        check("1 switch: a click on the off switch sends { state: 'enabled' } and the row comes back on",
              n_updates() == 2 and update_body_ok(FAKE.updates[1], "gh-work", {"state": "enabled"}) and switch_state("gh-work") == ["true", "enabled"],
              (n_updates(), patches(), switch_state("gh-work")))
        check("1 switch: no create and no other MaskedEmail/set reached the fake", not FAKE.others and FAKE.bad_auth == 0, (FAKE.others, FAKE.bad_auth))
    run("switch", switch)

    # ================= 2. a quiet Delete, the Undo bar, hovering, Undo =================
    def quiet_delete():
        fresh()
        expand("q-on")
        check("2 delete: a quiet alias (no mail for 30 days) has a Delete button in its details", exists(R("q-on") + ' [aria-label="Delete alias"]'))
        pclick(R("q-on") + ' [aria-label="Delete alias"]', 0.3)
        t_del = time.time()
        check("2 delete: the Undo bar replaces the card, at once", has_undo_bar("q-on") and not exists(R("q-on") + " .alias-row__head"), has_undo_bar("q-on"))
        want = fake_alias("q-on")["email"] + " deleted"
        check("2 delete: the bar reads '<address> deleted' with an Undo button", text_of(R("q-on") + " .undo-bar__text") == want and (text_of(R("q-on") + " .undo-bar__button") or "").endswith("Undo"),
              (text_of(R("q-on") + " .undo-bar__text"), text_of(R("q-on") + " .undo-bar__button")))
        got = wait_for(lambda: n_updates() >= 1, 3)
        check("2 delete: the fake received { update: { 'q-on': { state: 'deleted' } } }", bool(got) and n_updates() == 1 and update_body_ok(FAKE.updates[0], "q-on", {"state": "deleted"}), patches())
        shot_popup("2a-undo-bar")
        away(0.3)
        focused = ev(f"return document.activeElement === document.querySelector({json.dumps(R('q-on') + ' .undo-bar__button')});")
        playing = ev(f"return getComputedStyle(document.querySelector({json.dumps(R('q-on') + ' .undo-bar__line')})).animationPlayState;")
        check("2 delete: after a pointer Delete (focus moved to Undo from code, R109) with the pointer away, the 2 px line runs (R-I)",
              playing == "running" and focused and has_undo_bar("q-on"), (playing, f"focus on Undo: {focused}"))
        phover(R("q-on") + " .undo-bar__text", 0.3)
        paused = ev(f"return getComputedStyle(document.querySelector({json.dumps(R('q-on') + ' .undo-bar__line')})).animationPlayState;")
        check("2 delete: hovering the bar pauses the line (animation-play-state: paused)", paused == "paused", paused)
        time.sleep(max(0.0, 7.5 - (time.time() - t_del)))
        check("2 delete: ... and the bar is still there 7.5 s after the delete (more than the 6 s window)", has_undo_bar("q-on"), has_undo_bar("q-on"))
        pclick(R("q-on") + " .undo-bar__button", 0.3)
        got = wait_for(lambda: n_updates() == 2 and settled(), 5)
        check("2 delete: Undo sends { state: 'enabled' } (the state before the delete)", bool(got) and update_body_ok(FAKE.updates[1], "q-on", {"state": "enabled"}), patches())
        check("2 delete: the bar is gone and the row is a card again, on", not has_undo_bar("q-on") and switch_state("q-on") == ["true", "enabled"], switch_state("q-on"))
        check("2 delete: the fake and the cache both hold 'enabled'", fake_alias("q-on")["state"] == "enabled" and (cached("q-on") or {}).get("state") == "enabled", (fake_alias("q-on")["state"], cached("q-on")))
        info("2 delete: focus after Undo", active())
    run("delete-undo", quiet_delete)

    def disabled_undo():
        fresh()
        expand("gh-old")
        check("2b undo: gh-old starts disabled (switch off)", switch_state("gh-old") == ["false", "disabled"], switch_state("gh-old"))
        pclick(R("gh-old") + ' [aria-label="Delete alias"]', 0.3)
        check("2b undo: a disabled alias with no mail deletes quietly (the Undo bar)", has_undo_bar("gh-old") and not exists(R("gh-old") + " .alias-row__action--cancel"), has_undo_bar("gh-old"))
        wait_for(lambda: n_updates() >= 1, 3)
        pclick(R("gh-old") + " .undo-bar__button", 0.3)
        wait_for(lambda: n_updates() == 2 and settled(), 5)
        check("2b undo: the fake received 'deleted' and then Undo sent { state: 'disabled' }, not 'enabled'",
              patches() == [{"gh-old": {"state": "deleted"}}, {"gh-old": {"state": "disabled"}}], patches())
        check("2b undo: the row is back off, and the fake and the cache hold 'disabled'",
              switch_state("gh-old") == ["false", "disabled"] and fake_alias("gh-old")["state"] == "disabled" and (cached("gh-old") or {}).get("state") == "disabled",
              (switch_state("gh-old"), fake_alias("gh-old")["state"], cached("gh-old")))
    run("undo-disabled", disabled_undo)

    def undo_expires():
        fresh()
        expand("q-none")
        pclick(R("q-none") + ' [aria-label="Delete alias"]', 0.2)
        t_del = time.time()
        away(0.2)
        time.sleep(4.5)
        check("2c expiry: after a pointer Delete with the pointer away the bar is still there at 4.7 s (not before the window)", has_undo_bar("q-none"), has_undo_bar("q-none"))
        gone = wait_for(lambda: not has_undo_bar("q-none"), 6, 0.1)
        lasted = time.time() - t_del
        check("2c expiry: ... and it goes by itself after about 6 s, without a click elsewhere", bool(gone) and 5.5 < lasted < 7.5, f"{lasted:.1f} s")
        wait_for(settled, 5)
        check("2c expiry: ... the delete stays: one update 'deleted', and the cache holds 'deleted'",
              patches() == [{"q-none": {"state": "deleted"}}] and (cached("q-none") or {}).get("state") == "deleted", (patches(), (cached("q-none") or {}).get("state")))
        check("2c expiry: ... and the row is not shown in the default list any more", not row_exists("q-none"), row_exists("q-none"))
    run("undo-expiry", undo_expires)

    def undo_keyboard():
        # A keyboard Delete leaves focus on Undo (R109) and that keyboard focus holds the line (R-I).
        fresh()
        expand("q-none")
        focus(R("q-none") + ' [aria-label="Delete alias"]')
        keys(ENTER)
        t_del = time.time()
        away(0.3)
        line = R("q-none") + " .undo-bar__line"
        state = lambda: ev(f"const l = document.querySelector({json.dumps(line)}); return l ? getComputedStyle(l).animationPlayState : null;")
        on_undo = lambda: ev(f"return document.activeElement === document.querySelector({json.dumps(R('q-none') + ' .undo-bar__button')});")
        check("2d keyboard: Enter on Delete shows the Undo bar with focus on Undo and the line paused", has_undo_bar("q-none") and on_undo() and state() == "paused", (has_undo_bar("q-none"), on_undo(), state()))
        time.sleep(max(0.0, 7.5 - (time.time() - t_del)))
        check("2d keyboard: ... the bar is still there 7.5 s after the delete while focus stays on Undo, pointer away", has_undo_bar("q-none") and state() == "paused", (has_undo_bar("q-none"), state()))
        blur_click(0.3)
        check("2d keyboard: when focus leaves the line runs again", state() == "running", state())
        t_blur = time.time()
        gone = wait_for(lambda: not has_undo_bar("q-none"), 9, 0.1)
        lasted = time.time() - t_blur
        check("2d keyboard: ... and the bar expires about 6 s after focus left", bool(gone) and 5.2 < lasted < 7.5, f"{lasted:.1f} s")
    run("undo-keyboard", undo_keyboard)

    # ================= 3. mail in the last 7 days: the confirm =================
    def confirm():
        fresh()
        expand("gh-work")
        pclick(R("gh-work") + ' [aria-label="Delete alias"]', 0.3)
        txt = ev(f"return [...document.querySelectorAll({json.dumps(R('gh-work') + ' [role=alert]')})].map(e => e.textContent.trim());")
        check("3 confirm: an alias with mail 2 h ago shows 'Still getting mail. Delete anyway?' (role=alert)", "Still getting mail. Delete anyway?" in txt, txt)
        btns = ev(f"return [...document.querySelectorAll({json.dumps(R('gh-work') + ' .alias-row__footer button')})].map(b => b.textContent.replace(/\\s+/g, ' ').trim());")
        check("3 confirm: the footer offers Cancel and Delete anyway, and the Undo bar is not shown", btns == ["Cancel", "Delete anyway"] and not has_undo_bar("gh-work"), btns)
        check("3 confirm: the mail line is highlighted", exists(R("gh-work") + " .alias-row__line--warn"))
        time.sleep(0.4)
        check("3 confirm: nothing was sent yet", n_updates() == 0, n_updates())
        shot_popup("3a-confirm")
        pclick(R("gh-work") + " .alias-row__action--cancel", 0.3)
        check("3 confirm: Cancel closes the confirm, shows Delete again and sends nothing, the alias stays on",
              exists(R("gh-work") + ' [aria-label="Delete alias"]') and not exists(R("gh-work") + " .alias-row__action--cancel") and n_updates() == 0 and switch_state("gh-work") == ["true", "enabled"],
              (n_updates(), switch_state("gh-work")))
        pclick(R("gh-work") + ' [aria-label="Delete alias"]', 0.3)
        pclick(R("gh-work") + " .alias-row__action--danger", 0.3)
        check("3 confirm: Delete anyway replaces the card by the Undo bar", has_undo_bar("gh-work"), has_undo_bar("gh-work"))
        got = wait_for(lambda: n_updates() >= 1, 3)
        check("3 confirm: ... and sends { state: 'deleted' }", bool(got) and n_updates() == 1 and update_body_ok(FAKE.updates[0], "gh-work", {"state": "deleted"}), patches())
        wait_for(settled, 5)
        check("3 confirm: the fake and the cache hold 'deleted'", fake_alias("gh-work")["state"] == "deleted" and (cached("gh-work") or {}).get("state") == "deleted", (fake_alias("gh-work")["state"], cached("gh-work")))
    run("confirm", confirm)

    # ================= 4. the note editor =================
    def note_enter():
        fresh()
        expand("gh-work")
        pclick(R("gh-work") + " .row-note__button", 0.3)
        check("4 note: a click on the note opens a focused field holding the note",
              exists(R("gh-work") + " .row-note__input") and (active() or "").startswith("INPUT") and attr(R("gh-work") + " .row-note__input", "aria-label") is not None
              and ev(f"return document.querySelector({json.dumps(R('gh-work') + ' .row-note__input')}).value;") == "GitHub work account", active())
        keys("new note")  # the field starts with everything selected, so this replaces the note
        keys(ENTER)
        check("4 note: Enter closes the field and focus returns to the note button", not exists(R("gh-work") + " .row-note__input") and (active() or "").startswith("BUTTON|Edit note"), active())
        got = wait_for(lambda: n_updates() >= 1, 3)
        check("4 note: the fake received { update: { 'gh-work': { description: 'new note' } } } and no state",
              bool(got) and n_updates() == 1 and update_body_ok(FAKE.updates[0], "gh-work", {"description": "new note"}), patches())
        wait_for(settled, 5)
        check("4 note: the cache holds the new note and the row shows it", (cached("gh-work") or {}).get("description") == "new note"
              and text_of(R("gh-work") + " .row-note__text") == "new note", (cached("gh-work"), text_of(R("gh-work") + " .row-note__text")))
        # an unchanged note sends nothing
        pclick(R("gh-work") + " .row-note__button", 0.3); keys(ENTER); time.sleep(0.5)
        check("4 note: Enter on an unchanged note sends nothing", n_updates() == 1, n_updates())
    run("note-enter", note_enter)

    def note_esc():
        # A real Esc closes the real popup before the page sees it (see e2e_popup_create.py), so this runs in a tab.
        fresh(target=Tab)
        expand("gh-work")
        pclick(R("gh-work") + " .row-note__button", 0.3)
        keys("scrapped edit")
        check("4b note (tab): the field holds the typed text", ev(f"return document.querySelector({json.dumps(R('gh-work') + ' .row-note__input')}).value;") == "scrapped edit")
        keys(ESC); time.sleep(0.5)
        check("4b note (tab): a real Esc ends the edit, sends nothing and the note is unchanged",
              not exists(R("gh-work") + " .row-note__input") and n_updates() == 0 and text_of(R("gh-work") + " .row-note__text") == "GitHub work account",
              (n_updates(), text_of(R("gh-work") + " .row-note__text")))
        check("4b note (tab): focus returns to the note button", (active() or "").startswith("BUTTON|Edit note"), active())
        check("4b note (tab): the cache is untouched and there is no change record", (cached("gh-work") or {}).get("description") == "GitHub work account" and not records(), (cached("gh-work"), records()))
    run("note-esc", note_esc)

    # ================= 5. Restore from the Deleted filter =================
    def restore():
        fresh(filter_text=":deleted")
        chip = snap_filter_chip()
        check("5 restore: the Deleted filter shows the deleted aliases", chip == "Deleted" and row_exists("del-a") and row_exists("del-b") and not row_exists("gh-work"), (chip, row_exists("del-a")))
        expand("del-a")
        check("5 restore: a deleted row has Restore and no Delete or switch", exists(R("del-a") + " .alias-row__action--restore") and not exists(R("del-a") + ' [aria-label="Delete alias"]') and not exists(R("del-a") + " .alias-row__switch"))
        pclick(R("del-a") + " .alias-row__action--restore", 0.3)
        got = wait_for(lambda: n_updates() >= 1, 3)
        check("5 restore: the fake received { update: { 'del-a': { state: 'enabled' } } }", bool(got) and n_updates() == 1 and update_body_ok(FAKE.updates[0], "del-a", {"state": "enabled"}), patches())
        wait_for(settled, 5)
        check("5 restore: the fake and the cache hold 'enabled'", fake_alias("del-a")["state"] == "enabled" and (cached("del-a") or {}).get("state") == "enabled", (fake_alias("del-a")["state"], cached("del-a")))
        shot_popup("5-restored")
    run("restore", restore)

    # ================= 6. failures: the strip, Retry, dismiss =================
    def failure():
        fresh(fake={"update_mode": "notUpdated"})
        pclick(R("gh-work") + " .alias-row__switch", 0.12)
        shown = wait_for(lambda: strip_text("gh-work") is not None, 6)
        check("6 failure: a notUpdated answer shows the strip 'Couldn’t disable' on the row", bool(shown) and strip_text("gh-work") == "Couldn’t disable", strip_text("gh-work"))
        check("6 failure: ... as a role=alert with Retry and a 'Dismiss message' button", attr(R("gh-work") + " .failure-strip", "role") == "alert" and exists(R("gh-work") + " .failure-strip__retry") and exists(R("gh-work") + ' [aria-label="Dismiss message"]'))
        time.sleep(0.8)
        check("6 failure: the cache keeps the old state and the switch is back on",
              (cached("gh-work") or {}).get("state") == "enabled" and switch_state("gh-work") == ["true", "enabled"], (cached("gh-work"), switch_state("gh-work")))
        rec = records().get("gh-work")
        check("6 failure: the background kept a failed change record for it (kind disable)", bool(rec) and rec["status"] == "failed" and rec["kind"] == "disable", rec)
        shot_popup("6a-failure-strip")
        FAKE.update_mode = "updated"
        n = n_updates()
        pclick(R("gh-work") + " .failure-strip__retry", 0.15)
        check("6 failure: Retry turns the row off at once", switch_state("gh-work") == ["false", "disabled"], switch_state("gh-work"))
        wait_for(lambda: n_updates() == n + 1 and settled(), 5)
        check("6 failure: Retry sends the same { state: 'disabled' } once more and now succeeds",
              n_updates() == n + 1 and update_body_ok(FAKE.updates[-1], "gh-work", {"state": "disabled"}) and fake_alias("gh-work")["state"] == "disabled", patches())
        check("6 failure: ... the strip is gone, the cache holds 'disabled', the record is gone",
              strip_text("gh-work") is None and (cached("gh-work") or {}).get("state") == "disabled" and not records(), (strip_text("gh-work"), cached("gh-work"), records()))
        # dismiss
        FAKE.update_mode = "notUpdated"
        pclick(R("netflix") + " .alias-row__switch", 0.12)
        wait_for(lambda: strip_text("netflix") is not None, 6)
        check("6 failure: a second failure (netflix) shows its own strip", strip_text("netflix") == "Couldn’t disable", strip_text("netflix"))
        pclick(R("netflix") + ' [aria-label="Dismiss message"]', 0.4)
        check("6 failure: × removes the strip and the failed record", strip_text("netflix") is None and "netflix" not in records(), (strip_text("netflix"), records()))
        check("6 failure: ... the row stays as the cache has it (on)", switch_state("netflix") == ["true", "enabled"] and (cached("netflix") or {}).get("state") == "enabled", switch_state("netflix"))
    run("failure", failure)

    def failure_500():
        fresh(fake={"update_mode": "http500"})
        pclick(R("amazon") + " .alias-row__switch", 0.12)
        shown = wait_for(lambda: strip_text("amazon") is not None, 6)
        check("6b failure (HTTP 500): the strip 'Couldn’t disable' shows and the cache keeps 'enabled'",
              bool(shown) and strip_text("amazon") == "Couldn’t disable" and (cached("amazon") or {}).get("state") == "enabled", (strip_text("amazon"), cached("amazon")))
    run("failure-500", failure_500)

    def failure_enable_note():
        fresh(fake={"update_mode": "notUpdated"})
        expand("gh-old")
        pclick(R("gh-old") + " .alias-row__switch", 0.12)
        wait_for(lambda: strip_text("gh-old") is not None, 6)
        check("6c failure: enabling a disabled alias that fails says 'Couldn’t enable'", strip_text("gh-old") == "Couldn’t enable", strip_text("gh-old"))
        pclick(R("gh-old") + ' [aria-label="Dismiss message"]', 0.3)
        pclick(R("gh-old") + " .row-note__button", 0.3); keys("x"); keys(ENTER)
        wait_for(lambda: strip_text("gh-old") is not None, 6)
        check("6c failure: a note that fails says 'Couldn’t save note'", strip_text("gh-old") == "Couldn’t save note", strip_text("gh-old"))
    run("failure-kinds", failure_enable_note)

    # ================= 7. a burst of clicks on one alias =================
    def burst():
        fresh(fake={"update_delay": 1.5})
        sel = R("amazon") + " .alias-row__switch"
        x, y = center(sel); time.sleep(0.05); x, y = center(sel)
        ev("window.__clicks = 0; document.addEventListener('click', (e) => { if (e.isTrusted && e.target.closest('.alias-row__switch')) window.__clicks++; }, true); return 1")
        t0 = time.time()
        for _ in range(3): T.mouse([("move", x, y), ("down", x, y), ("up", x, y)])
        took = time.time() - t0
        check("7 burst: three real clicks on the switch ended on 'off' at once (on > off > on > off)", switch_state("amazon") == ["false", "disabled"], (switch_state("amazon"), f"{took:.2f} s for the clicks"))
        check("7 burst: all three were trusted clicks that reached the switch", ev("return window.__clicks;") == 3, ev("return window.__clicks;"))
        wait_for(lambda: quiet() and n_updates() >= 1 and settled(), 10, 0.1)
        time.sleep(0.5)
        info("7 burst: updates that reached the fake", patches())
        check("7 burst: at most two updates reached the fake for three clicks", 1 <= n_updates() <= 2, patches())
        check("7 burst: the last click's state wins (the last update is { state: 'disabled' })", update_body_ok(FAKE.updates[-1], "amazon", {"state": "disabled"}), patches())
        if n_updates() == 2:
            check("7 burst: the second request waited for the first (it started after the first was answered)", FAKE.updates[1]["t"] >= FAKE.updates[0]["end"] - 0.05, (FAKE.updates[0]["end"], FAKE.updates[1]["t"]))
        check("7 burst: the fake, the cache and the row all end 'disabled' with no strip and no record",
              fake_alias("amazon")["state"] == "disabled" and (cached("amazon") or {}).get("state") == "disabled" and switch_state("amazon") == ["false", "disabled"]
              and strip_text("amazon") is None and not records(), (fake_alias("amazon")["state"], cached("amazon"), switch_state("amazon"), records()))
    run("burst", burst)

    def two_aliases():
        fresh(fake={"update_delay": 1.5})
        pclick(R("amazon") + " .alias-row__switch", 0.05)
        pclick(R("netflix") + " .alias-row__switch", 0.05)
        both = wait_for(lambda: n_updates() == 2, 3, 0.02)
        in_flight = both and all(u["end"] is None for u in FAKE.updates)
        check("8 two aliases: both updates reached the fake while neither had been answered (in flight at once)", bool(in_flight), [(u["update"], u["end"]) for u in FAKE.updates])
        check("8 two aliases: they are the amazon and the netflix update, each { state: 'disabled' }",
              sorted(json.dumps(p, sort_keys=True) for p in patches()) == sorted(json.dumps(p, sort_keys=True) for p in [{"amazon": {"state": "disabled"}}, {"netflix": {"state": "disabled"}}]), patches())
        wait_for(settled, 8)
        check("8 two aliases: both end 'disabled' in the fake and the cache, no record left", fake_alias("amazon")["state"] == fake_alias("netflix")["state"] == "disabled"
              and (cached("amazon") or {}).get("state") == (cached("netflix") or {}).get("state") == "disabled" and not records(), records())
    run("two-aliases", two_aliases)

    # ================= 9. the popup closes before the reply =================
    def closed_popup_ok():
        # Nothing here may load popup.html as a tab before the popup is reopened. Storage is read through the popup.
        fresh(fake={"update_delay": 2.0})
        pclick(R("gh-work") + " .alias-row__switch", 0.1)
        wait_for(lambda: n_updates() == 1, 3)
        close_popup()
        check("9 closed popup: the update was still waiting at the fake when the popup closed", n_updates() == 1 and not quiet(), (n_updates(), quiet()))
        time.sleep(3.5)
        check("9 closed popup: the fake answered it after the popup was gone", quiet() and fake_alias("gh-work")["state"] == "disabled", fake_alias("gh-work")["state"])
        open_popup(); wait_for(lambda: exists(".alias-row"), 8); time.sleep(0.5)
        check("9 closed popup: on reopening the change has landed (switch off, cache 'disabled', no strip, no record)",
              switch_state("gh-work") == ["false", "disabled"] and (cached("gh-work") or {}).get("state") == "disabled" and strip_text("gh-work") is None and not records(),
              (switch_state("gh-work"), cached("gh-work"), strip_text("gh-work"), records()))
        check("9 closed popup: the fake received just the one update", n_updates() == 1, patches())
    run("closed-popup", closed_popup_ok)

    def closed_popup_failed():
        fresh(fake={"update_mode": "notUpdated", "update_delay": 1.5})
        pclick(R("gh-work") + " .alias-row__switch", 0.1)
        wait_for(lambda: n_updates() == 1, 3)
        close_popup()
        time.sleep(3.0)
        open_popup(); wait_for(lambda: exists(".alias-row"), 8); time.sleep(0.5)
        check("9b closed popup (notUpdated): on reopening the row shows the strip 'Couldn’t disable' with the old state (on)",
              strip_text("gh-work") == "Couldn’t disable" and switch_state("gh-work") == ["true", "enabled"] and (cached("gh-work") or {}).get("state") == "enabled",
              (strip_text("gh-work"), switch_state("gh-work"), cached("gh-work")))
        shot_popup("9b-closed-failed")
    run("closed-popup-failed", closed_popup_failed)

    # ================= 9c. the failure bar and the seen flag (O41, O43, R121 to R124) =================
    def failed_restore_closed():
        """A Restore from the Deleted filter that fails while the popup is closed; leaves the popup reopened (on All)."""
        fresh(fake={"update_mode": "notUpdated", "update_delay": 1.5}, filter_text=":deleted")
        expand("del-a")
        pclick(R("del-a") + " .alias-row__action--restore", 0.1)
        wait_for(lambda: n_updates() == 1, 3)
        close_popup()
        wait_for(quiet, 5); time.sleep(0.6)  # the fake answered 'no' and the background wrote the failed record
        open_popup(); wait_for(lambda: exists(".alias-row"), 8); time.sleep(0.5)
    BAR = ".failure-bar"
    DISMISS = BAR + ' [aria-label="Dismiss message"]'

    def bar_closed():
        failed_restore_closed()
        check("9c bar: a Restore that failed with the popup closed shows the bar 'Couldn’t restore old.crow9001' with a Show label on reopening (a Deleted row is not on screen under All)",
              exists(BAR) and text_of(BAR + " .failure-bar__text") == "Couldn’t restore old.crow9001" and text_of(BAR + " .failure-bar__show") == "Show" and not row_exists("del-a"),
              (text_of(BAR), row_exists("del-a")))
        check("9c bar: ... the bar is a role=alert and the record is failed and not seen",
              attr(BAR, "role") == "alert" and (records().get("del-a") or {}).get("status") == "failed" and "seen" not in (records().get("del-a") or {}), records())
        # A filter and a search that exclude del-a are set first, so that Show has something to clear.
        focus(".search-field__input"); keys(":disabled", ENTER)
        wait_for(lambda: snap_filter_chip() is not None, 3)
        keys("zzz"); time.sleep(0.3)
        search_value = lambda: ev("return document.querySelector('.search-field__input').value;")
        check("9c bar: precondition, a filter (chip) and a search are set, del-a is not on screen and the bar is still showing",
              attr(".search-field__chip-clear", "aria-label") == "Clear Disabled filter" and search_value() == "zzz" and not row_exists("del-a") and exists(BAR) and (records().get("del-a") or {}).get("status") == "failed",
              (attr(".search-field__chip-clear", "aria-label"), search_value(), row_exists("del-a"), exists(BAR), records()))
        pclick(BAR + " .failure-bar__line", 0.5)
        check("9c bar: pressing the bar's line (real pointer) shows the row with its strip 'Couldn’t restore' and clears the filter chip and the search",
              row_exists("del-a") and strip_text("del-a") == "Couldn’t restore" and snap_filter_chip() is None and search_value() == "",
              (row_exists("del-a"), strip_text("del-a"), snap_filter_chip(), search_value()))
        shot_popup("9c-bar-shown")
        check("9c bar: ... the row is outlined (data-outlined) and the bar is gone", attr(R("del-a"), "data-outlined") == "true" and not exists(BAR),
              (attr(R("del-a"), "data-outlined"), exists(BAR)))
        check("9c bar: Show does not dismiss the failed record", (records().get("del-a") or {}).get("status") == "failed", records())
        FAKE.update_mode = "updated"; FAKE.update_delay = 0
        n = n_updates()
        pclick(R("del-a") + " .failure-strip__retry", 0.15)
        wait_for(lambda: n_updates() == n + 1 and settled(), 5)
        check("9c bar: Retry sends { state: 'enabled' } to the fake and succeeds",
              n_updates() == n + 1 and update_body_ok(FAKE.updates[-1], "del-a", {"state": "enabled"}) and fake_alias("del-a")["state"] == "enabled", patches())
        check("9c bar: ... the strip and the record are gone and the cache holds 'enabled'",
              strip_text("del-a") is None and not records() and (cached("del-a") or {}).get("state") == "enabled", (strip_text("del-a"), records(), cached("del-a")))
    run("bar-closed", bar_closed)

    def bar_close():
        failed_restore_closed()
        check("9d bar ×: the bar shows for the unseen off-screen failure", exists(BAR) and exists(DISMISS), text_of(BAR))
        pclick(DISMISS, 0.15)
        check("9d bar ×: a click on × (real pointer) closes the bar at once", not exists(BAR), text_of(BAR))
        marked = wait_for(lambda: (records().get("del-a") or {}).get("seen") is True, 3, 0.1)
        rec = records().get("del-a") or {}
        check("9d bar ×: the stored record gains seen: true and stays failed", bool(marked) and rec.get("status") == "failed" and rec.get("seen") is True, rec)
        check("9d bar ×: closing the bar sent nothing to the fake", n_updates() == 1, patches())
    run("bar-close", bar_close)

    def seen_record(**extra):
        return {"gh-work": {"kind": "disable", "patch": {"state": "disabled"}, "status": "failed", "at": int(time.time() * 1000) - 60_000, **extra}}

    def seen_reopen():
        fresh(changes=seen_record(seen=True))
        check("9e seen: a failed + seen record for a row on screen shows no strip on open", row_exists("gh-work") and strip_text("gh-work") is None, strip_text("gh-work"))
        check("9e seen: ... and no bar", not exists(BAR), text_of(BAR))
        gone = wait_for(lambda: not records(), 3, 0.1)
        check("9e seen: ... and the popup dismissed the record (it is gone from storage)", bool(gone), records())
    run("seen-reopen", seen_reopen)

    def unseen_reopen():
        fresh(changes=seen_record())
        check("9f unseen: a failed record without seen for a row on screen shows the strip 'Couldn’t disable' on open",
              strip_text("gh-work") == "Couldn’t disable" and not exists(BAR), (strip_text("gh-work"), exists(BAR)))
        time.sleep(1.0)  # it counts as seen only after 9 s on screen, which this check does not wait for
        rec = records().get("gh-work") or {}
        check("9f unseen: ... and the record is still in storage, failed and not seen", rec.get("status") == "failed" and "seen" not in rec, records())
        shot_popup("9f-unseen-strip")
    run("unseen-reopen", unseen_reopen)

    # ================= 10. a request that never answers =================
    def hang():
        fresh(fake={"update_mode": "hang"})
        pclick(R("gh-work") + " .alias-row__switch", 0.1)
        t0 = time.time()
        wait_for(lambda: n_updates() == 1, 3)
        time.sleep(1.0)
        check("10 hang: while the request hangs the row shows the new state (off) and no strip", switch_state("gh-work") == ["false", "disabled"] and strip_text("gh-work") is None, (switch_state("gh-work"), strip_text("gh-work")))
        shown = wait_for(lambda: strip_text("gh-work") is not None, 16, 0.1)
        t_fail = time.time() - t0
        check("10 hang: after the client's 12 s timeout the strip 'Couldn’t disable' appears and the row is back on",
              bool(shown) and strip_text("gh-work") == "Couldn’t disable" and 11.0 < t_fail < 15.0 and switch_state("gh-work") == ["true", "enabled"], f"{t_fail:.1f} s, {strip_text('gh-work')}, {switch_state('gh-work')}")
        FAKE.update_mode = "updated"
        FAKE.hang_s = 0.0
    run("hang", hang)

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
    fake_server.shutdown(); fake_server.server_close()

passed = sum(1 for r in results if r[0] == "PASS"); failed = sum(1 for r in results if r[0] == "FAIL"); skipped = sum(1 for r in results if r[0] == "SKIP")
print(f"\n{passed} PASS, {failed} FAIL, {skipped} SKIP")
sys.exit(1 if failed else 0)
