"""Command center for the book: progress, traces, error analysis, judges, concepts and runs.

    uv run python -m evals_book.command_center            # live view of this repo
    uv run python -m evals_book.command_center --demo     # add a made-up, fully labeled example
    uv run python -m evals_book.command_center --export runs/command-center.html

The live view only reads files, and refreshes itself when they change. --export writes a single
HTML file and leaves out data/raw/ and runs/ unless you add --include-private.
"""

from __future__ import annotations

import argparse
import tempfile
import webbrowser
from pathlib import Path

from evals_book.data import ROOT

from . import demo
from .server import export, make_server


def main() -> None:
    ap = argparse.ArgumentParser(
        prog="python -m evals_book.command_center",
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    ap.add_argument("--root", type=Path, default=ROOT, help="repo to read (default: this one)")
    ap.add_argument("--port", type=int, default=8321)
    ap.add_argument("--no-open", action="store_true", help="don't open a browser tab")
    ap.add_argument("--demo", action="store_true", help="add the made-up ferry example")
    ap.add_argument("--export", type=Path, metavar="FILE", help="write one HTML file and exit")
    ap.add_argument(
        "--include-private", action="store_true", help="with --export: keep data/raw/ and runs/"
    )
    args = ap.parse_args()
    root = args.root.resolve()

    with tempfile.TemporaryDirectory() as tmp:
        demo_root = demo.write(Path(tmp)) if args.demo else None
        if args.export:
            print("Wrote", export(root, args.export, args.include_private, demo_root))
            return
        try:
            server = make_server(root, args.port, demo_root)
        except OSError as e:
            raise SystemExit(f"Can't use port {args.port} ({e.strerror}); try --port 8322") from e
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"Command center for {root}\n{url}  (Ctrl-C to stop)")
        if not args.no_open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print()


if __name__ == "__main__":
    main()
