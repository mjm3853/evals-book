# Data

`data/raw/` is gitignored: put downloaded traces and large datasets there.
Curated, small labeled sets you want versioned can live in `data/` directly (JSONL preferred,
one trace per line).

`data/standard/` has made-up traces in OpenTelemetry, OpenInference and LangSmith form, and says how
to bring in your own.

## The same traces and labels on another computer

`data/raw/` can be a private git repo of its own, inside this public one that ignores it. The command
center then saves to it about 20 seconds after you stop labeling, and brings in changes from
elsewhere when it starts and every five minutes. To set up another computer:

```bash
git clone https://github.com/<you>/evals-book.git && cd evals-book && uv sync
git clone https://github.com/<you>/evals-book-data.git data/raw
uv run python -m evals_book.command_center
```

- If two computers label the same trace before they have synced, one label wins, the same one on both.
- Labels on the sample sets in `data/ch03/` and `data/standard/` stay on one computer. Copy a set into
  `data/raw/` if you want its labels to travel.
- `runs/` isn't included.
- Offline, labels stay on your computer and are sent later. The page says "not backed up" until then.
