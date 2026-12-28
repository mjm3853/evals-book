"""Serve the page and the repo's state on localhost, or write both to one HTML file."""

from __future__ import annotations

import base64
import json
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

from evals_book import findings
from evals_book.annotation import put_annotation

from .state import collect, fingerprint, load_set, trace_files
from .sync import Sync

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


def to_bytes(value: Any) -> bytes:
    # "replace": a trace cut in the middle of an emoji holds half a character, which has no bytes.
    return json.dumps(value, ensure_ascii=False).encode("utf-8", "replace")


def scripts() -> list[str]:
    """Load order: core first, then every file in views/ by name, then the boot script."""
    views = sorted(p.relative_to(STATIC).as_posix() for p in (STATIC / "views").glob("*.js"))
    return ["core.js", "charts.js", "scene.js", "findings.js", *views, "boot.js"]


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
    out.write_bytes(html.replace("<!--scripts-->", tags).encode("utf-8", "replace"))
    return out


def save_label(d: dict[str, Any], traces: Path, body: dict[str, Any]) -> None:
    """Write one label beside the traces, in the shape chapters/ch03/annotate.py uses."""
    if body["id"] not in {t["id"] for t in d["traces"]}:
        raise ValueError("no trace has that id")
    label = body["label"]
    if label is not None:
        note, modes = label.get("note", ""), label.get("failure_modes", [])
        if type(label.get("passed")) is not bool or not isinstance(note, str):
            raise ValueError("a label needs passed (true or false) and a note")
        if not isinstance(modes, list) or not all(isinstance(m, str) for m in modes):
            raise ValueError("failure_modes must be a list of names")
        names = [re.sub(r"\s+", "_", m.strip().lower()) for m in modes]
        label = {
            "passed": label["passed"],
            "note": note.strip(),
            "failure_modes": list(dict.fromkeys(n for n in names if n)),
        }
    put_annotation(traces.with_suffix(".annotations.jsonl"), body["id"], label)


def make_server(root: Path, port: int, demo: Path | None = None) -> ThreadingHTTPServer:
    lock = threading.Lock()
    sync = Sync(root / "data" / "raw", lock)
    cache: dict[str, bytes] = {}

    def state_bytes(since: str) -> bytes:
        with lock:
            fp = fingerprint(root)
            if fp == since:
                return json.dumps({"fingerprint": fp, "unchanged": True}).encode()
            if fp not in cache:
                body = {**collect(root, demo=demo, slim=True), "fingerprint": fp}
                cache.clear()
                cache[fp] = to_bytes(body)
            return cache[fp]

    def whole_set(rel: str) -> dict[str, Any] | None:
        """A set by the path the page knows it by. Only files the page lists can be named."""
        for base in (root, demo):
            for path in trace_files(base) if base else []:
                if path.relative_to(base).as_posix() == rel:
                    return load_set(base, path)
        return None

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
                except Exception as e:  # noqa: BLE001  say what went wrong instead of dropping the connection
                    self.log_error("could not read the repo: %r", e)
                    msg = json.dumps({"error": f"{type(e).__name__}: {e}"}).encode()
                    return self.reply(500, msg, "application/json")
                return self.reply(200, body, "application/json")
            if url.path == "/api/sync":
                return self.reply(200, to_bytes(sync.status()), "application/json")
            if url.path == "/api/trace":
                asked = {k: v[0] for k, v in parse_qs(url.query).items()}
                d = whole_set(asked.get("set", ""))
                t = (
                    next((t for t in d["traces"] if t["id"] == asked.get("id")), None)
                    if d
                    else None
                )
                return self.reply(200 if t else 404, to_bytes(t), "application/json")
            if url.path == "/api/report":
                asked = {k: v[0] for k, v in parse_qs(url.query).items()}
                d = whole_set(asked.get("set", ""))
                text = findings.markdown(findings.report(d, "text" in asked)) if d else ""
                return self.reply(
                    200 if d else 404, text.encode("utf-8", "replace"), "text/plain; charset=utf-8"
                )
            file = (STATIC / url.path.lstrip("/")).resolve()
            if file.is_relative_to(STATIC) and file.is_file() and file.suffix in TYPES:
                return self.reply(200, file.read_bytes(), TYPES[file.suffix])
            return self.reply(404, b"Not found", "text/plain")

        def do_POST(self) -> None:
            """Save the reader's own label for a trace, or decision about a finding. Nothing else."""
            port = self.server.server_port
            here = {f"http://{h}:{port}" for h in ("127.0.0.1", "localhost")}
            kind = self.headers.get("Content-Type") or ""
            # Browsers always name the sending page here, and other sites can't fake it.
            if self.headers.get("Origin") not in here or not kind.startswith("application/json"):
                return self.reply(403, b"Only this page can save.", "text/plain")
            try:
                size = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(min(size, 100_000)))
                d = whole_set(str(body["set"]))
                if self.path not in ("/api/review", "/api/label") or not d:
                    return self.reply(404, b"Not found", "text/plain")
                path = (root if (root / d["path"]).is_file() else demo) / d["path"]
                with lock:
                    if self.path == "/api/review":
                        findings.review(path, str(body["id"]), str(body["decision"]))
                    elif demo and path.is_relative_to(demo):
                        raise ValueError("the built-in example can't be labeled")
                    else:
                        save_label(d, path, body)
            except (OSError, ValueError, KeyError, TypeError) as e:
                return self.reply(400, str(e).encode(), "text/plain")
            return self.reply(200, b"{}", "application/json")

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

    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    sync.start()
    return server
