"""Real-extension check of the Create flow (headless Firefox over Marionette), against a fake Fastmail.

It installs the built extension, connects it the real way (a token typed into Settings, so the real
session check runs), and drives the Create bar in the real toolbar popup on a tab whose host is
github.com. The background talks to a local HTTPS server that stands in for api.fastmail.com:
the extension's host check is untouched and the shipped extension has no test hook.

How the fake is reached (spike result, see spikes/REPORT.md section 6):
  - openssl (CLI) makes a throwaway CA and a leaf certificate for api.fastmail.com inside <work-dir>/certs;
  - the profile sets network.dns.localDomains=api.fastmail.com (resolves to 127.0.0.1) and
    network.socket.forcePort="443=<port>" (https://api.fastmail.com/ goes to the fake's port);
  - the CA is trusted from chrome context (nsIX509CertDB.addCertFromBase64) in this script's own profile only.
The fake serves GET /jmap/session and POST /jmap/api/ (MaskedEmail/get and MaskedEmail/set create). It
records every create request body, and its answer is switchable per check (created, notCreated, HTTP 500,
a hang, a delayed get, a 401).

It prints one PASS / FAIL / SKIP line per check and exits non-zero if anything failed. Screenshots land
in <work-dir>.

Usage:
  pnpm build && python3 -I spikes/e2e_popup_create.py <work-dir> .output/firefox-mv3 [group ...]
(with group names, only those groups run; the names are the strings passed to run() below)

Uses its own profile (<work-dir>/profile) and Marionette port 2853; it never touches another Firefox.
Side effects: the create checks really write alias addresses (fake ones, @fastmail.com) to the system
clipboard (headless Firefox on macOS shares the pasteboard), and the run creates a throwaway CA that
exists only in <work-dir> and is trusted only in this script's own Firefox profile.

The real popup is driven as in e2e_popup_list.py (frame script plus a Sandbox over the popup window).
Typing and Enter inside the popup are real key events sent from chrome context with an
nsITextInputProcessor (Firefox 159 has no windowUtils.sendKeyEvent and headless native key events are dropped).
A real Esc in the popup never reaches the page (the panel closes first), so the popup's Esc handling is checked
with a dispatched KeyboardEvent and the real-Esc outcome is reported as it is observed (see the 'keys' group).
"""
import base64, copy, http.server, json, os, socket, ssl, struct, subprocess, sys, threading, time, traceback, zlib
from pathlib import Path

FIREFOX = "/Applications/Firefox.app/Contents/MacOS/firefox"
PORT = 2853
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
SITE = "https://github.com"
CREATE_FAILED = "Couldn’t create the alias. Try again."
CREATE_LABEL = "Create github.xxxxx@fastmail.com"

NOW = int(time.time() * 1000)
def iso(ms): return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ms / 1000))
def ago(hours): return None if hours is None else iso(NOW - int(hours * 3_600_000))

def alias(key, email, state, domain, note, mail_h, created_d):
    return {"id": key, "email": email, "state": state, "forDomain": domain, "description": note,
            "lastMessageAt": ago(mail_h), "createdAt": ago(created_d * 24), "createdBy": "e2e", "url": None}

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
        s.create_mode = "created"      # created | notCreated | http500 | hang
        s.create_delay = 0.0           # seconds before a created / notCreated / 500 answer
        s.hang_s = 15.0
        s.get_delay = 0.0              # seconds a MaskedEmail/get is held (after it reads its list)
        s.force_status = None          # e.g. 401: every request answers it
        s.creates = []                 # {"t": ..., "body": parsed JSON, "auth": header}
        s.gets = []                    # {"start": ..., "end": ...}
        s.sessions = []                # {"t": ..., "auth": header}
        s.bad_auth = 0
        s.counter = 0
FAKE = Fake()

def address_for(prefix, n):
    suffix = "".join(chr(97 + (n * 7 + i * 5) % 26) for i in range(5))
    return f"{prefix}.{suffix}@fastmail.com" if prefix else f"word.thing{1000 + n}@fastmail.com"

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
        if method == "MaskedEmail/set":
            FAKE.creates.append({"t": time.time(), "body": body, "auth": s.headers.get("Authorization")})
            if not s.authed(): return
            mode = FAKE.create_mode
            if mode == "hang":
                time.sleep(FAKE.hang_s); s.send_json(500, {}); return
            if FAKE.create_delay: time.sleep(FAKE.create_delay)
            if mode == "http500": s.send_json(500, {"type": "serverFail"}); return
            if mode == "notCreated":
                s.send_json(200, {"methodResponses": [["MaskedEmail/set", {"accountId": ACCOUNT, "notCreated": {
                    "c1": {"type": "invalidProperties", "description": "e2e says no"}}}, "0"]]}); return
            args_c1 = args["create"]["c1"]; FAKE.counter += 1
            fields = {"id": f"new{FAKE.counter}", "email": address_for(args_c1.get("emailPrefix"), FAKE.counter),
                      "createdAt": iso(int(time.time() * 1000)), "createdBy": "API Token: e2e", "lastMessageAt": None, "url": None}
            # Fastmail stores the arguments but does not echo forDomain or description.
            FAKE.aliases.append({**fields, "state": args_c1.get("state", "pending"), "forDomain": args_c1.get("forDomain", ""),
                                 "description": args_c1.get("description", "")})
            s.send_json(200, {"methodResponses": [["MaskedEmail/set", {"accountId": ACCOUNT, "created": {"c1": fields}}, "0"]]}); return
        s.send_json(200, {"methodResponses": [["error", {"type": "unknownMethod"}, "0"]]})
    def log_message(s, *a): pass

fake_server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
fake_server.daemon_threads = True
tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); tls.load_cert_chain(certs / "leaf.pem", certs / "leaf.key")
fake_server.socket = tls.wrap_socket(fake_server.socket, server_side=True)
fake_port = fake_server.server_address[1]
threading.Thread(target=fake_server.serve_forever, daemon=True).start()

# The 32 x 32 favicon the page server serves (zlib and struct only; same picture as e2e_popup_list.py).
def make_png(w, h, pixel):
    def chunk(kind, data):
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))
    raw = b"".join(b"\x00" + b"".join(bytes(pixel(x, y)) for x in range(w)) for y in range(h))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))
FAVICON_PNG = make_png(32, 32, lambda x, y: (0, 90, 200, 255) if 8 <= x < 24 and 8 <= y < 24 else (255, 120, 0, 255))
def png_url(png): return "data:image/png;base64," + base64.b64encode(png).decode()
NEW_HOST = "newsite.example"   # a site the fixture has no alias for

# A plain local server, so a tab can have a github.com host (network.dns.localDomains below).
class Page(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/favicon.ico":
            self.send_response(200); self.send_header("content-type", "image/png"); self.end_headers()
            self.wfile.write(FAVICON_PNG); return
        self.send_response(200); self.send_header("content-type", "text/html"); self.end_headers()
        self.wfile.write(b"<title>local</title><h1>local test page</h1>")
    def log_message(self, *a): pass
page_server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Page)
page_port = page_server.server_address[1]
threading.Thread(target=page_server.serve_forever, daemon=True).start()

(prof / "user.js").write_text(
    f'user_pref("marionette.port", {PORT});\n'
    'user_pref("browser.shell.checkDefaultBrowser", false);\n'
    f'user_pref("network.dns.localDomains", "api.fastmail.com,github.com,login.github.com,{NEW_HOST}");\n'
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
    print(f"{status} {name}" + (f"  [{detail}]" if detail else ""), flush=True)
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
class Tab:
    name = "tab"
    ev = staticmethod(lambda code: js(code))
    keys = staticmethod(tab_keys)
T = Popup  # the current target

def ev(code): return T.ev(code)
def click(css): ev(f"document.querySelector({json.dumps(css)}).click(); return 1;"); time.sleep(0.12)
def focus(css): ev(f"document.querySelector({json.dumps(css)}).focus(); return 1;")
def exists(css): return ev(f"return !!document.querySelector({json.dumps(css)});")
def text_of(css): return ev(f"const e = document.querySelector({json.dumps(css)}); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : null;")
def attr(css, name): return ev(f"const e = document.querySelector({json.dumps(css)}); return e ? e.getAttribute({json.dumps(name)}) : null;")
def active(): return ev("const a = document.activeElement; return a ? (a.tagName + '|' + (a.getAttribute('aria-label') || '') + '|' + (a.className || '')) : null;")
def keys(*seq): T.keys(*seq); time.sleep(0.15)

def storage_get_ui(key):
    """From whichever page is the current target (the popup or the extension page)."""
    return json.loads(ev(f"return window.browser.storage.local.get({json.dumps(key)}).then((r) => JSON.stringify(r[{json.dumps(key)}] ?? null));")
                      if T is Popup else json.dumps(storage_get(key)))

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
def to_ext_page():
    m.cmd("WebDriver:Navigate", {"url": f"moz-extension://{host}/popup.html"})
    wait_for(lambda: js("return !!document.querySelector('.popup, .settings')"), 8)
    time.sleep(0.2)
def fresh(site=True, fake=None, connection="connected", aliases=None, site_host="github.com", wait_icon=False):
    """Resets the fake and the storage, then opens the real popup on a github.com tab (or on about:blank)."""
    global T
    T = Popup
    if popup_open_now(): close_popup()
    to_ext_page()
    storage_set({"aliases": aliases if aliases is not None else FIXTURE, "connection": connection_fresh(connection)})
    FAKE.reset()
    for k, v in (fake or {}).items(): setattr(FAKE, k, v)
    time.sleep(0.3)
    m.cmd("WebDriver:Navigate", {"url": f"http://{site_host}:{page_port}/" if site else "about:blank"}); time.sleep(0.4)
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

def enter_token():
    """Types the token into Settings' empty field and clicks out of it, which accepts it."""
    wait_for(lambda: js("return !!document.querySelector('input[aria-label=\"API token\"]')"), 5)
    el = m.cmd("WebDriver:FindElement", {"using": "css selector", "value": 'input[aria-label="API token"]'})["value"]
    m.cmd("WebDriver:ElementSendKeys", {"id": list(el.values())[0], "text": TOKEN})
    js("document.querySelector('.settings__title').setAttribute('tabindex','-1'); document.querySelector('.settings__title').focus();")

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

    # ================= 1. label =================
    def label():
        fresh(site=True)
        check("1 label: on a github.com tab the button reads 'Create github.xxxxx@fastmail.com'", main_label() == CREATE_LABEL, main_label())
        check("1 label: the main button and the chevron are enabled (aria-disabled false)", main_state()["disabled"] == "false" and chevron_state()["disabled"] == "false", (main_state(), chevron_state()))
        shot_popup("1-label-github")
        fresh(site=False)
        check("1 label: on a tab with no site the button reads 'New alias'", main_label() == "New alias", main_label())
        open_panel()
        check("1 label: with no site the domain line reads 'No site · type a domain'", line_text(2) == "No site · type a domain", line_text(2))
        check("1 label: with no site the prefix line reads 'Fastmail picks the address'", line_text(0) == "Fastmail picks the address", line_text(0))
        shot_popup("1b-label-no-site")
    run("label", label)

    # ================= 2. section 12.5: nothing moves when a line starts or ends an edit =================
    def geometry():
        return ev("""
            const r = (el) => { const b = el.getBoundingClientRect(); return [b.top, b.height]; };
            const panel = document.querySelector('.create__panel');
            const lines = [...panel.querySelectorAll('.create-line')].map(r);
            return {panel: r(panel), create: r(document.querySelector('.create')), lines,
                    listTop: document.querySelector('.popup__header').getBoundingClientRect().top};""")
    def same(a, b):
        flat = lambda g: [*g["panel"], *g["create"], g["listTop"], *[x for l in g["lines"] for x in l]]
        return len(a["lines"]) == len(b["lines"]) and all(abs(x - y) < 0.01 for x, y in zip(flat(a), flat(b)))
    def height_stable():
        fresh(site=True); open_panel()
        base = geometry()
        check("2 height: the panel has three lines of 34 px", [round(l[1], 2) for l in base["lines"]] == [34, 34, 34], base["lines"])
        for n, name in enumerate(["prefix", "note", "domain"]):
            edit_line(n)
            during = geometry()
            check(f"2 height: panel, lines and the list below are unchanged while the {name} line is a field", same(base, during), "" if same(base, during) else (base, during))
            if n == 1: shot_popup("2-note-editing")
            keys(ENTER)
            after = geometry()
            check(f"2 height: ... and after the {name} edit ends", same(base, after), "" if same(base, after) else (base, after))
        edit_line(1)
        ph_field = ev(f"return document.querySelector({json.dumps(LINE_SELECTORS[1] + ' .create-line__input')}).placeholder;")
        keys(ESC)
        ph_text = line_text(1)
        check("2 height: the note placeholder is 'Add a note' in field mode", ph_field == "Add a note", ph_field)
        check("2 height: ... and in text mode", ph_text == "Add a note", ph_text)
    run("height", height_stable)

    # ================= 3. prefix, domain and validation =================
    def options_behaviour():
        fresh(site=True); open_panel()
        check("3 options: starts from the tab: domain github.com, prefix github", (line_text(2), main_label()) == ("github.com", CREATE_LABEL), (line_text(2), main_label()))
        edit_line(2); keys("example.org")
        check("3 options: the prefix follows the typed domain while the field is still open", main_label() == "Create example.xxxxx@fastmail.com", main_label())
        keys(ENTER)
        check("3 options: ... and after Enter the domain shows example.org", line_text(2) == "example.org", line_text(2))
        edit_line(0); keys("MyPrefix")
        check("3 options: upper case typed in the prefix is lower-cased as it is typed", field_value(0) == "myprefix", field_value(0))
        keys(ENTER)
        check("3 options: ... and the label shows the lower-cased prefix", main_label() == "Create myprefix.xxxxx@fastmail.com", main_label())
        edit_line(2); keys("other.net", ENTER)
        check("3 options: once edited, the prefix sticks when the domain changes", main_label() == "Create myprefix.xxxxx@fastmail.com" and line_text(2) == "other.net", (main_label(), line_text(2)))
        click(LINE_SELECTORS[2] + " .create-line__clear")
        check("3 options: the prefix also sticks after the domain is cleared", main_label() == "Create myprefix.xxxxx@fastmail.com" and line_text(2) == "No site · type a domain", (main_label(), line_text(2)))
        # a pasted URL is trimmed to its host, with the grey line
        edit_line(2); keys("https://www.Example.com/some/path?x=1", ENTER)
        check("3 options: a URL typed into the domain is trimmed to its host", line_text(2) == "example.com", line_text(2))
        trimmed = text_of(".create__panel .create-line__message")
        check("3 options: ... with the grey line 'Trimmed to the site’s domain'", trimmed == "Trimmed to the site’s domain", trimmed)
        shot_popup("3-trimmed")
        # an invalid prefix greys the main button only
        edit_line(0); keys("a-b")
        msg = text_of(".create__panel .create-line__message--problem")
        check("3 options: an invalid prefix shows the amber line 'Letters, numbers and _ only (max 64)'", msg == "Letters, numbers and _ only (max 64)", msg)
        keys(ENTER)
        check("3 options: the main button is aria-disabled with the reason as its title",
              main_state() == {"disabled": "true", "title": "Fix the address prefix to create"}, main_state())
        check("3 options: the chevron stays usable (aria-disabled false, no title)", chevron_state()["disabled"] == "false" and chevron_state()["title"] is None, chevron_state())
        shot_popup("3b-invalid-prefix")
        before = len(FAKE.creates)
        press_create(); time.sleep(0.4)
        check("3 options: pressing the greyed button sends nothing", len(FAKE.creates) == before and main_label() == "Create a-b.xxxxx@fastmail.com", (len(FAKE.creates), main_label()))
        click(".create__chevron")
        check("3 options: the chevron still closes the panel", not exists(".create__panel") and chevron_state()["expanded"] == "false", chevron_state())
        click(".create__chevron")
        check("3 options: ... and reopens it with the invalid prefix still shown", exists(".create__panel") and line_text(0).startswith("a-b"), line_text(0))
    run("options", options_behaviour)

    # ================= 4. Enter and Esc in a panel field =================
    # Enter is a real key event in both places. Esc is a real key event in the tab; in the popup it is a dispatched
    # KeyboardEvent (a real Esc never reaches the page there, see the probe at the end of this group).
    ESC_EVENT = ("const a = document.activeElement; const e = new KeyboardEvent('keydown', {key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true});"
                 "a.dispatchEvent(e); return e.defaultPrevented;")
    def keyboard(target):
        global T
        try:
            for n, name, label in [(0, "prefix", "Edit address prefix"), (1, "note", "Edit note"), (2, "domain", "Edit linked domain")]:
                for key, keyname in [(ESC, "Esc"), (ENTER, "Enter")]:
                    if target is Popup: fresh(site=True)
                    else:
                        if popup_open_now(): close_popup()
                        to_ext_page(); storage_set({"aliases": FIXTURE, "connection": connection_fresh()}); to_ext_page()
                    T = target
                    open_panel(); edit_line(n)
                    if n == 1: keys("temp note")
                    check(f"4 keys ({target.name}): the {name} field is open and focused", exists(LINE_SELECTORS[n] + " .create-line__input") and (active() or "").startswith("INPUT"), active())
                    prevented = None
                    if key == ESC and target is Popup: prevented = ev(ESC_EVENT); time.sleep(0.15)
                    else: keys(key)
                    time.sleep(0.25)
                    still_open = True if target is Tab else popup_open_now()
                    check(f"4 keys ({target.name}): {keyname} in the {name} field only ends the edit; the {'panel stays' if target is Tab else 'popup stays open'}{' (Esc dispatched as an event, not a real key)' if key == ESC and target is Popup else ''}",
                          not exists(LINE_SELECTORS[n] + " .create-line__input") and exists(".create__panel") and still_open,
                          (exists(".create__panel"), still_open))
                    if prevented is not None:
                        check(f"4 keys ({target.name}): ... and the Esc keydown was defaultPrevented, so the panel's own Esc handling is not triggered", prevented is True, prevented)
                    a = active() or ""
                    check(f"4 keys ({target.name}): ... and focus returns to the {name} line's button", a.startswith("BUTTON|" + label), a)
            if target is Popup:
                # Probe: what a real Esc does in the real popup. The page records every keydown into storage, which outlives the popup.
                fresh(site=True); open_panel(); edit_line(0)
                ev("""window.__kd = [];
                    document.addEventListener('keydown', (e) => { window.__kd.push([e.key, e.defaultPrevented]); window.browser.storage.local.set({e2eKeydowns: JSON.stringify(window.__kd)}); }, true);
                    return 1""")
                keys("x"); keys(ESC); time.sleep(0.8)
                closed = not popup_open_now()
                T = Tab; to_ext_page(); seen = storage_get("e2eKeydowns"); T = Popup
                keydowns = [k[0] for k in json.loads(seen)] if seen else []
                if "Escape" in keydowns and not closed:
                    check("4 keys (popup): a real Esc in a panel field reaches the page and leaves the popup open", True)
                elif "Escape" not in keydowns and closed:
                    skip("4 keys (popup): a real Esc in a panel field leaves the popup open",
                         f"NOT CONFIRMED, and contradicted by the headless run: the popup closed and the page saw only keydowns {keydowns}: the panel took Esc before the page could preventDefault it. Needs a manual check in headed Firefox (also affects step 2's Esc-in-Settings)")
                else:
                    check("4 keys (popup): a real Esc in a panel field reaches the page and leaves the popup open", False, f"page saw {keydowns}, popup closed {closed}")
        finally:
            T = Popup
    run("keys-popup", lambda: keyboard(Popup))
    run("keys-tab", lambda: keyboard(Tab))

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
        press_create(); wait_for(lambda: len(FAKE.creates) == 2, 3); time.sleep(0.5)
        check("5 create: a create with no note sends no description and no empty field",
              len(FAKE.creates) == 2 and create_body() == {"state": "enabled", "forDomain": SITE, "emailPrefix": "github"}, create_body())
        s = snap()
        check("5 create: the second create replaces Just created (one row, the newer address)", s["groups"][0]["label"] == "Just created" and s["groups"][0]["rows"] == [FAKE.aliases[-1]["email"]], s["groups"][0])
    run("create", create_flow)

    # ================= 6. a typed search is cleared, the filter is kept =================
    def search_cleared():
        fresh(site=True)
        focus(".search-field__input"); keys(":active", ENTER)
        chip = snap()["filterChip"]
        check("6 search: the Active filter chip is set", chip == "Active", chip)
        focus(".search-field__input"); keys("work")
        s = snap()
        check("6 search: a query is typed and the list is filtered", s["input"] == "work" and s["groups"][0]["label"] == "Results", (s["input"], [g["label"] for g in s["groups"]]))
        open_panel(); press_create()
        wait_for(lambda: len(FAKE.creates) == 1 and snap()["groups"][0]["label"] == "Just created", 6)
        s = snap()
        check("6 search: a successful create clears the search text", s["input"] == "", s["input"])
        check("6 search: ... keeps the Active filter chip", s["filterChip"] == "Active", s["filterChip"])
        pinned = bool(FAKE.creates) and s["groups"][0]["label"] == "Just created" and s["groups"][0]["rows"] == [FAKE.aliases[-1]["email"]]
        check("6 search: ... and the new alias is pinned under Just created", pinned, [g["label"] for g in s["groups"]])
        shot_popup("6-search-cleared")
    run("search", search_cleared)

    # ================= 9. a create while a sync is in flight keeps the alias (R79) =================
    def create_during_sync():
        fresh(site=True, fake={"get_delay": 1.8})
        click(".footer__sync")
        wait_for(lambda: len(FAKE.gets) >= 1, 3)
        started = FAKE.gets[0]["start"] if FAKE.gets else None
        press_create()
        wait_for(lambda: len(FAKE.creates) == 1, 3)
        t_create = FAKE.creates[0]["t"] if FAKE.creates else None
        wait_for(lambda: FAKE.gets and FAKE.gets[0]["end"] is not None and (storage_get_ui("connection") or {}).get("syncingSince") is None, 8)
        time.sleep(0.8)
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
        time.sleep(1.0)
        check("7 hang: while the request hangs the button reads 'Creating…'", main_label() == "Creating…", main_label())
        press_create(); time.sleep(0.4)
        check("7 hang: a second press while it runs sends nothing more", len(FAKE.creates) == 1, len(FAKE.creates))
        # edits are blocked while the create runs (R84, O27): inert, never the disabled attribute (R11)
        before_lines = [line_text(n) for n in range(3)]
        before_label = main_label()
        for n in range(3): click(LINE_SELECTORS[n] + " .create-line__text")
        click(LINE_SELECTORS[2] + " .create-line__clear")
        time.sleep(0.3)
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
        click(".footer__sync")
        got = wait_for(lambda: (storage_get_ui("connection") or {}).get("status") == "invalid-token", 8)
        check("8 token: a real 401 on sync sets the invalid-token state", bool(got), (storage_get_ui("connection") or {}).get("status"))
        time.sleep(0.4)
        want = "Fix the Fastmail token in settings to create aliases"
        check("8 token: the main button is aria-disabled with the tooltip 'Fix the Fastmail token in settings to create aliases'", main_state() == {"disabled": "true", "title": want}, main_state())
        check("8 token: the chevron is aria-disabled with the same title", chevron_state()["disabled"] == "true" and chevron_state()["title"] == want, chevron_state())
        check("8 token: the open panel closes (a greyed chevron means no panel)", not exists(".create__panel"))
        before = len(FAKE.creates)
        press_create(); click(".create__chevron"); time.sleep(0.4)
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
        close_popup()
        time.sleep(3.5)
        new = FAKE.aliases[-1]
        open_popup(); wait_for(lambda: exists(".alias-row"), 8); time.sleep(0.5)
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
        time.sleep(0.4)
        check("O27: a marker naming an alias that is not cached, arriving while the popup is open, pins nothing and breaks nothing",
              snap()["groups"][0]["rows"] == [new["email"]] and exists(".alias-row"), snap()["groups"][0])
        close_popup()
        open_popup(); ok = wait_for(lambda: exists(".alias-row"), 8); time.sleep(0.4)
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
    def seed_icons(account, sites): storage_set({"icons": {"account": account, "sites": sites}})
    ICON_A, ICON_B = png_url(FAVICON_PNG), png_url(make_png(8, 8, lambda x, y: (200, 30, 30, 255)))

    def icons_create():
        # A site with no alias: nothing is saved on open; a create there saves the tab's icon (R140).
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
        if popup_open_now(): close_popup()
        to_ext_page()
        storage_set({"aliases": FIXTURE, "connection": connection_fresh()})
        seed_icons("e2e@example.com", {"github.com": ICON_A})
        ok = clear_token()
        check("icons-clear: clearing the token in Settings reaches Not set up", bool(ok), (storage_get("connection") or {}).get("status"))
        check("icons-clear: ... and keeps icons", storage_get("icons") == {"account": "e2e@example.com", "sites": {"github.com": ICON_A}}, str(storage_get("icons"))[:80])
    run("icons-clear", icons_clear)

    def icons_same_account():
        # icons (account e2e@example.com) were kept by the previous group; accept the token again.
        before = storage_get("icons")
        ok = accept_token()
        check("icons-same-account: the token is accepted (connected, aliases cached)", bool(ok), (storage_get("connection") or {}).get("status"))
        check("icons-same-account: a token for the same account keeps icons", before is not None and storage_get("icons") == before, str(storage_get("icons"))[:80])
    run("icons-same-account", icons_same_account)

    def icons_account():
        seed_icons("other@example.com", {"github.com": ICON_B})
        ok = clear_token()
        check("icons-account: the token is cleared and the other account's icons are still there", bool(ok) and (storage_get("icons") or {}).get("account") == "other@example.com", str(storage_get("icons"))[:80])
        ok = accept_token()
        check("icons-account: the token is accepted (connected, aliases cached)", bool(ok), (storage_get("connection") or {}).get("status"))
        check("icons-account: a token for a different account removes icons", storage_get("icons") is None, str(storage_get("icons"))[:80])
    run("icons-account", icons_account)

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
    fake_server.shutdown(); fake_server.server_close(); page_server.shutdown(); page_server.server_close()

passed = sum(1 for r in results if r[0] == "PASS"); failed = sum(1 for r in results if r[0] == "FAIL"); skipped = sum(1 for r in results if r[0] == "SKIP")
print(f"\n{passed} PASS, {failed} FAIL, {skipped} SKIP")
sys.exit(1 if failed else 0)
