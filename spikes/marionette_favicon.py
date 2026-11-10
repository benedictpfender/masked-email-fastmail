"""Drives Firefox over Marionette: installs the favicon spike as a temporary add-on, opens
each test page and clicks the toolbar button (a real click on the action widget, which is
what grants activeTab). Results land in the spike server log.

Usage: python3 -I spikes/marionette_favicon.py <profile-dir> <extension-dir> [url ...]
"""
import json, os, socket, subprocess, sys, time
from pathlib import Path

FIREFOX = "/Applications/Firefox.app/Contents/MacOS/firefox"
PORT = 2830
profile, ext = Path(sys.argv[1]), Path(sys.argv[2]).resolve()
urls = sys.argv[3:]
profile.mkdir(parents=True, exist_ok=True)
(profile / "user.js").write_text(
    f'user_pref("marionette.port", {PORT});\n'
    'user_pref("browser.shell.checkDefaultBrowser", false);\n'
    'user_pref("datareporting.policy.dataSubmissionEnabled", false);\n'
)
proc = subprocess.Popen([FIREFOX, "--marionette", "--headless", "--no-remote", "--profile", str(profile)],
                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                        env={**os.environ, "MOZ_REMOTE_ALLOW_SYSTEM_ACCESS": "1"})


class Marionette:
    def __init__(self):
        for _ in range(60):
            try:
                self.sock = socket.create_connection(("127.0.0.1", PORT))
                break
            except OSError:
                time.sleep(0.5)
        self.buf = b""
        self.msg_id = 0
        self.read()  # handshake

    def read(self):
        while b":" not in self.buf:
            self.buf += self.sock.recv(65536)
        size, rest = self.buf.split(b":", 1)
        while len(rest) < int(size):
            rest += self.sock.recv(65536)
        self.buf = rest[int(size):]
        return json.loads(rest[: int(size)])

    def cmd(self, name, params=None):
        self.msg_id += 1
        data = json.dumps([0, self.msg_id, name, params or {}]).encode()
        self.sock.sendall(str(len(data)).encode() + b":" + data)
        _, _, error, result = self.read()
        if error:
            raise RuntimeError(f"{name}: {error}")
        return result


CLICK = """
// The same path as a toolbar click or the _execute_action shortcut: triggerAction ->
// triggerClickOrPopup -> tabManager.addActiveTabPermission(tab) -> action.onClicked.
const { ExtensionParent } = ChromeUtils.importESModule('resource://gre/modules/ExtensionParent.sys.mjs');
const ext = ExtensionParent.GlobalManager.getExtension(arguments[0]);
ExtensionParent.apiManager.global.browserActionFor(ext).triggerAction(window);
return 'triggered action on ' + window.gBrowser.selectedBrowser.currentURI.spec;
"""

try:
    m = Marionette()
    m.cmd("WebDriver:NewSession", {"capabilities": {}})
    print("install:", m.cmd("Addon:Install", {"path": str(ext), "temporary": True}))
    for url in urls:
        m.cmd("Marionette:SetContext", {"value": "content"})
        m.cmd("WebDriver:Navigate", {"url": url})
        time.sleep(2)  # let the favicon load
        m.cmd("Marionette:SetContext", {"value": "chrome"})
        print(url, "->", m.cmd("WebDriver:ExecuteScript", {"script": CLICK, "args": ["favicon-spike@example.org"]}))
        time.sleep(3)
    m.cmd("Marionette:Quit", {"flags": ["eForceQuit"]})
finally:
    time.sleep(1)
    proc.kill()
