"""Real-extension check (headless Firefox over Marionette): installs the built extension,
opens its popup page, submits a dummy token (Fastmail answers 401), reopens the popup and
reports status, live regions and focus. Usage:
  npm run build && python3 -I spikes/e2e_popup_token.py <work-dir> .output/firefox-mv3
"""
import base64, json, os, socket, subprocess, sys, time
from pathlib import Path
FIREFOX = "/Applications/Firefox.app/Contents/MacOS/firefox"
PORT = 2831
work = Path(sys.argv[1]); ext = Path(sys.argv[2]).resolve()
prof = work / "profile"; prof.mkdir(parents=True, exist_ok=True)
(prof / "user.js").write_text(f'user_pref("marionette.port", {PORT});\nuser_pref("browser.shell.checkDefaultBrowser", false);\n')
proc = subprocess.Popen([FIREFOX, "--marionette", "--headless", "--no-remote", "--profile", str(prof)],
    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env={**os.environ, "MOZ_REMOTE_ALLOW_SYSTEM_ACCESS": "1"})
class M:
    def __init__(s):
        for _ in range(60):
            try: s.sock = socket.create_connection(("127.0.0.1", PORT)); break
            except OSError: time.sleep(0.5)
        s.buf=b""; s.i=0; s.read()
    def read(s):
        while b":" not in s.buf: s.buf += s.sock.recv(65536)
        n, rest = s.buf.split(b":",1); n=int(n)
        while len(rest) < n: rest += s.sock.recv(1<<20)
        s.buf = rest[n:]; return json.loads(rest[:n])
    def cmd(s, name, p=None):
        s.i += 1; d = json.dumps([0, s.i, name, p or {}]).encode()
        s.sock.sendall(str(len(d)).encode()+b":"+d)
        _,_,e,r = s.read()
        if e: raise RuntimeError(f"{name}: {e.get('message')}")
        return r
def shot(m, name):
    data = m.cmd("WebDriver:TakeScreenshot", {"full": False})["value"]
    (work / f"{name}.png").write_bytes(base64.b64decode(data)); print("shot", name)
def text(m, css):
    el = m.cmd("WebDriver:FindElement", {"using": "css selector", "value": css})["value"]
    eid = list(el.values())[0]
    return m.cmd("WebDriver:GetElementText", {"id": eid})["value"]
try:
    m = M(); m.cmd("WebDriver:NewSession", {"capabilities": {}})
    addon = m.cmd("Addon:Install", {"path": str(ext), "temporary": True})["value"]
    m.cmd("Marionette:SetContext", {"value": "chrome"})
    host = m.cmd("WebDriver:ExecuteScript", {"script": "return WebExtensionPolicy.getByID(arguments[0]).mozExtensionHostname;", "args": [addon]})["value"]
    m.cmd("Marionette:SetContext", {"value": "content"})
    m.cmd("WebDriver:SetWindowRect", {"width": 380, "height": 700})
    m.cmd("WebDriver:Navigate", {"url": f"moz-extension://{host}/popup.html"})
    time.sleep(2); shot(m, "1-first-open")
    print("status before:", text(m, '.settings [role="status"]'))
    el = m.cmd("WebDriver:FindElement", {"using": "css selector", "value": 'input[aria-label="API token"]'})["value"]
    eid = list(el.values())[0]
    m.cmd("WebDriver:ElementSendKeys", {"id": eid, "text": "fmu1-not-a-real-token-e2e-000000000000"})
    for i in range(20):
        time.sleep(0.5)
        st = text(m, '.settings [role="status"]')
        if st not in ("Checking token…", "Not set up"): break
    print("status after:", st)
    def active():
        return m.cmd("WebDriver:ExecuteScript", {"script": "const a=document.activeElement; return a ? (a.tagName + ' ' + (a.getAttribute('aria-label')||'')) : null;", "args": []})["value"]
    time.sleep(0.5); print("focus after invalid:", active())
    shot(m, "2-after-bogus-token")
    # close and reopen the popup page: sync-on-open must not erase the error
    m.cmd("WebDriver:Navigate", {"url": "about:blank"}); time.sleep(1)
    m.cmd("WebDriver:Navigate", {"url": f"moz-extension://{host}/popup.html"}); time.sleep(4)
    print("view after reopen:", m.cmd("WebDriver:ExecuteScript", {"script": "return document.querySelector('.settings') ? 'settings' : 'list';", "args": []})["value"])
    sts = m.cmd("WebDriver:ExecuteScript", {"script": "return [...document.querySelectorAll('[role=status],[role=alert]')].map(e=>e.getAttribute('role')+':'+e.textContent.trim());", "args": []})["value"]
    print("live regions after reopen:", sts)
    print("focus after reopen:", active())
    shot(m, "3-after-reopen")
    m.cmd("Marionette:Quit", {"flags": ["eForceQuit"]})
finally:
    time.sleep(1); proc.kill()
