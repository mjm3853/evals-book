"""Serve the page and the repo's state on localhost, or write both to one HTML file."""

from __future__ import annotations

import base64
import json
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from .state import collect, fingerprint

STATIC = Path(__file__).parent / "static"
TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".woff2": "font/woff2",
}
CSP = (
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "font-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; "
    "form-action 'none'; frame-ancestors 'none'"
)


def scripts() -> list[str]:
    """Load order: core first, then every file in views/ by name, then the boot script."""
    views = sorted(p.relative_to(STATIC).as_posix() for p in (STATIC / "views").glob("*.js"))
    return ["core.js", "charts.js", "scene.js", *views, "boot.js"]


def page() -> str:
    tags = "\n".join(f'<script src="{s}"></script>' for s in scripts())
    return (STATIC / "index.html").read_text(encoding="utf-8").replace("<!--scripts-->", tags)


def export(root: Path, out: Path, include_private: bool = False, demo: Path | None = None) -> Path:
    """One self-contained HTML file with the state baked in."""
    css = (STATIC / "app.css").read_text(encoding="utf-8")
    css = re.sub(
        r"url\((fonts/[\w-]+\.woff2)\)",
        lambda m: (
            "url(data:font/woff2;base64,"
            + base64.b64encode((STATIC / m[1]).read_bytes()).decode()
            + ")"
        ),
        css,
    )
    state = json.dumps(collect(root, include_private, demo), ensure_ascii=False)
    # "<" can't end the script element early once it is escaped.
    parts = ["window.__STATE__ = " + state.replace("<", "\\u003c") + ";"]
    parts += [(STATIC / s).read_text(encoding="utf-8") for s in scripts()]
    tags = "\n".join(f"<script>\n{p}\n</script>" for p in parts)
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    html = html.replace('<link rel="stylesheet" href="app.css">', f"<style>\n{css}\n</style>")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html.replace("<!--scripts-->", tags), encoding="utf-8")
    return out


def make_server(root: Path, port: int, demo: Path | None = None) -> ThreadingHTTPServer:
    lock = threading.Lock()
    cache: dict[str, bytes] = {}

    def state_bytes(since: str) -> bytes:
        with lock:
            fp = fingerprint(root)
            if fp == since:
                return json.dumps({"fingerprint": fp, "unchanged": True}).encode()
            if fp not in cache:
                body = {**collect(root, demo=demo), "fingerprint": fp}
                cache.clear()
                cache[fp] = json.dumps(body, ensure_ascii=False).encode()
            return cache[fp]

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            # A page on another site can point its own hostname at 127.0.0.1; refuse those.
            host = (self.headers.get("Host") or "").rsplit(":", 1)[0]
            if host not in ("127.0.0.1", "localhost"):
                return self.reply(403, b"Open this page on localhost.", "text/plain")
            url = urlsplit(self.path)
            if url.path == "/":
                return self.reply(200, page().encode(), TYPES[".html"])
            if url.path == "/api/state":
                since = parse_qs(url.query).get("since", [""])[0]
                try:
                    body = state_bytes(since)
                except (OSError, ValueError, TypeError, KeyError, AttributeError) as e:
                    self.log_error("could not read the repo: %r", e)
                    msg = json.dumps({"error": f"{type(e).__name__}: {e}"}).encode()
                    return self.reply(500, msg, "application/json")
                return self.reply(200, body, "application/json")
            file = (STATIC / url.path.lstrip("/")).resolve()
            if file.is_relative_to(STATIC) and file.is_file() and file.suffix in TYPES:
                return self.reply(200, file.read_bytes(), TYPES[file.suffix])
            return self.reply(404, b"Not found", "text/plain")

        def reply(self, status: int, body: bytes, kind: str) -> None:
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Security-Policy", CSP)
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args) -> None:
            pass

        def log_error(self, fmt: str, *args) -> None:
            print("command center:", fmt % args)

    return ThreadingHTTPServer(("127.0.0.1", port), Handler)
