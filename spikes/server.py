"""Spike test server. Not part of the extension.

:8766  /log?m=...          records a line (CORS *), used by the spike extensions
       /delay?id=..&ms=..  responds after ms; records whether the client hung up first
:8767  test pages on http://localhost:8767 with different favicon setups
:8768  a cross-origin icon on http://127.0.0.1:8768 (?cors=1 adds Access-Control-Allow-Origin)
"""
import base64, json, select, socket, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

LOG = Path(sys.argv[1])
T0 = time.time()
PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAF0lEQVR4nGNkYPjPQApgIkn1qIZhowEAJ+4BH9mGhSAAAAAASUVORK5CYII="
)
lock = threading.Lock()


def record(line):
    with lock, LOG.open("a") as f:
        f.write(f"{time.time() - T0:7.1f}s {line}\n")


class Base(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, body, ctype="text/plain", cors=True, status=200):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if cors:
            self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)


class LogServer(Base):
    def do_GET(self):
        url = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        if url.path == "/log":
            record(q.get("m", ""))
            return self.send(b"ok")
        if url.path == "/delay":
            rid, ms = q["id"], int(q["ms"])
            record(f"server: request {rid} started ({ms} ms)")
            deadline = time.time() + ms / 1000
            sock = self.connection
            while time.time() < deadline:
                r, _, _ = select.select([sock], [], [], 0.2)
                if r:
                    try:
                        if sock.recv(1, socket.MSG_PEEK) == b"":
                            record(f"server: request {rid} ABORTED by client")
                            return
                    except OSError:
                        record(f"server: request {rid} ABORTED by client (reset)")
                        return
            try:
                self.send(json.dumps({"id": rid}).encode(), "application/json")
                record(f"server: request {rid} response sent")
            except OSError:
                record(f"server: request {rid} ABORTED while sending")
            return
        self.send(b"not found", status=404)


PAGES = {
    "/same.html": '<link rel="icon" href="/icon.png">',
    "/data.html": f'<link rel="icon" href="data:image/png;base64,{base64.b64encode(PNG).decode()}">',
    "/cross.html": '<link rel="icon" href="http://127.0.0.1:8768/icon.png">',
    "/cross-cors.html": '<link rel="icon" href="http://127.0.0.1:8768/icon.png?cors=1">',
    "/none.html": "",
}


class PageServer(Base):
    def do_GET(self):
        path = urlparse(self.path).path
        if path in PAGES:
            html = f"<!doctype html><html><head><title>{path}</title>{PAGES[path]}</head><body>{path}</body></html>"
            return self.send(html.encode(), "text/html", cors=False)
        if path in ("/icon.png", "/favicon.ico"):
            return self.send(PNG, "image/png", cors=False)
        self.send(b"not found", cors=False, status=404)


class IconServer(Base):
    def do_GET(self):
        cors = "cors=1" in self.path
        self.send(PNG, "image/png", cors=cors)


for port, handler, host in ((8766, LogServer, "127.0.0.1"), (8767, PageServer, "localhost"), (8768, IconServer, "127.0.0.1")):
    srv = ThreadingHTTPServer((host, port), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
record("server up")
while True:
    time.sleep(3600)
