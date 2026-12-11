#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
VJ ENGINE · lokálny server pre ovládanie iPadu z iPhonu (100 % offline, len štandardný Python)

Spustenie na iPade v appke iSH (jednorazovo:  apk add python3):
    cat /dev/location > /dev/null &      # drží iSH nažive aj na pozadí (povoľ polohu)
    python3 vj_server.py                 # voliteľne port: python3 vj_server.py 8080

iPad  (Safari):  http://localhost:8000/vj.html            ← mikrofón funguje (localhost)
iPhone(Safari):  http://<IP-iPadu>:8000/vj.html?remote    ← ovládač

Server iba servíruje súbory z vlastného priečinka a preposiela príkazy
iPhone → iPad (long-polling). Nič neposiela na internet.
"""
import json
import os
import socket
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
ROOT = os.path.dirname(os.path.abspath(__file__))
MAX_BODY = 256 * 1024

cond = threading.Condition()
cmds = []            # [(seq, cmd)]
seq = 0
state = {"v": 0, "data": None}
vj_seen = 0.0        # kedy sa naposledy ozval iPad


def lan_ips():
    ips = set()
    for target in ("10.255.255.255", "172.20.10.255", "192.168.255.255"):
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect((target, 1))          # UDP connect nič neposiela, len vyberie rozhranie
            ip = s.getsockname()[0]
            s.close()
            if ip and not ip.startswith("127.") and ip != "0.0.0.0":
                ips.add(ip)
        except OSError:
            pass
    try:
        for ip in socket.gethostbyname_ex(socket.gethostname())[2]:
            if not ip.startswith("127."):
                ips.add(ip)
    except OSError:
        pass
    return sorted(ips)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, obj, code=200):
        body = json.dumps(obj, separators=(",", ":")).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > MAX_BODY:
            return None
        try:
            return json.loads(self.rfile.read(n).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return None

    def do_GET(self):
        global vj_seen
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path == "/":
            self.send_response(302)
            self.send_header("Location", "/vj.html")
            self.end_headers()
            return
        if u.path == "/api/ping":
            return self._json({"vjServer": True, "ips": lan_ips()})
        if u.path == "/api/poll":                    # iPad čaká na príkazy
            try:
                since = int(q.get("since", ["-1"])[0])
            except ValueError:
                since = -1
            deadline = time.time() + 20
            with cond:
                vj_seen = time.time()
                if 0 <= since <= seq:
                    while not (cmds and cmds[-1][0] > since):
                        left = deadline - time.time()
                        if left <= 0:
                            break
                        cond.wait(left)
                vj_seen = time.time()
                out = [c for s, c in cmds if s > since] if since >= 0 else []
                cur = seq
            return self._json({"seq": cur, "cmds": out})
        if u.path == "/api/state":                   # iPhone čaká na stav iPadu
            try:
                v = int(q.get("v", ["-1"])[0])
            except ValueError:
                v = -1
            deadline = time.time() + 10
            with cond:
                if v <= state["v"]:
                    while state["v"] <= v:
                        left = deadline - time.time()
                        if left <= 0:
                            break
                        cond.wait(left)
                out = {"v": state["v"], "data": state["data"], "vjAlive": time.time() - vj_seen < 25}
            return self._json(out)
        if u.path.startswith("/api/"):
            return self._json({"error": "not found"}, 404)
        return super().do_GET()

    def do_POST(self):
        global seq
        u = urlparse(self.path)
        body = self._body()
        if u.path == "/api/cmd":                     # iPhone → príkaz
            items = body if isinstance(body, list) else [body]
            with cond:
                for c in items[:50]:
                    if isinstance(c, dict):
                        seq += 1
                        cmds.append((seq, c))
                del cmds[:-300]
                cond.notify_all()
                cur = seq
            return self._json({"ok": True, "seq": cur})
        if u.path == "/api/state":                   # iPad → stav pre iPhone
            if isinstance(body, dict):
                with cond:
                    state["v"] += 1
                    state["data"] = body
                    cond.notify_all()
            return self._json({"ok": True})
        return self._json({"error": "not found"}, 404)


def main():
    if not os.path.exists(os.path.join(ROOT, "vj.html")):
        print("POZOR: vedľa vj_server.py chýba súbor vj.html")
    srv = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    srv.daemon_threads = True
    print("=" * 56)
    print(" VJ ENGINE server beží (Ctrl+C = stop)")
    print("=" * 56)
    print(" iPad   (Safari):  http://localhost:%d/vj.html" % PORT)
    ips = lan_ips()
    if ips:
        for ip in ips:
            print(" iPhone (Safari):  http://%s:%d/vj.html?remote" % (ip, PORT))
    else:
        print(" iPhone (Safari):  http://<IP-iPadu>:%d/vj.html?remote" % PORT)
        print("   IP iPadu: Nastavenia → Wi-Fi → (i) pri sieti")
    print("=" * 56)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nStop.")


if __name__ == "__main__":
    main()
