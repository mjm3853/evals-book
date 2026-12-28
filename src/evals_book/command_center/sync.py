"""Keep data/raw in step with its own private git repo, so labels follow you between computers.

Does nothing unless data/raw is itself a git repo with a remote branch to follow. This repo is
public and ignores that folder. Setup: data/README.md.
"""

import os
import subprocess
import threading
import time
from pathlib import Path
from typing import Any

QUIET = 20  # seconds without a change before saving, so a burst of labels becomes one commit
PULL_EVERY = 300


class Sync:
    def __init__(self, folder: Path, lock: threading.Lock) -> None:
        self.folder, self.lock = folder.resolve(), lock
        self.on = (self.folder / ".git").exists()  # never the repo around it
        self.problem = ""
        self.saved = 0.0

    def git(self, *args: str) -> str:
        env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GIT_SSH_COMMAND": "ssh -oBatchMode=yes"}
        cmd = ["git", "-C", str(self.folder), *args]
        done = subprocess.run(
            cmd, check=False, capture_output=True, text=True, timeout=120, env=env
        )
        if done.returncode:
            raise RuntimeError((done.stderr or done.stdout).strip()[-400:])
        return done.stdout.strip()

    def once(self) -> None:
        """Save what changed here, bring in what changed elsewhere, and send it all."""
        try:
            self.git("add", "-A")
            if self.git("status", "--porcelain"):
                self.git("commit", "-qm", "Save traces and labels")
            self.git("fetch", "-q")
            if self.git("rev-list", "--count", "HEAD..@{u}") != "0":
                # The page can't save a label while files are being merged.
                with self.lock:
                    self.merge()
            if self.git("rev-list", "--count", "@{u}..HEAD") != "0":
                self.git("push", "-q")
            self.problem, self.saved = "", time.time()
        except (OSError, RuntimeError, subprocess.TimeoutExpired) as e:
            self.problem = str(e) or type(e).__name__

    def merge(self) -> None:
        try:
            self.git("merge", "-q", "--no-edit", "@{u}")
        except RuntimeError:
            # Put everything back as it was; both sides are still committed.
            if (self.folder / ".git" / "MERGE_HEAD").exists():
                self.git("merge", "--abort")
            raise

    def changes(self) -> str:
        """What is unsaved, as text that differs whenever a file changes again."""
        names = self.git("status", "--porcelain", "-z", "-uall").split("\0")
        paths = [self.folder / n[3:] for n in names if n]
        return "|".join(f"{p}{p.stat().st_mtime_ns if p.exists() else ''}" for p in paths)

    def run(self) -> None:
        self.once()
        seen, since, tried = "", time.time(), time.time()
        while True:
            time.sleep(5)
            try:
                now = self.changes()
            except (OSError, RuntimeError, subprocess.TimeoutExpired) as e:
                self.problem = str(e)
                continue
            if now != seen:
                seen, since = now, time.time()
            waited = time.time() - tried
            # After a failure, such as being offline, try again once a minute.
            if (now and time.time() - since >= QUIET and (not self.problem or waited > 60)) or (
                waited > (60 if self.problem else PULL_EVERY)
            ):
                self.once()
                tried = time.time()

    def start(self) -> None:
        if self.on:
            threading.Thread(target=self.run, daemon=True).start()

    def status(self) -> dict[str, Any]:
        return {"on": self.on, "problem": self.problem, "saved": self.saved}
