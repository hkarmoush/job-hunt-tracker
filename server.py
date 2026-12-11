"""Local job-hunt tracker.

Run:  python3 tracker/server.py   then open http://127.0.0.1:8765

Serves tracker/index.html and reads/writes ../linkedin_crm.json (the source of truth).
Every save keeps a timestamped copy of the previous file in ../.backup/.
Also serves the job feed (../job_feed.json) and refreshes it when it is older than 30 hours
(the scheduled morning run normally keeps it fresh).
Keeps ~/dev/job-hunt in step: runs `leads.py sync` before serving the CRM and after every save.
A save from a page that loaded an older copy of the file is refused (409) so it cannot undo a sync.
Only listens on 127.0.0.1.
"""
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.environ.get("JOBHUNT_ROOT") or os.path.dirname(HERE))
CRM = os.path.join(ROOT, "linkedin_crm.json")
BACKUP_DIR = os.path.join(ROOT, ".backup")
REPLIES_GLOB = os.path.join(ROOT, ".tmp", "linkedin_replies_*.json")
PORT = int(os.environ.get("PORT", "8765"))
MAX_BACKUPS = 50
FEED_STALE_HOURS = 30
LEADS_PY = os.path.expanduser(os.environ.get("JOB_HUNT_LEADS", "~/dev/job-hunt/bin/leads.py"))

sys.path.insert(0, HERE)
import job_feed  # noqa: E402  (stdlib only at import time)

feed_lock = threading.Lock()
feed_run = {"running": False, "error": ""}
crm_lock = threading.Lock()


def run_sync():
    """Best effort: bring ~/dev/job-hunt in step with the CRM file. Never blocks the tracker on failure."""
    if os.environ.get("JOB_HUNT_NOSYNC") == "1" or not os.path.exists(LEADS_PY):
        return
    try:
        with feed_lock:
            r = subprocess.run([sys.executable, LEADS_PY, "sync"], env=dict(os.environ, JOBHUNT_CRM=CRM),
                               capture_output=True, text=True, timeout=60)
        if r.returncode:
            sys.stderr.write(f"sync failed: {r.stderr.strip()[:300]}\n")
    except Exception as e:
        sys.stderr.write(f"sync failed: {e}\n")


def crm_bytes():
    with open(CRM, "rb") as f:
        raw = f.read()
    return raw, hashlib.sha1(raw).hexdigest()[:16]


def feed_is_stale():
    stamp = job_feed.load_feed().get("fetched_at") or ""
    try:
        age = time.time() - time.mktime(time.strptime(stamp, "%Y-%m-%d %H:%M"))
    except ValueError:
        return True
    return age > FEED_STALE_HOURS * 3600


def refresh_feed():
    """Scrape in a child process (it needs python-jobspy), then merge under the lock."""
    out = os.path.join(ROOT, ".tmp", "job_feed_scrape.json")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    script = [os.path.join(HERE, "job_feed.py"), "--scrape-only", out]
    try:
        import jobspy  # noqa: F401
        cmd = [sys.executable] + script
    except ImportError:
        # without uv the script still runs and reports that LinkedIn was skipped
        cmd = (["uv", "run", "--quiet", "--with", "python-jobspy", "python3"] if shutil.which("uv") else [sys.executable]) + script
    try:
        if os.path.exists(out):
            os.remove(out)
        r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=900)
        if not os.path.exists(out):
            raise RuntimeError((r.stderr or r.stdout or "scrape produced no file").strip()[-300:])
        with open(out, encoding="utf-8") as f:
            scraped = json.load(f)
        with feed_lock:
            job_feed.merge(scraped)
        feed_run["error"] = ""
    except Exception as e:
        feed_run["error"] = str(e)
    finally:
        feed_run["running"] = False


def start_refresh():
    with feed_lock:
        if feed_run["running"]:
            return False
        feed_run["running"] = True
    threading.Thread(target=refresh_feed, daemon=True).start()
    return True


def leads_payload():
    feed = job_feed.load_feed()
    feed["refreshing"] = feed_run["running"]
    feed["refresh_error"] = feed_run["error"]
    return feed


def latest_replies():
    files = sorted(glob.glob(REPLIES_GLOB))
    if not files:
        return {"file": None, "items": [], "no_reply_yet": [], "connections": [], "duplicates_or_problems": []}
    with open(files[-1], encoding="utf-8") as f:
        data = json.load(f)
    data["file"] = os.path.relpath(files[-1], ROOT)
    return data


def backup():
    os.makedirs(BACKUP_DIR, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    shutil.copy2(CRM, os.path.join(BACKUP_DIR, f"linkedin_crm.{stamp}.json"))
    old = sorted(glob.glob(os.path.join(BACKUP_DIR, "linkedin_crm.2*.json")))
    for path in old[:-MAX_BACKUPS]:
        os.remove(path)


def rebuild_xlsx():
    """Best effort: keep linkedin_crm.xlsx in step if openpyxl is installed."""
    try:
        import openpyxl  # noqa: F401
        cmd = [sys.executable, "build_crm.py"]
    except ImportError:
        if not shutil.which("uv"):
            return False
        cmd = ["uv", "run", "--with", "openpyxl", "python3", "build_crm.py"]
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    return r.returncode == 0


class Handler(BaseHTTPRequestHandler):
    def _send(self, code, body, ctype="application/json", headers=None):
        data = body if isinstance(body, bytes) else body.encode("utf-8")
        self.send_response(code)
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self.path = urlsplit(self.path).path
        if self.path in ("/", "/index.html"):
            with open(os.path.join(HERE, "index.html"), "rb") as f:
                return self._send(200, f.read(), "text/html")
        m = re.fullmatch(r"/fx/([a-z0-9-]+\.(js|css))", self.path)
        if m:
            path = os.path.join(HERE, "fx", m.group(1))
            if not os.path.isfile(path):
                return self._send(404, '{"error":"not found"}')
            with open(path, "rb") as f:
                return self._send(200, f.read(), "text/javascript" if m.group(2) == "js" else "text/css")
        if self.path == "/api/crm":
            with crm_lock:
                run_sync()
                raw, rev = crm_bytes()
            return self._send(200, raw, headers={"X-CRM-Rev": rev})
        if self.path == "/api/leads":
            if feed_is_stale() and not feed_run["error"]:
                start_refresh()
            return self._send(200, json.dumps(leads_payload(), ensure_ascii=False))
        if self.path == "/api/replies":
            return self._send(200, json.dumps(latest_replies(), ensure_ascii=False))
        self._send(404, '{"error":"not found"}')

    def do_PUT(self):
        if urlsplit(self.path).path != "/api/crm":
            return self._send(404, '{"error":"not found"}')
        n = int(self.headers.get("Content-Length", "0"))
        try:
            data = json.loads(self.rfile.read(n).decode("utf-8"))
            assert isinstance(data, dict) and isinstance(data.get("people"), list)
        except Exception as e:  # reject anything that isn't a CRM document
            return self._send(400, json.dumps({"error": f"bad CRM document: {e}"}))
        base = self.headers.get("X-CRM-Rev", "")
        with crm_lock:
            if base and base != crm_bytes()[1]:
                return self._send(409, json.dumps({"error": "the data changed outside this page (a sync or another tab)", "conflict": True}))
            data.setdefault("meta", {})["updated"] = time.strftime("%Y-%m-%d %H:%M")
            backup()
            tmp = CRM + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=1)
            os.replace(tmp, CRM)
            written = crm_bytes()[1]
            run_sync()
            rev = crm_bytes()[1]
        xlsx = rebuild_xlsx()
        self._send(200, json.dumps({"ok": True, "updated": data["meta"]["updated"], "xlsx": xlsx,
                                    "rev": rev, "reload": rev != written}))

    def do_POST(self):
        path = urlsplit(self.path).path
        if path == "/api/leads/refresh":
            feed_run["error"] = ""
            start_refresh()
            return self._send(200, json.dumps(leads_payload(), ensure_ascii=False))
        if path == "/api/leads/status":
            try:
                body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))).decode("utf-8"))
                assert body.get("status") in ("new", "tracked", "dismissed")
            except Exception as e:
                return self._send(400, json.dumps({"error": f"bad request: {e}"}))
            with feed_lock:
                ok = job_feed.set_status(str(body.get("id")), body["status"])
            return self._send(200 if ok else 404, json.dumps({"ok": ok}))
        self._send(404, '{"error":"not found"}')

    def log_message(self, fmt, *args):
        sys.stderr.write("%s\n" % (fmt % args))


if __name__ == "__main__":
    print(f"Job hunt tracker on http://127.0.0.1:{PORT}  (data: {CRM})")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
