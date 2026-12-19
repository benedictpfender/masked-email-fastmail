"""Shared helpers of the e2e scripts (headless Firefox over Marionette, see e2e_popup_*.py).

A script defines its fixtures and groups, then hands its body to one call:

    lib.start(PORT, main, fake=FAKE, page=Page, dns=[...])

start() reads <work-dir> <extension-dir> [group ...] [--flag ...] from the command line, starts the servers, launches
Firefox with its own profile, installs the extension and runs main(). It then quits Firefox, stops the
servers, prints the PASS / FAIL / SKIP totals and exits non-zero if anything failed.

The state of a run lives here, as module globals set by start(): m (the Marionette connection), host
(the extension's moz-extension host), addon, work, page_port and T (the current target, Popup or Tab).
Scripts read them as lib.m, lib.host and so on: never copy them into the script's own globals.
"""
import base64, copy, http.server, json, os, socket, ssl, struct, subprocess, sys, threading, time, traceback, zlib
from pathlib import Path

FIREFOX = os.environ.get("FIREFOX") or "/Applications/Firefox.app/Contents/MacOS/firefox"  # FIREFOX in the environment picks another build

# Keys for WebDriver actions (content keyboard) and their DOM key codes (popup keyboard).
ENTER, ESC, DOWN, UP, BACKSPACE, TAB = "", "", "", "", "", ""
KEYCODES = {ENTER: 13, ESC: 27, DOWN: 40, UP: 38, BACKSPACE: 8, TAB: 9}

# The fake Fastmail's credentials and account.
TOKEN = "fmu1-e2e-fake-token-0000000000000000"
CAPABILITY = "https://www.fastmail.com/dev/maskedemail"
ACCOUNT = "u1"

# ---------------------------------------------------------------- run state (set by start)
m = None          # the Marionette connection (M)
host = None       # the extension's moz-extension:// host name
addon = None      # the installed add-on's id
work = None       # <work-dir>: profile, certificates and screenshots
page_port = None  # port of the local page server, when the script has one
ONLY = set()      # group names given on the command line
RUN_IF_FLAGS = set()  # flags the script's run_if calls know
FLAGS = set()     # flags (arguments starting with --) given on the command line; they never filter groups
results = []      # (status, name, detail)
DETAIL_LIMIT = None  # characters of a detail shown in a result line (None: all of it)

# ---------------------------------------------------------------- time and test data
NOW = int(time.time() * 1000)
def iso(ms): return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ms / 1000))
def ago(hours): return None if hours is None else iso(NOW - int(hours * 3_600_000))

def alias(key, email, state, domain, note, mail_h, created_d):
    return {"id": key, "email": email, "state": state, "forDomain": domain, "description": note,
            "lastMessageAt": ago(mail_h), "createdAt": ago(created_d * 24), "createdBy": "e2e", "url": None}

def connection_fresh(status="connected"):
    return {"status": status, "account": "e2e@example.com", "lastSyncedAt": int(time.time() * 1000),
            "syncingSince": None, "errorDetail": None}

# PNG images made with zlib and struct (no dependency).
def make_png(w, h, pixel, channels=4):
    def chunk(kind, data):
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))
    raw = b"".join(b"\x00" + b"".join(bytes(pixel(x, y)) for x in range(w)) for y in range(h))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6 if channels == 4 else 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))
def png_url(png): return "data:image/png;base64," + base64.b64encode(png).decode()
# The 32 x 32 favicon the local page servers serve.
FAVICON_PNG = make_png(32, 32, lambda x, y: (0, 90, 200, 255) if 8 <= x < 24 and 8 <= y < 24 else (255, 120, 0, 255))

# ---------------------------------------------------------------- test bookkeeping
def record(status, name, detail=""):
    results.append((status, name, detail))
    shown = str(detail) if DETAIL_LIMIT is None or len(str(detail)) <= DETAIL_LIMIT else str(detail)[:DETAIL_LIMIT] + "..."
    print(f"{status} {name}" + (f"  [{shown}]" if detail else ""), flush=True)
def check(name, ok, detail=""): record("PASS" if ok else "FAIL", name, "" if ok and not detail else str(detail))
def skip(name, why): record("SKIP", name, why)
def info(name, detail): record("INFO", name, detail)

def run(name, fn):
    """Runs a group of checks; an exception is a FAIL of the group, not the end of the run. With group
    names on the command line, only those groups run."""
    if ONLY and name not in ONLY: return
    print(f"-- {name}", flush=True)
    try: fn()
    except Exception as exc:
        record("FAIL", f"{name}: raised", f"{type(exc).__name__}: {exc}")
        traceback.print_exc(limit=4)

def run_if(flag, name, fn):
    """Like run(), for a group that is a measurement and not a check: it runs only when `flag` is on the
    command line. The flag adds the group to the run; it does not filter the others (group names do)."""
    RUN_IF_FLAGS.add(flag)
    if flag in FLAGS: run(name, fn)
    elif name in ONLY: print(f"-- {name}: not run, it needs {flag}", flush=True)

def wait_for(fn, timeout=5.0, step=0.05):
    end = time.time() + timeout; last = None
    while time.time() < end:
        last = fn()
        if last: return last
        time.sleep(step)
    return last

# ---------------------------------------------------------------- Marionette
class M:
    def __init__(s, port):
        for _ in range(60):
            try: s.sock = socket.create_connection(("127.0.0.1", port)); break
            except OSError: time.sleep(0.5)
        s.sock.settimeout(120)
        s.buf = b""; s.i = 0; s.read()
    def read(s):
        while b":" not in s.buf:
            c = s.sock.recv(65536)
            if c == b"": raise ConnectionError("Marionette closed")
            s.buf += c
        n, rest = s.buf.split(b":", 1); n = int(n)
        while len(rest) < n:
            c = s.sock.recv(1 << 20)
            if c == b"": raise ConnectionError("Marionette closed")
            rest += c
        s.buf = rest[n:]; return json.loads(rest[:n])
    def cmd(s, name, p=None):
        s.i += 1; d = json.dumps([0, s.i, name, p or {}]).encode()
        s.sock.sendall(str(len(d)).encode() + b":" + d)
        _, _, e, r = s.read()
        if e: raise RuntimeError(f"{name}: {e.get('message')}")
        return r

# ---------------------------------------------------------------- content context (the extension page or a site as a tab)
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
def shot(name):
    """Screenshot of the tab."""
    data = m.cmd("WebDriver:TakeScreenshot", {"full": False})["value"]
    (work / f"{name}.png").write_bytes(base64.b64decode(data)); print("  shot", name, flush=True)

def storage_set(data):
    """From the extension page opened as a tab."""
    out = jsa("""const done = arguments[arguments.length - 1];
        window.browser.storage.local.set(JSON.parse(arguments[0])).then(() => done('ok'), (e) => done('ERR ' + e));""", json.dumps(data))
    assert out == "ok", out
def storage_get(key):
    """From the extension page opened as a tab."""
    out = jsa("""const done = arguments[arguments.length - 1];
        window.browser.storage.local.get(arguments[0]).then((r) => done(JSON.stringify(r[arguments[0]] ?? null)), (e) => done('ERR ' + e));""", key)
    assert not str(out).startswith("ERR"), out
    return json.loads(out)

def to_ext_page():
    """Opens the extension's popup page as the tab and waits for the list or Settings."""
    m.cmd("WebDriver:Navigate", {"url": f"moz-extension://{host}/popup.html"})
    wait_for(lambda: js("return !!document.querySelector('.popup, .settings')"), 8)
    time.sleep(0.2)
def enter_token():
    """Types the fake's token into Settings' empty field (the extension page as a tab) and clicks out of it, which accepts it."""
    wait_for(lambda: js("return !!document.querySelector('input[aria-label=\"API token\"]')"), 5)
    el = m.cmd("WebDriver:FindElement", {"using": "css selector", "value": 'input[aria-label="API token"]'})["value"]
    m.cmd("WebDriver:ElementSendKeys", {"id": list(el.values())[0], "text": TOKEN})
    js("document.querySelector('.settings__title').setAttribute('tabindex','-1'); document.querySelector('.settings__title').focus();")

# ---------------------------------------------------------------- chrome context (the real action popup)
# How the real popup is driven (spike result, see docs/architecture.md, Tests, How the e2e drives the real popup): the action is triggered from
# chrome context; the popup's <browser> then gets a frame script that evaluates code in a Sandbox over the
# popup window (eval and new Function are blocked by the page CSP).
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
# The popup's <browser>: inside a panel, so the extension page open as a tab is never taken for it.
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
def popup_eval(code):
    """Runs code in the real action popup's document (a frame script plus a sandbox over its window)."""
    return popup_msg("e2e:eval", "e2e:result", {"code": code})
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
    if not wait_for(lambda: chrome(FIND_POPUP + "return b.closest('panel').state === 'open';"), 3): return None  # a pointer click while it is still 'showing' is lost
    chrome(FIND_POPUP + "b.messageManager.loadFrameScript('data:,' + encodeURIComponent(arguments[0]), false);", FRAME_SCRIPT)
    return t_epoch
def close_popup():
    chrome(FIND_POPUP + "if (b) b.closest('panel').hidePopup();")
    wait_for(lambda: not popup_open_now(), 3)

def popup_png(name):
    """Screenshot of the popup panel; raises if it cannot be drawn. WebDriver:TakeScreenshot would capture
    the tab behind it, so the popup's <browser> draws itself."""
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
def shot_popup(name):
    """Screenshot of the popup panel; a failure is printed, not raised."""
    try: popup_png(name)
    except Exception as exc:
        print(f"  (no screenshot {name}: {type(exc).__name__}: {str(exc)[:100]})", flush=True)

# ---------------------------------------------------------------- the two places the UI is driven: the popup and a tab
class Popup:
    name = "popup"
    ev = staticmethod(popup_eval)
    keys = staticmethod(popup_keys)
class Tab:
    name = "tab"
    ev = staticmethod(lambda code: js(code))
    keys = staticmethod(tab_keys)
T = Popup  # the current target; a script switches it with lib.T = lib.Tab

def ev(code): return T.ev(code)
def exists(css): return ev(f"return !!document.querySelector({json.dumps(css)});")
def text_of(css): return ev(f"const e = document.querySelector({json.dumps(css)}); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : null;")
def attr(css, name): return ev(f"const e = document.querySelector({json.dumps(css)}); return e ? e.getAttribute({json.dumps(name)}) : null;")
def focus(css): ev(f"document.querySelector({json.dumps(css)}).focus(); return 1;")
def active(): return ev("const a = document.activeElement; return a ? (a.tagName + '|' + (a.getAttribute('aria-label') || '') + '|' + (a.className || '')) : null;")
def keys(*seq): T.keys(*seq); time.sleep(0.15)

def storage_get_ui(key):
    """From whichever page is the current target (the popup or the extension page)."""
    return json.loads(ev(f"return window.browser.storage.local.get({json.dumps(key)}).then((r) => JSON.stringify(r[{json.dumps(key)}] ?? null));")
                      if T is Popup else json.dumps(storage_get(key)))

# ---------------------------------------------------------------- the fake Fastmail
# How it is reached (spike result, see docs/architecture.md, Tests, How the e2e reaches a fake Fastmail):
#   - openssl (CLI) makes a throwaway CA and a leaf certificate for api.fastmail.com inside <work-dir>/certs;
#   - the profile sets network.dns.localDomains=api.fastmail.com (resolves to 127.0.0.1) and
#     network.socket.forcePort="443=<port>" (https://api.fastmail.com/ goes to the fake's port);
#   - the CA is trusted from chrome context (nsIX509CertDB.addCertFromBase64) in the script's own profile only.
# It serves GET /jmap/session and POST /jmap/api/ (MaskedEmail/get, and MaskedEmail/set with create or update).
class Fake:
    """State of the fake, mutated from the script thread and read by the request threads."""
    def __init__(s, fixture):
        s.fixture = fixture; s.reset()
    def reset(s):
        s.aliases = copy.deepcopy(s.fixture)
        s.create_mode = "created"      # created | notCreated | http500 | hang
        s.create_delay = 0.0           # seconds before a created / notCreated / 500 answer
        s.update_mode = "updated"      # updated | notUpdated | http500 | hang
        s.update_delay = 0.0           # seconds before an updated / notUpdated / 500 answer
        s.hang_s = 15.0
        s.get_delay = 0.0              # seconds a MaskedEmail/get is held (after it reads its list)
        s.force_status = None          # e.g. 401: every request answers it
        s.creates = []                 # {"t": ..., "body": parsed JSON, "auth": header}
        s.updates = []                 # {"t": start, "end": answered or None, "body": parsed JSON, "update": {id: patch}, "auth": header}
        s.gets = []                    # {"start": ..., "end": ...}
        s.sessions = []                # {"t": ..., "auth": header}
        s.others = []                  # any MaskedEmail/set that is neither a create nor an update
        s.bad_auth = 0
        s.counter = 0

def address_for(prefix, n):
    """The address the fake gives its n-th created alias."""
    suffix = "".join(chr(97 + (n * 7 + i * 5) % 26) for i in range(5))
    return f"{prefix}.{suffix}@fastmail.com" if prefix else f"word.thing{1000 + n}@fastmail.com"

class FakeHandler(http.server.BaseHTTPRequestHandler):
    def send_json(s, code, obj):
        raw = json.dumps(obj).encode()
        try:
            s.send_response(code); s.send_header("content-type", "application/json"); s.send_header("content-length", str(len(raw)))
            s.end_headers(); s.wfile.write(raw)
        except (BrokenPipeError, ConnectionResetError): pass  # the client timed out and hung up
    def authed(s):
        fake = s.server.fake
        if s.headers.get("Authorization") != f"Bearer {TOKEN}": fake.bad_auth += 1
        if fake.force_status:
            s.send_json(fake.force_status, {"type": "forced"}); return False
        return True
    def do_GET(s):
        fake = s.server.fake
        if s.path != "/jmap/session": s.send_json(404, {}); return
        fake.sessions.append({"t": time.time(), "auth": s.headers.get("Authorization")})
        if not s.authed(): return
        s.send_json(200, {"apiUrl": "https://api.fastmail.com/jmap/api/", "username": "e2e@example.com",
                          "capabilities": {"urn:ietf:params:jmap:core": {}, CAPABILITY: {}},
                          "primaryAccounts": {CAPABILITY: ACCOUNT}})
    def do_POST(s):
        fake = s.server.fake
        raw = s.rfile.read(int(s.headers.get("content-length", 0))).decode()
        if s.path != "/jmap/api/": s.send_json(404, {}); return
        body = json.loads(raw)
        method, args, _ = body["methodCalls"][0]
        if method == "MaskedEmail/get":
            rec = {"start": time.time(), "end": None}; fake.gets.append(rec)
            if not s.authed(): rec["end"] = time.time(); return
            snapshot = copy.deepcopy(fake.aliases)  # read at the start, so a delay returns a stale list
            if fake.get_delay: time.sleep(fake.get_delay)
            s.send_json(200, {"methodResponses": [["MaskedEmail/get", {"accountId": ACCOUNT, "list": snapshot}, "0"]]})
            rec["end"] = time.time(); return
        if method == "MaskedEmail/set" and "update" in args: s.set_update(fake, body, args); return
        if method == "MaskedEmail/set" and "create" in args: s.set_create(fake, body, args); return
        if method == "MaskedEmail/set": fake.others.append(body)
        s.send_json(200, {"methodResponses": [["error", {"type": "unknownMethod"}, "0"]]})
    def set_update(s, fake, body, args):
        rec = {"t": time.time(), "end": None, "body": body, "update": args["update"], "auth": s.headers.get("Authorization")}
        fake.updates.append(rec)
        try:
            if not s.authed(): return
            mode = fake.update_mode
            if mode == "hang":
                time.sleep(fake.hang_s); s.send_json(500, {}); return
            if fake.update_delay: time.sleep(fake.update_delay)
            if mode == "http500": s.send_json(500, {"type": "serverFail"}); return
            updated, not_updated = {}, {}
            for uid, patch in args["update"].items():
                target = next((a for a in fake.aliases if a["id"] == uid), None)
                if mode == "notUpdated" or target is None:
                    not_updated[uid] = {"type": "notFound" if target is None else "invalidProperties", "description": "e2e says no"}
                else:
                    target.update({k: v for k, v in patch.items() if k in ("state", "description")}); updated[uid] = None
            result = {"accountId": ACCOUNT}
            if updated: result["updated"] = updated
            if not_updated: result["notUpdated"] = not_updated
            s.send_json(200, {"methodResponses": [["MaskedEmail/set", result, "0"]]})
        finally:
            rec["end"] = time.time()
    def set_create(s, fake, body, args):
        fake.creates.append({"t": time.time(), "body": body, "auth": s.headers.get("Authorization")})
        if not s.authed(): return
        mode = fake.create_mode
        if mode == "hang":
            time.sleep(fake.hang_s); s.send_json(500, {}); return
        if fake.create_delay: time.sleep(fake.create_delay)
        if mode == "http500": s.send_json(500, {"type": "serverFail"}); return
        if mode == "notCreated":
            s.send_json(200, {"methodResponses": [["MaskedEmail/set", {"accountId": ACCOUNT, "notCreated": {
                "c1": {"type": "invalidProperties", "description": "e2e says no"}}}, "0"]]}); return
        args_c1 = args["create"]["c1"]; fake.counter += 1
        fields = {"id": f"new{fake.counter}", "email": address_for(args_c1.get("emailPrefix"), fake.counter),
                  "createdAt": iso(int(time.time() * 1000)), "createdBy": "API Token: e2e", "lastMessageAt": None, "url": None}
        # Fastmail stores the arguments but does not echo forDomain or description.
        fake.aliases.append({**fields, "state": args_c1.get("state", "pending"), "forDomain": args_c1.get("forDomain", ""),
                             "description": args_c1.get("description", "")})
        s.send_json(200, {"methodResponses": [["MaskedEmail/set", {"accountId": ACCOUNT, "created": {"c1": fields}}, "0"]]})
    def log_message(s, *a): pass

def make_ca(certs):
    """A throwaway CA and a leaf certificate for api.fastmail.com in `certs` (openssl CLI). Returns the CA as base64 DER."""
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
    return base64.b64encode(subprocess.run(["openssl", "x509", "-in", str(certs / "ca.pem"), "-outform", "DER"],
                                           capture_output=True, check=True).stdout).decode()

def serve(handler, tls_certs=None):
    """Starts a threaded local server on a free port; HTTPS with the leaf certificate when tls_certs is given."""
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    server.daemon_threads = True
    if tls_certs:
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); tls.load_cert_chain(tls_certs / "leaf.pem", tls_certs / "leaf.key")
        server.socket = tls.wrap_socket(server.socket, server_side=True)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server

# ---------------------------------------------------------------- the run
def start(port, main, *, fake=None, page=None, dns=(), detail_limit=None):
    """Runs a script: reads the command line, starts the fake Fastmail (`fake`, a Fake) and the page server
    (`page`, a handler class) when given, launches Firefox on Marionette `port` with its own profile, trusts
    the fake's CA, installs the extension, calls main(), then tears everything down, prints the totals and
    exits. `dns` names the hosts that resolve to 127.0.0.1 (api.fastmail.com is added with a fake)."""
    global m, host, addon, work, page_port, ONLY, FLAGS, DETAIL_LIMIT
    work = Path(sys.argv[1]); ext = Path(sys.argv[2]).resolve()
    FLAGS = {a for a in sys.argv[3:] if a.startswith('--')}; ONLY = set(sys.argv[3:]) - FLAGS
    DETAIL_LIMIT = detail_limit
    prof = work / "profile"; prof.mkdir(parents=True, exist_ok=True)
    servers = []
    ca = None
    if fake is not None:
        certs = work / "certs"; certs.mkdir(parents=True, exist_ok=True)
        ca = make_ca(certs)
        fake_server = serve(FakeHandler, certs); fake_server.fake = fake; servers.append(fake_server)
    if page is not None:
        page_server = serve(page); servers.append(page_server); page_port = page_server.server_address[1]
    domains = (["api.fastmail.com"] if fake is not None else []) + list(dns)
    prefs = [f'user_pref("marionette.port", {port});', 'user_pref("browser.shell.checkDefaultBrowser", false);']
    if domains: prefs.append(f'user_pref("network.dns.localDomains", "{",".join(domains)}");')
    if fake is not None: prefs.append(f'user_pref("network.socket.forcePort", "443={servers[0].server_address[1]}");')
    if domains: prefs += ['user_pref("network.stricttransportsecurity.preloadlist", false);', 'user_pref("dom.security.https_first", false);']
    (prof / "user.js").write_text("".join(p + "\n" for p in prefs))
    proc = subprocess.Popen([FIREFOX, "--marionette", "--headless", "--no-remote", "--profile", str(prof)],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env={**os.environ, "MOZ_REMOTE_ALLOW_SYSTEM_ACCESS": "1"})
    try:
        m = M(port); m.cmd("WebDriver:NewSession", {"capabilities": {}})
        if ca is not None:
            check("fake: the throwaway CA is added to the profile's certificate store", chrome("""
                const db = Cc['@mozilla.org/security/x509certdb;1'].getService(Ci.nsIX509CertDB);
                db.addCertFromBase64(arguments[0], 'C,,'); return 'added';""", ca) == "added")
        addon = m.cmd("Addon:Install", {"path": str(ext), "temporary": True})["value"]
        host = chrome("return WebExtensionPolicy.getByID(arguments[0]).mozExtensionHostname;", addon)
        m.cmd("WebDriver:SetWindowRect", {"width": 440, "height": 700})
        main()
        if FLAGS - RUN_IF_FLAGS: print(f"WARN unknown flag(s): {' '.join(sorted(FLAGS - RUN_IF_FLAGS))}", flush=True)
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
        for server in servers: server.shutdown(); server.server_close()
    passed, failed, skipped = (sum(1 for r in results if r[0] == k) for k in ("PASS", "FAIL", "SKIP"))
    print(f"\n{passed} PASS, {failed} FAIL, {skipped} SKIP")
    sys.exit(1 if failed else 0)
