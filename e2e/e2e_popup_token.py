"""Real-extension check (headless Firefox over Marionette): installs the built extension,
opens its popup page, submits a dummy token (Fastmail answers 401), reopens the popup and
reports status, live regions and focus. Usage:
  pnpm build && python3 -I e2e/e2e_popup_token.py <work-dir> .output/firefox-mv3
"""
import os, sys, time
sys.dont_write_bytecode = True  # no __pycache__ next to the scripts
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib
from lib import js, shot

PORT = 2831

def text(css):
    el = lib.m.cmd("WebDriver:FindElement", {"using": "css selector", "value": css})["value"]
    eid = list(el.values())[0]
    return lib.m.cmd("WebDriver:GetElementText", {"id": eid})["value"]
def active():
    return js("const a=document.activeElement; return a ? (a.tagName + ' ' + (a.getAttribute('aria-label')||'')) : null;")
def token_row():
    return js("const i=document.querySelector('input[aria-label=\\'API token\\']'); const d=document.querySelector('.settings__dots'); return i ? {field: true, len: i.value.length} : d ? {dots: d.getAttribute('aria-label'), red: d.classList.contains('settings__dots--error')} : null;")
def wait_result():
    for i in range(20):
        time.sleep(0.5)
        st = text('.settings__status output')
        if st not in ("Checking token…", "Not set up"): return st
    return st
def type_token(keys):
    el = lib.m.cmd("WebDriver:FindElement", {"using": "css selector", "value": 'input[aria-label="API token"]'})["value"]
    lib.m.cmd("WebDriver:ElementSendKeys", {"id": list(el.values())[0], "text": keys})

def main():
    popup = f"moz-extension://{lib.host}/popup.html"
    lib.m.cmd("WebDriver:Navigate", {"url": popup})
    time.sleep(2); shot("1-first-open")
    print("status before:", text('.settings__status output'))
    # 1. typing alone sends nothing
    type_token("fmu1-not-a-real-token-e2e-000000000000")
    time.sleep(1.5)
    print("1 typed:", text('.settings__status output'), token_row())
    # 2. clicking out accepts it: dots at once, locked through the check and the rejection
    js("document.querySelector('.settings__title').setAttribute('tabindex','-1'); document.querySelector('.settings__title').focus();")
    time.sleep(0.15)
    print("2a just after click-out:", text('.settings__status output'), token_row())
    print("2b result:", wait_result(), token_row(), "focus=", active())
    shot("2-rejected-locked")
    # 3. reopen: still locked as rejected dots
    lib.m.cmd("WebDriver:Navigate", {"url": "about:blank"}); time.sleep(1)
    lib.m.cmd("WebDriver:Navigate", {"url": popup}); time.sleep(3)
    print("3 reopen view:", js("return document.querySelector('.settings') ? 'settings' : 'list';"))
    js("[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Token error').click();"); time.sleep(1)
    print("3 settings after reopen:", text('.settings__status output'), token_row())
    # 4. clearing reopens the empty field and clears the error
    js("document.querySelector('button[aria-label=\\'Clear token\\']').click();"); time.sleep(1.5)
    print("4 after Clear token:", text('.settings__status output'), token_row(), "focus=", active())
    # 5. Enter also accepts
    type_token("fmu1-another-fake-token-e2e-0000000000"); time.sleep(0.15)
    print("5a just after Enter:", token_row())
    print("5b result:", wait_result(), token_row())
    shot("5-enter-rejected")

lib.start(PORT, main)
